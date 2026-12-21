import React, { useEffect, useRef } from 'react';
import {
  Brain,
  Code,
  Crosshair,
  FileText,
  GraduationCap,
  Tag,
  TerminalWindow,
  X,
} from '@phosphor-icons/react';
import { PRESETS, detectActivePreset } from '../lib/presets';
import type {
  ChunkLimitTokens,
  ExtractionMode,
  ExtractionOptions,
  ImagePolicy,
  LinkPolicy,
} from '../types/extraction';

interface ControlMenuDropdownProps {
  open: boolean;
  options: ExtractionOptions;
  pickerActive: boolean;
  onClose: () => void;
  onModeChange: (mode: ExtractionMode) => void;
  onApplyPreset: (patch: Partial<ExtractionOptions>) => void;
  onChangeOptions: (patch: Partial<ExtractionOptions>, triggerExtract?: boolean) => void;
}

const MODES: { id: ExtractionMode; label: string; hint: string; icon: React.ReactNode }[] = [
  {
    id: 'smart',
    label: 'Inteligente',
    hint: 'Artículos, papers, blogs y docs',
    icon: <Brain weight="duotone" className="h-4 w-4" />,
  },
  {
    id: 'full-clean',
    label: 'Completa',
    hint: 'Precios, tarjetas y tablas GFM',
    icon: <FileText weight="duotone" className="h-4 w-4" />,
  },
  {
    id: 'selection',
    label: 'Selector',
    hint: 'Clic directo sobre bloques',
    icon: <Crosshair weight="duotone" className="h-4 w-4" />,
  },
];

const PRESET_ICONS: Record<string, React.ReactNode> = {
  research: <GraduationCap weight="duotone" className="h-3.5 w-3.5" />,
  'dev-docs': <TerminalWindow weight="duotone" className="h-3.5 w-3.5" />,
  commercial: <Tag weight="duotone" className="h-3.5 w-3.5" />,
};

const IMAGE_POLICIES: { value: ImagePolicy; label: string }[] = [
  { value: 'url-alt', label: 'URL absoluta + Alt' },
  { value: 'alt-only', label: 'Solo [Imagen: alt]' },
  { value: 'omit', label: 'Omitir imágenes' },
  { value: 'zip-offline', label: 'ZIP offline (/assets)' },
];

const LINK_POLICIES: { value: LinkPolicy; label: string }[] = [
  { value: 'inline', label: 'Inline limpios' },
  { value: 'footnotes', label: 'Referencias al pie [1]' },
  { value: 'text-only', label: 'Solo texto' },
];

const CHUNK_LIMITS: { value: ChunkLimitTokens; label: string }[] = [
  { value: 0, label: 'Sin dividir (1 archivo .md)' },
  { value: 8000, label: '8K tokens por archivo' },
  { value: 16000, label: '16K tokens por archivo' },
  { value: 32000, label: '32K tokens por archivo' },
];

