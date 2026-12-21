import type { AcademicMetadata } from '../../types/extraction';
import type { SiteAdapter } from './types';
import { extractAllMetaContents, extractMetaContent, stripNoise } from '../domCleaner';

export function isPdfDocument(url: URL, doc: Document): boolean {
  if (doc.contentType === 'application/pdf') return true;
  if (/\.pdf($|\?|#)/i.test(url.pathname)) return true;
  if (url.hostname === 'arxiv.org' && /^\/pdf\//.test(url.pathname)) return true;
  if (doc.querySelector('embed[type="application/pdf"]') && (doc.body?.innerText?.trim().length || 0) < 50) {
    return true;
  }
  return false;
}

export function extractAcademicMetadata(doc: Document, url: URL): AcademicMetadata {
  const authors = extractAllMetaContents(doc, 'citation_author');
  const doi = extractMetaContent(doc, [
    'meta[name="citation_doi"]',
    'meta[name="dc.identifier"]',
    'meta[property="citation_doi"]',
  ]);
  let arxivId = extractMetaContent(doc, ['meta[name="citation_arxiv_id"]']);
  if (!arxivId && url.hostname.includes('arxiv.org')) {
    const match = url.pathname.match(/\/(?:abs|html|pdf)\/([^/?#]+)/);
    if (match?.[1]) arxivId = match[1].replace(/\.pdf$/i, '');
  }
  const journal = extractMetaContent(doc, [
    'meta[name="citation_journal_title"]',
    'meta[name="citation_conference_title"]',
  ]);
  const keywordsRaw = extractMetaContent(doc, [
    'meta[name="citation_keywords"]',
    'meta[name="keywords"]',
  ]);
  const keywords = keywordsRaw
    ? keywordsRaw
        .split(/[;,]/)
        .map((k) => k.trim())
        .filter(Boolean)
    : undefined;

  return {
    authors: authors.length > 0 ? authors : undefined,
    doi: doi || undefined,
    arxivId: arxivId || undefined,
    journal: journal || undefined,
    keywords,
  };
}

export const academicPdfAdapter: SiteAdapter = {
  id: 'academic-pdf',
  name: 'Académico / PDF',
  matches: (url, doc) => {
    if (isPdfDocument(url, doc)) return true;
    if (url.hostname.includes('arxiv.org')) return true;
    if (url.hostname.includes('scholar.google.')) return true;
    if (doc.querySelector('meta[name="citation_title"]')) return true;
    return false;
  },
  extract: (doc, url) => {
    // 1. PDF tab -> delegate to local pdfjs-dist extractor in Side Panel
    if (isPdfDocument(url, doc)) {
      const fileName = decodeURIComponent(url.pathname.split('/').pop() || 'documento.pdf');
      return {
        title: doc.title || fileName,
        siteName: url.hostname || 'PDF Local',
        isPdf: true,
        markdown: '',
      };
    }

    const academic = extractAcademicMetadata(doc, url);
    const published = extractMetaContent(doc, [
      'meta[name="citation_date"]',
      'meta[name="citation_publication_date"]',
      'meta[name="citation_online_date"]',
    ]);
    const metaTitle = extractMetaContent(doc, ['meta[name="citation_title"]']);

    // 2. arXiv abstract page (/abs/...)
    if (url.hostname.includes('arxiv.org') && /^\/abs\//.test(url.pathname)) {
      const titleRaw =
        doc.querySelector('h1.title')?.textContent?.replace(/^Title:\s*/i, '').trim() ||
        metaTitle ||
        doc.title;
      const authorsText =
        doc.querySelector('.authors')?.textContent?.replace(/^Authors:\s*/i, '').trim() ||
        academic.authors?.join(', ') ||
        '';
      const abstractText =
        doc.querySelector('blockquote.abstract')?.textContent?.replace(/^Abstract:\s*/i, '').trim() ||
        '';
      const subjects = doc.querySelector('td.tablecell.subjects')?.textContent?.trim() || '';
      const comments = doc.querySelector('td.tablecell.comments')?.textContent?.trim() || '';
      const dateline = doc.querySelector('.dateline')?.textContent?.trim() || '';
      const pdfLink = doc.querySelector<HTMLAnchorElement>('a.download-pdf, a[href*="/pdf/"]')?.href;
      const htmlLink = doc.querySelector<HTMLAnchorElement>('a[href*="/html/"]')?.href;

      const parts: string[] = [];
      if (authorsText) parts.push(`**Autores:** ${authorsText}`);
      if (academic.arxivId) parts.push(`**arXiv ID:** \`${academic.arxivId}\``);
      if (dateline) parts.push(`**Fecha:** ${dateline}`);
      if (subjects) parts.push(`**Áreas:** ${subjects}`);
      if (comments) parts.push(`**Comentarios:** ${comments}`);

      const linkRow: string[] = [];
      if (pdfLink) linkRow.push(`[Descargar PDF](${pdfLink})`);
      if (htmlLink) linkRow.push(`[Versión HTML completa](${htmlLink})`);
      if (linkRow.length > 0) parts.push(`**Enlaces:** ${linkRow.join(' · ')}`);

      if (abstractText) {
        parts.push(`## Abstract\n\n${abstractText}`);
      }

      return {
        title: titleRaw,
        author: authorsText,
        published,
        siteName: 'arXiv',
        markdown: parts.join('\n\n'),
        academic,
        imageUrls: [],
      };
    }

    // 3. arXiv HTML paper (/html/...) with LaTeXML equations
    if (url.hostname.includes('arxiv.org') && /^\/html\//.test(url.pathname)) {
      const article = doc.querySelector('article.ltx_document, .ltx_page_main, main') || doc.body;
      const clone = article.cloneNode(true) as HTMLElement;
      stripNoise(clone, ['.ltx_page_header', '.ltx_page_footer', '.ltx_page_navbar', '.ar5iv-footer']);
      const title =
        clone.querySelector('h1.ltx_title_document')?.textContent?.trim() || metaTitle || doc.title;
      clone.querySelector('h1.ltx_title_document')?.remove();

      return {
        title,
        author: academic.authors?.join(', ') || '',
        published,
        siteName: 'arXiv HTML',
        html: clone.innerHTML,
        academic,
      };
    }

    // 4. Google Scholar search results
    if (url.hostname.includes('scholar.google.')) {
      const results = Array.from(doc.querySelectorAll('.gs_r.gs_or.gs_scl'));
      if (results.length > 0) {
        const mdBlocks = results.map((res, idx) => {
          const titleEl = res.querySelector<HTMLAnchorElement>('.gs_rt a, .gs_rt');
          const title = titleEl?.textContent?.trim() || `Resultado ${idx + 1}`;
          const link = titleEl?.href || '';
          const meta = res.querySelector('.gs_a')?.textContent?.trim() || '';
          const snippet = res.querySelector('.gs_rs')?.textContent?.trim() || '';
          const pdfUrl = res.querySelector<HTMLAnchorElement>('.gs_or_ggsm a')?.href || '';
          const heading = link ? `### ${idx + 1}. [${title}](${link})` : `### ${idx + 1}. ${title}`;
          const lines = [heading];
          if (meta) lines.push(`*${meta}*`);
          if (snippet) lines.push(snippet);
          if (pdfUrl) lines.push(`PDF: ${pdfUrl}`);
          return lines.join('\n\n');
        });
        return {
          title: doc.title || 'Google Scholar',
          siteName: 'Google Scholar',
          markdown: mdBlocks.join('\n\n---\n\n'),
          imageUrls: [],
        };
      }
    }

    // 5. Generic academic paper with citation_* metadata (Nature, IEEE, ACM, PubMed, etc.)
    const mainPaper =
      doc.querySelector('article, main, [role="main"], .article-body, #main-content') || doc.body;
    const clone = mainPaper.cloneNode(true) as HTMLElement;
    stripNoise(clone, ['.c-article-metrics-bar', '.article-tools', '.citation-tools']);
    return {
      title: metaTitle || doc.title,
      author: academic.authors?.join(', ') || '',
      published,
      siteName:
        academic.journal ||
        doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content')?.trim() ||
        url.hostname,
      html: clone.innerHTML,
      academic,
    };
  },
};
