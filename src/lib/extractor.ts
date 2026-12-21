import Defuddle from 'defuddle/full';
import type { AcademicMetadata, ExtractedDocument, ExtractionOptions } from '../types/extraction';
import { findAndRunAdapter } from './adapters';
import { extractAcademicMetadata } from './adapters/academicPdf';
import {
  cloneVisibleDocument,
  extractMetaContent,
  normalizeLazyImages,
  stripNoise,
} from './domCleaner';
import {
  buildYamlFrontmatter,
  countWordsAndTokens,
  htmlToMarkdown,
} from './markdownConverter';

function finalizeDocument(params: {
  title: string;
  url: string;
  author: string;
  published: string;
  siteName: string;
  bodyMarkdown: string;
  imageUrls: string[];
  options: ExtractionOptions;
  modeUsed: ExtractionOptions['mode'];
  fallbackTriggered?: boolean;
  adapterId?: string | null;
  adapterName?: string | null;
  isPdf?: boolean;
  selectedBlockCount?: number;
  academic?: AcademicMetadata;
}): ExtractedDocument {
  const capturedAt = new Date().toISOString();
  const frontmatter = params.options.includeFrontmatter
    ? buildYamlFrontmatter({
        title: params.title,
        url: params.url,
        siteName: params.siteName,
        author: params.author,
        published: params.published,
        capturedAt,
        modeUsed: params.modeUsed,
        adapterName: params.adapterName,
        academic: params.academic,
        includeAcademic: params.options.academicFrontmatter,
      })
    : '';

  const trimmedBody = params.bodyMarkdown.trim();
  const bodyAlreadyStartsWithTitle = trimmedBody.startsWith(`# ${params.title}`);
  const markdown = bodyAlreadyStartsWithTitle
    ? `${frontmatter}${trimmedBody}\n`
    : `${frontmatter}# ${params.title}\n\n${trimmedBody}\n`;

  const { wordCount, estimatedTokens } = countWordsAndTokens(markdown);

  return {
    title: params.title,
    url: params.url,
    author: params.author,
    published: params.published,
    siteName: params.siteName,
    capturedAt,
    markdown,
    wordCount,
    estimatedTokens,
    imageUrls: params.imageUrls,
    modeUsed: params.modeUsed,
    fallbackTriggered: params.fallbackTriggered,
    adapterId: params.adapterId ?? null,
    adapterName: params.adapterName ?? null,
    isPdf: params.isPdf ?? false,
    pdfError: null,
    selectedBlockCount: params.selectedBlockCount,
    academic: params.academic,
  };
}

/**
 * Extracts selected DOM elements (Visual Picker mode) into clean Markdown.
 */
export function extractSelectedElements(
  elements: Element[],
  doc: Document,
  pageUrl: string,
  options: ExtractionOptions
): ExtractedDocument {
  const urlObj = new URL(pageUrl);
  const title = doc.title || urlObj.hostname;
  const siteName =
    extractMetaContent(doc, ['meta[property="og:site_name"]']) || urlObj.hostname;

  const wrapper = doc.createElement('div');
  for (const el of elements) {
    const clone = el.cloneNode(true) as HTMLElement;
    stripNoise(clone);
    normalizeLazyImages(clone);
    wrapper.appendChild(clone);
  }

  const conv = htmlToMarkdown(wrapper.innerHTML, pageUrl, options, doc);
  return finalizeDocument({
    title,
    url: pageUrl,
    author: extractMetaContent(doc, ['meta[name="author"]', 'meta[property="article:author"]']),
    published: extractMetaContent(doc, ['meta[property="article:published_time"]', 'time[datetime]']),
    siteName,
    bodyMarkdown: conv.bodyMarkdown,
    imageUrls: conv.imageUrls,
    options,
    modeUsed: 'selection',
    selectedBlockCount: elements.length,
  });
}

/**
 * Main hybrid extraction engine:
 * 1) Checks specialized Site Adapters (if enabled and not manually disabled).
 * 2) In 'smart' mode: runs Defuddle (useAsync: false) over a visibility-pruned clone,
 *    with automatic fallback to 'full-clean' when content < 120 chars.
 * 3) In 'full-clean' mode: strips noise/ads/chrome while preserving pricing grids,
 *    comparison tables, and all visible structured content.
 */
