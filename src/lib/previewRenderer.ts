import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import katex from 'katex';
import { Marked, type Tokens } from 'marked';

export interface RenderedPreview {
  frontmatter: string | null;
  html: string;
}

export function splitFrontmatter(md: string): { frontmatter: string | null; body: string } {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n*/);
  if (!match) return { frontmatter: null, body: md };
  return {
    frontmatter: (match[1] ?? '').trim(),
    body: md.slice(match[0].length),
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isLikelyCurrencyNotMath(expr: string): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return true;
  // Pure numbers like "19" or "1,299.00"
  if (/^\d[\d.,\s]*$/.test(trimmed)) return true;
  // Starts with a digit and contains prose words without LaTeX commands or math operators
  if (/^\d/.test(trimmed) && !/[\\^_=<>]/.test(trimmed) && /\b[a-zA-ZáéíóúñÁÉÍÓÚÑ]{2,}\b/.test(trimmed)) {
    return true;
  }
  // Unbalanced parentheses like "19) and ("
  let depth = 0;
  for (const ch of trimmed) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth < 0) return true;
  }
  if (depth !== 0) return true;
  return false;
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    const rendered = katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
    return displayMode
      ? `<div class="ctxmd-math-block">${rendered}</div>`
      : `<span class="ctxmd-math-inline">${rendered}</span>`;
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function detectCalloutVariant(innerHtml: string): string | null {
  const textSample = innerHtml.replace(/<[^>]+>/g, '').trim().toLowerCase();
  if (/^(advertencia|precaución|precaucion|warning|caution)\s*:/.test(textSample)) return 'warning';
  if (/^(peligro|danger|error|crítico|critico)\s*:/.test(textSample)) return 'danger';
  if (/^(tip|consejo|sugerencia|hint|éxito|exito)\s*:/.test(textSample)) return 'tip';
  if (/^(importante|important|clave)\s*:/.test(textSample)) return 'important';
  if (/^(nota|note|info|información|informacion|fuente|archivo)\s*:/.test(textSample)) return 'info';
  return null;
}

