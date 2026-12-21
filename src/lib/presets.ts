import type { ExtractionOptions, PresetDefinition, PresetId } from '../types/extraction';

export const PRESETS: PresetDefinition[] = [
  {
    id: 'research',
    label: 'Investigación / Tesis',
    shortLabel: 'Tesis',
    description:
      'Modo Inteligente, adaptadores activos, YAML frontmatter académico completo, links como referencias al pie [1] e imágenes con URL absoluta.',
    patch: {
      mode: 'smart',
      useAdapters: true,
      disabledAdapterId: null,
      includeFrontmatter: true,
      academicFrontmatter: true,
      linkPolicy: 'footnotes',
      imagePolicy: 'url-alt',
      expandDetails: true,
      stripTrackingParams: true,
    },
  },
  {
    id: 'dev-docs',
    label: 'Desarrollo / Docs',
    shortLabel: 'Dev / Docs',
    description:
      'Modo Inteligente con adaptadores (GitHub, Docusaurus, Mintlify, etc.), código con lenguaje intacto, links inline e imágenes solo como [Imagen: alt].',
    patch: {
      mode: 'smart',
      useAdapters: true,
      disabledAdapterId: null,
      includeFrontmatter: true,
      academicFrontmatter: false,
      linkPolicy: 'inline',
      imagePolicy: 'alt-only',
      expandDetails: true,
      stripTrackingParams: true,
    },
  },
  {
    id: 'commercial',
    label: 'Comercial / Pricing',
    shortLabel: 'Pricing',
    description:
      'Página Completa Limpia para preservar planes, tarjetas de precios en columnas, badges y tablas comparativas sin recortes.',
    patch: {
      mode: 'full-clean',
      useAdapters: false,
      disabledAdapterId: null,
      includeFrontmatter: true,
      academicFrontmatter: false,
      linkPolicy: 'inline',
      imagePolicy: 'alt-only',
      expandDetails: true,
      stripTrackingParams: true,
    },
  },
];

export function detectActivePreset(options: ExtractionOptions): PresetId {
  for (const preset of PRESETS) {
    const matches = Object.entries(preset.patch).every(([key, value]) => {
      if (key === 'disabledAdapterId') return true;
      return options[key as keyof ExtractionOptions] === value;
    });
    if (matches) return preset.id;
  }
  return 'custom';
}
