import { browser } from 'wxt/browser';
import type { BasketItem, ExtractionOptions, MarkdownChunk } from '../types/extraction';
import { buildSmartBaseName, splitMarkdownSafely, type SmartFilenameMeta } from './chunker';

async function triggerDownload(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    if (typeof browser !== 'undefined' && browser.downloads?.download) {
      const id = await browser.downloads.download({ url, filename, saveAs: false });
      if (typeof id !== 'number') throw new Error('Chrome no inició la descarga');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      try {
        a.click();
      } finally {
        a.remove();
      }
    }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

function guessImageExt(url: string, contentType: string | null): string {
  if (contentType) {
    if (contentType.includes('png')) return 'png';
    if (contentType.includes('webp')) return 'webp';
    if (contentType.includes('gif')) return 'gif';
    if (contentType.includes('avif')) return 'avif';
    if (contentType.includes('svg')) return 'svg';
    if (contentType.includes('jpeg') || contentType.includes('jpg')) return 'jpg';
  }
  const cleanPath = (url.split('?')[0] ?? '').split('#')[0] ?? '';
  const ext = cleanPath.split('.').pop()?.toLowerCase();
  if (ext && ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg'].includes(ext)) {
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'png';
}

export function formatForAiClipboard(
  markdown: string,
  sourceUrl: string,
  wrapXml: boolean
): string {
  if (!wrapXml) return markdown;
  const safeUrl = sourceUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<context_document source="${safeUrl}">\n${markdown.trim()}\n</context_document>\n`;
}

export async function exportMarkdownDocument(params: {
  markdown: string;
  meta: SmartFilenameMeta;
  imageUrls: string[];
  options: ExtractionOptions;
  asIndividualFiles?: boolean;
}): Promise<{ exportedFiles: number; zipUsed: boolean; downloadedImages: number; failedImages: number }> {
  const baseName = buildSmartBaseName(params.meta);
  const chunks: MarkdownChunk[] = splitMarkdownSafely(
    params.markdown,
    params.meta,
    params.options.chunkLimitTokens
  );

  // Offline ZIP mode: download images into /assets and rewrite URLs to relative paths
  if (params.options.imagePolicy === 'zip-offline') {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const assetsFolder = zip.folder('assets');
    let downloadedImages = 0;
    let failedImages = 0;
    const urlToLocal = new Map<string, string>();

    const uniqueImageUrls = [...new Set(params.imageUrls.filter(Boolean))];
    for (let i = 0; i < uniqueImageUrls.length; i++) {
      const imgUrl = uniqueImageUrls[i];
      if (!imgUrl) continue;
      try {
        const res = await fetch(imgUrl, { credentials: 'omit', signal: AbortSignal.timeout(15000) });
        if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) {
          failedImages++;
          continue;
        }
        const blob = await res.blob();
        const ext = guessImageExt(imgUrl, res.headers.get('content-type'));
        const localName = `img-${String(i + 1).padStart(2, '0')}.${ext}`;
        assetsFolder?.file(localName, blob);
        urlToLocal.set(imgUrl, `./assets/${localName}`);
        downloadedImages++;
      } catch {
        // Keep remote URL if CORS blocks binary image fetch.
        failedImages++;
      }
    }

    for (const chunk of chunks) {
      let rewritten = chunk.content;
      for (const [remoteUrl, localPath] of urlToLocal.entries()) {
        rewritten = rewritten.split(remoteUrl).join(localPath);
      }
      zip.file(chunk.filename, rewritten);
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    await triggerDownload(zipBlob, `${baseName}_offline.zip`);
    return { exportedFiles: chunks.length, zipUsed: true, downloadedImages, failedImages };
  }

  // Single .md file
  const firstChunk = chunks[0];
  if (chunks.length === 1 && firstChunk) {
    const blob = new Blob([firstChunk.content], { type: 'text/markdown;charset=utf-8' });
    await triggerDownload(blob, firstChunk.filename);
    return { exportedFiles: 1, zipUsed: false, downloadedImages: 0, failedImages: 0 };
  }

  // Multiple chunks -> individual numbered files or bundled .zip
  if (params.asIndividualFiles) {
    for (const chunk of chunks) {
      const blob = new Blob([chunk.content], { type: 'text/markdown;charset=utf-8' });
      await triggerDownload(blob, chunk.filename);
    }
    return { exportedFiles: chunks.length, zipUsed: false, downloadedImages: 0, failedImages: 0 };
  }

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const chunk of chunks) {
    zip.file(chunk.filename, chunk.content);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  await triggerDownload(zipBlob, `${baseName}_${chunks.length}-partes.zip`);
  return { exportedFiles: chunks.length, zipUsed: true, downloadedImages: 0, failedImages: 0 };
}

export function buildContextPackMarkdown(items: BasketItem[]): string {
  const now = new Date().toISOString();
  const totalWords = items.reduce((sum, item) => sum + item.wordCount, 0);
  const totalTokens = items.reduce((sum, item) => sum + item.estimatedTokens, 0);

  const frontmatter = [
    '---',
    'title: "ContextMD — Paquete de Contexto Multi-Página"',
    `captured_at: "${now}"`,
    `sources_count: ${items.length}`,
    `total_words: ${totalWords}`,
    `estimated_tokens: ${totalTokens}`,
    '---',
    '',
  ].join('\n');

  const tocLines = items.map(
    (item, idx) =>
      `${idx + 1}. [${item.title}](#fuente-${idx + 1}) — \`${item.siteName}\` (~${item.estimatedTokens.toLocaleString()} tokens)`
  );

  const bodyBlocks = items.map((item, idx) => {
    const cleanBody = item.markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
    return [
      `<a id="fuente-${idx + 1}"></a>`,
      `<!-- Fuente ${idx + 1}/${items.length}: ${item.url} -->`,
      `> **Fuente ${idx + 1}:** ${item.url} · *Capturado: ${item.capturedAt}*`,
      '',
      cleanBody,
    ].join('\n');
  });

  return [
    frontmatter,
    '# Paquete de Contexto (ContextMD)',
    '',
    '## Tabla de Contenidos',
    '',
    ...tocLines,
    '',
    '---',
    '',
    bodyBlocks.join('\n\n---\n\n'),
    '',
  ].join('\n');
}

export async function exportContextBasket(items: BasketItem[]): Promise<void> {
  if (items.length === 0) return;
  const packMd = buildContextPackMarkdown(items);
  const blob = new Blob([packMd], { type: 'text/markdown;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  await triggerDownload(blob, `contextmd_sesion_${items.length}-fuentes_${dateStamp}.md`);
}
