import type { SiteAdapter } from './types';
import { stripNoise } from '../domCleaner';

export const notionAdapter: SiteAdapter = {
  id: 'notion',
  name: 'Notion',
  matches: (url, doc) =>
    url.hostname.endsWith('notion.so') ||
    url.hostname.endsWith('notion.site') ||
    Boolean(doc.querySelector('.notion-page-content')),
  extract: (doc, url) => {
    const content = doc.querySelector('.notion-page-content') || doc.querySelector('main');
    if (!content) return null;

    // Extract Notion page properties into YAML frontmatter
    const extraFrontmatter: Record<string, string | string[]> = {};
    const propRows = doc.querySelectorAll(
      '[role="table"] [role="row"], .notion-page-details-controls [role="row"], .notion-property-row'
    );
    propRows.forEach((row) => {
      const cells = row.querySelectorAll('[role="cell"], [role="rowheader"], :scope > div');
      if (cells.length >= 2) {
        const key = cells[0]?.textContent?.trim();
        const val = cells[1]?.textContent?.trim();
        if (key && val && key.length < 40 && val.length < 200) {
          extraFrontmatter[key] = val;
        }
      }
    });

    const clone = content.cloneNode(true) as HTMLElement;
    stripNoise(clone, [
      '.notion-topbar',
      '.notion-sidebar-container',
      '.notion-page-controls',
      '.notion-cursor-listener button[aria-label*="Copy" i]',
      '[class*="notion-block-hover"]',
      '.notion-presence-container',
    ]);

    // Convert Notion To-Do blocks into proper Markdown task list items
    clone.querySelectorAll('.notion-to_do-block').forEach((todo) => {
      const checkbox = todo.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const checked =
        Boolean(checkbox?.checked) ||
        todo.querySelector('[aria-checked="true"]') !== null ||
        todo.innerHTML.includes('line-through');
      const text = todo.textContent?.trim() || '';
      const ul = doc.createElement('ul');
      const li = doc.createElement('li');
      const input = doc.createElement('input');
      input.type = 'checkbox';
      if (checked) input.setAttribute('checked', 'checked');
      li.appendChild(input);
      li.appendChild(doc.createTextNode(text));
      ul.appendChild(li);
      todo.replaceWith(ul);
    });

    // Convert Notion Callouts into blockquotes
    clone.querySelectorAll('.notion-callout-block').forEach((callout) => {
      const bq = doc.createElement('blockquote');
      bq.innerHTML = callout.innerHTML;
      callout.replaceWith(bq);
    });

    // Normalize Notion Code blocks with detected language
    clone.querySelectorAll('.notion-code-block').forEach((codeBlock) => {
      const langLabel =
        codeBlock.querySelector('[role="button"], .notion-code-language')?.textContent?.trim().toLowerCase() ||
        '';
      const codeEl = codeBlock.querySelector('code, pre');
      const codeText = codeEl?.textContent || '';
      const pre = doc.createElement('pre');
      const code = doc.createElement('code');
      if (langLabel && langLabel !== 'plain text' && langLabel.length < 24) {
        code.className = `language-${langLabel.replace(/\s+/g, '')}`;
      }
      code.textContent = codeText;
      pre.appendChild(code);
      codeBlock.replaceWith(pre);
    });

    // Ensure toggles are open
    clone.querySelectorAll('.notion-toggle-block [style*="display: none"]').forEach((el) => {
      (el as HTMLElement).style.display = '';
    });

    const pageTitle =
      doc.querySelector('.notion-page-block h1, [placeholder="Untitled"], h1')?.textContent?.trim() ||
      doc.title.replace(/\s*\|\s*Notion$/i, '').trim() ||
      url.hostname;

    return {
      title: pageTitle,
      siteName: 'Notion',
      html: clone.innerHTML,
      academic:
        Object.keys(extraFrontmatter).length > 0 ? { extraFrontmatter } : undefined,
    };
  },
};
