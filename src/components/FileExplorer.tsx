import { useState } from 'react';
import {
  FileCode2,
  BookOpen,
  Image as ImageIcon,
  FilePlus2,
  Star,
  Trash2,
  Upload,
  FileText,
} from 'lucide-react';
import type { ProjectFile, ProjectState } from '../../shared/types';

interface FileExplorerProps {
  project: ProjectState;
  activeFile: string;
  darkMode: boolean;
  onSelectFile: (filePath: string) => void;
  onSetMainFile: (filePath: string) => void;
  onCreateFile: (filePath: string) => void;
  onDeleteFile: (filePath: string) => void;
  onUploadMoreFiles: (files: File[]) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(file: ProjectFile) {
  if (file.kind === 'tex') return <FileCode2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" />;
  if (file.kind === 'bib' || file.kind === 'csl')
    return <BookOpen className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
  if (file.kind === 'image') return <ImageIcon className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
  return <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />;
}

export function FileExplorer({
  project,
  activeFile,
  darkMode,
  onSelectFile,
  onSetMainFile,
  onCreateFile,
  onDeleteFile,
  onUploadMoreFiles,
}: FileExplorerProps) {
  const [creating, setCreating] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const submitNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFileName.trim();
    if (!trimmed) return;
    onCreateFile(trimmed);
    setNewFileName('');
    setCreating(false);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length > 0) onUploadMoreFiles(dropped);
      }}
      className={`flex flex-col rounded-xl border p-2.5 transition ${
        dragOver
          ? 'border-indigo-500 bg-indigo-500/10'
          : darkMode
            ? 'border-slate-800 bg-slate-900/70'
            : 'border-slate-200 bg-white'
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Project Files ({project.files.length})
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            title="New file in project"
            className={`rounded-md p-1 text-xs transition ${
              darkMode
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
          <label
            title="Add files or .zip to project"
            className={`cursor-pointer rounded-md p-1 text-xs transition ${
              darkMode
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <input
              type="file"
              multiple
              accept=".tex,.ltx,.bib,.bst,.sty,.cls,.csl,.zip,.png,.jpg,.jpeg,.svg,.pdf,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) onUploadMoreFiles(picked);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {creating && (
        <form onSubmit={submitNewFile} className="mb-2 flex gap-1.5">
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="e.g. appendix.tex or refs.bib"
            autoFocus
            className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none ${
              darkMode
                ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-500'
                : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-indigo-500'
            }`}
          />
          <button
            type="submit"
            className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Add
          </button>
        </form>
      )}

      <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-0.5">
        {project.files.map((file) => {
          const isMain = file.path === project.mainFile;
          const isSelected = file.path === activeFile;
          return (
            <div
              key={file.path}
              className={`group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-xs transition ${
                isSelected
                  ? darkMode
                    ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40'
                    : 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300'
                  : darkMode
                    ? 'hover:bg-slate-800/80 text-slate-300'
                    : 'hover:bg-slate-100 text-slate-700'
              }`}
            >
              <button
                type="button"
                disabled={!file.isText}
                onClick={() => file.isText && onSelectFile(file.path)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
                title={file.isText ? `Edit ${file.path}` : `${file.path} (${formatBytes(file.size)})`}
              >
                {fileIcon(file)}
                <span className="truncate font-mono text-[11.5px]">{file.path}</span>
                {isMain && (
                  <span className="shrink-0 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-indigo-400">
                    Main
                  </span>
                )}
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <span className="text-[10px] text-slate-400">{formatBytes(file.size)}</span>
                {file.kind === 'tex' && !isMain && (
                  <button
                    type="button"
                    onClick={() => onSetMainFile(file.path)}
                    title="Set as main .tex entrypoint"
                    className="rounded p-0.5 text-slate-400 hover:text-amber-400"
                  >
                    <Star className="h-3 w-3" />
                  </button>
                )}
                {!isMain && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(file.path)}
                    title={`Remove ${file.path}`}
                    className="rounded p-0.5 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
