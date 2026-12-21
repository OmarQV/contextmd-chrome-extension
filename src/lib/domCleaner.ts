export const TRACKING_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'ref_url',
  'igshid',
  'si',
];

export const NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'template',
  'iframe[src*="ads"]',
  'iframe[src*="doubleclick"]',
  'iframe[src*="googlesyndication"]',
  'iframe[src*="adservice"]',
  'iframe[src*="taboola"]',
  'iframe[src*="outbrain"]',
  '[role="banner"]',
  '[role="navigation"]',
  '[role="complementary"]',
  '[role="contentinfo"]',
  '[aria-label*="cookie" i]',
  '[id*="cookie" i]',
  '[class*="cookie-banner" i]',
  '[class*="cookie-consent" i]',
  '[class*="cookie-notice" i]',
  '[id*="onetrust" i]',
  '[class*="onetrust" i]',
  '[id*="advert" i]',
  '[class*="ad-container" i]',
  '[class*="ad-wrapper" i]',
  '[class*="ad-slot" i]',
  '[class*="adsbox" i]',
  '[class*="advertisement" i]',
  '[data-ad]',
  '[data-ad-slot]',
  '[class*="sponsored" i]',
  '[class*="newsletter" i]',
  '[class*="social-share" i]',
  '[class*="share-buttons" i]',
  'nav',
  'footer',
  'aside',
  '.sidebar',
  '#sidebar',
  '#ctxmd-picker-host',
];

