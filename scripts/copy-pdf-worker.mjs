import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

const candidates = [
  resolve(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
  resolve(root, 'node_modules/pdfjs-dist/build/pdf.worker.mjs'),
];

const source = candidates.find((p) => existsSync(p));
if (!source) {
  console.error('[ContextMD] Could not find pdfjs-dist worker in node_modules/pdfjs-dist/build/');
  process.exit(1);
}

const publicDir = resolve(root, 'public');
mkdirSync(publicDir, { recursive: true });
const target = resolve(publicDir, 'pdf.worker.min.mjs');
copyFileSync(source, target);
console.log(`[ContextMD] Bundled local PDF worker -> public/pdf.worker.min.mjs`);
