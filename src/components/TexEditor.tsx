import { useMemo, useRef, useState } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { oneDark } from '@codemirror/theme-one-dark';
import { Save, Sigma, Table, List, Heading, Quote, UploadCloud } from 'lucide-react';

interface TexEditorProps {
  filePath: string;
  value: string;
  dirty: boolean;
  saving: boolean;
  darkMode: boolean;
  onChange: (next: string) => void;
  onSave: () => void;
  onDropFiles: (files: File[]) => void;
}

const SNIPPETS: Array<{ label: string; icon: typeof Sigma; code: string }> = [
  {
    label: 'Section',
    icon: Heading,
    code: '\n\\section{New Section}\n\n',
  },
  {
    label: 'Equation',
    icon: Sigma,
    code: '\n\\begin{equation}\n  E = mc^2\n\\end{equation}\n',
  },
  {
    label: 'Table',
    icon: Table,
    code:
      '\n\\begin{table}[h]\n\\centering\n\\caption{Summary}\n\\begin{tabular}{ll}\n\\toprule\nColumn A & Column B \\\\\n\\midrule\nValue 1 & Value 2 \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}\n',
  },
  {
    label: 'List',
    icon: List,
    code: '\n\\begin{itemize}\n  \\item First item\n  \\item Second item\n\\end{itemize}\n',
  },
  {
    label: 'Cite',
    icon: Quote,
    code: ' \\cite{key}',
  },
];

export function TexEditor({
  filePath,
  value,
  dirty,
  saving,
  darkMode,
  onChange,
  onSave,
  onDropFiles,
}: TexEditorProps) {
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const [dragActive, setDragActive] = useState(false);

  const extensions = useMemo(() => [StreamLanguage.define(stex)], []);

  const lineCount = useMemo(() => value.split(/\r?\n/).length, [value]);
  const wordCount = useMemo(() => {
    const trimmed = value.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [value]);

  const insertSnippet = (snippet: string) => {
    const view = editorRef.current?.view;
    if (!view) {
      onChange(value + snippet);
      return;
    }
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
    });
    view.focus();
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length > 0) onDropFiles(dropped);
      }}
      className={`relative flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border ${
        darkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
      }`}
    >
      {/* Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${
          darkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-mono text-xs font-semibold text-indigo-400">
            {filePath || 'untitled.tex'}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              saving
                ? 'bg-amber-500/20 text-amber-300'
                : dirty
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {saving ? 'Saving…' : dirty ? 'Unsaved' : 'Saved'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {SNIPPETS.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.label}
                type="button"
                onClick={() => insertSnippet(s.code)}
                title={`Insert ${s.label}`}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  darkMode
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            <Save className="h-3 w-3" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* CodeMirror surface */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          ref={editorRef}
          value={value}
          height="100%"
          className="h-full"
          theme={darkMode ? oneDark : 'light'}
          extensions={extensions}
          onChange={onChange}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            foldGutter: true,
            autocompletion: false,
          }}
        />

        {dragActive && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-indigo-950/85 text-indigo-100 backdrop-blur-xs">
            <UploadCloud className="h-10 w-10 text-indigo-300" />
            <p className="text-sm font-semibold">Drop .tex, .bib, images, or .zip archive here</p>
          </div>
        )}
      </div>

      {/* Status Footer */}
      <div
        className={`flex items-center justify-between border-t px-3 py-1 text-[11px] ${
          darkMode
            ? 'border-slate-800 bg-slate-950 text-slate-400'
            : 'border-slate-200 bg-slate-50 text-slate-500'
        }`}
      >
        <span>Drop .tex or .zip anywhere on editor to load</span>
        <span className="font-mono">
          {lineCount} lines · {wordCount} words · {value.length} chars
        </span>
      </div>
    </div>
  );
}
