import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
    optimizeDeps: {
      exclude: ['pdfjs-dist'],
    },
  }),
  manifest: {
    name: 'ContextMD — Web to Markdown para IA',
    description:
      'Extrae contenido limpio de cualquier página web en Markdown estructurado con previsualización en vivo, adaptadores especializados y Smart Chunking.',
    version: '1.0.1',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'storage', 'downloads'],
    action: {
      default_title: 'Abrir ContextMD (Alt+Shift+M)',
    },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: 'Alt+Shift+M',
          mac: 'Alt+Shift+M',
        },
        description: 'Abrir panel lateral de ContextMD',
      },
    },
  },
});