export function extractDocument(
  doc: Document,
  pageUrl: string,
  options: ExtractionOptions
): ExtractedDocument {
  const urlObj = new URL(pageUrl);
  const clonedDoc = cloneVisibleDocument(doc, options.expandDetails);

  let title = doc.title?.trim() || urlObj.hostname;
  let author = extractMetaContent(clonedDoc, [
    'meta[name="author"]',
    'meta[property="article:author"]',
    'meta[name="citation_author"]',
  ]);
  let published = extractMetaContent(clonedDoc, [
    'meta[property="article:published_time"]',
    'meta[name="citation_date"]',
    'meta[name="citation_publication_date"]',
    'meta[name="pubdate"]',
  ]);
  let siteName =
    extractMetaContent(clonedDoc, ['meta[property="og:site_name"]']) || urlObj.hostname;
  let academic: AcademicMetadata | undefined = options.academicFrontmatter
    ? extractAcademicMetadata(clonedDoc, urlObj)
    : undefined;

  // Step 1: Specialized Site Adapters (skip if user is in explicit selection mode)
  if (options.mode !== 'selection') {
    const adapterMatch = findAndRunAdapter(clonedDoc, urlObj, options);
    if (adapterMatch) {
      const { adapter, output } = adapterMatch;

      if (output.isPdf) {
        return finalizeDocument({
          title: output.title || title,
          url: pageUrl,
          author: output.author || author,
          published: output.published || published,
          siteName: output.siteName || siteName,
          bodyMarkdown: '',
          imageUrls: [],
          options,
          modeUsed: options.mode,
          adapterId: adapter.id,
          adapterName: adapter.name,
          isPdf: true,
          academic: output.academic || academic,
        });
      }

      if (output.markdown !== undefined) {
        return finalizeDocument({
          title: output.title || title,
          url: pageUrl,
          author: output.author || author,
          published: output.published || published,
          siteName: output.siteName || siteName,
          bodyMarkdown: output.markdown,
          imageUrls: output.imageUrls || [],
          options,
          modeUsed: options.mode,
          adapterId: adapter.id,
          adapterName: adapter.name,
          academic: output.academic || academic,
        });
      }

      if (output.html) {
        const conv = htmlToMarkdown(output.html, pageUrl, options, clonedDoc);
        return finalizeDocument({
          title: output.title || title,
          url: pageUrl,
          author: output.author || author,
          published: output.published || published,
          siteName: output.siteName || siteName,
          bodyMarkdown: conv.bodyMarkdown,
          imageUrls: conv.imageUrls,
          options,
          modeUsed: options.mode,
          adapterId: adapter.id,
          adapterName: adapter.name,
          academic: output.academic || academic,
        });
      }
    }
  }

  // Step 2: Generic Hybrid Engine (Smart via Defuddle vs Full-Clean)
  let htmlContent = '';
  let modeUsed: ExtractionOptions['mode'] = options.mode;
  let fallbackTriggered = false;

  if (options.mode === 'smart') {
    try {
      const defuddleDoc = clonedDoc.cloneNode(true) as Document;
      const defuddle = new Defuddle(defuddleDoc, {
        url: pageUrl,
        useAsync: false,
        markdown: false,
        removeExactSelectors: true,
        removePartialSelectors: true,
        removeSmallImages: true,
        standardize: true,
        contentSelector: options.customSelector,
      });
      const res = defuddle.parse();
      htmlContent = res.content || '';
      if (res.title) title = res.title;
      if (res.author) author = res.author;
      if (res.published) published = res.published;
      if (res.site) siteName = res.site;
    } catch (err) {
      console.warn('[ContextMD] Defuddle failed, falling back to full-clean:', err);
      htmlContent = '';
    }
  }

  // Check plain text length (not HTML tags) for fallback trigger
  const tempCheck = clonedDoc.createElement('div');
  tempCheck.innerHTML = htmlContent;
  const plainLen = (tempCheck.textContent || '').trim().length;

  if (options.mode !== 'smart' || plainLen < 120) {
    if (options.mode === 'smart' && plainLen < 120) {
      fallbackTriggered = true;
      modeUsed = 'full-clean';
    }

    const root = options.customSelector
      ? clonedDoc.querySelector(options.customSelector)
      : clonedDoc.querySelector('main, [role="main"]') || clonedDoc.body;

    if (root) {
      const cleanRoot = root.cloneNode(true) as HTMLElement;
      stripNoise(cleanRoot);
      htmlContent = cleanRoot.innerHTML;
    }
  }

  const conv = htmlToMarkdown(htmlContent, pageUrl, options, clonedDoc);
  return finalizeDocument({
    title,
    url: pageUrl,
    author,
    published,
    siteName,
    bodyMarkdown: conv.bodyMarkdown,
    imageUrls: conv.imageUrls,
    options,
    modeUsed,
    fallbackTriggered,
    adapterId: null,
    adapterName: null,
    academic,
  });
}

export function extractCurrentPage(options: ExtractionOptions): ExtractedDocument {
  return extractDocument(document, window.location.href, options);
}
