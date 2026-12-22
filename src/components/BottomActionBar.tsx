import React from 'react';
import {
  CheckCircle,
  Copy,
  DownloadSimple,
  FileMd,
  FolderSimplePlus,
} from '@phosphor-icons/react';
import type { ImagePolicy } from '../types/extraction';

interface BottomActionBarProps {
  hasContent: boolean;
  basketDisabled: boolean;
  smartFilename: string;
  wrapXmlForAi: boolean;
  copied: boolean;
  addedToBasket: boolean;
  exporting: boolean;
  chunkCount: number;
  imagePolicy: ImagePolicy;
  onCopy: () => void;
  onAddToBasket: () => void;
  onDownload: (individual?: boolean) => void;
}

export const BottomActionBar: React.FC<BottomActionBarProps> = ({
  hasContent,
  basketDisabled,
  smartFilename,
  wrapXmlForAi,
  copied,
  addedToBasket,
  exporting,
  chunkCount,
  imagePolicy,
  onCopy,
  onAddToBasket,
  onDownload,
}) => {
  const downloadLabel =
    imagePolicy === 'zip-offline'
      ? 'ZIP + Imgs'
      : chunkCount > 1
        ? `ZIP (${chunkCount})`
        : 'Descargar';

  return (
    <footer className="border-t border-emerald-900/50 bg-[#08110d]/95 px-3 py-2 backdrop-blur-md">
      {/* Subtle 1-line smart filename preview */}
      {hasContent && (
        <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5 text-[10px] text-[#748d7f]">
          <div className="flex min-w-0 items-center gap-1" title={`Archivo: ${smartFilename}`}>
            <FileMd weight="duotone" className="h-3 w-3 shrink-0 text-[#d4af37]" />
            <span className="font-mono-code truncate text-[#97b0a2]">{smartFilename}</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {wrapXmlForAi && (
              <span className="rounded bg-[#d4af37]/15 px-1.5 py-0.2 font-mono-code text-[9.5px] font-semibold text-[#f5d36c]">
                XML IA
              </span>
            )}
            {chunkCount > 1 && imagePolicy !== 'zip-offline' && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => onDownload(true)}
                className="font-medium text-emerald-400 underline underline-offset-2 hover:text-[#f5d36c]"
              >
                Bajar sueltos
              </button>
            )}
          </div>
        </div>
      )}

      {/* Clean 3-button essential action row */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={!hasContent}
          onClick={onCopy}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition disabled:opacity-40 ${
            copied
              ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
              : 'doom-btn-gold'
          }`}
        >
          {copied ? (
            <CheckCircle weight="duotone" className="h-4 w-4 text-emerald-300" />
          ) : (
            <Copy weight="duotone" className="h-4 w-4" />
          )}
          <span>{copied ? 'Copiado' : 'Copiar MD'}</span>
        </button>

        <button
          type="button"
          disabled={!hasContent || basketDisabled}
          onClick={onAddToBasket}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[12px] font-medium transition disabled:opacity-40 ${
            addedToBasket
              ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-200'
              : 'border-emerald-900/75 bg-[#0e1b15] text-[#d5e3da] hover:border-[#d4af37]/45 hover:bg-[#13261d] hover:text-white'
          }`}
        >
          {addedToBasket ? (
            <CheckCircle weight="duotone" className="h-4 w-4 text-emerald-300" />
          ) : (
            <FolderSimplePlus weight="duotone" className="h-4 w-4 text-[#e5c454]" />
          )}
          <span>{addedToBasket ? 'Guardada' : '+ Sesión'}</span>
        </button>

        <button
          type="button"
          disabled={!hasContent || exporting}
          onClick={() => onDownload(false)}
          title={`Descargar ${smartFilename}`}
          className="doom-btn-emerald inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition disabled:opacity-40"
        >
          <DownloadSimple weight="duotone" className="h-4 w-4 text-emerald-300" />
          <span className="truncate">{exporting ? 'Creando...' : downloadLabel}</span>
        </button>
      </div>
    </footer>
  );
};
