import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { buildSmartFilename, splitMarkdownSafely } from '../src/lib/chunker';
import { buildContextPackMarkdown, formatForAiClipboard } from '../src/lib/exporter';
import { extractDocument, extractSelectedElements } from '../src/lib/extractor';
import { PRESETS } from '../src/lib/presets';
import { renderMarkdownToRichHtml } from '../src/lib/previewRenderer';
import { DEFAULT_OPTIONS, type ExtractionOptions } from '../src/types/extraction';

function makeDoc(html: string, url: string): Document {
  const dom = new JSDOM(html, { url });
  return dom.window.document;
}

describe('ContextMD Extraction Engine & Specialized Adapters', () => {
  it('GitHub Adapter: extracts README cleanly and strips anchor/copy chrome', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>acme/context-md</title></head>
        <body>
          <nav>Global Nav</nav>
          <div id="readme">
            <article class="markdown-body">
              <h1>ContextMD <a class="anchor" href="#contextmd"><svg class="octicon-link"></svg></a></h1>
              <p>Fast Markdown extractor for <a href="/docs/guide?utm_source=twitter&fbclid=abc">LLMs</a>.</p>
              <pre><code class="language-ts">const x: number = 42;</code></pre>
            </article>
          </div>
        </body>
      </html>
    `;
    const doc = makeDoc(html, 'https://github.com/acme/context-md');
    const result = extractDocument(doc, 'https://github.com/acme/context-md', DEFAULT_OPTIONS);

    expect(result.adapterId).toBe('github');
    expect(result.adapterName).toBe('GitHub');
    expect(result.markdown).toContain('```ts\nconst x: number = 42;\n```');
    // Relative URL resolved & tracking params stripped
    expect(result.markdown).toContain('[LLMs](https://github.com/docs/guide)');
    expect(result.markdown).not.toContain('utm_source');
    expect(result.markdown).not.toContain('Global Nav');
  });

  it('GitHub Adapter: extracts raw code view without line numbers and detects language', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>extractor.py</title></head>
        <body>
          <textarea id="read-only-cursor-text-area">def hello(name: str) -> str:
    return f"Hello {name}"</textarea>
        </body>
      </html>
    `;
    const url = 'https://github.com/acme/repo/blob/main/src/extractor.py';
    const doc = makeDoc(html, url);
    const result = extractDocument(doc, url, DEFAULT_OPTIONS);

    expect(result.adapterId).toBe('github');
    expect(result.markdown).toContain('```python');
    expect(result.markdown).toContain('def hello(name: str) -> str:');
  });

  it('Docs Adapter: extracts ALL code tabs (active + hidden) and converts admonitions', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta name="generator" content="Docusaurus v3.6.0" />
          <title>Instalación — Docs</title>
        </head>
        <body>
          <main>
            <article class="theme-doc-markdown">
              <h1>Instalación</h1>
              <p>Instala el paquete con tu gestor preferido para comenzar a usar el SDK.</p>
              <div class="tabs-container">
                <ul role="tablist">
                  <li role="tab" aria-selected="true">npm</li>
                  <li role="tab" aria-selected="false">pnpm</li>
                </ul>
                <div role="tabpanel"><pre><code class="language-bash">npm install context-sdk</code></pre><button aria-label="Copy code">Copy</button></div>
                <div role="tabpanel" hidden><pre><code class="language-bash">pnpm add context-sdk</code></pre></div>
              </div>
              <div class="admonition admonition-warning">
                <div class="admonition-heading">Advertencia</div>
                <p>Requiere Node.js 20 o superior.</p>
              </div>
            </article>
          </main>
        </body>
      </html>
    `;
    const url = 'https://docs.example.dev/getting-started';
    const doc = makeDoc(html, url);
    const result = extractDocument(doc, url, DEFAULT_OPTIONS);

    expect(result.adapterId).toBe('docs');
    expect(result.markdown).toContain('#### npm');
    expect(result.markdown).toContain('npm install context-sdk');
    expect(result.markdown).toContain('#### pnpm');
    expect(result.markdown).toContain('pnpm add context-sdk');
    expect(result.markdown).toContain('> **Advertencia:**');
    expect(result.markdown).not.toContain('Copy');
  });

  it('Commercial Pricing (3 columns) in full-clean mode: preserves ALL 3 plans and comparison table', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>Planes y Precios — CloudAI</title></head>
        <body>
          <nav>Inicio | Blog | Login</nav>
          <div id="cookie-banner">Aceptar cookies</div>
          <main>
            <h1>Elige tu plan</h1>
            <section class="pricing-grid">
              <div class="plan-card">
                <h2>Starter</h2>
                <p>$19 / mes</p>
                <ul><li>100K tokens</li><li>Soporte email</li></ul>
              </div>
              <div class="plan-card">
                <h2>Pro (Popular)</h2>
                <p>$49 / mes</p>
                <ul><li>1M tokens</li><li>API prioritaria</li></ul>
              </div>
              <div class="plan-card">
                <h2>Enterprise</h2>
                <p>$199 / mes</p>
                <ul><li>Tokens ilimitados</li><li>SLA 99.99%</li></ul>
              </div>
            </section>
            <table>
              <tr><td>Característica</td><td>Starter</td><td>Pro</td><td>Enterprise</td></tr>
              <tr><td>Exportación ZIP</td><td>No</td><td>Sí</td><td>Sí</td></tr>
            </table>
          </main>
          <footer>© 2026 CloudAI</footer>
        </body>
      </html>
    `;
    const commercialPreset = PRESETS.find((p) => p.id === 'commercial')!;
    const opts: ExtractionOptions = { ...DEFAULT_OPTIONS, ...commercialPreset.patch };
    const doc = makeDoc(html, 'https://cloudai.example.com/pricing');
    const result = extractDocument(doc, 'https://cloudai.example.com/pricing', opts);

    expect(result.modeUsed).toBe('full-clean');
    expect(result.markdown).toContain('Starter');
    expect(result.markdown).toContain('$19 / mes');
    expect(result.markdown).toContain('Pro (Popular)');
    expect(result.markdown).toContain('$49 / mes');
    expect(result.markdown).toContain('Enterprise');
    expect(result.markdown).toContain('$199 / mes');
    expect(result.markdown).toContain('| Característica | Starter | Pro | Enterprise |');
    expect(result.markdown).not.toContain('Aceptar cookies');
    expect(result.markdown).not.toContain('© 2026 CloudAI');
  });

  it('Academic / arXiv Adapter: extracts LaTeX MathML formulas and citation YAML frontmatter', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Attention Is All You Need</title>
          <meta name="citation_title" content="Attention Is All You Need" />
          <meta name="citation_author" content="Ashish Vaswani" />
          <meta name="citation_author" content="Noam Shazeer" />
          <meta name="citation_date" content="2017-06-12" />
          <meta name="citation_arxiv_id" content="1706.03762" />
          <meta name="citation_doi" content="10.48550/arXiv.1706.03762" />
        </head>
        <body>
          <article class="ltx_document">
            <h1 class="ltx_title_document">Attention Is All You Need</h1>
            <p>Scaled dot-product attention is computed as
              <math display="inline">
                <semantics>
                  <annotation encoding="application/x-tex">\\text{Attention}(Q,K,V) = \\text{softmax}(\\frac{QK^T}{\\sqrt{d_k}})V</annotation>
                </semantics>
              </math>
              in every head.
            </p>
          </article>
        </body>
      </html>
    `;
    const researchPreset = PRESETS.find((p) => p.id === 'research')!;
    const opts: ExtractionOptions = { ...DEFAULT_OPTIONS, ...researchPreset.patch };
    const url = 'https://arxiv.org/html/1706.03762v7';
    const doc = makeDoc(html, url);
    const result = extractDocument(doc, url, opts);

    expect(result.adapterId).toBe('academic-pdf');
    expect(result.markdown).toContain('arxiv_id: "1706.03762"');
    expect(result.markdown).toContain('doi: "10.48550/arXiv.1706.03762"');
    expect(result.markdown).toContain('- "Ashish Vaswani"');
    expect(result.markdown).toContain('$\\text{Attention}(Q,K,V) = \\text{softmax}(\\frac{QK^T}{\\sqrt{d_k}})V$');
  });

  it('Notion Adapter: extracts properties to YAML, task lists, and callouts', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>Roadmap Q4 | Notion</title></head>
        <body>
          <div class="notion-page-details-controls">
            <div role="row"><div role="rowheader">Estado</div><div role="cell">En progreso</div></div>
          </div>
          <div class="notion-page-content">
            <div class="notion-to_do-block"><input type="checkbox" checked /> Implementar MV3</div>
            <div class="notion-to_do-block"><input type="checkbox" /> Publicar v1.0</div>
            <div class="notion-callout-block">Recuerda revisar permisos mínimos.</div>
          </div>
        </body>
      </html>
    `;
    const url = 'https://myteam.notion.site/Roadmap-Q4-12345';
    const doc = makeDoc(html, url);
    const result = extractDocument(doc, url, DEFAULT_OPTIONS);

    expect(result.adapterId).toBe('notion');
    expect(result.markdown).toContain('estado: "En progreso"');
    expect(result.markdown).toContain('[x] Implementar MV3');
    expect(result.markdown).toContain('[ ] Publicar v1.0');
    expect(result.markdown).toContain('> Recuerda revisar permisos mínimos.');
  });

  it('Forums Adapter (Stack Overflow): orders Question -> Accepted Answer -> Top Answers', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>How to use chrome.sidePanel in MV3?</title></head>
        <body>
          <div id="question-header"><h1>How to use chrome.sidePanel in MV3?</h1></div>
          <div id="question">
            <span class="js-vote-count">42</span>
            <a class="post-tag">google-chrome-extension</a>
            <div class="s-prose"><p>How do I open sidePanel on icon click?</p></div>
          </div>
          <div id="answers">
            <div class="answer">
              <span class="js-vote-count">5</span>
              <div class="s-prose"><p>Alternative answer.</p></div>
            </div>
            <div class="answer accepted-answer">
              <span class="js-vote-count">64</span>
              <div class="s-prose"><pre><code class="language-js">chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });</code></pre></div>
            </div>
          </div>
        </body>
      </html>
    `;
    const url = 'https://stackoverflow.com/questions/99999/chrome-sidepanel-mv3';
    const doc = makeDoc(html, url);
    const result = extractDocument(doc, url, DEFAULT_OPTIONS);

    expect(result.adapterId).toBe('forums');
    const acceptedPos = result.markdown.indexOf('Respuesta Aceptada');
    const otherPos = result.markdown.indexOf('Alternative answer');
    expect(acceptedPos).toBeGreaterThan(-1);
    expect(acceptedPos).toBeLessThan(otherPos);
    expect(result.markdown).toContain('openPanelOnActionClick: true');
  });

  it('Image & Link policies: footnotes, alt-only, omit, and skipping <32px tracking pixels', () => {
    const html = `
      <html><body><main>
        <h1>Artículo</h1>
        <p>Lee más en <a href="https://example.org/paper?utm_medium=social">el estudio</a>.</p>
        <img src="https://example.org/pixel.png" width="1" height="1" alt="tracker" />
        <img src="https://example.org/chart.png" width="600" height="400" alt="Gráfico de resultados" />
      </main></body></html>
    `;
    const doc = makeDoc(html, 'https://blog.example.org/post');

    const resFootnotes = extractDocument(doc, 'https://blog.example.org/post', {
      ...DEFAULT_OPTIONS,
      mode: 'full-clean',
      linkPolicy: 'footnotes',
      imagePolicy: 'alt-only',
    });

    expect(resFootnotes.markdown).toContain('[el estudio][1]');
    expect(resFootnotes.markdown).toContain('[1]: https://example.org/paper');
    expect(resFootnotes.markdown).toContain('[Imagen: Gráfico de resultados]');
    expect(resFootnotes.markdown).not.toContain('tracker');
    expect(resFootnotes.imageUrls).toEqual(['https://example.org/chart.png']);
  });

  it('Visual Selection extractor extracts only chosen blocks', () => {
    const html = `
      <html><body>
        <div id="noise">Anuncio molesto</div>
        <section id="target-1"><h2>Bloque A</h2><p>Contenido importante A.</p></section>
        <section id="target-2"><h2>Bloque B</h2><p>Contenido importante B.</p></section>
      </body></html>
    `;
    const doc = makeDoc(html, 'https://example.com/page');
    const els = [doc.getElementById('target-1')!, doc.getElementById('target-2')!];
    const res = extractSelectedElements(els, doc, 'https://example.com/page', DEFAULT_OPTIONS);

    expect(res.modeUsed).toBe('selection');
    expect(res.selectedBlockCount).toBe(2);
    expect(res.markdown).toContain('Bloque A');
    expect(res.markdown).toContain('Bloque B');
    expect(res.markdown).not.toContain('Anuncio molesto');
  });

  it('Smart Chunking never splits inside fenced code blocks or GFM tables', () => {
    const bigTable = [
      '| Plan | Precio | Limite |',
      '| --- | --- | --- |',
      ...Array.from({ length: 18 }, (_, i) => `| Fila ${i} | $${i * 10} | ${i * 1000} tokens |`),
    ].join('\n');

    const bigCode = [
      '```ts',
      ...Array.from({ length: 25 }, (_, i) => `export const value_${i} = "line_${i}_padding_text";`),
      '```',
    ].join('\n');

    const md = `# Documento Largo\n\n## Sección 1\n\n${bigTable}\n\n## Sección 2\n\n${bigCode}\n\n## Sección 3\n\nTexto final de cierre.`;
    const chunks = splitMarkdownSafely(md, 'Documento Largo', 250);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      // Every chunk must have balanced code fences (even number of ``` lines)
      const fenceCount = (chunk.content.match(/^```/gm) || []).length;
      expect(fenceCount % 2).toBe(0);
    }
    expect(chunks[1]?.content).toContain('<!-- ContextMD Parte 2/');
  });

  it('Context Basket consolidates multiple pages with TOC & XML wrapper works', () => {
    const pack = buildContextPackMarkdown([
      {
        id: '1',
        title: 'Página Uno',
        url: 'https://a.test',
        siteName: 'a.test',
        capturedAt: '2026-12-21T10:00:00Z',
        markdown: '---\ntitle: "Página Uno"\n---\n# Página Uno\n\nHola mundo.',
        wordCount: 4,
        estimatedTokens: 12,
        modeUsed: 'smart',
      },
      {
        id: '2',
        title: 'Página Dos',
        url: 'https://b.test',
        siteName: 'b.test',
        capturedAt: '2026-12-21T10:05:00Z',
        markdown: '# Página Dos\n\nSegundo documento.',
        wordCount: 4,
        estimatedTokens: 14,
        modeUsed: 'full-clean',
      },
    ]);

    expect(pack).toContain('## Tabla de Contenidos');
    expect(pack).toContain('1. [Página Uno](#fuente-1)');
    expect(pack).toContain('2. [Página Dos](#fuente-2)');
    expect(pack).toContain('sources_count: 2');

    const xml = formatForAiClipboard('# Test', 'https://a.test', true);
    expect(xml).toContain('<context_document source="https://a.test">');
    expect(xml).toContain('</context_document>');
  });

  it('Rich Preview Renderer: renders KaTeX math cleanly, keeps prices literal, highlights code and tints callouts', () => {
    const md = [
      '---',
      'title: "Demo"',
      '---',
      '# Metodología',
      '',
      'La función objetivo es $\\mathcal{L}(\\theta) = \\sum_{i=1}^{N} w_i \\cdot x_i$ con planes desde $19 / mes hasta $49 / mes.',
      '',
      '$$',
      '\\text{Chunk}_k \\cap \\text{CodeFence} = \\emptyset \\quad \\forall k \\in \\{1,\\dots,M\\}',
      '$$',
      '',
      '> **Advertencia:** Verifica el presupuesto de tokens.',
      '',
      '```ts',
      'const price = "$19 / mes";',
      'export function run(x: number) { return x * 2; }',
      '```',
      '',
      '<script>alert("xss")</script>',
    ].join('\n');

    const { frontmatter, html } = renderMarkdownToRichHtml(md);

    expect(frontmatter).toContain('title: "Demo"');
    // KaTeX rendered both inline and display equations
    expect(html).toContain('ctxmd-math-inline');
    expect(html).toContain('ctxmd-math-block');
    expect(html).toContain('class="katex"');
    // Currency prices remained literal text
    expect(html).toContain('$19 / mes hasta $49 / mes');
    // Syntax highlighted code card rendered without mangling "$19 / mes" into math
    expect(html).toContain('ctxmd-code-card');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('ctxmd-copy-code');
    // Callout tinted as warning
    expect(html).toContain('ctxmd-callout-warning');
    // XSS stripped
    expect(html).not.toContain('<script>');
  });

  it('Smart Filenames: builds concise site + content-type + topic + date filenames', () => {
    const arxivFile = buildSmartFilename({
      title: 'Structured Context Extraction for Long-Horizon Reasoning',
      url: 'https://arxiv.org/html/2612.04201v1',
      siteName: 'arXiv HTML',
      adapterId: 'academic-pdf',
      capturedAt: '2026-12-21T10:00:00Z',
    });
    expect(arxivFile).toBe('arxiv_paper_structured-context-extraction_2026-12-21.md');

    const pricingFile = buildSmartFilename({
      title: 'Planes y Precios — CloudAI',
      url: 'https://cloudai.example.com/pricing',
      siteName: 'cloudai.example.com',
      modeUsed: 'full-clean',
      capturedAt: '2026-12-21T10:00:00Z',
    });
    expect(pricingFile).toBe('cloudai_precios_planes-y-precios_2026-12-21.md');

    const githubFile = buildSmartFilename({
      title: 'contextmd/extension — README',
      url: 'https://github.com/contextmd/extension',
      siteName: 'GitHub',
      adapterId: 'github',
      capturedAt: '2026-12-21T10:00:00Z',
    });
    expect(githubFile).toBe('github_readme_contextmd-extension_2026-12-21.md');
  });
});
