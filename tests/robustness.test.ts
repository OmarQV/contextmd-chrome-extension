import { describe, expect, it } from 'vitest';
import { splitMarkdownSafely } from '../src/lib/chunker';

function restored(chunks: ReturnType<typeof splitMarkdownSafely>): string {
  return chunks.map((chunk, i) => i === 0 ? chunk.content
    : chunk.content.replace(/^<!-- ContextMD Parte [^\n]+ -->\n\n/, '')).join('');
}

describe('Safe Markdown partitioning', () => {
  const blocks: Array<[string, string]> = [
    ['GFM without outer pipes', 'header1 | header2\n--- | ---\nfirst | second\nthird | fourth\n'],
    ['GFM with a short row', '| a | b |\n| --- | --- |\nfirst\nsecond\n'],
    ['long code fence', ['````markdown', '```js', 'a'.repeat(100), '## still code', '```', '````'].join('\n') + '\n'],
    ['tilde fence', ['~~~~text', '~~~', 'x'.repeat(100), '## still code', '~~~', '~~~~~'].join('\n') + '\n'],
    ['nested quote', '> ```js\n> ' + 'z'.repeat(100) + '\n> ```\n'],
    ['nested list', '- example\n  ```js\n  ' + 'z'.repeat(100) + '\n  ```\n'],
    ['display math', '$$\n' + 'x'.repeat(100) + '\n\n y = 2\n$$\n'],
    ['indented code', '    ' + 'x'.repeat(100) + '\n    return 42\n'],
  ];
  for (const [name, block] of blocks) {
    it(`preserves ${name} in one part and loses no source text`, () => {
      const md = 'Intro ' + 'x'.repeat(100) + '\n\n' + block + '\n## End\n\n' + 'y'.repeat(100);
      const chunks = splitMarkdownSafely(md, 'Document', 30);
      expect(chunks.length).toBeGreaterThan(1);
      expect(chunks.some(chunk => chunk.content.includes(block.trimEnd()))).toBe(true);
      expect(restored(chunks)).toBe(md);
      for (const chunk of chunks) expect(chunk.estimatedTokens).toBe(Math.ceil(chunk.content.length / 4));
    });
  }

  it('preserves YAML, trailing spaces and original CRLF', () => {
    const yaml = '---\r\ntitle: "Long title"\r\nkey: value\r\n---\r\n';
    const md = yaml + '\r\n# Heading\r\n\r\nparagraph  \r\n\r\n' + 'a'.repeat(250) + '\r\n';
    const chunks = splitMarkdownSafely(md, 'Title -->\nUnsafe', 15);
    expect(chunks[0]?.content.startsWith(yaml)).toBe(true);
    expect(restored(chunks)).toBe(md);
    expect(chunks.slice(1).every(c => !c.content.includes('Title -->'))).toBe(true);
  });
});
