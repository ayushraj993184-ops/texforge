import { FileUp, Layers, Sparkles, Sun, Moon, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { EngineHealth, TemplateInfo } from '../../shared/types';

interface HeaderProps {
  health: EngineHealth | null;
  templates: TemplateInfo[];
  projectName: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onSelectTemplate: (templateId: string) => void;
  onTriggerUpload: () => void;
}

export function Header({
  health,
  templates,
  projectName,
  darkMode,
  onToggleDark,
  onSelectTemplate,
  onTriggerUpload,
}: HeaderProps) {
  const enginesReady = Boolean(health?.pandocAvailable && health?.tectonicAvailable);

  return (
    <header
      className={`border-b px-3 py-2.5 sm:px-5 ${
        darkMode
          ? 'border-slate-800 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight sm:text-lg">TeXForge</h1>
              <span className="hidden rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-400 sm:inline-block">
                28 Formats
              </span>
            </div>
            <p
              className={`truncate text-xs ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {projectName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {health && (
            <div
              title={`${health.pandocVersion ?? 'Pandoc missing'} | ${health.tectonicVersion ?? 'Tectonic missing'}`}
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium lg:flex ${
                enginesReady
                  ? darkMode
                    ? 'border-emerald-800/60 bg-emerald-950/50 text-emerald-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-700/50 bg-amber-950/40 text-amber-300'
              }`}
            >
              {enginesReady ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              <span>
                {health.pandocVersion?.split(' ').slice(0, 2).join(' ') || 'Pandoc?'} +{' '}
                {health.tectonicVersion || 'Tectonic?'}
              </span>
            </div>
          )}

          <div className="relative flex items-center">
            <Sparkles className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-indigo-400" />
            <select
              aria-label="Load sample template"
              value=""
              onChange={(e) => {
                if (e.target.value) onSelectTemplate(e.target.value);
              }}
              className={`cursor-pointer rounded-lg border py-1.5 pl-8 pr-3 text-xs font-medium outline-none transition ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-slate-400'
              }`}
            >
              <option value="" disabled>
                Load Template…
              </option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.98]"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Upload .tex / .zip</span>
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className={`rounded-lg border p-1.5 transition ${
              darkMode
                ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
