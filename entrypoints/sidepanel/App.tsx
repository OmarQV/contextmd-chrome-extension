import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenText, Code, Stack } from '@phosphor-icons/react';
import { browser, type Browser } from 'wxt/browser';
import { BasketPane } from '../../src/components/BasketPane';
import { BottomActionBar } from '../../src/components/BottomActionBar';
import { ControlMenuDropdown } from '../../src/components/ControlMenuDropdown';
import { Header } from '../../src/components/Header';
import { PreviewPane } from '../../src/components/PreviewPane';
import { RawEditorPane } from '../../src/components/RawEditorPane';
import {
  buildSmartFilename,
  splitMarkdownSafely,
  type SmartFilenameMeta,
} from '../../src/lib/chunker';
import { exportMarkdownDocument, formatForAiClipboard } from '../../src/lib/exporter';
import { countWordsAndTokens } from '../../src/lib/markdownConverter';
import { loadBasket, loadOptions, saveBasket, saveOptions } from '../../src/lib/storage';
import {
  DEFAULT_OPTIONS,
  type BasketItem,
  type ContentMessage,
  type ExtractedDocument,
  type ExtractionMode,
  type ExtractionOptions,
  type PickerEventMessage,
} from '../../src/types/extraction';

// PDF.js is heavyweight; load it only when a PDF is actually selected.
const extractPdfFromUrl: typeof import('../../src/lib/pdfExtractor').extractPdfFromUrl =
  async (...args) => (await import('../../src/lib/pdfExtractor')).extractPdfFromUrl(...args);
const extractPdfFromBuffer: typeof import('../../src/lib/pdfExtractor').extractPdfFromBuffer =
  async (...args) => (await import('../../src/lib/pdfExtractor')).extractPdfFromBuffer(...args);

type ActiveTab = 'preview' | 'raw' | 'basket';

const MODE_LABELS: Record<ExtractionMode, string> = {
  smart: 'Inteligente',
  'full-clean': 'Completa',
  selection: 'Selector',
};

function isRestrictedChromeUrl(url: string): boolean {
  return /^(chrome|edge|brave|about|chrome-extension|devtools|view-source):/i.test(url);
}

function isLikelyPdfUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      /\.pdf($|\?|#)/i.test(parsed.pathname) ||
      (parsed.hostname === 'arxiv.org' && /^\/pdf\//.test(parsed.pathname))
    );
  } catch {
    return false;
  }
}

async function getActiveTab(windowId?: number): Promise<Browser.tabs.Tab | null> {
  if (typeof browser === 'undefined' || !browser.tabs?.query) return null;
  const [tab] = await browser.tabs.query(windowId === undefined ? { active: true, currentWindow: true } : { active: true, windowId });
  return tab ?? null;
}

async function ensureContentScriptInjected(tabId: number): Promise<void> {
  try {
    const res = await browser.tabs.sendMessage(tabId, {
      type: 'CTXMD_PING',
    } satisfies ContentMessage);
    if (res?.ok) return;
  } catch {
    // Inject dynamically via activeTab + scripting
  }
  await browser.scripting.executeScript({
    target: { tabId },
    files: ['/content-scripts/content.js'],
  });
}

