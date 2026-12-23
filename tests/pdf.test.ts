import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_OPTIONS } from '../src/types/extraction';

const mock = vi.hoisted(() => ({
  getDocument: vi.fn(), destroy: vi.fn(), worker: { workerSrc: '' }, getMetadata: vi.fn(), getPage: vi.fn(),
}));
vi.mock('pdfjs-dist', () => ({ getDocument: mock.getDocument, GlobalWorkerOptions: mock.worker }));
vi.mock('wxt/browser', () => ({browser: {runtime: {getURL: (path: string) => `chrome-extension://test${path}`}}}));
import { extractPdfFromBuffer, extractPdfFromUrl } from '../src/lib/pdfExtractor';

describe('PDF extraction reliability', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.getMetadata.mockResolvedValue({info:{Title:'A document'}});
    mock.getPage.mockImplementation(async (n: number) => ({
      getTextContent: async () => ({
        items: n === 1 ? [{str:'Cost - 5',transform:[12,0,0,12,5,100],hasEOL:true}] : [],
      }),
      cleanup: vi.fn(),
    }));
    mock.getDocument.mockReturnValue({
      promise: Promise.resolve({ numPages: 2, getMetadata: mock.getMetadata, getPage: mock.getPage }),
      destroy: mock.destroy,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps page numbering, visible hyphens and marks pages without extractable text', async () => {
    const result = await extractPdfFromBuffer(new ArrayBuffer(1), 'https://example.test/doc.pdf', 'Fallback', DEFAULT_OPTIONS);
    expect(result.title).toBe('A document');
    expect(result.markdown).toContain('## Página 1');
    expect(result.markdown).toContain('Cost - 5');
    expect(result.markdown).toContain('## Página 2\n\n[Página sin texto extraíble; puede requerir OCR.]');
    expect(mock.worker.workerSrc).toBe('chrome-extension://test/pdf.worker.min.mjs');
    expect(mock.destroy).toHaveBeenCalledOnce();
  });

  it('releases the loading task on parse failure', async () => {
    mock.getPage.mockRejectedValue(new Error('bad PDF'));
    await expect(extractPdfFromBuffer(new ArrayBuffer(1), 'file:///demo.pdf', 'Demo', DEFAULT_OPTIONS)).rejects.toThrow('bad PDF');
    expect(mock.destroy).toHaveBeenCalledOnce();
  });

  it('distinguishes network/access errors from parse failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok:false,status:403}));
    const blocked = await extractPdfFromUrl('https://example.test/doc.pdf','Demo',DEFAULT_OPTIONS);
    expect(blocked.pdfError).toBe('cors-or-file-access');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
    mock.getPage.mockRejectedValue(new Error('not a PDF'));
    const invalid = await extractPdfFromUrl('https://example.test/doc.pdf','Demo',DEFAULT_OPTIONS);
    expect(invalid.pdfError).toBe('parse-error');
  });
});
