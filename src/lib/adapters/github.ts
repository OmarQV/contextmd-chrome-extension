import type { SiteAdapter } from './types';
import { htmlToMarkdown } from '../markdownConverter';

const EXT_TO_LANG: Record<string, string> = {
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  mjs: 'js',
  cjs: 'js',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  rb: 'ruby',
  php: 'php',
  cs: 'csharp',
  cpp: 'cpp',
  cc: 'cpp',
  c: 'c',
  h: 'c',
  hpp: 'cpp',
  swift: 'swift',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  sql: 'sql',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  html: 'html',
  css: 'css',
  scss: 'scss',
  md: 'markdown',
  dockerfile: 'dockerfile',
  vue: 'vue',
  svelte: 'svelte',
};

function langFromPath(pathname: string): string {
  const fileName = pathname.split('/').pop() || '';
  if (fileName.toLowerCase() === 'dockerfile') return 'dockerfile';
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
  return EXT_TO_LANG[ext] || '';
}

function cleanGitHubMarkdownClone(el: Element): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll(
      'a.anchor, .octicon-link, clipboard-copy, .zeroclipboard-container, button[aria-label*="Copy" i], .markdown-heading a[aria-label*="Permalink" i]'
    )
    .forEach((n) => n.remove());
  return clone;
}

export const githubAdapter: SiteAdapter = {
  id: 'github',
  name: 'GitHub',
  matches: (url) => url.hostname === 'github.com' || url.hostname === 'www.github.com',
  extract: (doc, url, options) => {
    const path = url.pathname;
    const segments = path.split('/').filter(Boolean);
    const repoSlug = segments.length >= 2 ? `${segments[0]}/${segments[1]}` : '';

    // 1. Issue or Pull Request
    if (/^\/[^/]+\/[^/]+\/(issues|pull)\/\d+/.test(path)) {
      const issueTitle =
        doc.querySelector('.js-issue-title, [data-testid="issue-title"], h1 bdi, h1')?.textContent?.trim() ||
        doc.title;
      const stateEl = doc.querySelector(
        '.State, [data-testid="header-state"], [class*="StateLabel"]'
      );
      const state = stateEl?.textContent?.trim() || '';
      const labels = Array.from(
        doc.querySelectorAll('.IssueLabel, [data-testid="issue-labels"] a, .js-issue-labels a')
      )
        .map((el) => el.textContent?.trim() || '')
        .filter(Boolean);

      const commentNodes = Array.from(
        doc.querySelectorAll(
          '.timeline-comment, [data-testid="issue-body"], [data-testid="comment-container"], .js-comment-container'
        )
      );

      // Deduplicate nested comment containers
      const uniqueComments = commentNodes.filter(
        (node) => !commentNodes.some((other) => other !== node && other.contains(node))
      );

      const sections: string[] = [];
      const metaParts: string[] = [];
      if (repoSlug) metaParts.push(`**Repositorio:** \`${repoSlug}\``);
      if (state) metaParts.push(`**Estado:** ${state}`);
      if (labels.length > 0) {
        metaParts.push(`**Etiquetas:** ${labels.map((l) => `\`${l}\``).join(', ')}`);
      }
      if (metaParts.length > 0) sections.push(metaParts.join(' · '));

      const imageUrls = new Set<string>();
      uniqueComments.forEach((comment, index) => {
        const bodyEl = comment.querySelector(
          '.comment-body, .markdown-body, [data-testid="markdown-body"]'
        );
        if (!bodyEl) return;
        const author =
          comment
            .querySelector('a.author, [data-testid="avatar-link"], .timeline-comment-header a[href^="/"]')
            ?.textContent?.trim() || `Usuario ${index + 1}`;
        const timeEl = comment.querySelector('relative-time, time');
        const dateStr =
          timeEl?.getAttribute('datetime') || timeEl?.textContent?.trim() || '';
        const cleaned = cleanGitHubMarkdownClone(bodyEl);
        const conv = htmlToMarkdown(cleaned.innerHTML, url.href, options, doc);
        conv.imageUrls.forEach((u) => imageUrls.add(u));

        const heading = index === 0 ? `## Descripción — @${author}` : `### Comentario #${index} — @${author}`;
        const dateSuffix = dateStr ? ` (${dateStr})` : '';
        sections.push(`${heading}${dateSuffix}\n\n${conv.bodyMarkdown}`);
      });

      if (sections.length > 0) {
        return {
          title: issueTitle,
          siteName: 'GitHub',
          markdown: sections.join('\n\n---\n\n'),
          imageUrls: Array.from(imageUrls),
        };
      }
    }

    // 2. Code / File view (/blob/...)
    if (/^\/[^/]+\/[^/]+\/blob\//.test(path)) {
      const filePath = segments.slice(4).join('/');
      const lang = langFromPath(path);

      // Rendered markdown file on GitHub
      if (lang === 'markdown') {
        const mdBody = doc.querySelector('article.markdown-body, .markdown-body');
        if (mdBody) {
          const cleaned = cleanGitHubMarkdownClone(mdBody);
          return {
            title: filePath || doc.title,
            siteName: 'GitHub',
            html: cleaned.innerHTML,
          };
        }
      }

      // Raw code view (new React code view + classic table view)
      let codeText = '';
      const textarea = doc.querySelector<HTMLTextAreaElement>('#read-only-cursor-text-area');
      if (textarea?.value) {
        codeText = textarea.value;
      } else {
        const reactLines = doc.querySelectorAll('.react-file-line, .react-code-text');
        if (reactLines.length > 0) {
          codeText = Array.from(reactLines)
            .map((line) => line.textContent ?? '')
            .join('\n');
        } else {
          const tableLines = doc.querySelectorAll('table.highlight td.blob-code-inner');
          if (tableLines.length > 0) {
            codeText = Array.from(tableLines)
              .map((line) => line.textContent ?? '')
              .join('\n');
          }
        }
      }

      if (codeText.trim()) {
        const fence = codeText.includes('```') ? '~~~~' : '```';
        const header = repoSlug ? `> **Archivo:** \`${repoSlug}/${filePath}\`\n\n` : '';
        return {
          title: filePath || doc.title,
          siteName: 'GitHub',
          markdown: `${header}${fence}${lang}\n${codeText.replace(/\n$/, '')}\n${fence}`,
          imageUrls: [],
        };
      }
    }

    // 3. Repository README or Wiki
    const readme =
      doc.querySelector('#readme article.markdown-body') ||
      doc.querySelector('article.markdown-body') ||
      doc.querySelector('#wiki-body .markdown-body');

    if (readme) {
      const cleaned = cleanGitHubMarkdownClone(readme);
      const repoDesc = doc.querySelector('p.f4, [data-pjax="#repo-content-pjax-container"] p')?.textContent?.trim();
      const prefix = repoDesc ? `<blockquote><p>${repoDesc}</p></blockquote>` : '';
      return {
        title: repoSlug ? `${repoSlug} — README` : doc.title,
        siteName: 'GitHub',
        html: `${prefix}${cleaned.innerHTML}`,
      };
    }

    return null;
  },
};
