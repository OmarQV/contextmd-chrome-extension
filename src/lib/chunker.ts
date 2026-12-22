import { Marked } from 'marked';
import type { ExtractionMode, MarkdownChunk } from '../types/extraction';

export interface SmartFilenameMeta {
  title: string;
  url?: string;
  siteName?: string;
  adapterId?: string | null;
  modeUsed?: ExtractionMode;
  isPdf?: boolean;
  capturedAt?: string;
}

export function slugify(text: string, maxLen = 60): string {
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (clean.length <= maxLen) return clean || 'pagina';
  // Cut cleanly at a word boundary so filenames never end mid-word
  const cut = clean.slice(0, maxLen);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash >= Math.floor(maxLen * 0.55) ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
}

function extractSiteKey(url?: string, siteName?: string): string {
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
      const parts = host.split('.').filter(Boolean);
      // Prefer main domain token (e.g. cloudai.example.com -> cloudai, docs.vite.dev -> vite-docs or docs)
      const first = parts[0] || '';
      const second = parts[1] || '';
      const candidate =
        (first === 'docs' || first === 'blog' || first === 'en') && second && second.length > 2
          ? second
          : first;
      const slug = slugify(candidate, 14);
      if (slug && slug !== 'pagina') return slug;
    } catch {
      // Fallback to siteName
    }
  }
  if (siteName) {
    const cleaned = siteName.replace(/\.(com|org|net|io|dev|ai|app|site|co)$/i, '');
    const slug = slugify(cleaned, 14);
    if (slug && slug !== 'pagina') return slug;
  }
  return 'web';
}