export const ControlMenuDropdown: React.FC<ControlMenuDropdownProps> = ({
  open,
  options,
  pickerActive,
  onClose,
  onModeChange,
  onApplyPreset,
  onChangeOptions,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const activePreset = detectActivePreset(options);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40" aria-label="Menú de configuración">
      {/* Subtle darkened backdrop to close on outside click */}
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Floating Doomsday Obsidian + Gold Popover Panel */}
      <div
        ref={panelRef}
        className="absolute top-[56px] right-2.5 left-2.5 mx-auto max-h-[calc(100vh-80px)] max-w-[420px] overflow-y-auto rounded-2xl border border-[#d4af37]/35 bg-[#0a1510]/98 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.75),0_0_24px_rgba(16,185,129,0.12)] backdrop-blur-xl"
      >
        <div className="mb-3 flex items-center justify-between border-b border-emerald-900/50 pb-2">
          <span className="font-display text-xs font-semibold tracking-wide text-[#f5d36c] uppercase">
            Control de Extracción
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar opciones"
            className="rounded-md p-1 text-[#7e9689] transition hover:bg-emerald-950 hover:text-white"
          >
            <X weight="bold" className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 1. Extraction Mode */}
        <div className="mb-3.5">
          <p className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-[#7f988a] uppercase">
            Modo de Motor
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {MODES.map((m) => {
              const isActive = options.mode === m.id;
              const isPicking = m.id === 'selection' && pickerActive;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => {
                    onModeChange(m.id);
                    if (m.id === 'selection') onClose();
                  }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                    isPicking
                      ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f5d36c]'
                      : isActive
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200 shadow-[inset_0_1px_0_rgba(110,231,183,0.18)]'
                        : 'border-emerald-950/80 bg-[#0d1b15] text-[#90a79a] hover:border-emerald-700/60 hover:text-white'
                  }`}
                >
                  <span className={isActive || isPicking ? 'text-[#f5d36c]' : 'text-emerald-500/75'}>
                    {m.icon}
                  </span>
                  <span>{isPicking ? 'Eligiendo' : m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Quick Presets */}
        <div className="mb-3.5">
          <p className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-[#7f988a] uppercase">
            Presets Rápidos
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((preset) => {
              const selected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => {
                    onApplyPreset(preset.patch);
                    onClose();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                    selected
                      ? 'border-[#d4af37]/70 bg-[#d4af37]/16 text-[#f5d36c]'
                      : 'border-emerald-900/60 bg-[#0d1b15] text-[#9eb4a8] hover:border-[#d4af37]/40 hover:text-white'
                  }`}
                >
                  {PRESET_ICONS[preset.id]}
                  <span>{preset.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Policies (Images, Links, Smart Chunking) */}
        <div className="mb-3.5 space-y-2.5 text-[11.5px]">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-medium text-[#8ba396]">Imágenes</span>
              <select
                value={options.imagePolicy}
                onChange={(e) =>
                  onChangeOptions({ imagePolicy: e.target.value as ImagePolicy }, true)
                }
                className="rounded-lg border border-emerald-900/70 bg-[#0d1b15] px-2.5 py-1.5 text-[11.5px] text-[#e4ece6] focus:border-[#d4af37] focus:outline-none"
              >
                {IMAGE_POLICIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-medium text-[#8ba396]">Enlaces</span>
              <select
                value={options.linkPolicy}
                onChange={(e) =>
                  onChangeOptions({ linkPolicy: e.target.value as LinkPolicy }, true)
                }
                className="rounded-lg border border-emerald-900/70 bg-[#0d1b15] px-2.5 py-1.5 text-[11.5px] text-[#e4ece6] focus:border-[#d4af37] focus:outline-none"
              >
                {LINK_POLICIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] font-medium text-[#8ba396]">
              Smart Chunking (dividir archivos grandes)
            </span>
            <select
              value={options.chunkLimitTokens}
              onChange={(e) =>
                onChangeOptions(
                  { chunkLimitTokens: Number(e.target.value) as ChunkLimitTokens },
                  false
                )
              }
              className="rounded-lg border border-emerald-900/70 bg-[#0d1b15] px-2.5 py-1.5 text-[11.5px] text-[#e4ece6] focus:border-[#d4af37] focus:outline-none"
            >
              {CHUNK_LIMITS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* 4. Switches */}
        <div className="space-y-2 border-t border-emerald-900/50 pt-3 text-[11.5px]">
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-[#c8d9cf]">
              <input
                type="checkbox"
                checked={options.useAdapters}
                onChange={(e) =>
                  onChangeOptions(
                    { useAdapters: e.target.checked, disabledAdapterId: null },
                    true
                  )
                }
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              <span>Adaptadores pro</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-[#c8d9cf]">
              <input
                type="checkbox"
                checked={options.includeFrontmatter}
                onChange={(e) =>
                  onChangeOptions({ includeFrontmatter: e.target.checked }, true)
                }
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              <span>YAML Frontmatter</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-[#c8d9cf]">
              <input
                type="checkbox"
                checked={options.expandDetails}
                onChange={(e) =>
                  onChangeOptions({ expandDetails: e.target.checked }, true)
                }
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              <span>Abrir &lt;details&gt;</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-[#c8d9cf]">
              <input
                type="checkbox"
                checked={options.stripTrackingParams}
                onChange={(e) =>
                  onChangeOptions({ stripTrackingParams: e.target.checked }, true)
                }
                className="h-3.5 w-3.5 rounded accent-emerald-500"
              />
              <span>Limpiar utm_*</span>
            </label>
          </div>

          <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg border border-[#d4af37]/20 bg-[#0d1a14] px-2.5 py-2 text-[#e6d598]">
            <input
              type="checkbox"
              checked={options.wrapXmlForAi}
              onChange={(e) =>
                onChangeOptions({ wrapXmlForAi: e.target.checked }, false)
              }
              className="h-3.5 w-3.5 rounded accent-[#d4af37]"
            />
            <Code weight="duotone" className="h-3.5 w-3.5 text-[#f5d36c]" />
            <span>Envolver en &lt;context_document&gt; al copiar</span>
          </label>
        </div>
      </div>
    </div>
  );
};
