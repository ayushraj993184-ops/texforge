import { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  Terminal,
  XCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { BatchConversionResponse, ConversionResultItem } from '../../shared/types';

interface ResultsPanelProps {
  batch: BatchConversionResponse | null;
  activePreviewFormatId: string | null;
  darkMode: boolean;
  onPreviewResult: (item: ConversionResultItem) => void;
}

function formatSize(bytes?: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResultsPanel({
  batch,
  activePreviewFormatId,
  darkMode,
  onPreviewResult,
}: ResultsPanelProps) {
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  if (!batch) return null;

  const successCount = batch.results.filter((r) => r.status === 'success').length;
  const totalCount = batch.results.length;

  const toggleLog = (formatId: string) => {
    setExpandedLogs((prev) => ({ ...prev, [formatId]: !prev[formatId] }));
  };

  return (
    <div
      className={`rounded-xl border p-3 ${
        darkMode ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold">Exported Files</h3>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              successCount === totalCount
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {successCount}/{totalCount} Ready
          </span>
        </div>

        {batch.zipDownloadUrl && successCount > 1 && (
          <a
            href={batch.zipDownloadUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500"
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Download All (.zip)</span>
          </a>
        )}
      </div>

      <div className="space-y-2">
        {batch.results.map((item) => {
          const isSuccess = item.status === 'success';
          const isPreviewing = activePreviewFormatId === item.formatId;
          const logOpen = Boolean(expandedLogs[item.formatId]);

          return (
            <div
              key={item.formatId}
              className={`rounded-lg border p-2.5 transition ${
                isPreviewing
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : darkMode
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {isSuccess ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold">
                        {item.outputFilename || item.label}
                      </span>
                      <span className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {item.engineUsed}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isSuccess
                        ? `${formatSize(item.outputSize)} · ${(item.durationMs / 1000).toFixed(2)}s`
                        : item.error || 'Conversion failed'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {isSuccess && (
                    <>
                      <button
                        type="button"
                        onClick={() => onPreviewResult(item)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                          isPreviewing
                            ? 'bg-indigo-600 text-white'
                            : darkMode
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <Eye className="h-3 w-3" />
                        <span>Preview</span>
                      </button>

                      {item.downloadUrl && (
                        <a
                          href={item.downloadUrl}
                          download={item.outputFilename}
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download</span>
                        </a>
                      )}
                    </>
                  )}

                  {item.logs && (
                    <button
                      type="button"
                      onClick={() => toggleLog(item.formatId)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition ${
                        darkMode
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                      }`}
                    >
                      <Terminal className="h-3 w-3" />
                      <span>Logs</span>
                      {logOpen ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {logOpen && (
                <pre
                  className={`mt-2 max-h-44 overflow-auto rounded-md p-2 text-[11px] font-mono whitespace-pre-wrap ${
                    darkMode
                      ? 'bg-slate-900 text-slate-300 border border-slate-800'
                      : 'bg-slate-900 text-slate-100'
                  }`}
                >
                  {item.logs}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
