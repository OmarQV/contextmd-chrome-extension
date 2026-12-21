import type { SiteAdapter } from './types';
import { htmlToMarkdown } from '../markdownConverter';

function extractStackOverflow(doc: Document, url: URL, options: Parameters<SiteAdapter['extract']>[2]) {
  const title =
    doc.querySelector('#question-header h1, h1[itemprop="name"]')?.textContent?.trim() || doc.title;
  const questionEl = doc.querySelector('#question, .question');
  if (!questionEl) return null;

  const qVotes =
    questionEl.querySelector('.js-vote-count, [itemprop="upvoteCount"]')?.textContent?.trim() || '0';
  const tags = Array.from(questionEl.querySelectorAll('.post-tag'))
    .map((t) => t.textContent?.trim() || '')
    .filter(Boolean);
  const qAuthor =
    questionEl.querySelector('.user-details a, [itemprop="author"] [itemprop="name"]')?.textContent?.trim() ||
    '';
  const qBodyEl = questionEl.querySelector('.s-prose, .js-post-body, [itemprop="text"]');
  if (!qBodyEl) return null;

  const images = new Set<string>();
  const qConv = htmlToMarkdown(qBodyEl.innerHTML, url.href, options, doc);
  qConv.imageUrls.forEach((u) => images.add(u));

  const sections: string[] = [];
  const metaLine = [
    `**Votos:** ${qVotes}`,
    qAuthor ? `**Autor:** ${qAuthor}` : null,
    tags.length ? `**Tags:** ${tags.map((t) => `\`${t}\``).join(' ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  sections.push(`## Pregunta\n\n${metaLine}\n\n${qConv.bodyMarkdown}`);

  const answers = Array.from(doc.querySelectorAll('#answers .answer, .answer'));
  const parsedAnswers = answers
    .map((ans) => {
      const accepted =
        ans.classList.contains('accepted-answer') ||
        Boolean(ans.querySelector('.js-accepted-answer-indicator:not(.d-none)'));
      const votes = Number(
        ans.querySelector('.js-vote-count, [itemprop="upvoteCount"]')?.textContent?.trim() || 0
      );
      const author =
        ans.querySelector('.user-details a, [itemprop="author"] [itemprop="name"]')?.textContent?.trim() ||
        'Comunidad';
      const bodyEl = ans.querySelector('.s-prose, .js-post-body, [itemprop="text"]');
      if (!bodyEl) return null;
      const conv = htmlToMarkdown(bodyEl.innerHTML, url.href, options, doc);
      conv.imageUrls.forEach((u) => images.add(u));
      return { accepted, votes, author, markdown: conv.bodyMarkdown };
    })
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .sort((a, b) => Number(b.accepted) - Number(a.accepted) || b.votes - a.votes);

  parsedAnswers.forEach((ans, idx) => {
    const label = ans.accepted
      ? `## Respuesta Aceptada (${ans.votes} votos — ${ans.author})`
      : `### Respuesta #${idx + 1} (${ans.votes} votos — ${ans.author})`;
    sections.push(`${label}\n\n${ans.markdown}`);
  });

  return {
    title,
    author: qAuthor,
    siteName: 'Stack Overflow',
    markdown: sections.join('\n\n---\n\n'),
    imageUrls: Array.from(images),
  };
}

function extractReddit(doc: Document, url: URL, options: Parameters<SiteAdapter['extract']>[2]) {
  const shredditPost = doc.querySelector('shreddit-post');
  const title =
    shredditPost?.getAttribute('post-title') ||
    doc.querySelector('h1[slot="title"], h1')?.textContent?.trim() ||
    doc.title;
  const author =
    shredditPost?.getAttribute('author') ||
    doc.querySelector('[data-testid="post_author_link"], a.author')?.textContent?.trim() ||
    '';
  const subreddit = shredditPost?.getAttribute('subreddit-prefixed-name') || '';
  const postBody =
    doc.querySelector('[slot="text-body"], [data-test-id="post-content"] .RichTextJSON-root, .expando .usertext-body');

  const images = new Set<string>();
  const sections: string[] = [];
  const headerMeta = [
    subreddit ? `**Comunidad:** ${subreddit}` : null,
    author ? `**Autor:** u/${author.replace(/^u\//, '')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  if (headerMeta) sections.push(headerMeta);
  if (postBody) {
    const conv = htmlToMarkdown(postBody.innerHTML, url.href, options, doc);
    conv.imageUrls.forEach((u) => images.add(u));
    if (conv.bodyMarkdown) sections.push(`## Publicación\n\n${conv.bodyMarkdown}`);
  }

  const comments = Array.from(doc.querySelectorAll('shreddit-comment, .comment .entry'));
  if (comments.length > 0) {
    const commentLines: string[] = ['## Comentarios'];
    comments.slice(0, 60).forEach((c) => {
      const cAuthor =
        c.getAttribute('author') || c.querySelector('a.author')?.textContent?.trim() || 'anon';
      const depth = Number(c.getAttribute('depth') || 0);
      const score = c.getAttribute('score') || '';
      const bodyNode = c.querySelector('[slot="comment"], .usertext-body .md');
      if (!bodyNode) return;
      const conv = htmlToMarkdown(bodyNode.innerHTML, url.href, options, doc);
      if (!conv.bodyMarkdown) return;
      const prefix = '> '.repeat(Math.min(depth, 4));
      const scoreLabel = score ? ` (${score} pts)` : '';
      const formattedBody = conv.bodyMarkdown
        .split('\n')
        .map((line) => `${prefix}${line}`)
        .join('\n');
      commentLines.push(`${prefix}**u/${cAuthor}**${scoreLabel}:\n${formattedBody}`);
    });
    if (commentLines.length > 1) sections.push(commentLines.join('\n\n'));
  }

  if (sections.length === 0) return null;
  return {
    title,
    author,
    siteName: 'Reddit',
    markdown: sections.join('\n\n---\n\n'),
    imageUrls: Array.from(images),
  };
}

function extractTwitterX(doc: Document, url: URL, options: Parameters<SiteAdapter['extract']>[2]) {
  const tweets = Array.from(doc.querySelectorAll('article[data-testid="tweet"]'));
  if (tweets.length === 0) return null;

  const images = new Set<string>();
  const blocks: string[] = [];
  let mainAuthor = '';

  tweets.forEach((tweet, idx) => {
    const userNameText =
      tweet.querySelector('[data-testid="User-Name"]')?.textContent?.trim().replace(/\s+/g, ' ') ||
      'Usuario';
    if (idx === 0) mainAuthor = userNameText;
    const timeEl = tweet.querySelector('time');
    const timestamp = timeEl?.getAttribute('datetime') || timeEl?.textContent?.trim() || '';
    const textEl = tweet.querySelector('[data-testid="tweetText"]');
    const conv = textEl
      ? htmlToMarkdown(textEl.innerHTML, url.href, options, doc)
      : { bodyMarkdown: '', imageUrls: [], footnotes: [] };

    const photoEls = Array.from(tweet.querySelectorAll<HTMLImageElement>('[data-testid="tweetPhoto"] img'));
    const mediaLines: string[] = [];
    for (const img of photoEls) {
      const src = img.getAttribute('src') || '';
      if (!src) continue;
      images.add(src);
      const alt = img.getAttribute('alt')?.trim() || 'Imagen del post';
      if (options.imagePolicy === 'url-alt' || options.imagePolicy === 'zip-offline') {
        mediaLines.push(`![${alt}](${src})`);
      } else if (options.imagePolicy === 'alt-only') {
        mediaLines.push(`[Imagen: ${alt}]`);
      }
    }

    const heading = idx === 0 ? `## Post Principal — ${userNameText}` : `### Respuesta #${idx} — ${userNameText}`;
    const timeMeta = timestamp ? `*${timestamp}*` : '';
    blocks.push([heading, timeMeta, conv.bodyMarkdown, ...mediaLines].filter(Boolean).join('\n\n'));
  });

  return {
    title: doc.title || `Hilo de ${mainAuthor}`,
    author: mainAuthor,
    siteName: 'X / Twitter',
    markdown: blocks.join('\n\n---\n\n'),
    imageUrls: Array.from(images),
  };
}

export const forumsAdapter: SiteAdapter = {
  id: 'forums',
  name: 'Foros / Hilos',
  matches: (url) => {
    const h = url.hostname.toLowerCase();
    return (
      h === 'stackoverflow.com' ||
      h.endsWith('.stackexchange.com') ||
      h === 'serverfault.com' ||
      h === 'superuser.com' ||
      h === 'askubuntu.com' ||
      h === 'reddit.com' ||
      h.endsWith('.reddit.com') ||
      h === 'x.com' ||
      h === 'twitter.com' ||
      h.endsWith('.twitter.com')
    );
  },
  extract: (doc, url, options) => {
    const h = url.hostname.toLowerCase();
    if (
      h === 'stackoverflow.com' ||
      h.endsWith('.stackexchange.com') ||
      h === 'serverfault.com' ||
      h === 'superuser.com' ||
      h === 'askubuntu.com'
    ) {
      return extractStackOverflow(doc, url, options);
    }
    if (h === 'reddit.com' || h.endsWith('.reddit.com')) {
      return extractReddit(doc, url, options);
    }
    if (h === 'x.com' || h === 'twitter.com' || h.endsWith('.twitter.com')) {
      return extractTwitterX(doc, url, options);
    }
    return null;
  },
};
