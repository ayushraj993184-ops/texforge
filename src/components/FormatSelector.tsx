import { useMemo, useState } from 'react';
import { Check, Loader2, Play, Search, Sparkles } from 'lucide-react';
import type { BackendMode, FormatCategory, OutputFormat } from '../../shared/types';
import type { FormatPreset } from '../api';

interface FormatSelectorProps {
  backendMode: BackendMode;
  formats: OutputFormat[];
  presets: FormatPreset[];
  selectedIds: string[];
  converting: boolean;
  darkMode: boolean;
  onChangeSelected: (ids: string[]) => void;
  onConvert: () => void;
}

const CATEGORY_LABELS: Array<{ id: 'all' | FormatCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Documents' },
  { id: 'web', label: 'Web & XML' },
  { id: 'markup', label: 'Markup & Text' },
  { id: 'ebook', label: 'E-Books' },
  { id: 'presentation', label: 'Slides' },
  { id: 'data', label: 'Notebooks & AST' },
];

export function FormatSelector({
  backendMode,
  formats,
  presets,
  selectedIds,
  converting,
  darkMode,
  onChangeSelected,
  onConvert,
}: FormatSelectorProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | FormatCategory>('all');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return formats.filter((fmt) => {
      if (category !== 'all' && fmt.category !== category) return false;
      if (!q) return true;
      return (
        fmt.label.toLowerCase().includes(q) ||
        fmt.id.toLowerCase().includes(q) ||
        fmt.extension.toLowerCase().includes(q) ||
        fmt.description.toLowerCase().includes(q)
      );
    });
  }, [formats, category, search]);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChangeSelected(selectedIds.filter((x) => x !== id));
    } else {
      onChangeSelected([...selectedIds, id]);
    }
  };

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-3 ${
        darkMode ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Output Formats</h2>
          <p className="text-xs text-slate-400">
            {backendMode === 'server'
              ? 'Select one or many formats to batch-convert simultaneously'
              : 'Browser Mode active: 16 formats run offline in-browser; server-only formats need a connected backend'}
          </p>
        </div>

        <button
          type="button"
          disabled={converting || selectedIds.length === 0}
          onClick={onConvert}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-md transition hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {converting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Converting {selectedIds.length}…</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>
                Convert ({selectedIds.length}{' '}
                {selectedIds.length === 1 ? 'format' : 'formats'})
              </span>
            </>
          )}
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-1">
          <Sparkles className="h-3 w-3 text-indigo-400" />
          Presets:
        </span>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.description}
            onClick={() => onChangeSelected(preset.formatIds)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
              darkMode
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-500 hover:text-indigo-300'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:text-indigo-700'
            }`}
          >
            {preset.label}
          </button>
        ))}
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeSelected([])}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10"
          >
            Clear
          </button>
        )}
      </div>

      {/* Search & Category tabs */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter formats (pdf, docx, epub, typst, md…)"
            className={`w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs outline-none ${
              darkMode
                ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
                : 'border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-indigo-500'
            }`}
          />
        </div>
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {CATEGORY_LABELS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                category === cat.id
                  ? 'bg-indigo-600 text-white'
                  : darkMode
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Format Grid */}
      <div className="grid max-h-60 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
        {filtered.map((fmt) => {
          const checked = selectedSet.has(fmt.id);
          const serverOnlyInBrowser = backendMode === 'browser' && !fmt.browserSupported;
          return (
            <button
              key={fmt.id}
              type="button"
              onClick={() => toggle(fmt.id)}
              className={`flex items-start gap-2.5 rounded-lg border p-2 text-left transition ${
                checked
                  ? darkMode
                    ? 'border-indigo-500 bg-indigo-500/15 text-slate-100'
                    : 'border-indigo-500 bg-indigo-50 text-slate-900'
                  : darkMode
                    ? 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
              } ${serverOnlyInBrowser ? 'opacity-65' : ''}`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  checked
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : darkMode
                      ? 'border-slate-600 bg-slate-900'
                      : 'border-slate-300 bg-white'
                }`}
              >
                {checked && <Check className="h-3 w-3" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold">{fmt.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {serverOnlyInBrowser && (
                      <span className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold text-amber-400">
                        Server
                      </span>
                    )}
                    <span className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {fmt.extension}
                    </span>
                  </span>
                </span>
                <span className="mt-0.5 line-clamp-1 block text-[11px] text-slate-400">
                  {fmt.description}
                </span>
              </span>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="col-span-full py-6 text-center text-xs text-slate-400">
            No formats match "{search}".
          </div>
        )}
      </div>
    </div>
  );
}
