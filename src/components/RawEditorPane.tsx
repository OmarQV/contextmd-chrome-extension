import React from 'react';
import { Stack } from '@phosphor-icons/react';
import type { MarkdownChunk } from '../types/extraction';

interface RawEditorPaneProps {
  markdown: string;
  chunks: MarkdownChunk[];
  tokenLimit: number;
  onChange: (nextMarkdown: string) => void;
}

export const RawEditorPane: React.FC<RawEditorPaneProps> = ({
  markdown,
  chunks,
  tokenLimit,
  onChange,
}) => {
  return (
    <div className="flex h-full flex-col">
      {(chunks.length > 1 || (tokenLimit > 0 && chunks.some((chunk) => chunk.estimatedTokens > tokenLimit))) && (
        <div className="border-b border-[#d4af37]/25 bg-[#121c13] px-3.5 py-2">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#f5d36c]">
            <Stack weight="duotone" className="h-3.5 w-3.5" />
            <span>Smart Chunking: {chunks.length} archivos .md</span>
          </div>
          {tokenLimit > 0 && chunks.some((chunk) => chunk.estimatedTokens > tokenLimit) && (
            <p className="mb-1 text-[10px] text-[#f5d36c]">El objetivo es aproximado; se conservan los bloques largos completos.</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {chunks.map((chunk) => (
              <span
                key={chunk.filename}
                title={chunk.filename}
                className="font-mono-code rounded border border-[#d4af37]/30 bg-[#09120d] px-2 py-0.5 text-[10px] text-[#d6e4dc]"
              >
                P{chunk.part}/{chunk.totalParts} · ~{chunk.estimatedTokens.toLocaleString()} tok
              </span>
            ))}
          </div>
        </div>
      )}

      <textarea
        value={markdown}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        aria-label="Editor Markdown Raw"
        placeholder="# Markdown editable..."
        className="font-mono-code h-full w-full flex-1 resize-none bg-[#050a08] p-4 text-[12px] leading-relaxed text-[#dbe8e0] placeholder-[#486054] focus:outline-none"
      />
    </div>
  );
};
