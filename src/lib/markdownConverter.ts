import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type { AcademicMetadata, ExtractionOptions } from '../types/extraction';
import { cleanUrl, normalizeTablesForGfm } from './domCleaner';

export interface ConversionResult {
  bodyMarkdown: string;
  imageUrls: string[];
  footnotes: string[];
}

function detectCodeLanguage(pre: HTMLElement, code: HTMLElement | null): string {
  const sources = [
    code?.getAttribute('data-language'),
    code?.getAttribute('data-lang'),
    pre.getAttribute('data-language'),
    pre.getAttribute('data-lang'),
    code?.className,
    pre.className,
    pre.parentElement?.className,
  ]
    .filter(Boolean)
    .join(' ');

  const patterns = [
    /language-([\w#+.-]+)/i,
    /lang-([\w#+.-]+)/i,
    /highlight-source-([\w#+.-]+)/i,
    /brush:\s*([\w#+.-]+)/i,
  ];

  for (const regex of patterns) {
    const match = sources.match(regex);
    if (match?.[1]) {
      return match[1].toLowerCase();
    }
  }
  return '';
}

function extractLatexFromMathElement(node: HTMLElement): { tex: string; display: boolean } | null {
  const annotation = node.querySelector('annotation[encoding="application/x-tex"], annotation');
  const tex =
    annotation?.textContent?.trim() ||
    node.getAttribute('alttext')?.trim() ||
    node.getAttribute('data-tex')?.trim() ||
    '';

  if (!tex) return null;

  const display =
    node.getAttribute('display') === 'block' ||
    node.classList.contains('katex-display') ||
    Boolean(node.closest('.katex-display, .ltx_equation, .ltx_equationgroup, [display="block"]'));

  return { tex, display };
}

export function buildTurndown(
  baseUrl: string,
  options: ExtractionOptions,
  collectedImages: Set<string>,
  footnotes: string[]
): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  td.use(gfm);

  // Strip noisy interactive chrome inside converted HTML
  td.remove(['script', 'style', 'noscript', 'template']);

  // Preserve MathML / KaTeX / TeX equations accurately
  td.addRule('mathLatex', {
    filter: (node) => {
      const el = node as Element;
      const tag = (el.nodeName || '').toLowerCase();
      return (
        tag === 'math' ||
        Boolean(el.classList?.contains('katex')) ||
        Boolean(el.classList?.contains('katex-display'))
      );
    },
    replacement: (_content, node) => {
      const el = node as HTMLElement;
      // Avoid double conversion if <math> is inside .katex
      if (el.nodeName.toLowerCase() === 'math' && el.closest?.('.katex, .katex-display')) {
        return '';
      }
      const extracted = extractLatexFromMathElement(el);
      if (!extracted) return el.textContent?.trim() || '';
      return extracted.display ? `\n\n$$\n${extracted.tex}\n$$\n\n` : `$${extracted.tex}$`;
    },
  });

  // Preserve fenced code blocks with language detection
  td.addRule('fencedCodeWithLang', {
    filter: (node) => node.nodeName === 'PRE',
    replacement: (_content, node) => {
      const pre = node as HTMLElement;
      const codeEl = pre.querySelector('code');
      const lang = detectCodeLanguage(pre, codeEl);
      const clone = (codeEl || pre).cloneNode(true) as HTMLElement;
      // Remove copy buttons or line number gutters embedded in pre blocks
      clone
        .querySelectorAll('button, [class*="copy"], [class*="line-number"], [aria-hidden="true"]')
        .forEach((el) => el.remove());

      const rawText = (clone.textContent || '').replace(/\u00a0/g, ' ').replace(/\n$/, '');
      if (!rawText.trim()) return '';
      const fence = rawText.includes('```') ? '~~~~' : '```';
      return `\n\n${fence}${lang}\n${rawText}\n${fence}\n\n`;
    },
  });

  // Preserve figures with captions cleanly
  td.addRule('figureWithCaption', {
    filter: 'figure',
    replacement: (content, node) => {
      const fig = node as HTMLElement;
      const captionEl = fig.querySelector('figcaption');
      const caption = captionEl?.textContent?.trim().replace(/\s+/g, ' ') || '';
      const cleanedContent = content.trim();
      if (!cleanedContent && !caption) return '';
      if (caption && !cleanedContent.includes(caption)) {
        return `\n\n${cleanedContent}\n*${caption}*\n\n`;
      }
      return `\n\n${cleanedContent}\n\n`;
    },
  });

  // Image policy
  td.addRule('customImages', {
    filter: 'img',
    replacement: (_content, node) => {
      const img = node as HTMLImageElement;
      const src =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        '';
      if (!src || src.startsWith('data:image/svg') || src.startsWith('data:image/gif')) return '';

      const w = Number(img.getAttribute('data-ctxmd-w') || img.getAttribute('width') || 0);
      const h = Number(img.getAttribute('data-ctxmd-h') || img.getAttribute('height') || 0);
      if ((w > 0 && w < 32) || (h > 0 && h < 32)) return '';

      const absUrl = cleanUrl(src, baseUrl, options.stripTrackingParams);
      if (!absUrl) return '';

      const alt = (img.getAttribute('alt') || img.getAttribute('title') || 'Imagen')
        .trim()
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ');

      collectedImages.add(absUrl);

      if (options.imagePolicy === 'omit') return '';
      if (options.imagePolicy === 'alt-only') return `[Imagen: ${alt}]`;
      return `![${alt}](${absUrl})`;
    },
  });

  // Link policy
  td.addRule('customLinks', {
    filter: (node) =>
      node.nodeName === 'A' && Boolean((node as HTMLAnchorElement).getAttribute('href')),
    replacement: (content, node) => {
      const text = content.trim().replace(/\s+/g, ' ');
      if (!text) return '';
      const href = ((node as HTMLAnchorElement).getAttribute('href') || '').trim();
      if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) {
        return text;
      }

      const absUrl = cleanUrl(href, baseUrl, options.stripTrackingParams);
      if (!absUrl) return text;

      if (options.linkPolicy === 'text-only') return text;
      if (options.linkPolicy === 'footnotes') {
        let idx = footnotes.indexOf(absUrl);
        if (idx === -1) {
          footnotes.push(absUrl);
          idx = footnotes.length - 1;
        }
        return `[${text}][${idx + 1}]`;
      }
      return `[${text}](${absUrl})`;
    },
  });

  return td;
}

export function htmlToMarkdown(
  html: string,
  baseUrl: string,
  options: ExtractionOptions,
  docForParsing?: Document
): ConversionResult {
  const collectedImages = new Set<string>();
  const footnotes: string[] = [];

  // Normalize tables without <thead> before running Turndown GFM
  let normalizedHtml = html;
  if (docForParsing) {
    const container = docForParsing.createElement('div');
    container.innerHTML = html;
    normalizeTablesForGfm(container);
    normalizedHtml = container.innerHTML;
  }

  const td = buildTurndown(baseUrl, options, collectedImages, footnotes);
  let bodyMarkdown = td
    .turndown(normalizedHtml)
    .replace(/^([-*+])\s+\[([ xX])\]\s+/gm, '$1 [$2] ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (options.linkPolicy === 'footnotes' && footnotes.length > 0) {
    const refs = footnotes.map((url, idx) => `[${idx + 1}]: ${url}`).join('\n');
    bodyMarkdown += `\n\n---\n\n## Referencias\n\n${refs}`;
  }

  return {
    bodyMarkdown,
    imageUrls: Array.from(collectedImages),
    footnotes,
  };
}

function yamlEscape(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

export function buildYamlFrontmatter(params: {
  title: string;
  url: string;
  siteName: string;
  author?: string;
  published?: string;
  capturedAt: string;
  modeUsed: string;
  adapterName?: string | null;
  academic?: AcademicMetadata;
  includeAcademic?: boolean;
}): string {
  const lines: string[] = [
    '---',
    `title: "${yamlEscape(params.title)}"`,
    `source: "${yamlEscape(params.url)}"`,
    `site: "${yamlEscape(params.siteName)}"`,
  ];

  if (params.author) {
    lines.push(`author: "${yamlEscape(params.author)}"`);
  }
  if (params.published) {
    lines.push(`published: "${yamlEscape(params.published)}"`);
  }
  lines.push(`captured_at: "${yamlEscape(params.capturedAt)}"`);
  lines.push(`mode: "${yamlEscape(params.modeUsed)}"`);
  if (params.adapterName) {
    lines.push(`adapter: "${yamlEscape(params.adapterName)}"`);
  }

  const acad = params.academic;
  if (acad && (params.includeAcademic || acad.doi || acad.arxivId || acad.extraFrontmatter)) {
    if (acad.authors && acad.authors.length > 0) {
      lines.push('authors:');
      for (const a of acad.authors) {
        lines.push(`  - "${yamlEscape(a)}"`);
      }
    }
    if (acad.doi) lines.push(`doi: "${yamlEscape(acad.doi)}"`);
    if (acad.arxivId) lines.push(`arxiv_id: "${yamlEscape(acad.arxivId)}"`);
    if (acad.journal) lines.push(`journal: "${yamlEscape(acad.journal)}"`);
    if (acad.keywords && acad.keywords.length > 0) {
      lines.push('keywords:');
      for (const kw of acad.keywords) {
        lines.push(`  - "${yamlEscape(kw)}"`);
      }
    }
    if (acad.extraFrontmatter) {
      for (const [k, v] of Object.entries(acad.extraFrontmatter)) {
        const safeKey = k
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '');
        if (!safeKey) continue;
        if (Array.isArray(v)) {
          lines.push(`${safeKey}:`);
          for (const item of v) {
            lines.push(`  - "${yamlEscape(item)}"`);
          }
        } else if (v.trim()) {
          lines.push(`${safeKey}: "${yamlEscape(v)}"`);
        }
      }
    }
  }

  lines.push('---', '');
  return lines.join('\n');
}

export function countWordsAndTokens(markdown: string): {
  wordCount: number;
  estimatedTokens: number;
} {
  const wordCount = markdown.trim() ? markdown.trim().split(/\s+/).filter(Boolean).length : 0;
  const estimatedTokens = Math.ceil(markdown.length / 4);
  return { wordCount, estimatedTokens };
}