function createRichMarked(): Marked {
  const instance = new Marked({ gfm: true, breaks: false });

  instance.use({
    renderer: {
      code({ text, lang }: Tokens.Code) {
        const cleanLang = (lang || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
        let highlighted = '';
        let displayLang = cleanLang || 'texto';

        if (cleanLang && hljs.getLanguage(cleanLang)) {
          highlighted = hljs.highlight(text, { language: cleanLang, ignoreIllegals: true }).value;
        } else if (!cleanLang && text.trim().length > 12) {
          const auto = hljs.highlightAuto(text);
          highlighted = auto.value;
          if (auto.language) displayLang = auto.language;
        } else {
          highlighted = escapeHtml(text);
        }

        const encodedCode = encodeURIComponent(text);
        return (
          `<div class="ctxmd-code-card">` +
          `<div class="ctxmd-code-header">` +
          `<span class="ctxmd-code-lang">${escapeHtml(displayLang)}</span>` +
          `<button type="button" class="ctxmd-copy-code" data-code="${encodedCode}">Copiar</button>` +
          `</div>` +
          `<pre><code class="hljs${cleanLang ? ` language-${escapeHtml(cleanLang)}` : ''}">${highlighted}</code></pre>` +
          `</div>`
        );
      },

      blockquote(this: { parser: { parse: (tokens: Tokens.Generic[]) => string } }, { tokens }: Tokens.Blockquote) {
        const inner = this.parser.parse(tokens);
        const variant = detectCalloutVariant(inner);
        if (variant) {
          return `<blockquote class="ctxmd-callout ctxmd-callout-${variant}">${inner}</blockquote>\n`;
        }
        return `<blockquote>${inner}</blockquote>\n`;
      },

      table(this: { parser: { parseInline: (tokens: Tokens.Generic[]) => string } }, token: Tokens.Table) {
        const headerCells = token.header
          .map((cell, i) => {
            const align = token.align[i] ? ` style="text-align:${token.align[i]}"` : '';
            return `<th${align}>${this.parser.parseInline(cell.tokens)}</th>`;
          })
          .join('');

        const bodyRows = token.rows
          .map((row) => {
            const cells = row
              .map((cell, i) => {
                const align = token.align[i] ? ` style="text-align:${token.align[i]}"` : '';
                return `<td${align}>${this.parser.parseInline(cell.tokens)}</td>`;
              })
              .join('');
            return `<tr>${cells}</tr>`;
          })
          .join('');

        return (
          `<div class="ctxmd-table-wrap">` +
          `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>` +
          `</div>\n`
        );
      },
    },
  });

  return instance;
}

const richMarked = createRichMarked();

/**
 * Renders Markdown to clean, ChatGPT/Claude/Antigravity-style HTML:
 * - Local KaTeX math rendering (display $$...$$ and inline $...$, safe from prices like $19 / mes)
 * - Local highlight.js syntax highlighting with code card headers + copy buttons
 * - Color-accented callouts/admonitions and polished GFM tables
 * - Strict DOMPurify sanitization of untrusted web HTML
 */
export function renderMarkdownToRichHtml(markdown: string): RenderedPreview {
  if (!markdown.trim()) {
    return { frontmatter: null, html: '' };
  }

  const { frontmatter, body } = splitFrontmatter(markdown);

  // 1. Protect fenced code blocks and inline code spans from math extraction
  const codePlaceholders: string[] = [];
  let working = body.replace(/(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, (match) => {
    const idx = codePlaceholders.push(match) - 1;
    return `\nCTXMD_CODE_PLACEHOLDER_${idx}_END\n`;
  });

  working = working.replace(/`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.push(match) - 1;
    return `CTXMD_CODE_PLACEHOLDER_${idx}_END`;
  });

  // 2. Extract and render math expressions with KaTeX (trust: false)
  const mathHtmlMap: string[] = [];
  const stashMath = (tex: string, displayMode: boolean): string => {
    const idx = mathHtmlMap.push(renderKatexSafe(tex, displayMode)) - 1;
    return displayMode
      ? `\n\nCTXMD_MATH_BLOCK_${idx}_END\n\n`
      : `CTXMD_MATH_INLINE_${idx}_END`;
  };

  // Display math: $$...$$
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => stashMath(tex, true));
  // Display math: \[...\]
  working = working.replace(/\\\[([\s\S]+?)\\\]/g, (_m, tex: string) => stashMath(tex, true));
  // Inline math: \(...\)
  working = working.replace(/\\\((.+?)\\\)/g, (_m, tex: string) => stashMath(tex, false));
  // Inline math: $...$ (guarded against prices like $19 / mes)
  working = working.replace(/(^|[^\\$])\$(?!\s)([^\n$]+?)(?<!\s)\$(?!\d)/g, (full, prefix: string, tex: string) => {
    if (isLikelyCurrencyNotMath(tex)) return full;
    return `${prefix}${stashMath(tex, false)}`;
  });

  // 3. Restore code spans/blocks before marked parses Markdown
  working = working.replace(/CTXMD_CODE_PLACEHOLDER_(\d+)_END/g, (_m, idxStr: string) => {
    return codePlaceholders[Number(idxStr)] ?? '';
  });

  // 4. Parse Markdown with syntax highlighting, callout styling, and tables
  const rawHtml = richMarked.parse(working, { async: false }) as string;

  // 5. Sanitize untrusted HTML while allowing highlight.js classes and copy button attributes
  let cleanHtml = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel', 'data-code', 'class', 'style'],
  });

  // Open links safely in a new tab
  cleanHtml = cleanHtml.replace(
    /<a\s+href=/gi,
    '<a target="_blank" rel="noopener noreferrer" href='
  );

  // 6. Restore trusted KaTeX rendered HTML (already built with trust: false)
  cleanHtml = cleanHtml.replace(/<p>\s*CTXMD_MATH_BLOCK_(\d+)_END\s*<\/p>/g, (_m, idxStr: string) => {
    return mathHtmlMap[Number(idxStr)] ?? '';
  });
  cleanHtml = cleanHtml.replace(/CTXMD_MATH_BLOCK_(\d+)_END/g, (_m, idxStr: string) => {
    return mathHtmlMap[Number(idxStr)] ?? '';
  });
  cleanHtml = cleanHtml.replace(/CTXMD_MATH_INLINE_(\d+)_END/g, (_m, idxStr: string) => {
    return mathHtmlMap[Number(idxStr)] ?? '';
  });

  return { frontmatter, html: cleanHtml };
}
