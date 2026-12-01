# TeXForge — Universal LaTeX Document Converter

TeXForge is a mobile- and desktop-responsive web studio for compiling and converting `.tex` files and multi-file LaTeX projects into **PDF**, **Microsoft Word (`.docx`)**, and **26+ additional formats** using **Tectonic** and **Pandoc**.

## Features

- **28 Output Formats**:
  - **Documents**: PDF (`.pdf`), Word (`.docx`), OpenDocument (`.odt`), Rich Text (`.rtf`), Typst (`.typ`)
  - **Web & XML**: HTML5 (`.html`), JATS XML (`.xml`), DocBook 5 (`.xml`), TEI XML (`.tei.xml`)
  - **Markup & Text**: Pandoc Markdown (`.md`), GitHub Markdown (`.gfm.md`), CommonMark+ (`.cm.md`), reStructuredText (`.rst`), Emacs Org-mode (`.org`), AsciiDoc (`.adoc`), Djot (`.dj`), MediaWiki (`.wiki`), Unix Man Page (`.1`), GNU Texinfo (`.texi`), Plain Text (`.txt`)
  - **E-Books**: EPUB 3 (`.epub`), FictionBook (`.fb2`)
  - **Presentations**: PowerPoint (`.pptx`), Reveal.js HTML Slides (`.reveal.html`), LaTeX Beamer (`.beamer.tex`)
  - **Notebooks & Data**: Jupyter Notebook (`.ipynb`), Pandoc AST JSON (`.ast.json`), Normalized LaTeX (`.normalized.tex`)
- **Live LaTeX Studio**: CodeMirror 6 LaTeX editor with syntax highlighting, quick-insert snippets, and instant client-side KaTeX draft preview.
- **Multi-File & `.zip` Support**: Upload single `.tex` files, supporting `.bib` / `.sty` / `.cls` / `.csl` / images, or complete `.zip` project archives with automatic main `.tex` detection.
- **Batch Export & ZIP Bundles**: Convert to multiple target formats simultaneously and download individually or as a single `.zip` bundle.
- **Inline Output Previews**: Built-in PDF canvas viewer (`pdfjs-dist`), sandboxed HTML5/Reveal.js iframe viewer, and formatted text/code inspector.
- **Custom Export Options**: Choose between native Tectonic or Pandoc+Tectonic PDF engines, Table of Contents & depth, section numbering, page size & margins, KaTeX/MathJax/MathML web math rendering, BibTeX/CSL citations, and metadata overrides.

## Prerequisites

- **Node.js** 20+ & **pnpm**
- **pandoc** (tested with Pandoc 3.14)
- **tectonic** (tested with Tectonic 0.17.0)

## Running Locally

```bash
# Install Node dependencies
pnpm install

# Start development server (Express API + Vite HMR on port 3000)
pnpm dev

# Or build and run in production mode
pnpm build
pnpm start
```

Open `http://localhost:3000` in your browser.

## GitHub Pages & Browser Standalone Mode

TeXForge automatically detects when it is hosted statically (such as on GitHub Pages) and enables **Browser Standalone Mode**, supporting client-side `.tex`/`.zip` loading, KaTeX live preview, Print-to-PDF, and pure-JS exports for Word (`.docx`), HTML5, Markdown, GFM, CommonMark, RTF, Typst, reStructuredText, Org-mode, AsciiDoc, Plain Text, Reveal.js slides, Jupyter `.ipynb`, AST JSON, and `.zip` bundles.

You can also connect any running local or tunneled TeXForge server URL from the **Browser Engine · Connect Server** button in the header to enable full Tectonic PDF and all 28 Pandoc formats.

The [deploy-pages.yml](.github/workflows/deploy-pages.yml) workflow automatically builds (`VITE_BASE_PATH=/texforge/`) and publishes `dist/` to GitHub Pages on pushes to `main`.

## Testing & Verification

```bash
pnpm typecheck
pnpm build
pnpm test
```
