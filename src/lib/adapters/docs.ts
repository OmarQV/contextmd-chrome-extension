import type { SiteAdapter } from './types';
import { stripNoise } from '../domCleaner';

const DOCS_ROOT_SELECTORS = [
  '.theme-doc-markdown',
  'article .markdown',
  '.vp-doc',
  '.nextra-content',
  'main.nextra-body-typesetting-default',
  '[class*="mintlify"] article',
  '#content-area',
  '.sl-markdown-content',
  '.markdown-section',
  '.rst-content',
  'main article',
];

const DOCS_NOISE = [
  'button[aria-label*="Copy" i]',
  'button[title*="Copy" i]',
  '[class*="copyButton" i]',
  '[class*="copy-button" i]',
  '.theme-doc-breadcrumbs',
  '.breadcrumbs',
  '.pagination-nav',
  '.theme-doc-footer',
  '.theme-doc-toc-desktop',
  '.theme-doc-toc-mobile',
  '.table-of-contents',
  '.toc',
  '.VPDocAside',
  '.VPDocFooter',
  '.edit-link',
  'a[class*="hash-link"]',
  'a.header-anchor',
];

const ADMONITION_LABELS: Record<string, string> = {
  note: 'Nota',
  info: 'Info',
  tip: 'Tip',
  hint: 'Tip',
  warning: 'Advertencia',
  caution: 'Precaución',
  danger: 'Peligro',
  important: 'Importante',
};

function detectDocsFramework(doc: Document): boolean {
  const generator = doc.querySelector('meta[name="generator"]')?.getAttribute('content')?.toLowerCase() || '';
  if (/docusaurus|vitepress|mkdocs|sphinx|gitbook|starlight|mintlify|nextra|vuepress/.test(generator)) {
    return true;
  }
  return Boolean(
    doc.querySelector(
      '.theme-doc-markdown, .vp-doc, .nextra-content, [class*="mintlify"], .sl-markdown-content, [data-gitbook]'
    )
  );
}

function expandTabbedCodeBlocks(root: HTMLElement, doc: Document): void {
  // Handle ARIA tablists (Docusaurus, Mintlify, Nextra, Radix, etc.)
  root.querySelectorAll('[role="tablist"]').forEach((tablist) => {
    const container = tablist.parentElement;
    if (!container) return;

    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const panels = Array.from(container.querySelectorAll(':scope > [role="tabpanel"], :scope > div > [role="tabpanel"]'));

    if (tabs.length === 0 || panels.length === 0) return;

    const wrapper = doc.createElement('div');
    tabs.forEach((tab, idx) => {
      const panel = panels[idx];
      if (!panel) return;
      const label = tab.textContent?.trim() || `Opción ${idx + 1}`;
      const heading = doc.createElement('h4');
      heading.textContent = label;
      const content = panel.cloneNode(true) as HTMLElement;
      content.removeAttribute('hidden');
      content.style.display = '';
      wrapper.appendChild(heading);
      wrapper.appendChild(content);
    });

    tablist.remove();
    panels.forEach((p) => p.remove());
    container.appendChild(wrapper);
  });

  // Handle VitePress .vp-code-group
  root.querySelectorAll('.vp-code-group').forEach((group) => {
    const labels = Array.from(group.querySelectorAll('.tabs label'));
    const blocks = Array.from(group.querySelectorAll('.blocks > div'));
    if (labels.length === 0 || blocks.length === 0) return;

    const wrapper = doc.createElement('div');
    labels.forEach((lbl, idx) => {
      const block = blocks[idx];
      if (!block) return;
      const h4 = doc.createElement('h4');
      h4.textContent = lbl.textContent?.trim() || `Tab ${idx + 1}`;
      const cloneBlock = block.cloneNode(true) as HTMLElement;
      cloneBlock.style.display = '';
      wrapper.appendChild(h4);
      wrapper.appendChild(cloneBlock);
    });
    group.replaceWith(wrapper);
  });
}

function normalizeAdmonitions(root: HTMLElement, doc: Document): void {
  const selectors = [
    '.admonition',
    '.theme-admonition',
    '.custom-block',
    '[data-callout]',
    '.callout',
    '.starlight-aside',
  ].join(',');

  root.querySelectorAll(selectors).forEach((box) => {
    const classes = (box.className || '').toLowerCase();
    const calloutAttr = (box.getAttribute('data-callout') || '').toLowerCase();
    const matchedKey = Object.keys(ADMONITION_LABELS).find(
      (k) => calloutAttr === k || classes.includes(k)
    );

    const titleEl = box.querySelector(
      '.admonition-heading, .admonitionTitle, .custom-block-title, .starlight-aside__title, [class*="admonitionHeading"]'
    );
    const label =
      titleEl?.textContent?.trim() ||
      (matchedKey ? ADMONITION_LABELS[matchedKey] : 'Nota');
    titleEl?.remove();

    const blockquote = doc.createElement('blockquote');
    const p = doc.createElement('p');
    const strong = doc.createElement('strong');
    strong.textContent = `${label}: `;
    p.appendChild(strong);

    const bodyText = box.innerHTML.trim();
    const bodySpan = doc.createElement('span');
    bodySpan.innerHTML = bodyText;
    p.appendChild(bodySpan);
    blockquote.appendChild(p);
    box.replaceWith(blockquote);
  });
}

export const docsAdapter: SiteAdapter = {
  id: 'docs',
  name: 'Docs Técnicas',
  matches: (_url, doc) => detectDocsFramework(doc),
  extract: (doc, url) => {
    let target: Element | null = null;
    for (const sel of DOCS_ROOT_SELECTORS) {
      const found = doc.querySelector(sel);
      if (found && (found.textContent?.trim().length || 0) > 80) {
        target = found;
        break;
      }
    }
    if (!target) return null;

    const clone = target.cloneNode(true) as HTMLElement;
    stripNoise(clone, DOCS_NOISE);
    expandTabbedCodeBlocks(clone, doc);
    normalizeAdmonitions(clone, doc);

    const h1 = clone.querySelector('h1')?.textContent?.trim();
    const title = h1 || doc.title || url.hostname;
    // Avoid duplicating top H1 since extractor prepends `# ${title}`
    if (h1) {
      clone.querySelector('h1')?.remove();
    }

    return {
      title,
      siteName:
        doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content')?.trim() ||
        url.hostname,
      html: clone.innerHTML,
    };
  },
};
