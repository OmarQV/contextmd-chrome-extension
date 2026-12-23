import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtractedDocument } from '../src/types/extraction';

const mock = vi.hoisted(() => ({
  query: vi.fn(), message: vi.fn(), executeScript: vi.fn(),
  addActivated: vi.fn(), removeActivated: vi.fn(),
  addUpdated: vi.fn(), removeUpdated: vi.fn(),
  addMessage: vi.fn(), removeMessage: vi.fn(),
  read: vi.fn(), write: vi.fn(), download: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    tabs: {
      query: mock.query, sendMessage: mock.message,
      onActivated: { addListener: mock.addActivated, removeListener: mock.removeActivated },
      onUpdated: { addListener: mock.addUpdated, removeListener: mock.removeUpdated },
    },
    scripting: { executeScript: mock.executeScript },
    runtime: { onMessage: { addListener: mock.addMessage, removeListener: mock.removeMessage } },
    storage: { local: { get: mock.read, set: mock.write } },
    downloads: { download: mock.download },
  },
}));
import App from '../entrypoints/sidepanel/App';

function documentFor(id: number): ExtractedDocument {
  return {
    title: `Document ${id}`, url: `https://example.test/${id}`, author: '', published: '',
    siteName: 'example.test', capturedAt: '2026-12-22T00:00:00Z',
    markdown: `# Document ${id}\n\nText for page ${id}`,
    wordCount: 6, estimatedTokens: 8, imageUrls: [], modeUsed: 'smart',
  };
}

describe('Side panel integration with mocked Chrome APIs', () => {
  let root: Root;
  let container: HTMLDivElement;
  let activeId: number;
  const button = (label: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.includes(label))!;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('URL', Object.assign(class extends URL {}, {
      createObjectURL: vi.fn(() => 'blob:contextmd'), revokeObjectURL: vi.fn(),
    }));
    activeId = 1;
    mock.query.mockImplementation(async () => [{ id: activeId, url: documentFor(activeId).url, windowId: 7 }]);
    mock.read.mockResolvedValue({});
    mock.write.mockResolvedValue(undefined);
    mock.download.mockResolvedValue(123);
    mock.message.mockImplementation(async (id: number, msg: {type:string}) => msg.type === 'CTXMD_EXTRACT'
      ? { ok: true, document: documentFor(id) } : { ok: true });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  async function mount() { await act(async () => root.render(<App />)); }
  async function activate(id: number, windowId = 7) {
    activeId = id;
    await act(async () => mock.addActivated.mock.lastCall?.[0]({ tabId: id, windowId }));
  }

  it('ignores a slow older extraction after changing tabs', async () => {
    let finishOld!: (result: {ok:boolean; document:ExtractedDocument}) => void;
    const old = new Promise<{ok:boolean; document:ExtractedDocument}>((resolve) => { finishOld = resolve; });
    mock.message.mockImplementation((id: number, msg: {type:string}) => msg.type === 'CTXMD_EXTRACT'
      ? (id === 1 ? old : Promise.resolve({ ok: true, document: documentFor(id) }))
      : Promise.resolve({ ok: true }));
    await mount();
    expect(mock.message).toHaveBeenCalledWith(1, expect.objectContaining({type:'CTXMD_EXTRACT'}));
    await activate(2);
    expect(container.querySelector('header h1')?.textContent).toBe('Document 2');
    await act(async () => finishOld({ ok: true, document: documentFor(1) }));
    expect(container.querySelector('header h1')?.textContent).toBe('Document 2');
    expect(container.textContent).not.toContain('Text for page 1');
  });
  it('does not export the previous document if the new tab is inaccessible', async () => {
    await mount();
    expect(container.querySelector('header h1')?.textContent).toBe('Document 1');
    mock.query.mockResolvedValue([{ id: 2, windowId: 7 }]);
    await activate(2);
    expect(container.textContent).toContain('conceder acceso');
    expect(button('Copiar MD').disabled).toBe(true);
    expect(container.textContent).not.toContain('Text for page 1');
  });
  it('does not report saved content when quota is exceeded', async () => {
    await mount();
    mock.write.mockRejectedValueOnce(new Error('QUOTA_BYTES'));
    await act(async () => button('+ Sesión').click());
    expect(container.textContent).toContain('No se pudo guardar la sesión');
    expect(container.textContent).not.toContain('Guardada');
    expect(button('+ Sesión').disabled).toBe(false);
  });
  it('updates the basket only after a successful save', async () => {
    await mount();
    let finish!: () => void;
    mock.write.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    await act(async () => button('+ Sesión').click());
    expect(button('+ Sesión').disabled).toBe(true);
    expect(container.textContent).not.toContain('Guardada');
    await act(async () => finish());
    expect(container.textContent).toContain('Guardada');
    expect(mock.write).toHaveBeenCalledWith(expect.objectContaining({ctxmd_basket_v1: [expect.objectContaining({title:'Document 1'})]}));
  });
  it('surfaces download errors from Chrome', async () => {
    await mount();
    mock.download.mockRejectedValue(new Error('Denied'));
    await act(async () => button('Descargar').click());
    expect(container.textContent).toContain('No se pudo iniciar la descarga completa');
  });
  it('ignores picker updates from other tabs and ends the selector after Listo', async () => {
    mock.read.mockImplementation(async (key: string) => key === 'ctxmd_options_v1'
      ? { ctxmd_options_v1: { mode: 'selection' } } : {});
    await mount();
    expect(container.textContent).toContain('Selector activo');
    const listener = mock.addMessage.mock.lastCall?.[0];
    await act(async () => listener({ type: 'CTXMD_PICKER_UPDATED', document: documentFor(2), count: 1 }, { tab: { id: 2 } }));
    expect(container.textContent).not.toContain('Document 2');
    await act(async () => listener({ type: 'CTXMD_PICKER_UPDATED', document: documentFor(1), count: 1, finished: true }, { tab: { id: 1 } }));
    expect(container.textContent).toContain('Document 1');
    expect(container.textContent).not.toContain('Selector activo');
  });
  it('ignores tab changes in other windows', async () => {
    await mount();
    await activate(2, 8);
    expect(container.querySelector('header h1')?.textContent).toBe('Document 1');
  });
});