export function cleanUrl(raw: string, base: string, stripTracking: boolean): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, base);
    if (stripTracking) {
      for (const param of TRACKING_PARAMS) {
        parsed.searchParams.delete(param);
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function isInsideCollapsedDetails(el: Element): boolean {
  let current: Element | null = el.parentElement;
  while (current) {
    if (current.tagName === 'DETAILS' && !current.hasAttribute('open')) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

/**
 * Clones the document without mutating the live DOM permanently.
 * Marks truly hidden elements (CSS display:none / visibility:hidden / aria-hidden)
 * and captures rendered image dimensions so tracking pixels (<32px) are skipped reliably.
 */
export function cloneVisibleDocument(doc: Document, expandDetails: boolean): Document {
  const win = doc.defaultView;
  const hiddenMarked: Element[] = [];
  const sizedMarked: Element[] = [];

  if (doc.body) {
    const all = doc.body.querySelectorAll('*');
    for (const el of all) {
      if (el.id === 'ctxmd-picker-host') {
        el.setAttribute('data-ctxmd-hidden', '1');
        hiddenMarked.push(el);
        continue;
      }

      // Preserve content inside collapsed <details> when expandDetails is enabled
      if (expandDetails && isInsideCollapsedDetails(el)) {
        continue;
      }

      const tag = el.tagName;
      if (tag === 'IMG') {
        const img = el as HTMLImageElement;
        const w = img.naturalWidth || img.width || Number(img.getAttribute('width') || 0);
        const h = img.naturalHeight || img.height || Number(img.getAttribute('height') || 0);
        if (w > 0 && h > 0) {
          img.setAttribute('data-ctxmd-w', String(w));
          img.setAttribute('data-ctxmd-h', String(h));
          sizedMarked.push(img);
        }
      }

      // Never strip MathML/KaTeX annotations or tabbed code panels (so Docs adapter captures all tabs)
      if (
        el.closest('math, .katex, .katex-mathml, .MathJax, [role="tabpanel"]') ||
        tag === 'ANNOTATION' ||
        tag === 'MATH' ||
        el.getAttribute('role') === 'tabpanel'
      ) {
        continue;
      }

      let isHidden = el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden');
      if (!isHidden && win && typeof win.getComputedStyle === 'function') {
        try {
          const style = win.getComputedStyle(el);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.opacity === '0'
          ) {
            isHidden = true;
          }
        } catch {
          // Ignore computed style failures in detached nodes
        }
      }

      if (isHidden) {
        el.setAttribute('data-ctxmd-hidden', '1');
        hiddenMarked.push(el);
      }
    }
  }

  const clonedDoc = doc.cloneNode(true) as Document;

  // Immediately restore live DOM to leave zero side effects
  for (const el of hiddenMarked) {
    el.removeAttribute('data-ctxmd-hidden');
  }
  for (const el of sizedMarked) {
    el.removeAttribute('data-ctxmd-w');
    el.removeAttribute('data-ctxmd-h');
  }

  clonedDoc.querySelectorAll('[data-ctxmd-hidden="1"]').forEach((el) => el.remove());

  if (expandDetails) {
    clonedDoc.querySelectorAll('details').forEach((d) => d.setAttribute('open', ''));
    clonedDoc.querySelectorAll('[aria-expanded="false"]').forEach((el) => {
      el.setAttribute('aria-expanded', 'true');
    });
  }

  normalizeLazyImages(clonedDoc);
  return clonedDoc;
}

export function normalizeLazyImages(root: ParentNode): void {
  root.querySelectorAll('img').forEach((img) => {
    const currentSrc = img.getAttribute('src') || '';
    const isPlaceholder =
      !currentSrc ||
      currentSrc.startsWith('data:image/gif') ||
      currentSrc.startsWith('data:image/svg') ||
      currentSrc.includes('placeholder') ||
      currentSrc.includes('blank.png');

    if (isPlaceholder) {
      const lazySrc =
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        img.getAttribute('data-lazy-src') ||
        img.getAttribute('data-actualsrc');
      if (lazySrc) {
        img.setAttribute('src', lazySrc);
      } else {
        const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset');
        if (srcset) {
          const firstCandidate = srcset.split(',')[0]?.trim().split(/\s+/)[0];
          if (firstCandidate) {
            img.setAttribute('src', firstCandidate);
          }
        }
      }
    }
  });
}

export function stripNoise(root: ParentNode, extraSelectors: string[] = []): void {
  const combined = [...NOISE_SELECTORS, ...extraSelectors].join(',');
  try {
    root.querySelectorAll(combined).forEach((el) => el.remove());
  } catch {
    // Fallback element by element if a browser rejects an exotic selector
    for (const sel of [...NOISE_SELECTORS, ...extraSelectors]) {
      try {
        root.querySelectorAll(sel).forEach((el) => el.remove());
      } catch {
        // skip unsupported selector
      }
    }
  }
}

/**
 * Ensures tables lacking a <thead> still convert cleanly to GFM Markdown tables.
 */
export function normalizeTablesForGfm(root: ParentNode): void {
  const ownerDoc = root instanceof Document ? root : root.ownerDocument;
  if (!ownerDoc) return;

  root.querySelectorAll('table').forEach((table) => {
    if (table.querySelector('thead')) return;
    const firstRow = table.querySelector('tr');
    if (!firstRow) return;

    const thead = ownerDoc.createElement('thead');
    const clonedRow = firstRow.cloneNode(true) as HTMLTableRowElement;
    // Convert td to th in first row so GFM emits a valid header separator
    clonedRow.querySelectorAll('td').forEach((td) => {
      const th = ownerDoc.createElement('th');
      th.innerHTML = td.innerHTML;
      td.replaceWith(th);
    });
    thead.appendChild(clonedRow);
    firstRow.remove();
    table.insertBefore(thead, table.firstChild);
  });
}

export function extractMetaContent(doc: Document, selectors: string[]): string {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const val = el?.getAttribute('content')?.trim() || el?.textContent?.trim();
    if (val) return val;
  }
  return '';
}

export function extractAllMetaContents(doc: Document, name: string): string[] {
  const values: string[] = [];
  doc.querySelectorAll(`meta[name="${name}"], meta[property="${name}"]`).forEach((el) => {
    const content = el.getAttribute('content')?.trim();
    if (content && !values.includes(content)) {
      values.push(content);
    }
  });
  return values;
}
