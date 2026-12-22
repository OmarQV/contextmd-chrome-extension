import React, { useMemo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  CloudArrowUp,
  FilePdf,
  Info,
  WarningCircle,
} from '@phosphor-icons/react';
import { renderMarkdownToRichHtml } from '../lib/previewRenderer';
import type { ExtractedDocument } from '../types/extraction';

interface PreviewPaneProps {
  markdown: string;
  doc: ExtractedDocument | null;
  loading: boolean;
  error: string | null;
  onDropPdfFile: (file: File) => void;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  markdown,
  doc,
  loading,
  error,
  onDropPdfFile,
}) => {
  const [showMeta, setShowMeta] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { frontmatter, html: safeHtml } = useMemo(
    () => renderMarkdownToRichHtml(markdown),
    [markdown]
  );

  const handleFileList = (files: FileList | null) => {
    const file = files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      onDropPdfFile(file);
    }
  };

  const handleArticleClick = (e: React.MouseEvent<HTMLElement>) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.ctxmd-copy-code');
    if (!btn) return;
    const encoded = btn.getAttribute('data-code');
    if (!encoded) return;
    const codeText = decodeURIComponent(encoded);
    navigator.clipboard
      .writeText(codeText)
      .then(() => {
        const prev = btn.textContent;
        btn.textContent = '¡Copiado!';
        btn.classList.add('is-copied');
        setTimeout(() => {
          btn.textContent = prev || 'Copiar';
          btn.classList.remove('is-copied');
        }, 1500);
      })
      .catch(() => {
        // Ignore clipboard errors
      });
  };

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-900 border-t-[#f5d36c]" />
        <p className="font-display text-xs font-medium text-[#b5c9bd]">
          Extrayendo y estructurando contexto...
        </p>
      </div>
    );
  }

  if (doc?.isPdf && doc.pdfError) {
    return (
      <div className="space-y-4 p-4">
        <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-3.5 text-xs text-[#f7e7b4]">
          <div className="flex items-start gap-2.5">
            <WarningCircle weight="duotone" className="mt-0.5 h-5 w-5 shrink-0 text-[#f5d36c]" />
            <div className="space-y-1.5">
              <p className="font-display font-semibold text-[#fef3c7]">
                {doc.pdfError === 'parse-error' ? 'No se pudo leer el contenido del PDF' : 'PDF restringido por permisos locales / CORS'}
              </p>
              <p className="leading-relaxed text-[#e8d9a8]">
                {doc.pdfError === 'parse-error' ? 'El archivo puede estar dañado, protegido o tener un formato incompatible. Prueba con una copia local válida.' : <>En <strong>chrome://extensions</strong> → <strong>ContextMD</strong> →{' '}
                <strong>Detalles</strong>, activa{' '}
                <em>&ldquo;Permitir acceso a las URL de archivo&rdquo;</em>, o arrastra el PDF
                aquí para procesarlo 100% en local:</>}
              </p>
            </div>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileList(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragOver
              ? 'border-[#f5d36c] bg-[#d4af37]/12 text-[#fef3c7]'
              : 'border-emerald-800/70 bg-[#0b1611] text-[#8ca396] hover:border-[#d4af37]/60 hover:text-white'
          }`}
        >
          <CloudArrowUp weight="duotone" className="h-8 w-8 text-[#f5d36c]" />
          <p className="font-display text-xs font-semibold text-[#e6efe9]">
            Arrastra un PDF aquí o haz clic para seleccionarlo
          </p>
          <p className="text-[11px] text-[#6d8478]">
            Motor pdfjs-dist local · Privacidad total sin subir archivos
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => handleFileList(e.target.files)}
          />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 p-4">
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/35 p-3.5 text-xs text-rose-200">
          <div className="flex items-start gap-2.5">
            <WarningCircle weight="duotone" className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <p className="font-display font-semibold text-rose-100">
                No se pudo extraer esta pestaña
              </p>
              <p className="text-rose-200/85">{error}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-900/70 bg-[#0d1a14] px-3 py-2 text-xs font-medium text-[#cfe0d6] transition hover:border-[#d4af37]/50 hover:text-white"
        >
          <FilePdf weight="duotone" className="h-4 w-4 text-[#f5d36c]" />
          <span>Cargar un archivo PDF local...</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => handleFileList(e.target.files)}
        />
      </div>
    );
  }

  if (!markdown.trim()) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[#7d9588]">
        <Info weight="duotone" className="h-7 w-7 text-emerald-500/60" />
        <p className="font-display font-semibold text-[#c9dbd0]">Sin contenido extraído todavía</p>
        <p className="max-w-[260px] text-[#6d8578]">
          Pulsa el botón de recarga o elige <strong>Selector</strong> en <strong>Opciones</strong>{' '}
          para marcar bloques exactos en la página.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      {frontmatter && (
        <div className="mb-4 rounded-xl border border-emerald-900/60 bg-[#0b1611]/90">
          <button
            type="button"
            onClick={() => setShowMeta((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-[#9eb4a8] transition hover:text-[#f5d36c]"
          >
            <span className="flex items-center gap-1.5">
              {showMeta ? (
                <CaretDown weight="bold" className="h-3.5 w-3.5 text-[#f5d36c]" />
              ) : (
                <CaretRight weight="bold" className="h-3.5 w-3.5 text-emerald-500/80" />
              )}
              <span className="font-display font-medium">Metadatos YAML Frontmatter</span>
            </span>
            <span className="font-mono-code text-[10px] text-[#6f877a]">
              {frontmatter.split('\n').length} campos
            </span>
          </button>
          {showMeta && (
            <pre className="font-mono-code overflow-x-auto border-t border-emerald-900/50 px-3 py-2.5 text-[11px] leading-relaxed text-[#a7f3d0]">
              {frontmatter}
            </pre>
          )}
        </div>
      )}

      <article
        onClick={handleArticleClick}
        className="ctxmd-prose"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    </div>
  );
};
