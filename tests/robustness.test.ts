import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitMarkdownSafely } from '../src/lib/chunker';
import { exportContextBasket, exportMarkdownDocument, formatForAiClipboard } from '../src/lib/exporter';
import { loadBasket, saveBasket } from '../src/lib/storage';
import { DEFAULT_OPTIONS, type BasketItem } from '../src/types/extraction';

const mocked = vi.hoisted(() => ({
  get: vi.fn(), set: vi.fn(), download: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: { storage: { local: { get: mocked.get, set: mocked.set } }, downloads: { download: mocked.download } },
}));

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

describe('Reliability of storage and exports', () => {
  const item: BasketItem = {
    id: 'test', title: 'Title', url: 'https://example.test', siteName: 'example.test',
    capturedAt: '2026-12-22T00:00:00Z', markdown: 'Content', wordCount: 1, estimatedTokens: 2, modeUsed: 'smart',
  };
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.download.mockResolvedValue(31);
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:contextmd'), revokeObjectURL: vi.fn() }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reports storage quota failures instead of pretending data was saved', async () => {
    mocked.set.mockRejectedValue(new Error('QUOTA_BYTES'));
    await expect(saveBasket([item])).rejects.toThrow('QUOTA_BYTES');
    expect(mocked.set).toHaveBeenCalledWith({ ctxmd_basket_v1: [item] });
  });
  it('reports failed session reads instead of returning an empty session', async () => {
    mocked.get.mockRejectedValue(new Error('permission denied'));
    await expect(loadBasket()).rejects.toThrow('No se pudo leer');
  });
  it('round-trips a saved session', async () => {
    mocked.set.mockResolvedValue(undefined);
    mocked.get.mockResolvedValue({ ctxmd_basket_v1: [item] });
    await saveBasket([item]);
    await expect(loadBasket()).resolves.toEqual([item]);
  });
  it('reports rejected download requests for Markdown and session packs', async () => {
    mocked.download.mockRejectedValue(new Error('download denied'));
    await expect(exportMarkdownDocument({
      markdown: item.markdown, meta: { title: item.title }, imageUrls: [], options: DEFAULT_OPTIONS,
    })).rejects.toThrow('download denied');
    await expect(exportContextBasket([item])).rejects.toThrow('download denied');
  });
  it('reports partial offline export and deduplicates failed images', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal('fetch', fetchMock);
    const result = await exportMarkdownDocument({
      markdown: '![Img](https://example.test/image.png)',
      meta: { title: 'Image' },
      imageUrls: ['https://example.test/image.png', 'https://example.test/image.png'],
      options: { ...DEFAULT_OPTIONS, imagePolicy: 'zip-offline' },
    });
    expect(result).toEqual({ exportedFiles: 1, zipUsed: true, downloadedImages: 0, failedImages: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ credentials: 'omit' }));
    expect(mocked.download).toHaveBeenCalledOnce();
  });
  it('escapes XML-style source attributes without changing Markdown content', () => {
    const value = formatForAiClipboard('a & b < c', 'https://example.test/?a=1&b="<x>"', true);
    expect(value).toContain('a=1&amp;b=&quot;&lt;x&gt;&quot;');
    expect(value).toContain('a & b < c');
  });
});
