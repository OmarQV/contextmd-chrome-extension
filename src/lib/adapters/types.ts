import type { AcademicMetadata, ExtractionOptions } from '../../types/extraction';

export interface AdapterExtractOutput {
  title?: string;
  author?: string;
  published?: string;
  siteName?: string;
  /** Either return HTML to pass through our Turndown policies, OR pre-built Markdown directly. */
  html?: string;
  markdown?: string;
  imageUrls?: string[];
  academic?: AcademicMetadata;
  isPdf?: boolean;
}

export interface SiteAdapter {
  id: string;
  name: string;
  matches: (url: URL, doc: Document) => boolean;
  extract: (doc: Document, url: URL, options: ExtractionOptions) => AdapterExtractOutput | null;
}
