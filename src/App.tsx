import { useCallback, useEffect, useRef, useState } from 'react';
import { Code2, Eye, FileOutput, AlertCircle, X } from 'lucide-react';
import {
  DEFAULT_CONVERSION_OPTIONS,
  type BackendMode,
  type BatchConversionResponse,
  type ConversionOptions,
  type ConversionResultItem,
  type EngineHealth,
  type OutputFormat,
  type ProjectState,
  type TemplateInfo,
} from '../shared/types';
import {
  convertProject,
  createProjectFromTemplate,
  createProjectFromText,
  deleteProjectFileApi,
  fetchFormats,
  fetchProjectFile,
  fetchTemplates,
  initializeBackend,
  saveProjectFile,
  setMainFileApi,
  uploadFilesToProject,
  uploadNewProject,
  type FormatPreset,
} from './api';
import { Header } from './components/Header';
import { FileExplorer } from './components/FileExplorer';
import { TexEditor } from './components/TexEditor';
import { FormatSelector } from './components/FormatSelector';
import { ExportOptions } from './components/ExportOptions';
import { ResultsPanel } from './components/ResultsPanel';
import { PreviewPane } from './components/PreviewPane';

type MobileTab = 'editor' | 'convert' | 'preview';

export function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>('editor');

  const [backendMode, setBackendMode] = useState<BackendMode>('server');
  const [apiBase, setApiBase] = useState<string>('');
  const [health, setHealth] = useState<EngineHealth | null>(null);
  const [formats, setFormats] = useState<OutputFormat[]>([]);
  const [presets, setPresets] = useState<FormatPreset[]>([]);
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);

  const [project, setProject] = useState<ProjectState | null>(null);
  const [activeFile, setActiveFile] = useState<string>('');
  const [fileContents, setFileContents] = useState<Record<string, string>>({});
  const [dirtyFiles, setDirtyFiles] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const [selectedFormats, setSelectedFormats] = useState<string[]>([
    'pdf',
    'docx',
    'html5',
    'markdown',
  ]);
  const [options, setOptions] = useState<ConversionOptions>({
    ...DEFAULT_CONVERSION_OPTIONS,
  });

  const [converting, setConverting] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchConversionResponse | null>(null);
  const [previewResult, setPreviewResult] = useState<ConversionResultItem | null>(null);
  const [previewMode, setPreviewMode] = useState<'draft' | 'output'>('draft');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);

  const loadFileIntoEditor = useCallback(async (projId: string, filePath: string) => {
    const res = await fetchProjectFile(projId, filePath);
    setFileContents((prev) => ({ ...prev, [filePath]: res.content }));
    setDirtyFiles((prev) => ({ ...prev, [filePath]: false }));
    setActiveFile(filePath);
  }, []);

  const activateProject = useCallback(
    async (nextProject: ProjectState) => {
      setProject(nextProject);
      setFileContents({});
      setDirtyFiles({});
      setBatchResult(null);
      setPreviewResult(null);
      setPreviewMode('draft');

      const entry =
        nextProject.mainFile ||
        nextProject.files.find((f) => f.isText)?.path ||
        '';
      if (entry) {
        await loadFileIntoEditor(nextProject.projectId, entry);
      } else {
        setActiveFile('');
      }
    },
    [loadFileIntoEditor],
  );

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const backend = await initializeBackend();
        if (!mounted) return;
        setBackendMode(backend.mode);
        setApiBase(backend.apiBase);
        setHealth(backend.engines);

        const [fmtRes, tplRes] = await Promise.all([
          fetchFormats(),
          fetchTemplates(),
        ]);
        if (!mounted) return;
        setFormats(fmtRes.formats);
        setPresets(fmtRes.presets);
        setTemplates(tplRes.templates);

        const defaultTplId = tplRes.templates[0]?.id || 'academic-paper';
        const initialProj = await createProjectFromTemplate(defaultTplId);
        if (!mounted) return;
        await activateProject(initialProj);
      } catch (err) {
        if (mounted) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to initialize TeXForge');
        }
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, [activateProject]);

  const handleConnectBackend = async (nextUrl: string) => {
    // Snapshot all text files from current project before switching backends
    const snapshot: Record<string, string> = { ...fileContents };
    if (project) {
      for (const f of project.files) {
        if (f.isText && snapshot[f.path] === undefined) {
          const res = await fetchProjectFile(project.projectId, f.path).catch(() => null);
          if (res) snapshot[f.path] = res.content;
        }
      }
    }

    const backend = await initializeBackend(nextUrl);
    setBackendMode(backend.mode);
    setApiBase(backend.apiBase);
    setHealth(backend.engines);

    const [fmtRes, tplRes] = await Promise.all([fetchFormats(), fetchTemplates()]);
    setFormats(fmtRes.formats);
    setPresets(fmtRes.presets);
    setTemplates(tplRes.templates);

    if (project && Object.keys(snapshot).length > 0) {
      const migrated = await createProjectFromText(project.name, snapshot, project.mainFile);
      await activateProject(migrated);
    } else {
      const defaultTplId = tplRes.templates[0]?.id || 'academic-paper';
      const fresh = await createProjectFromTemplate(defaultTplId);
      await activateProject(fresh);
    }
  };

  const handleSelectTemplate = async (templateId: string) => {
    try {
      setErrorBanner(null);
      const proj = await createProjectFromTemplate(templateId);
      await activateProject(proj);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load template');
    }
  };

  const handleUploadNewProject = async (files: File[]) => {
    try {
      setErrorBanner(null);
      const proj = await uploadNewProject(files);
      await activateProject(proj);
      setMobileTab('editor');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleUploadToCurrentProject = async (files: File[]) => {
    if (!project) return;
    try {
      setErrorBanner(null);
      const updated = await uploadFilesToProject(project.projectId, files);
      setProject(updated);
      const addedTex = files.find((f) => f.name.endsWith('.tex'));
      if (addedTex && updated.files.some((f) => f.path === addedTex.name)) {
        await loadFileIntoEditor(updated.projectId, addedTex.name);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to add files');
    }
  };

  const handleSelectFile = async (filePath: string) => {
    if (!project) return;
    if (fileContents[filePath] !== undefined) {
      setActiveFile(filePath);
      return;
    }
    try {
      await loadFileIntoEditor(project.projectId, filePath);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not open file');
    }
  };

  const handleEditorChange = (nextVal: string) => {
    if (!activeFile) return;
    setFileContents((prev) => ({ ...prev, [activeFile]: nextVal }));
    setDirtyFiles((prev) => ({ ...prev, [activeFile]: true }));
  };

  const flushDirtyFiles = useCallback(async (): Promise<ProjectState | null> => {
    if (!project) return null;
    const dirtyPaths = Object.entries(dirtyFiles)
      .filter(([, isDirty]) => isDirty)
      .map(([p]) => p);
    if (dirtyPaths.length === 0) return project;

    setSaving(true);
    try {
      let latest = project;
      for (const relPath of dirtyPaths) {
        latest = await saveProjectFile(
          project.projectId,
          relPath,
          fileContents[relPath] ?? '',
        );
      }
      setProject(latest);
      setDirtyFiles({});
      return latest;
    } finally {
      setSaving(false);
    }
  }, [project, dirtyFiles, fileContents]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushDirtyFiles().catch((err) => {
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flushDirtyFiles]);

  const handleCreateFile = async (relPath: string) => {
    if (!project) return;
    try {
      setErrorBanner(null);
      const updated = await saveProjectFile(project.projectId, relPath, '');
      setProject(updated);
      setFileContents((prev) => ({ ...prev, [relPath]: '' }));
      setDirtyFiles((prev) => ({ ...prev, [relPath]: false }));
      setActiveFile(relPath);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create file');
    }
  };

  const handleDeleteFile = async (relPath: string) => {
    if (!project) return;
    try {
      const updated = await deleteProjectFileApi(project.projectId, relPath);
      setProject(updated);
      if (activeFile === relPath) {
        const nextFile = updated.mainFile || updated.files.find((f) => f.isText)?.path || '';
        if (nextFile) await loadFileIntoEditor(updated.projectId, nextFile);
        else setActiveFile('');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete file');
    }
  };

  const handleSetMainFile = async (relPath: string) => {
    if (!project) return;
    try {
      const updated = await setMainFileApi(project.projectId, relPath);
      setProject(updated);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to set main file');
    }
  };

  const handleConvert = async () => {
    if (!project || selectedFormats.length === 0) return;
    setErrorBanner(null);
    setConverting(true);
    try {
      await flushDirtyFiles();
      const res = await convertProject(
        project.projectId,
        selectedFormats,
        options,
        project.mainFile,
      );
      setBatchResult(res);

      const bestPreview =
        res.results.find((r) => r.status === 'success' && r.previewMode === 'pdf') ||
        res.results.find((r) => r.status === 'success' && r.previewMode === 'html') ||
        res.results.find((r) => r.status === 'success' && r.previewMode === 'text') ||
        res.results.find((r) => r.status === 'success');

      if (bestPreview) {
        setPreviewResult(bestPreview);
        setPreviewMode('output');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setConverting(false);
    }
  };

  const mainTexSource =
    (project?.mainFile && fileContents[project.mainFile]) ??
    (activeFile && fileContents[activeFile]) ??
    '';

  const currentEditorValue = activeFile ? fileContents[activeFile] ?? '' : '';

  return (
    <div
      className={`flex min-h-screen flex-col ${
        darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
    >
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept=".tex,.ltx,.bib,.bst,.sty,.cls,.csl,.zip,.png,.jpg,.jpeg,.svg,.pdf"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          if (picked.length > 0) void handleUploadNewProject(picked);
          e.target.value = '';
        }}
      />

      <Header
        backendMode={backendMode}
        apiBase={apiBase}
        health={health}
        templates={templates}
        projectName={project?.name || 'Loading workspace…'}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onSelectTemplate={(id) => void handleSelectTemplate(id)}
        onTriggerUpload={() => uploadInputRef.current?.click()}
        onConnectBackend={handleConnectBackend}
      />

      {errorBanner && (
        <div className="mx-auto mt-2 w-full max-w-[1680px] px-3 sm:px-5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded p-0.5 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile View Switcher */}
      <div
        className={`sticky top-0 z-10 border-b px-3 py-2 lg:hidden ${
          darkMode ? 'border-slate-800 bg-slate-950/95' : 'border-slate-200 bg-slate-100/95'
        }`}
      >
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setMobileTab('editor')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              mobileTab === 'editor'
                ? 'bg-indigo-600 text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('convert')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              mobileTab === 'convert'
                ? 'bg-indigo-600 text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700'
            }`}
          >
            <FileOutput className="h-3.5 w-3.5" />
            <span>Convert ({selectedFormats.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('preview')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              mobileTab === 'preview'
                ? 'bg-indigo-600 text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <main className="mx-auto grid w-full max-w-[1680px] flex-1 grid-cols-1 gap-3 p-3 sm:p-4 lg:grid-cols-12">
        {/* Left Column: Files + Editor */}
        <section
          className={`flex flex-col gap-3 lg:col-span-6 lg:h-[calc(100vh-5.5rem)] ${
            mobileTab === 'editor' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {project && (
            <FileExplorer
              project={project}
              activeFile={activeFile}
              darkMode={darkMode}
              onSelectFile={(p) => void handleSelectFile(p)}
              onSetMainFile={(p) => void handleSetMainFile(p)}
              onCreateFile={(p) => void handleCreateFile(p)}
              onDeleteFile={(p) => void handleDeleteFile(p)}
              onUploadMoreFiles={(files) => void handleUploadToCurrentProject(files)}
            />
          )}

          <TexEditor
            filePath={activeFile}
            value={currentEditorValue}
            dirty={Boolean(activeFile && dirtyFiles[activeFile])}
            saving={saving}
            darkMode={darkMode}
            onChange={handleEditorChange}
            onSave={() => void flushDirtyFiles()}
            onDropFiles={(files) => void handleUploadNewProject(files)}
          />
        </section>

        {/* Right Column: Formats + Options + Results + Preview */}
        <section
          className={`flex flex-col gap-3 lg:col-span-6 lg:h-[calc(100vh-5.5rem)] lg:overflow-y-auto ${
            mobileTab !== 'editor' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div
            className={`flex flex-col gap-3 ${
              mobileTab === 'convert' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <FormatSelector
              backendMode={backendMode}
              formats={formats}
              presets={presets}
              selectedIds={selectedFormats}
              converting={converting}
              darkMode={darkMode}
              onChangeSelected={setSelectedFormats}
              onConvert={() => void handleConvert()}
            />

            {project && (
              <ExportOptions
                options={options}
                projectFiles={project.files}
                darkMode={darkMode}
                onChange={setOptions}
              />
            )}

            <ResultsPanel
              batch={batchResult}
              activePreviewFormatId={
                previewMode === 'output' ? previewResult?.formatId || null : null
              }
              darkMode={darkMode}
              onPreviewResult={(item) => {
                setPreviewResult(item);
                setPreviewMode('output');
                setMobileTab('preview');
              }}
            />
          </div>

          <div
            className={`flex-1 min-h-[420px] ${
              mobileTab === 'preview' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'
            }`}
          >
            <PreviewPane
              texSource={mainTexSource}
              selectedResult={previewResult}
              mode={previewMode}
              darkMode={darkMode}
              onChangeMode={setPreviewMode}
            />
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
