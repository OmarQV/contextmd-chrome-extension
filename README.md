# ContextMD — Web to Markdown para IA (Chrome Manifest V3)

Extensión profesional para Google Chrome construida con **WXT + React + TypeScript + Tailwind CSS v4** sobre el estándar **Manifest V3** y **Chrome Side Panel API**.

Extrae el contenido limpio y estructurado de cualquier página web (artículos, documentación técnica, repositorios de GitHub, páginas de Notion, papers académicos/PDFs, foros y páginas comerciales de precios con tarjetas en columnas), eliminando publicidad, banners de cookies y ruido, para generar uno o varios archivos `.md` listos como contexto para LLMs, tesis, monografías o desarrollo de software.

---

## Instalación en Google Chrome (Modo Desarrollador)

1. Compila la extensión (si aún no existe `.output/chrome-mv3/`):
   ```bash
   npm install
   npm run build
   ```
2. Abre Google Chrome y entra a:
   ```text
   chrome://extensions
   ```
3. Activa el interruptor **Modo de desarrollador** en la esquina superior derecha.
4. Haz clic en **Cargar descomprimida** (*Load unpacked*).
5. Selecciona la carpeta:
   ```text
   02_context-md-extension/.output/chrome-mv3
   ```
6. *(Opcional recomendado)* Fija **ContextMD** en la barra de extensiones y usa **`Alt+Shift+M`** o haz clic en el ícono para abrir el panel lateral en cualquier pestaña.
7. *(Opcional para PDFs locales `file://`)* En `chrome://extensions` → **ContextMD** → **Detalles**, activa **"Permitir acceso a las URL de archivo"**. También puedes arrastrar cualquier PDF directamente al Side Panel para procesarlo 100% localmente.

---

## Características Principales

### 1. Adaptadores Especializados (con override en 1 clic)
- **GitHub**: READMEs limpios, archivos de código sin números de línea ni botones `Copy`/`Raw`/`Blame` (con lenguaje detectado por extensión), e Issues/PRs con estado, etiquetas y comentarios estructurados.
- **Documentación Técnica** *(Docusaurus, Mintlify, GitBook, Nextra, VitePress, Starlight)*: captura todas las pestañas de código (`npm`, `pnpm`, `Python`, `TypeScript`), limpia botones "Copy code" y convierte admonitions/callouts en blockquotes limpios.
- **Notion**: extrae propiedades superiores al YAML Frontmatter, expande toggles, convierte tareas en `- [ ]` / `- [x]`, tablas, código y callouts.
- **Académico / PDF** *(arXiv, Google Scholar, papers con `citation_*`, PDFs)*: preserva fórmulas LaTeX/MathML (`$...$` / `$$...$$`), metadatos académicos (`doi`, `arxiv_id`, `authors`) y procesa el texto de PDFs localmente usando `pdfjs-dist` empaquetado sin CDNs. No incluye OCR ni garantiza reconstrucción de tablas/columnas complejas; marca explícitamente páginas sin texto extraíble.
- **Foros e Hilos** *(Stack Overflow, Reddit, X/Twitter)*: pregunta → respuesta aceptada → top respuestas o jerarquía limpia de comentarios.

### 2. Motor Híbrido de 3 Modos
- **Inteligente (`smart`)**: `defuddle/full` (`useAsync: false`) sobre un clon del DOM que filtra elementos ocultos sin mutar la página viva, con fallback automático a `full-clean` si el texto es `< 120` caracteres.
- **Página Completa Limpia (`full-clean`)**: elimina scripts, anuncios, banners de cookies y menús, pero conserva íntegramente tarjetas de precios en columnas, planes y tablas comparativas GFM.
- **Selector Visual (`selection`)**: resaltador aislado en Shadow DOM para elegir uno o varios bloques exactos de cualquier página.

### 3. Vista Previa Enriquecida, Políticas, Smart Chunking y Context Basket
- **Interfaz *Doomsday Emerald & Imperial Gold* enfocada en lectura (~80% Vista Previa):** menú flotante desplegable de **Opciones** para evitar saturación de botones, fuentes variables locales (*Space Grotesk*, *Plus Jakarta Sans*, *JetBrains Mono*) e íconos *Phosphor Duotone*.
- **Vista Previa estilo ChatGPT / Claude / Antigravity (100% local):** ecuaciones matemáticas renderizadas en limpio con **KaTeX** (sin romper precios como `\$19 / mes`), bloques de código con **highlight.js** + botón **Copiar** por bloque y callouts diferenciados por color, manteniendo el Markdown Raw y la copia en formato `.md` puro.
- **Nombres de archivo inteligentes:** genera automáticamente nombres intermedios descriptivos (`<sitio>_<tipo>_<tema-clave>_<YYYY-MM-DD>.md`, ej. `arxiv_paper_structured-context-extraction_2026-12-21.md`).
- **Presets de 1 clic**: *Investigación / Tesis*, *Desarrollo / Docs* y *Comercial / Pricing*.
- **Imágenes**: `URL absoluta + Alt`, `Solo [Imagen: alt]`, `Omitir`, o **Exportar `.zip` offline** descargando imágenes a `/assets/` con rutas relativas reescritas.
- **Links**: `Inline limpios` (elimina `utm_*`, `fbclid`, `gclid`), `Referencias al pie [1]` o `Solo texto`.
- **Smart Chunking**: divide automáticamente por presupuesto de tokens (`8K`, `16K`, `32K`) por objetivo aproximado, preservando tablas GFM, listas, citas, YAML, fórmulas de bloque y bloques de código ```` ``` ````, con encabezados de continuidad. Los bloques indivisibles pueden exceder el objetivo; la vista Raw lo indica. El recuento se estima a partir de caracteres, no es un tokenizador específico de un modelo.
- **Sesión Multi-Página (Context Basket)**: acumula múltiples pestañas en `chrome.storage.local` y expórtalas en un único archivo consolidado con Tabla de Contenidos.
- **Copiar listo para IA**: copia en 1 clic con opción de envolver en `<context_document source="...">...</context_document>`.

---

## Seguridad y Privacidad (Manifest V3)
- **Permisos mínimos estrictos**: `activeTab`, `scripting`, `sidePanel`, `storage`, `downloads` (sin `<all_urls>` invasivo).
- **Procesamiento local, sin servidor propio ni código remoto**: la vista previa puede cargar imágenes remotas y el ZIP offline realiza solicitudes de imagen sin credenciales. Algunas imágenes no permiten descarga; en ese caso se mantienen sus URL y se muestra un aviso. Para PDFs por URL se realiza una solicitud al origen, y el worker de `pdfjs-dist` (`pdf.worker.min.mjs`) se empaqueta localmente dentro de la extensión.

---

## Scripts de Desarrollo
```bash
npm run dev        # Desarrollo en vivo con WXT
npm run typecheck  # Verificación estricta de TypeScript
npm test           # Suite de pruebas automatizadas (Vitest + jsdom)
npm run build      # Compilación de producción -> .output/chrome-mv3/
npm run zip        # Empaquetado .zip listo para distribución
```
