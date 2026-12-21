import type { ExtractionOptions } from '../../types/extraction';
import { academicPdfAdapter } from './academicPdf';
import { docsAdapter } from './docs';
import { forumsAdapter } from './forums';
import { githubAdapter } from './github';
import { notionAdapter } from './notion';
import type { AdapterExtractOutput, SiteAdapter } from './types';

export const SITE_ADAPTERS: SiteAdapter[] = [
  academicPdfAdapter,
  githubAdapter,
  notionAdapter,
  forumsAdapter,
  docsAdapter,
];

export interface MatchedAdapterResult {
  adapter: SiteAdapter;
  output: AdapterExtractOutput;
}

export function findAndRunAdapter(
  doc: Document,
  url: URL,
  options: ExtractionOptions
): MatchedAdapterResult | null {
  if (!options.useAdapters) return null;

  for (const adapter of SITE_ADAPTERS) {
    if (options.disabledAdapterId && options.disabledAdapterId === adapter.id) {
      continue;
    }
    try {
      if (adapter.matches(url, doc)) {
        const output = adapter.extract(doc, url, options);
        if (output) {
          return { adapter, output };
        }
      }
    } catch (err) {
      console.warn(`[ContextMD] Adapter "${adapter.id}" failed, falling back:`, err);
    }
  }
  return null;
}

export type { SiteAdapter, AdapterExtractOutput } from './types';
