export type ExtractionMode = 'smart' | 'full-clean' | 'selection';
export type ImagePolicy = 'url-alt' | 'alt-only' | 'omit' | 'zip-offline';
export type LinkPolicy = 'inline' | 'footnotes' | 'text-only';
export type PresetId = 'research' | 'dev-docs' | 'commercial' | 'custom';
export type ChunkLimitTokens = 0 | 8000 | 16000 | 32000;

export interface ExtractionOptions {
  mode: ExtractionMode;
  useAdapters: boolean;
  disabledAdapterId?: string | null;
  imagePolicy: ImagePolicy;
  linkPolicy: LinkPolicy;
  includeFrontmatter: boolean;
  academicFrontmatter: boolean;
  expandDetails: boolean;
  stripTrackingParams: boolean;
  chunkLimitTokens: ChunkLimitTokens;
  wrapXmlForAi: boolean;
  customSelector?: string;
}

export interface AcademicMetadata {
  doi?: string;
  arxivId?: string;
  journal?: string;
  abstract?: string;
  authors?: string[];
  keywords?: string[];
  extraFrontmatter?: Record<string, string | string[]>;
}

export interface ExtractedDocument {
  title: string;
  url: string;
  author: string;
  published: string;
  siteName: string;
  capturedAt: string;
  markdown: string;
  wordCount: number;
  estimatedTokens: number;
  imageUrls: string[];
  modeUsed: ExtractionMode;
  fallbackTriggered?: boolean;
  adapterId?: string | null;
  adapterName?: string | null;
  isPdf?: boolean;
  pdfError?: 'cors-or-file-access' | 'parse-error' | null;
  selectedBlockCount?: number;
  academic?: AcademicMetadata;
}

export interface MarkdownChunk {
  filename: string;
  part: number;
  totalParts: number;
  content: string;
  estimatedTokens: number;
}

export interface BasketItem {
  id: string;
  title: string;
  url: string;
  siteName: string;
  capturedAt: string;
  markdown: string;
  wordCount: number;
  estimatedTokens: number;
  adapterName?: string | null;
  modeUsed: ExtractionMode;
}

export interface PresetDefinition {
  id: Exclude<PresetId, 'custom'>;
  label: string;
  shortLabel: string;
  description: string;
  patch: Partial<ExtractionOptions>;
}

export type ContentMessage =
  | { type: 'CTXMD_PING' }
  | { type: 'CTXMD_EXTRACT'; options: ExtractionOptions }
  | { type: 'CTXMD_START_PICKER'; options: ExtractionOptions }
  | { type: 'CTXMD_STOP_PICKER' }
  | { type: 'CTXMD_EXTRACT_SELECTED'; options: ExtractionOptions };

export type PickerEventMessage =
  | { type: 'CTXMD_PICKER_UPDATED'; count: number; document?: ExtractedDocument; finished?: boolean }
  | { type: 'CTXMD_PICKER_CANCELLED' };

export const DEFAULT_OPTIONS: ExtractionOptions = {
  mode: 'smart',
  useAdapters: true,
  disabledAdapterId: null,
  imagePolicy: 'url-alt',
  linkPolicy: 'inline',
  includeFrontmatter: true,
  academicFrontmatter: false,
  expandDetails: true,
  stripTrackingParams: true,
  chunkLimitTokens: 0,
  wrapXmlForAi: false,
};