function inferContentType(meta: SmartFilenameMeta): string {
  const combined = `${meta.url || ''} ${meta.title || ''}`.toLowerCase();
  if (meta.isPdf) return 'pdf';
  if (meta.adapterId === 'github') {
    if (/\/issues\/\d+/.test(combined)) return 'issue';
    if (/\/pull\/\d+/.test(combined)) return 'pr';
    if (/\/blob\//.test(combined)) return 'codigo';
    return 'readme';
  }
  if (meta.adapterId === 'docs') return 'docs';
  if (meta.adapterId === 'notion') return 'nota';
  if (meta.adapterId === 'academic-pdf') return 'paper';
  if (meta.adapterId === 'forums') return 'hilo';
  if (/\b(pricing|precios?|planes?|tarifas?)\b/i.test(combined)) return 'precios';
  if (/\b(news|noticia|blog|articulo|article|post)\b/i.test(combined)) return 'articulo';
  if (meta.modeUsed === 'selection') return 'seleccion';
  return 'info';
}

/**
 * Generates a balanced, descriptive filename base:
 * `<site>_<type>_<key-topic>_<YYYY-MM-DD>`
 * Example: `arxiv_paper_structured-context-extraction_2026-12-21`
 */
export function buildSmartBaseName(meta: SmartFilenameMeta): string {
  const siteKey = extractSiteKey(meta.url, meta.siteName);
  const contentType = inferContentType(meta);

  // Strip site name and redundant suffixes ("— README", "| Notion", etc.) from title
  let cleanTitle = meta.title
    .replace(/\s*[|—–-]\s*(readme|notion|github|docs|documentaci[oó]n)$/i, '')
    .trim();

  if (siteKey && siteKey !== 'web') {
    const escapedSite = siteKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleanTitle = cleanTitle
      .replace(new RegExp(`\\s*[|—–-]\\s*${escapedSite}\\b.*$`, 'i'), '')
      .trim();
  }

  const topicSlug = slugify(cleanTitle || meta.title, 30);
  const dateStamp = (meta.capturedAt || new Date().toISOString()).slice(0, 10);

  const parts: string[] = [siteKey];
  if (
    contentType &&
    contentType !== siteKey &&
    !topicSlug.startsWith(`${contentType}-`) &&
    topicSlug !== contentType
  ) {
    parts.push(contentType);
  }
  if (topicSlug && topicSlug !== siteKey && topicSlug !== contentType) {
    parts.push(topicSlug);
  }
  parts.push(dateStamp);

  return parts.join('_');
}

export function buildSmartFilename(meta: SmartFilenameMeta, ext = 'md'): string {
  return `${buildSmartBaseName(meta)}.${ext}`;
}

/**
 * Safely splits a Markdown document into 1..N chunks by estimated token budget.
 * Guarantees:
 * - Never splits inside fenced code blocks (``` or ~~~~)
 * - Never splits inside parsed GFM tables, lists, blockquotes, YAML or display math
 * - Targets estimated token budget; oversized structural blocks stay intact
 * - Adds continuity header and descriptive numbered filenames when > 1 part
 */
export function splitMarkdownSafely(
  markdown: string,
  titleOrMeta: string | SmartFilenameMeta,
  maxTokensPerFile: number
): MarkdownChunk[] {
  const meta: SmartFilenameMeta =
    typeof titleOrMeta === 'string' ? { title: titleOrMeta } : titleOrMeta;
  const baseName =
    typeof titleOrMeta === 'string' ? slugify(titleOrMeta, 42) : buildSmartBaseName(meta);
  const title = meta.title;
  const totalTokens = Math.ceil(markdown.length / 4);

  if (maxTokensPerFile <= 0 || totalTokens <= maxTokensPerFile) {
    return [
      {
        filename: `${baseName}.md`,
        part: 1,
        totalParts: 1,
        content: markdown,
        estimatedTokens: totalTokens,
      },
    ];
  }

  // A target, not a hard limit: preserving a large structural block takes priority.
  // Reserve room for the continuity comment on later files.
  const safeTitle = title.replace(/--/g, '—').replace(/[\r\n]+/g, ' ').slice(0, 120);
  const headerReserve = 45 + safeTitle.length;
  const maxChars = maxTokensPerFile * 4;
  const rawChunks: string[] = [];
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const frontmatter = normalized.match(/^---[ \t]*\n[\s\S]*?^---[ \t]*(?:\n|$)/m);
  const yaml = frontmatter?.index === 0 ? frontmatter[0] : '';
  const parser = new Marked({ gfm: true });
  // Treat LaTeX display math as a single block even if it spans blank lines.
  parser.use({ extensions: [{
    name: 'ctxmdDisplayMath',
    level: 'block',
    start(src) { return src.search(/^ {0,3}\$\$[ \t]*$/m); },
    tokenizer(src) {
      const match = src.match(/^ {0,3}\$\$[ \t]*\n[\s\S]*?^ {0,3}\$\$[ \t]*(?:\n|$)/m);
      if (match?.index === 0) return { type: 'ctxmdDisplayMath', raw: match[0] };
      return undefined;
    },
  }] });

  // Marked handles GFM tables, nested fences, blockquotes, lists and indented code.
  const tokens = parser.lexer(normalized.slice(yaml.length));
  const blocks = [
    ...(yaml ? [{ raw: yaml, type: 'yaml' }] : []),
    ...tokens,
  ];
  // Never omit text if a future parser version normalizes anything besides line endings.
  if (blocks.map((block) => block.raw).join('') !== normalized) {
    return [{ filename: `${baseName}.md`, part: 1, totalParts: 1, content: markdown, estimatedTokens: totalTokens }];
  }
  let sourceOffset = 0;
  const units = blocks.map((block) => {
    const start = sourceOffset;
    for (let i = 0; i < block.raw.length; i++) {
      sourceOffset += markdown[sourceOffset] === '\r' && markdown[sourceOffset + 1] === '\n' ? 2 : 1;
    }
    return { text: markdown.slice(start, sourceOffset), heading: block.type === 'heading' };
  });

  let buffer = '';
  for (const unit of units) {
    const budget = Math.max(1, maxChars - (rawChunks.length ? headerReserve : 0));
    const shouldSplit = buffer.trim() && unit.text.trim() && (
      buffer.length + unit.text.length > budget ||
      (unit.heading && buffer.length >= budget * 0.8)
    );
    if (shouldSplit) {
      rawChunks.push(buffer);
      buffer = '';
    }
    buffer += unit.text;
  }
  if (buffer) rawChunks.push(buffer);

  const totalParts = rawChunks.length;
  if (totalParts === 1) {
    const only = rawChunks[0] ?? '';
    return [
      {
        filename: `${baseName}.md`,
        part: 1,
        totalParts: 1,
        content: only,
        estimatedTokens: Math.ceil(only.length / 4),
      },
    ];
  }

  return rawChunks.map((body, idx) => {
    const part = idx + 1;
    const continuityHeader = `<!-- ContextMD Parte ${part}/${totalParts} | ${safeTitle} -->\n\n`;
    const content = idx === 0 ? body : `${continuityHeader}${body}`;
    return {
      filename: `${baseName}_p${part}-de-${totalParts}.md`,
      part,
      totalParts,
      content,
      estimatedTokens: Math.ceil(content.length / 4),
    };
  });
}
