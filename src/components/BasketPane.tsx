import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle,
  Copy,
  DownloadSimple,
  FolderSimplePlus,
  Trash,
} from '@phosphor-icons/react';
import { buildContextPackMarkdown, exportContextBasket } from '../lib/exporter';
import type { BasketItem } from '../types/extraction';

interface BasketPaneProps {
  items: BasketItem[];
  saving: boolean;
  onNotice: (message: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

export const BasketPane: React.FC<BasketPaneProps> = ({
  items,
  saving,
  onNotice,
  onMove,
  onRemove,
  onClear,
}) => {
  const [copiedPack, setCopiedPack] = useState(false);

  const totalWords = items.reduce((acc, item) => acc + item.wordCount, 0);
  const totalTokens = items.reduce((acc, item) => acc + item.estimatedTokens, 0);

  const handleCopyPack = async () => {
    const md = buildContextPackMarkdown(items);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedPack(true);
      setTimeout(() => setCopiedPack(false), 1800);
    } catch {
      onNotice('No se pudo copiar la sesión. Prueba a descargar el Pack.');
    }
  };

  if (items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="rounded-2xl border border-[#d4af37]/30 bg-[#0c1913] p-3.5 text-[#f5d36c]">
          <FolderSimplePlus weight="duotone" className="h-7 w-7" />
        </span>
        <p className="font-display text-xs font-semibold text-[#e5efe8]">
          Tu sesión multi-página está vacía
        </p>
        <p className="max-w-[270px] text-[11.5px] leading-relaxed text-[#7c9487]">
          Pulsa <strong className="text-[#f5d36c]">+ Sesión</strong> abajo para acumular varias
          pestañas y consolidarlas en un solo archivo con Índice automático.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-emerald-900/50 bg-[#0b1611] px-3.5 py-2.5 text-[11.5px]">
        <div>
          <span className="font-display font-semibold text-[#eef4f0]">
            {items.length} {items.length === 1 ? 'página acumulada' : 'páginas acumuladas'}
          </span>
          <p className="font-mono-code text-[10.5px] text-[#8ba396]">
            {totalWords.toLocaleString()} pal. ·{' '}
            <span className="text-[#e7c762]">~{totalTokens.toLocaleString()} tokens</span>
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={onClear}
          className="rounded-lg px-2 py-1 text-[11px] font-medium text-rose-400 transition hover:bg-rose-500/15"
        >
          Vaciar todo
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {items.map((item, idx) => (
          <div
            key={item.id}
            className="flex items-start justify-between gap-2 rounded-xl border border-emerald-900/55 bg-[#0c1813] p-2.5 transition hover:border-[#d4af37]/35"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono-code inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#d4af37]/35 bg-[#d4af37]/15 text-[10px] font-bold text-[#f5d36c]">
                  {idx + 1}
                </span>
                <p
                  className="font-display truncate text-xs font-semibold text-[#edf3ef]"
                  title={item.title}
                >
                  {item.title}
                </p>
              </div>
              <p className="mt-1 truncate text-[10.5px] text-[#7c9487]" title={item.url}>
                {item.siteName} · ~{item.estimatedTokens.toLocaleString()} tok.
                {item.adapterName ? ` · ${item.adapterName}` : ''}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                disabled={saving || idx === 0}
                onClick={() => onMove(idx, -1)}
                title="Subir"
                className="rounded-md p-1 text-[#8ba396] hover:bg-emerald-950 hover:text-white disabled:opacity-30"
              >
                <ArrowUp weight="bold" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={saving || idx === items.length - 1}
                onClick={() => onMove(idx, 1)}
                title="Bajar"
                className="rounded-md p-1 text-[#8ba396] hover:bg-emerald-950 hover:text-white disabled:opacity-30"
              >
                <ArrowDown weight="bold" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => onRemove(item.id)}
                title="Quitar"
                className="rounded-md p-1 text-[#8ba396] hover:bg-rose-500/15 hover:text-rose-400"
              >
                <Trash weight="duotone" className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-emerald-900/50 bg-[#08110d] p-3">
        <button
          type="button"
          onClick={handleCopyPack}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-900/75 bg-[#0e1b15] px-3 py-2 text-xs font-semibold text-[#d5e3da] transition hover:border-[#d4af37]/45 hover:text-white"
        >
          {copiedPack ? (
            <>
              <CheckCircle weight="duotone" className="h-4 w-4 text-emerald-400" />
              <span className="text-emerald-300">Pack copiado</span>
            </>
          ) : (
            <>
              <Copy weight="duotone" className="h-4 w-4 text-[#f5d36c]" />
              <span>Copiar Pack</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={async () => {
            try {
              await exportContextBasket(items);
              onNotice('Descarga del Pack iniciada en Chrome.');
            } catch {
              onNotice('No se pudo iniciar la descarga del Pack.');
            }
          }}
          className="doom-btn-gold inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition"
        >
          <DownloadSimple weight="duotone" className="h-4 w-4" />
          <span>Descargar Pack</span>
        </button>
      </div>
    </div>
  );
};
