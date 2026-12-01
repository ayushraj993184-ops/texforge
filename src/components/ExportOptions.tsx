import { useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, RotateCcw } from 'lucide-react';
import {
  DEFAULT_CONVERSION_OPTIONS,
  type ConversionOptions,
  type MathRenderMode,
  type PageSize,
  type PdfEngineMode,
  type ProjectFile,
} from '../../shared/types';

interface ExportOptionsProps {
  options: ConversionOptions;
  projectFiles: ProjectFile[];
  darkMode: boolean;
  onChange: (next: ConversionOptions) => void;
}

export function ExportOptions({
  options,
  projectFiles,
  darkMode,
  onChange,
}: ExportOptionsProps) {
  const [expanded, setExpanded] = useState(false);

  const bibFiles = projectFiles.filter((f) => f.kind === 'bib');
  const cslFiles = projectFiles.filter((f) => f.kind === 'csl');

  const inputClass = `w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${
    darkMode
      ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-500'
      : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-indigo-500'
  }`;

  return (
    <div
      className={`rounded-xl border ${
        darkMode ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white'
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-bold">Conversion Options</span>
          <span className="hidden text-[11px] text-slate-400 sm:inline">
            ({options.pdfEngine === 'tectonic' ? 'Tectonic' : 'Pandoc+Tectonic'},{' '}
            {options.pageSize.toUpperCase()}, {options.mathMode})
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-800/40 px-3 pb-3 pt-2.5 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-400">
                PDF Engine
              </span>
              <select
                value={options.pdfEngine}
                onChange={(e) =>
                  onChange({ ...options, pdfEngine: e.target.value as PdfEngineMode })
                }
                className={inputClass}
              >
                <option value="tectonic">Tectonic (Native LaTeX — Best Fidelity)</option>
                <option value="pandoc-tectonic">Pandoc + Tectonic (TOC & Geometry)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-400">
                HTML / Slide Math Mode
              </span>
              <select
                value={options.mathMode}
                onChange={(e) =>
                  onChange({ ...options, mathMode: e.target.value as MathRenderMode })
                }
                className={inputClass}
              >
                <option value="katex">KaTeX (Fast Web Rendering)</option>
                <option value="mathjax">MathJax</option>
                <option value="mathml">Native MathML</option>
                <option value="unicode">Plain Unicode Math</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-400">
                Page Size
              </span>
              <select
                value={options.pageSize}
                onChange={(e) =>
                  onChange({ ...options, pageSize: e.target.value as PageSize })
                }
                className={inputClass}
              >
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">US Letter (8.5 × 11 in)</option>
                <option value="a5">A5 (148 × 210 mm)</option>
                <option value="legal">US Legal</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-400">
                Margins (mm)
              </span>
              <input
                type="number"
                min={5}
                max={60}
                value={options.marginMm}
                onChange={(e) =>
                  onChange({
                    ...options,
                    marginMm: Math.max(5, Math.min(60, Number(e.target.value) || 22)),
                  })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={options.toc}
                onChange={(e) => onChange({ ...options, toc: e.target.checked })}
                className="accent-indigo-600"
              />
              <span>Table of Contents</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={options.numberSections}
                onChange={(e) =>
                  onChange({ ...options, numberSections: e.target.checked })
                }
                className="accent-indigo-600"
              />
              <span>Number Sections</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={options.standalone}
                onChange={(e) => onChange({ ...options, standalone: e.target.checked })}
                className="accent-indigo-600"
              />
              <span>Standalone Output</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={options.useCitations}
                onChange={(e) =>
                  onChange({ ...options, useCitations: e.target.checked })
                }
                className="accent-indigo-600"
              />
              <span>BibTeX Citations</span>
            </label>
          </div>

          {options.toc && (
            <label className="flex items-center gap-3 text-xs">
              <span className="text-slate-400">TOC Heading Depth:</span>
              <input
                type="range"
                min={1}
                max={6}
                value={options.tocDepth}
                onChange={(e) =>
                  onChange({ ...options, tocDepth: Number(e.target.value) || 3 })
                }
                className="accent-indigo-600"
              />
              <span className="font-mono font-semibold">{options.tocDepth}</span>
            </label>
          )}

          {(bibFiles.length > 0 || cslFiles.length > 0) && options.useCitations && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {bibFiles.length > 0 && (
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-400">
                    Bibliography (.bib)
                  </span>
                  <select
                    value={options.bibFile || ''}
                    onChange={(e) =>
                      onChange({ ...options, bibFile: e.target.value || undefined })
                    }
                    className={inputClass}
                  >
                    <option value="">Auto-detect from \bibliography</option>
                    {bibFiles.map((f) => (
                      <option key={f.path} value={f.path}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {cslFiles.length > 0 && (
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-400">
                    Citation Style (.csl)
                  </span>
                  <select
                    value={options.cslFile || ''}
                    onChange={(e) =>
                      onChange({ ...options, cslFile: e.target.value || undefined })
                    }
                    className={inputClass}
                  >
                    <option value="">Default Pandoc Chicago</option>
                    {cslFiles.map((f) => (
                      <option key={f.path} value={f.path}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Override Title (optional)"
              value={options.titleOverride || ''}
              onChange={(e) =>
                onChange({ ...options, titleOverride: e.target.value || undefined })
              }
              className={inputClass}
            />
            <input
              type="text"
              placeholder="Override Author (optional)"
              value={options.authorOverride || ''}
              onChange={(e) =>
                onChange({ ...options, authorOverride: e.target.value || undefined })
              }
              className={inputClass}
            />
            <input
              type="text"
              placeholder="Override Date (optional)"
              value={options.dateOverride || ''}
              onChange={(e) =>
                onChange({ ...options, dateOverride: e.target.value || undefined })
              }
              className={inputClass}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_CONVERSION_OPTIONS })}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-indigo-400"
            >
              <RotateCcw className="h-3 w-3" />
              Reset defaults
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