export default function App() {
  const [options, setOptions] = useState<ExtractionOptions>(DEFAULT_OPTIONS);
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('preview');

  const [doc, setDoc] = useState<ExtractedDocument | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerActive, setPickerActive] = useState(false);

  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [copied, setCopied] = useState(false);
  const [addedToBasket, setAddedToBasket] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [basketError, setBasketError] = useState<string | null>(null);
  const [basketLoaded, setBasketLoaded] = useState(false);
  const [savingBasket, setSavingBasket] = useState(false);
  const basketRef = useRef<BasketItem[]>([]);
  const basketSavingRef = useRef(false);
  const requestRef = useRef(0);
  const pickerTabRef = useRef<number | null>(null);
  const windowIdRef = useRef<number | undefined>(undefined);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    let cancelled = false;
    loadOptions().then((savedOpts) => {
      if (cancelled) return;
      optionsRef.current = savedOpts;
      setOptions(savedOpts);
      setOptionsLoaded(true);
    });
    loadBasket().then((savedBasket) => {
      if (cancelled) return;
      basketRef.current = savedBasket;
      setBasket(savedBasket);
      setBasketLoaded(true);
    }).catch(() => {
      if (!cancelled) setBasketError('No se pudo cargar la sesión. Reabre el panel para volver a intentarlo; no se sobrescribirá.');
    });
    return () => { cancelled = true; };
  }, []);

  const runExtraction = useCallback(async (overrideOpts?: ExtractionOptions) => {
    const request = ++requestRef.current;
    const isCurrent = () => request === requestRef.current;
    const currentOpts = overrideOpts ?? optionsRef.current;
    setLoading(true);
    setError(null);
    setDoc(null);
    setMarkdown('');

    try {
      const tab = await getActiveTab(windowIdRef.current);
      if (!isCurrent()) return;
      if (tab?.windowId !== undefined) windowIdRef.current = tab.windowId;
      if (!tab?.id || !tab.url) {
        setError('No se detectó una pestaña web activa.');
        setLoading(false);
        return;
      }

      if (isRestrictedChromeUrl(tab.url)) {
        setError(
          'Chrome protege páginas internas (chrome://, Chrome Web Store, etc.). Navega a cualquier sitio web o PDF para extraer.'
        );
        setDoc(null);
        setMarkdown('');
        setLoading(false);
        return;
      }

      if (isLikelyPdfUrl(tab.url)) {
        setPickerActive(false);
        const pdfDoc = await extractPdfFromUrl(
          tab.url,
          tab.title || 'Documento PDF',
          currentOpts
        );
        setDoc(pdfDoc);
        setMarkdown(pdfDoc.markdown);
        setLoading(false);
        return;
      }

      await ensureContentScriptInjected(tab.id);

      if (currentOpts.mode === 'selection') {
        await browser.tabs.sendMessage(tab.id, {
          type: 'CTXMD_START_PICKER',
          options: currentOpts,
        } satisfies ContentMessage);
        setPickerActive(true);
        setLoading(false);
        return;
      }

      setPickerActive(false);
      const response = (await browser.tabs.sendMessage(tab.id, {
        type: 'CTXMD_EXTRACT',
        options: currentOpts,
      } satisfies ContentMessage)) as {
        ok: boolean;
        document?: ExtractedDocument;
        error?: string;
      };

      if (!response?.ok || !response.document) {
        throw new Error(response?.error || 'La pestaña no respondió a la extracción.');
      }

      if (response.document.isPdf) {
        const pdfDoc = await extractPdfFromUrl(
          response.document.url,
          response.document.title,
          currentOpts
        );
        setDoc(pdfDoc);
        setMarkdown(pdfDoc.markdown);
      } else {
        setDoc(response.document);
        setMarkdown(response.document.markdown);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con la página. Recarga la pestaña e inténtalo de nuevo.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!optionsLoaded) return;
    runExtraction(options);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsLoaded]);

  useEffect(() => {
    if (typeof browser === 'undefined' || !browser.runtime?.onMessage) return;

    const onMessage = (message: PickerEventMessage, sender: Browser.runtime.MessageSender) => {
      if (!message || typeof message !== 'object' || pickerTabRef.current === null || sender.tab?.id !== pickerTabRef.current) return;
      if (message.type === 'CTXMD_PICKER_UPDATED') {
        if (message.document) {
          setDoc(message.document);
          setMarkdown(message.document.markdown);
          setError(null);
        } else {
          setDoc(null);
          setMarkdown('');
        }
        if (message.finished) {
          pickerTabRef.current = null;
          setPickerActive(false);
        }
      } else if (message.type === 'CTXMD_PICKER_CANCELLED') {
        pickerTabRef.current = null;
        setPickerActive(false);
      }
    };

    browser.runtime.onMessage.addListener(onMessage);

    const onTabActivated = (info: Browser.tabs.OnActivatedInfo) => {
      if (windowIdRef.current !== undefined && info.windowId !== windowIdRef.current) return;
      setPickerActive(false);
      if (optionsRef.current.disabledAdapterId) {
        const next = { ...optionsRef.current, disabledAdapterId: null };
        setOptions(next);
        saveOptions(next);
        runExtraction(next);
      } else {
        runExtraction();
      }
    };

    const onTabUpdated = (
      _tabId: number,
      changeInfo: Browser.tabs.OnUpdatedInfo,
      tab: Browser.tabs.Tab
    ) => {
      if (tab.active && (windowIdRef.current === undefined || tab.windowId === windowIdRef.current) && changeInfo.status === 'complete') {
        runExtraction();
      }
    };

    browser.tabs?.onActivated?.addListener(onTabActivated);
    browser.tabs?.onUpdated?.addListener(onTabUpdated);

    return () => {
      browser.runtime.onMessage.removeListener(onMessage);
      browser.tabs?.onActivated?.removeListener(onTabActivated);
      browser.tabs?.onUpdated?.removeListener(onTabUpdated);
    };
  }, [runExtraction]);

  const updateOptions = useCallback(
    (patch: Partial<ExtractionOptions>, triggerExtract = true) => {
      setOptions((prev) => {
        const next = { ...prev, ...patch };
        saveOptions(next);
        if (triggerExtract) {
          runExtraction(next);
        }
        return next;
      });
    },
    [runExtraction]
  );

  const handleModeChange = (mode: ExtractionMode) => {
    updateOptions({ mode }, true);
  };

  const handleDisableAdapter = (adapterId: string) => {
    updateOptions({ disabledAdapterId: adapterId }, true);
  };

  const handleDropPdfFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const extracted = await extractPdfFromBuffer(
        buffer,
        `file://${file.name}`,
        file.name.replace(/\.pdf$/i, ''),
        optionsRef.current
      );
      setDoc(extracted);
      setMarkdown(extracted.markdown);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error leyendo el PDF local.');
    } finally {
      setLoading(false);
    }
  };

  const { wordCount, estimatedTokens } = useMemo(
    () => countWordsAndTokens(markdown),
    [markdown]
  );

  const filenameMeta = useMemo<SmartFilenameMeta>(
    () => ({
      title: doc?.title || 'pagina',
      url: doc?.url,
      siteName: doc?.siteName,
      adapterId: doc?.adapterId,
      modeUsed: doc?.modeUsed || options.mode,
      isPdf: doc?.isPdf,
      capturedAt: doc?.capturedAt,
    }),
    [doc, options.mode]
  );

  const chunks = useMemo(
    () =>
      markdown.trim()
        ? splitMarkdownSafely(markdown, filenameMeta, options.chunkLimitTokens)
        : [],
    [markdown, filenameMeta, options.chunkLimitTokens]
  );

  const smartFilename = useMemo(() => {
    if (options.imagePolicy === 'zip-offline') {
      return buildSmartFilename(filenameMeta, 'zip').replace(/\.zip$/, '_offline.zip');
    }
    if (chunks.length > 1) {
      return buildSmartFilename(filenameMeta, 'zip').replace(
        /\.zip$/,
        `_${chunks.length}-partes.zip`
      );
    }
    return buildSmartFilename(filenameMeta, 'md');
  }, [filenameMeta, options.imagePolicy, chunks.length]);

  const hasCustomFilters =
    options.mode !== 'smart' ||
    options.chunkLimitTokens !== 0 ||
    options.imagePolicy !== 'url-alt' ||
    options.linkPolicy !== 'inline' ||
    options.wrapXmlForAi;

  const handleCopy = async () => {
    if (!markdown.trim()) return;
    const text = formatForAiClipboard(markdown, doc?.url || '', options.wrapXmlForAi);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleAddToBasket = () => {
    if (!markdown.trim() || !doc) return;
    const item: BasketItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: doc.title,
      url: doc.url,
      siteName: doc.siteName,
      capturedAt: new Date().toISOString(),
      markdown,
      wordCount,
      estimatedTokens,
      adapterName: doc.adapterName,
      modeUsed: doc.modeUsed,
    };
    setBasket((prev) => {
      const next = [...prev, item];
      saveBasket(next);
      return next;
    });
    setAddedToBasket(true);
    setTimeout(() => setAddedToBasket(false), 1500);
  };

  const handleMoveBasket = (index: number, direction: -1 | 1) => {
    setBasket((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      if (!moved) return prev;
      copy.splice(target, 0, moved);
      saveBasket(copy);
      return copy;
    });
  };

  const handleRemoveBasket = (id: string) => {
    setBasket((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveBasket(next);
      return next;
    });
  };

  const handleClearBasket = () => {
    setBasket([]);
    saveBasket([]);
  };

  const handleDownload = async (asIndividualFiles = false) => {
    if (!markdown.trim()) return;
    setExporting(true);
    try {
      await exportMarkdownDocument({
        markdown,
        meta: filenameMeta,
        imageUrls: doc?.imageUrls || [],
        options,
        asIndividualFiles,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#060b09] text-[#eff3ef]">
      {/* Compact Header (only essential controls) */}
      <Header
        doc={doc}
        wordCount={wordCount}
        estimatedTokens={estimatedTokens}
        chunkCount={chunks.length}
        loading={loading}
        pickerActive={pickerActive}
        menuOpen={menuOpen}
        hasCustomFilters={hasCustomFilters}
        onReExtract={() => runExtraction()}
        onToggleMenu={() => setMenuOpen((v) => !v)}
        onDisableAdapter={handleDisableAdapter}
      />

      {/* Floating Dropdown Panel for Modes, Presets & Options */}
      <ControlMenuDropdown
        open={menuOpen}
        options={options}
        pickerActive={pickerActive}
        onClose={() => setMenuOpen(false)}
        onModeChange={handleModeChange}
        onApplyPreset={(patch) => updateOptions(patch, true)}
        onChangeOptions={(patch, triggerExtract) =>
          updateOptions(patch, triggerExtract ?? true)
        }
      />

      {/* Ultra-slim Minimal View Tabs */}
      <nav
        aria-label="Vistas de contenido"
        className="flex items-center justify-between border-b border-emerald-900/45 bg-[#070e0b] px-3"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[11.5px] font-semibold transition ${
              activeTab === 'preview'
                ? 'border-[#d4af37] text-[#f5d36c]'
                : 'border-transparent text-[#7d9588] hover:text-[#d5e3da]'
            }`}
          >
            <BookOpenText weight="duotone" className="h-3.5 w-3.5" />
            <span>Vista Previa</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('raw')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[11.5px] font-semibold transition ${
              activeTab === 'raw'
                ? 'border-[#d4af37] text-[#f5d36c]'
                : 'border-transparent text-[#7d9588] hover:text-[#d5e3da]'
            }`}
          >
            <Code weight="duotone" className="h-3.5 w-3.5" />
            <span>Raw</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('basket')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[11.5px] font-semibold transition ${
              activeTab === 'basket'
                ? 'border-[#d4af37] text-[#f5d36c]'
                : 'border-transparent text-[#7d9588] hover:text-[#d5e3da]'
            }`}
          >
            <Stack weight="duotone" className="h-3.5 w-3.5" />
            <span>Sesión</span>
            <span
              className={`font-mono-code rounded-full px-1.5 py-0.2 text-[9.5px] font-bold ${
                basket.length > 0
                  ? 'bg-[#d4af37]/20 text-[#f5d36c]'
                  : 'bg-emerald-950/90 text-[#6c8578]'
              }`}
            >
              {basket.length}
            </span>
          </button>
        </div>

        {/* Subtle current-mode indicator pill */}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          title="Cambiar modo o preset"
          className="hidden items-center gap-1 rounded-full border border-emerald-900/60 bg-[#0c1812] px-2 py-0.5 text-[10px] font-medium text-[#8fa79a] transition hover:border-[#d4af37]/40 hover:text-[#f5d36c] min-[330px]:inline-flex"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>{MODE_LABELS[doc?.modeUsed || options.mode]}</span>
        </button>
      </nav>

      {/* Spacious Content Viewport (~82% vertical space) */}
      <main className="min-h-0 flex-1 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.06),transparent_55%)]">
        {activeTab === 'preview' && (
          <PreviewPane
            markdown={markdown}
            doc={doc}
            loading={loading}
            error={error}
            onDropPdfFile={handleDropPdfFile}
          />
        )}
        {activeTab === 'raw' && (
          <RawEditorPane markdown={markdown} chunks={chunks} onChange={setMarkdown} />
        )}
        {activeTab === 'basket' && (
          <BasketPane
            items={basket}
            onMove={handleMoveBasket}
            onRemove={handleRemoveBasket}
            onClear={handleClearBasket}
          />
        )}
      </main>

      {/* Slim Bottom Essential Bar */}
      <BottomActionBar
        hasContent={Boolean(markdown.trim())}
        smartFilename={smartFilename}
        wrapXmlForAi={options.wrapXmlForAi}
        copied={copied}
        addedToBasket={addedToBasket}
        exporting={exporting}
        chunkCount={chunks.length}
        imagePolicy={options.imagePolicy}
        onCopy={handleCopy}
        onAddToBasket={handleAddToBasket}
        onDownload={handleDownload}
      />
    </div>
  );
}
