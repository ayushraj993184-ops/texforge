import { useState } from 'react';
import {
  FileUp,
  Layers,
  Sparkles,
  Sun,
  Moon,
  CheckCircle2,
  Globe,
  Server,
  X,
} from 'lucide-react';
import type { BackendMode, EngineHealth, TemplateInfo } from '../../shared/types';

interface HeaderProps {
  backendMode: BackendMode;
  apiBase: string;
  health: EngineHealth | null;
  templates: TemplateInfo[];
  projectName: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onSelectTemplate: (templateId: string) => void;
  onTriggerUpload: () => void;
  onConnectBackend: (url: string) => Promise<void>;
}

export function Header({
  backendMode,
  apiBase,
  health,
  templates,
  projectName,
  darkMode,
  onToggleDark,
  onSelectTemplate,
  onTriggerUpload,
  onConnectBackend,
}: HeaderProps) {
  const [serverPopoverOpen, setServerPopoverOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(apiBase);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const enginesReady =
    backendMode === 'server' && Boolean(health?.pandocAvailable && health?.tectonicAvailable);

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    setConnectError(null);
    try {
      await onConnectBackend(serverUrlInput);
      setServerPopoverOpen(false);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <header
      className={`relative border-b px-3 py-2.5 sm:px-5 ${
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
                {backendMode === 'server' ? '28 Formats' : 'Browser Studio'}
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
          <button
            type="button"
            onClick={() => {
              setServerUrlInput(apiBase);
              setConnectError(null);
              setServerPopoverOpen((v) => !v);
            }}
            title="Inspect or connect a TeXForge backend server"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              enginesReady
                ? darkMode
                  ? 'border-emerald-800/60 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-950'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : darkMode
                  ? 'border-indigo-700/60 bg-indigo-950/50 text-indigo-300 hover:bg-indigo-950'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            }`}
          >
            {enginesReady ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {health?.pandocVersion?.split(' ').slice(0, 2).join(' ') || 'Pandoc'} +{' '}
                  {health?.tectonicVersion || 'Tectonic'}
                </span>
                <span className="md:hidden">Server</span>
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Browser Engine · Connect Server</span>
                <span className="sm:hidden">Browser Mode</span>
              </>
            )}
          </button>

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

      {serverPopoverOpen && (
        <div
          className={`absolute right-3 top-full z-40 mt-2 w-[calc(100vw-1.5rem)] max-w-md rounded-xl border p-3.5 shadow-xl sm:right-5 ${
            darkMode
              ? 'border-slate-700 bg-slate-900 text-slate-100'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Server className="h-4 w-4 text-indigo-400" />
              <span>Conversion Backend Configuration</span>
            </div>
            <button
              type="button"
              onClick={() => setServerPopoverOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mb-2.5 text-[11px] leading-relaxed text-slate-400">
            {backendMode === 'server'
              ? 'Connected to a live Pandoc + Tectonic server (all 28 formats enabled).'
              : 'Running in standalone Browser Mode (DOCX, HTML5, Markdown, RTF, Typst, RST, Org, AsciiDoc, TXT, Reveal.js, Print-to-PDF). Connect a local or tunneled TeXForge server URL below to unlock Tectonic PDF and all 28 Pandoc formats.'}
          </p>

          <form onSubmit={(e) => void handleSaveServerUrl(e)} className="space-y-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder="http://localhost:3000 or https://your-server.example"
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${
                darkMode
                  ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-500'
                  : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-indigo-500'
              }`}
            />
            {connectError && <p className="text-[11px] text-rose-400">{connectError}</p>}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setServerUrlInput('');
                  void onConnectBackend('').then(() => setServerPopoverOpen(false));
                }}
                className="text-[11px] font-medium text-slate-400 hover:text-indigo-400"
              >
                Use Auto / Browser Mode
              </button>
              <button
                type="submit"
                disabled={connecting}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {connecting ? 'Connecting…' : 'Connect & Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </header>
  );
}
