import React from 'react';
import {
  ArrowsClockwise,
  CaretDown,
  Crosshair,
  GlobeHemisphereWest,
  SlidersHorizontal,
  Sparkle,
  Stack,
  X,
} from '@phosphor-icons/react';
import type { ExtractedDocument } from '../types/extraction';

interface HeaderProps {
  doc: ExtractedDocument | null;
  wordCount: number;
  estimatedTokens: number;
  chunkCount: number;
  loading: boolean;
  pickerActive: boolean;
  menuOpen: boolean;
  hasCustomFilters: boolean;
  onReExtract: () => void;
  onToggleMenu: () => void;
  onDisableAdapter: (adapterId: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  doc,
  wordCount,
  estimatedTokens,
  chunkCount,
  loading,
  pickerActive,
  menuOpen,
  hasCustomFilters,
  onReExtract,
  onToggleMenu,
  onDisableAdapter,
}) => {
  return (
    <header className="relative z-30 border-b border-emerald-900/50 bg-[#08110d]/95 px-3.5 py-2.5 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2.5">
        {/* Left: Emblem + Title + Compact Meta */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div
            title="ContextMD"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/45 bg-gradient-to-br from-[#0e291d] via-[#091b13] to-[#060e0b] shadow-[0_0_16px_rgba(16,185,129,0.16)]"
          >
            <Sparkle weight="duotone" className="h-4 w-4 text-[#f5d36c]" />
          </div>

          <div className="min-w-0 flex-1">
            <h1
              className="font-display truncate text-[13.5px] font-semibold tracking-tight text-[#f4f7f4]"
              title={doc?.title || 'Esperando página activa...'}
            >
              {doc?.title || 'ContextMD'}
            </h1>

            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-[#8da397]">
              {doc?.siteName && (
                <span className="inline-flex max-w-[115px] items-center gap-1 truncate text-[#a6bbb0]">
                  <GlobeHemisphereWest weight="duotone" className="h-3 w-3 shrink-0 text-emerald-400/80" />
                  <span className="truncate">{doc.siteName}</span>
                </span>
              )}

              {wordCount > 0 && (
                <>
                  <span className="text-emerald-800">•</span>
                  <span className="font-mono-code text-[10px]">
                    <strong className="font-medium text-[#d5e3da]">{wordCount.toLocaleString()}</strong> pal.
                    <span className="mx-1 text-emerald-800">/</span>
                    <strong className="font-medium text-[#e7c762]">
                      ~{estimatedTokens.toLocaleString()}
                    </strong>{' '}
                    tok.
                  </span>
                </>
              )}

              {chunkCount > 1 && (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#d4af37]/15 px-1.5 py-0.2 font-mono-code text-[9.5px] font-semibold text-[#f5d36c]">
                  <Stack weight="duotone" className="h-2.5 w-2.5" />
                  {chunkCount}p
                </span>
              )}

              {doc?.adapterId && doc.adapterName && (
                <button
                  type="button"
                  onClick={() => onDisableAdapter(doc.adapterId!)}
                  title="Adaptador especializado activo — clic para cambiar al motor genérico"
                  className="group inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-1.5 py-0.2 text-[9.5px] font-semibold text-emerald-300 transition hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  <span>{doc.adapterName}</span>
                  <X weight="bold" className="h-2.5 w-2.5 opacity-75 group-hover:opacity-100" />
                </button>
              )}

              {pickerActive && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-1.5 py-0.2 text-[9.5px] font-semibold text-[#f5d36c]">
                  <Crosshair weight="bold" className="h-2.5 w-2.5" />
                  Selector activo
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: ONLY 2 essential controls (Re-extract + Options Dropdown) */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onReExtract}
            disabled={loading}
            title="Re-extraer página actual"
            aria-label="Re-extraer página actual"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-900/70 bg-[#0e1b15] text-[#a7bdb1] transition hover:border-emerald-500/50 hover:bg-[#13261d] hover:text-emerald-200 disabled:opacity-40"
          >
            <ArrowsClockwise
              weight="bold"
              className={`h-4 w-4 ${loading ? 'animate-spin text-[#f5d36c]' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={onToggleMenu}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            title="Modos, presets y opciones de extracción"
            className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold transition ${
              menuOpen
                ? 'border-[#d4af37]/70 bg-[#14251c] text-[#f5d36c] shadow-[0_0_16px_rgba(212,175,55,0.16)]'
                : 'border-emerald-900/70 bg-[#0e1b15] text-[#d5e3da] hover:border-[#d4af37]/45 hover:bg-[#13261d] hover:text-white'
            }`}
          >
            <SlidersHorizontal weight="duotone" className="h-4 w-4 text-[#e5c454]" />
            <span className="hidden min-[340px]:inline">Opciones</span>
            <CaretDown
              weight="bold"
              className={`h-3 w-3 transition-transform duration-150 ${menuOpen ? 'rotate-180 text-[#f5d36c]' : 'text-[#7e9689]'}`}
            />
            {hasCustomFilters && !menuOpen && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#d4af37] ring-2 ring-[#08110d]" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
