import * as pdfjsLib from 'pdfjs-dist';
import { browser } from 'wxt/browser';
import type { ExtractedDocument, ExtractionOptions } from '../types/extraction';
import { buildYamlFrontmatter, countWordsAndTokens } from './markdownConverter';

let workerConfigured = false;

function ensureLocalPdfWorker(): void {
  if (workerConfigured) return;
  if (typeof browser !== 'undefined' && browser.runtime?.getURL) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = browser.runtime.getURL('/pdf.worker.min.mjs');
  } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  workerConfigured = true;
}

interface TextItemLike {
  str: string;
  transform: number[];
  hasEOL?: boolean;
}

function reconstructPageMarkdown(items: TextItemLike[]): string {
  if (items.length === 0) return '';

  // Compute median font size to infer headings cleanly
  const fontSizes: number[] = [];
  for (const item of items) {
    if (item.str.trim()) {
      const size = Math.abs(item.transform?.[0] || item.transform?.[3] || 12);
      if (size > 0) fontSizes.push(size);
    }
  }
  fontSizes.sort((a, b) => a - b);
  const bodyFontSize: number =
    fontSizes.length > 0 ? (fontSizes[Math.floor(fontSizes.length / 2)] ?? 12) : 12;

  // Group text items into visual lines by Y coordinate
  interface Line {
    y: number;
    maxFont: number;
    text: string;
    ended: boolean;
  }

  const lines: Line[] = [];
  for (const item of items) {
    const text = item.str;
    if (!text) continue;
    const y = Math.round(item.transform?.[5] ?? 0);
    const fontSize = Math.abs(item.transform?.[0] || item.transform?.[3] || bodyFontSize);

    const lastLine = lines[lines.length - 1];
    if (lastLine && !lastLine.ended && Math.abs(lastLine.y - y) <= 3) {
      const needsSpace =
        lastLine.text.length > 0 &&
        !lastLine.text.endsWith(' ') &&
        !lastLine.text.endsWith('-') &&
        !text.startsWith(' ');
      lastLine.text += (needsSpace ? ' ' : '') + text;
      lastLine.maxFont = Math.max(lastLine.maxFont, fontSize);
      lastLine.ended = Boolean(item.hasEOL);
    } else {
      lines.push({ y, maxFont: fontSize, text: text.trimStart(), ended: Boolean(item.hasEOL) });
    }
  }

  const paragraphs: string[] = [];
  let buffer: string[] = [];
  let prevY: number | null = null;

  const flushBuffer = () => {
    if (buffer.length === 0) return;
    // Preserve visible hyphens; do not silently change compound words or minus signs.
    const joined = buffer
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (joined) paragraphs.push(joined);
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.text.trim();
    if (!trimmed) continue;

    const isHeading =
      trimmed.length < 140 &&
      line.maxFont >= bodyFontSize * 1.28 &&
      !/^\d+$/.test(trimmed);

    const yGap = prevY !== null ? Math.abs(prevY - line.y) : 0;
    const isParagraphBreak = prevY !== null && yGap > bodyFontSize * 1.75;

    if (isHeading) {
      flushBuffer();
      const level = line.maxFont >= bodyFontSize * 1.55 ? '###' : '####';
      paragraphs.push(`${level} ${trimmed}`);
    } else {
      if (isParagraphBreak) flushBuffer();
      buffer.push(trimmed);
    }

    prevY = line.y;
  }
  flushBuffer();

  return paragraphs.join('\n\n');
}

export async function extractPdfFromBuffer(
  data: ArrayBuffer,
  sourceUrl: string,
  fallbackTitle: string,
  options: ExtractionOptions
): Promise<ExtractedDocument> {
  ensureLocalPdfWorker();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(data),
    useWorkerFetch: false,
  });

  try {
    const pdf = await loadingTask.promise;
    let metaTitle = '';
    let metaAuthor = '';
    try {
      const meta = await pdf.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (typeof info?.Title === 'string' && info.Title.trim()) metaTitle = info.Title.trim();
      if (typeof info?.Author === 'string' && info.Author.trim()) metaAuthor = info.Author.trim();
    } catch {
      // Metadata optional
    }

    const pageSections: string[] = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const items: TextItemLike[] = [];
      for (const rawItem of content.items) {
        if ('str' in rawItem && typeof rawItem.str === 'string' && Array.isArray(rawItem.transform)) {
          items.push({ str: rawItem.str, transform: rawItem.transform, hasEOL: rawItem.hasEOL });
        }
      }
      const pageMd = reconstructPageMarkdown(items);
      pageSections.push(`## Página ${pageNum}\n\n${pageMd || '[Página sin texto extraíble; puede requerir OCR.]'}`);
      page.cleanup();
    }

    const title = metaTitle || fallbackTitle || 'Documento PDF';
    let siteName = 'PDF Local';
    try {
      const parsed = new URL(sourceUrl);
      if (parsed.hostname) siteName = parsed.hostname;
    } catch {
      // Keep default
    }

    const capturedAt = new Date().toISOString();
    const frontmatter = options.includeFrontmatter
      ? buildYamlFrontmatter({
          title,
          url: sourceUrl,
          siteName,
          author: metaAuthor,
          capturedAt,
          modeUsed: options.mode,
          adapterName: 'PDF (pdfjs-dist local)',
          academic: {
            extraFrontmatter: {
              pages: String(pdf.numPages),
            },
          },
          includeAcademic: true,
        })
      : '';

    const body = pageSections.join('\n\n---\n\n');
    const markdown = `${frontmatter}# ${title}\n\n${body}\n`;
    const { wordCount, estimatedTokens } = countWordsAndTokens(markdown);

    return {
      title,
      url: sourceUrl,
      author: metaAuthor,
      published: '',
      siteName,
      capturedAt,
      markdown,
      wordCount,
      estimatedTokens,
      imageUrls: [],
      modeUsed: options.mode,
      adapterId: 'academic-pdf',
      adapterName: 'Académico / PDF',
      isPdf: true,
      pdfError: null,
    };
  } finally {
    await loadingTask.destroy();
  }
}

function getPdfSiteName(url: string): string {
  try { return new URL(url).hostname || 'PDF'; } catch { return 'PDF'; }
}

export async function extractPdfFromUrl(
  url: string,
  fallbackTitle: string,
  options: ExtractionOptions
): Promise<ExtractedDocument> {
  let error: ExtractedDocument['pdfError'] = 'cors-or-file-access';
  try {
    const response = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(30000) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    error = 'parse-error';
    return await extractPdfFromBuffer(buffer, url, fallbackTitle, options);
  } catch {
    const capturedAt = new Date().toISOString();
    return {
      title: fallbackTitle || 'Documento PDF',
      url,
      author: '',
      published: '',
      siteName: url.startsWith('file://') ? 'Archivo Local' : getPdfSiteName(url),
      capturedAt,
      markdown: '',
      wordCount: 0,
      estimatedTokens: 0,
      imageUrls: [],
      modeUsed: options.mode,
      adapterId: 'academic-pdf',
      adapterName: 'Académico / PDF',
      isPdf: true,
      pdfError: error,
    };
  }
}
