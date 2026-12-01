import { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ConversionResultItem } from '../../shared/types';
import { renderInstantLatexPreview } from '../utils/latexPreview';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PreviewPaneProps {
  texSource: string;
  selectedResult: ConversionResultItem | null;
  mode: 'draft' | 'output';
  darkMode: boolean;
  onChangeMode: (mode: 'draft' | 'output') => void;
}

function PdfCanvasViewer({ url, downloadUrl, filename }: {
  url: string;
  downloadUrl?: string;
  filename?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1.2);
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const renderPdf = async () => {
      setLoading(true);
      setError(null);
      try {
        const loadingTask = pdfjsLib.getDocument(url);
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        setNumPages(pdf.numPages);

        const container = containerRef.current;
        if (!container) return;
        container.innerHTML = '';

        const deviceRatio = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale });

          const wrapper = document.createElement('div');
          wrapper.className = 'mb-4 flex flex-col items-center';

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * deviceRatio);
          canvas.height = Math.floor(viewport.height * deviceRatio);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.className = 'max-w-full h-auto rounded-lg shadow-lg bg-white';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
            await page.render({
              canvas,
              canvasContext: ctx,
              viewport,
            }).promise;
          }

          const caption = document.createElement('div');
          caption.className = 'mt-1.5 text-[11px] text-slate-400 font-mono';
          caption.textContent = `Page ${pageNum} of ${pdf.numPages}`;

          wrapper.appendChild(canvas);
          wrapper.appendChild(caption);
          container.appendChild(wrapper);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render PDF preview');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void renderPdf();
    return () => {
      cancelled = true;
    };
  }, [url, scale]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/40 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.2).toFixed(1))))}
            className="rounded-md border border-slate-700 px-2 py-1 hover:bg-slate-800"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-12 text-center font-mono text-[11px]">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.2).toFixed(1))))}
            className="rounded-md border border-slate-700 px-2 py-1 hover:bg-slate-800"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          {numPages > 0 && (
            <span className="ml-2 text-[11px] text-slate-400">
              {numPages} {numPages === 1 ? 'page' : 'pages'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-800"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Open PDF</span>
          </a>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download={filename}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
            >
              <Download className="h-3 w-3" />
              <span>Save</span>
            </a>
          )}
        </div>
      </div>

      <div className="relative flex-1 overflow-auto bg-slate-900/40 p-4">
        {loading && (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Rendering PDF pages…</span>
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}
        <div ref={containerRef} />
      </div>
    </div>
  );
}

function TextOutputViewer({
  url,
  downloadUrl,
  filename,
  darkMode,
}: {
  url: string;
  downloadUrl?: string;
  filename?: string;
  darkMode: boolean;
}) {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(url)
      .then((r) => r.text())
      .then((text) => {
        if (!cancelled) setContent(text);
      })
      .catch((err) => {
        if (!cancelled) setContent(`Error loading preview: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const copyContent = async () => {
    await navigator.clipboard.writeText(content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-800/40 px-3 py-2 text-xs">
        <span className="font-mono text-[11px] text-slate-400">{filename}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void copyContent()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download={filename}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
            >
              <Download className="h-3 w-3" />
              <span>Download</span>
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading output…</span>
          </div>
        ) : (
          <pre
            className={`whitespace-pre-wrap break-words rounded-lg p-3 font-mono text-xs leading-relaxed ${
              darkMode ? 'bg-slate-950 text-slate-200' : 'bg-slate-100 text-slate-900'
            }`}
          >
            {content}
          </pre>
        )}
      </div>
    </div>
  );
}

export function PreviewPane({
  texSource,
  selectedResult,
  mode,
  darkMode,
  onChangeMode,
}: PreviewPaneProps) {
  const htmlFrameRef = useRef<HTMLIFrameElement>(null);
  const draftHtml = useMemo(() => renderInstantLatexPreview(texSource), [texSource]);
  const isPrintSheet = Boolean(selectedResult?.outputFilename?.endsWith('.print.html'));

  return (
    <div
      className={`flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border ${
        darkMode ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white'
      }`}
    >
      {/* Preview Mode Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${
          darkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div className="flex items-center gap-1 rounded-lg bg-slate-950/30 p-0.5">
          <button
            type="button"
            onClick={() => onChangeMode('draft')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              mode === 'draft'
                ? 'bg-indigo-600 text-white shadow-xs'
                : darkMode
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Live Draft (Instant)
          </button>
          <button
            type="button"
            disabled={!selectedResult}
            onClick={() => onChangeMode('output')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-40 ${
              mode === 'output'
                ? 'bg-indigo-600 text-white shadow-xs'
                : darkMode
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {selectedResult
              ? `Compiled: ${selectedResult.outputFilename || selectedResult.label}`
              : 'Compiled Output'}
          </button>
        </div>

        {mode === 'draft' && (
          <span className="text-[11px] text-slate-400">
            Instant KaTeX draft · Click Convert for full Tectonic/Pandoc output
          </span>
        )}
      </div>

      {/* Preview Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'draft' || !selectedResult || !selectedResult.previewUrl ? (
          <div className="h-full overflow-auto bg-slate-200/70 p-3 sm:p-5">
            <article
              className="latex-draft-paper mx-auto min-h-full max-w-[740px] rounded-xl bg-white p-6 shadow-md sm:p-10"
              dangerouslySetInnerHTML={{ __html: draftHtml }}
            />
          </div>
        ) : selectedResult.previewMode === 'pdf' ? (
          <PdfCanvasViewer
            url={selectedResult.previewUrl}
            downloadUrl={selectedResult.downloadUrl}
            filename={selectedResult.outputFilename}
          />
        ) : selectedResult.previewMode === 'html' ? (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-slate-800/40 px-3 py-2 text-xs">
              <span className="font-mono text-[11px] text-slate-400">
                {selectedResult.outputFilename}
              </span>
              <div className="flex items-center gap-2">
                {isPrintSheet && (
                  <button
                    type="button"
                    onClick={() => htmlFrameRef.current?.contentWindow?.print()}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    <Printer className="h-3 w-3" />
                    <span>Print / Save PDF</span>
                  </button>
                )}
                <a
                  href={selectedResult.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-800"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Open Tab</span>
                </a>
                {selectedResult.downloadUrl && (
                  <a
                    href={selectedResult.downloadUrl}
                    download={selectedResult.outputFilename}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download</span>
                  </a>
                )}
              </div>
            </div>
            <iframe
              ref={htmlFrameRef}
              title={selectedResult.outputFilename || 'HTML Preview'}
              src={selectedResult.previewUrl}
              className="w-full flex-1 bg-white"
            />
          </div>
        ) : selectedResult.previewMode === 'text' ? (
          <TextOutputViewer
            url={selectedResult.previewUrl}
            downloadUrl={selectedResult.downloadUrl}
            filename={selectedResult.outputFilename}
            darkMode={darkMode}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
              <FileText className="h-7 w-7" />
            </div>
            <div>
              <h4 className="text-sm font-bold">{selectedResult.outputFilename}</h4>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {selectedResult.label} is a binary package best opened in Microsoft Word,
                LibreOffice, PowerPoint, or an e-reader.
              </p>
            </div>
            {selectedResult.downloadUrl && (
              <a
                href={selectedResult.downloadUrl}
                download={selectedResult.outputFilename}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-indigo-500"
              >
                <Download className="h-4 w-4" />
                <span>Download {selectedResult.outputFilename}</span>
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
