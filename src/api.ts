import { FORMAT_PRESETS, OUTPUT_FORMATS } from '../shared/formats';
import { SAMPLE_TEMPLATES } from '../shared/templates';
import type {
  BackendMode,
  BatchConversionResponse,
  ConversionOptions,
  EngineHealth,
  OutputFormat,
  ProjectFile,
  ProjectState,
  TemplateInfo,
} from '../shared/types';
import {
  classifyBrowserFile,
  detectMainTexPath,
  extractZipInBrowser,
  runBrowserConversion,
} from './utils/browserEngine';

export interface FormatPreset {
  id: string;
  label: string;
  description: string;
  formatIds: string[];
}

const STORAGE_KEY = 'texforge_backend_url';

interface BrowserProjectRecord {
  state: ProjectState;
  contents: Record<string, string>;
}

const browserProjects = new Map<string, BrowserProjectRecord>();
let currentMode: BackendMode = 'server';
let currentApiBase = '';

function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function getSavedBackendUrl(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveBackendUrl(url: string): void {
  try {
    const clean = normalizeApiBase(url);
    if (clean) localStorage.setItem(STORAGE_KEY, clean);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage failures in private browsing
  }
}

export function getBackendMode(): BackendMode {
  return currentMode;
}

export function getActiveApiBase(): string {
  return currentApiBase;
}

function prefixUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return `${currentApiBase}${url}`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${currentApiBase}${url}`, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function probeServerHealth(baseUrl: string): Promise<{
  ok: boolean;
  engines: EngineHealth;
  formatsCount: number;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ok?: boolean;
      engines?: EngineHealth;
      formatsCount?: number;
    };
    if (!json || typeof json.engines !== 'object') return null;
    return {
      ok: Boolean(json.ok),
      engines: json.engines,
      formatsCount: Number(json.formatsCount || OUTPUT_FORMATS.length),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function initializeBackend(explicitUrl?: string): Promise<{
  mode: BackendMode;
  apiBase: string;
  engines: EngineHealth | null;
}> {
  const targetBase = normalizeApiBase(
    explicitUrl !== undefined ? explicitUrl : getSavedBackendUrl(),
  );

  // On GitHub Pages (*.github.io) with no explicit custom backend URL, activate browser engine directly
  const isStaticPagesHost =
    !targetBase &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('github.io');

  if (!isStaticPagesHost) {
    const probed = await probeServerHealth(targetBase);
    if (probed && probed.ok) {
      currentMode = 'server';
      currentApiBase = targetBase;
      if (explicitUrl !== undefined) saveBackendUrl(targetBase);
      return {
        mode: 'server',
        apiBase: targetBase,
        engines: probed.engines,
      };
    }
    if (explicitUrl !== undefined && targetBase) {
      throw new Error(`Could not connect to TeXForge server at ${targetBase}/api/health`);
    }
  }

  currentMode = 'browser';
  currentApiBase = '';
  if (explicitUrl !== undefined && !targetBase) {
    saveBackendUrl('');
  }
  return {
    mode: 'browser',
    apiBase: '',
    engines: null,
  };
}

function buildBrowserProjectState(
  projectId: string,
  name: string,
  contents: Record<string, string>,
  sizes: Record<string, number>,
  preferredMain?: string,
  createdAt?: string,
): ProjectState {
  const files: ProjectFile[] = Object.keys(contents)
    .sort((a, b) => a.localeCompare(b))
    .map((p) => {
      const { kind, isText } = classifyBrowserFile(p);
      return {
        path: p,
        size: sizes[p] ?? new TextEncoder().encode(contents[p]).byteLength,
        kind,
        isText,
      };
    });

  const mainFile =
    preferredMain && files.some((f) => f.path === preferredMain)
      ? preferredMain
      : detectMainTexPath(files, contents);

  return {
    projectId,
    name,
    mainFile,
    files,
    createdAt: createdAt || new Date().toISOString(),
  };
}

async function readBrowserFiles(
  files: File[],
): Promise<{ contents: Record<string, string>; sizes: Record<string, number> }> {
  const contents: Record<string, string> = {};
  const sizes: Record<string, number> = {};

  for (const file of files) {
    if (file.name.toLowerCase().endsWith('.zip')) {
      const extracted = await extractZipInBrowser(file);
      for (const entry of extracted) {
        contents[entry.path] = entry.content;
        sizes[entry.path] = entry.size;
      }
    } else {
      const rel =
        ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name)
          .replace(/\\/g, '/')
          .replace(/^\/+/, '');
      const { isText } = classifyBrowserFile(rel);
      contents[rel] = isText ? await file.text() : '';
      sizes[rel] = file.size;
    }
  }
  return { contents, sizes };
}

export async function fetchFormats(): Promise<{
  formats: OutputFormat[];
  presets: FormatPreset[];
}> {
  if (currentMode === 'browser') {
    return { formats: OUTPUT_FORMATS, presets: FORMAT_PRESETS };
  }
  return requestJson('/api/formats');
}

export async function fetchTemplates(): Promise<{ templates: TemplateInfo[] }> {
  if (currentMode === 'browser') {
    return { templates: SAMPLE_TEMPLATES };
  }
  return requestJson('/api/templates');
}

export async function createProjectFromTemplate(templateId: string): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const tpl = SAMPLE_TEMPLATES.find((t) => t.id === templateId) || SAMPLE_TEMPLATES[0];
    const projectId = `browser-${Math.random().toString(36).slice(2, 10)}`;
    const contents = { ...tpl.files };
    const state = buildBrowserProjectState(projectId, tpl.name, contents, {}, tpl.mainFile);
    browserProjects.set(projectId, { state, contents });
    return state;
  }
  return requestJson('/api/projects/template', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ templateId }),
  });
}

export async function createProjectFromText(
  name: string,
  files: Record<string, string>,
  mainFile?: string,
): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const projectId = `browser-${Math.random().toString(36).slice(2, 10)}`;
    const contents = { ...files };
    const state = buildBrowserProjectState(projectId, name, contents, {}, mainFile);
    browserProjects.set(projectId, { state, contents });
    return state;
  }
  return requestJson('/api/projects/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, files, mainFile }),
  });
}

export async function uploadNewProject(files: File[], name?: string): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const { contents, sizes } = await readBrowserFiles(files);
    if (Object.keys(contents).length === 0) {
      throw new Error('No readable files were uploaded.');
    }
    const projectId = `browser-${Math.random().toString(36).slice(2, 10)}`;
    const defaultName =
      files.length === 1
        ? files[0].name.replace(/\.[^.]+$/, '')
        : 'Uploaded LaTeX Project';
    const state = buildBrowserProjectState(projectId, name || defaultName, contents, sizes);
    browserProjects.set(projectId, { state, contents });
    return state;
  }

  const form = new FormData();
  if (name) form.append('name', name);
  for (const file of files) {
    form.append('files', file);
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    form.append('paths', rel);
  }
  return requestJson('/api/projects/upload', {
    method: 'POST',
    body: form,
  });
}

export async function uploadFilesToProject(projectId: string, files: File[]): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    const { contents, sizes } = await readBrowserFiles(files);
    const merged = { ...record.contents, ...contents };
    const existingSizes = Object.fromEntries(record.state.files.map((f) => [f.path, f.size]));
    const state = buildBrowserProjectState(
      projectId,
      record.state.name,
      merged,
      { ...existingSizes, ...sizes },
      record.state.mainFile,
      record.state.createdAt,
    );
    browserProjects.set(projectId, { state, contents: merged });
    return state;
  }

  const form = new FormData();
  for (const file of files) {
    form.append('files', file);
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    form.append('paths', rel);
  }
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/upload`, {
    method: 'POST',
    body: form,
  });
}

export async function fetchProjectFile(
  projectId: string,
  filePath: string,
): Promise<{ path: string; content: string }> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    return { path: filePath, content: record.contents[filePath] ?? '' };
  }
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
  );
}

export async function saveProjectFile(
  projectId: string,
  filePath: string,
  content: string,
): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    const merged = { ...record.contents, [filePath]: content };
    const existingSizes = Object.fromEntries(record.state.files.map((f) => [f.path, f.size]));
    existingSizes[filePath] = new TextEncoder().encode(content).byteLength;
    const state = buildBrowserProjectState(
      projectId,
      record.state.name,
      merged,
      existingSizes,
      record.state.mainFile,
      record.state.createdAt,
    );
    browserProjects.set(projectId, { state, contents: merged });
    return state;
  }
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath, content }),
  });
}

export async function deleteProjectFileApi(
  projectId: string,
  filePath: string,
): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    const nextContents = { ...record.contents };
    delete nextContents[filePath];
    const existingSizes = Object.fromEntries(record.state.files.map((f) => [f.path, f.size]));
    delete existingSizes[filePath];
    const state = buildBrowserProjectState(
      projectId,
      record.state.name,
      nextContents,
      existingSizes,
      record.state.mainFile === filePath ? undefined : record.state.mainFile,
      record.state.createdAt,
    );
    browserProjects.set(projectId, { state, contents: nextContents });
    return state;
  }
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
    { method: 'DELETE' },
  );
}

export async function setMainFileApi(projectId: string, mainFile: string): Promise<ProjectState> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    const existingSizes = Object.fromEntries(record.state.files.map((f) => [f.path, f.size]));
    const state = buildBrowserProjectState(
      projectId,
      record.state.name,
      record.contents,
      existingSizes,
      mainFile,
      record.state.createdAt,
    );
    browserProjects.set(projectId, { state, contents: record.contents });
    return state;
  }
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mainFile }),
  });
}

export async function convertProject(
  projectId: string,
  formats: string[],
  options: ConversionOptions,
  mainFile?: string,
): Promise<BatchConversionResponse> {
  if (currentMode === 'browser') {
    const record = browserProjects.get(projectId);
    if (!record) throw new Error('Project not found in browser workspace.');
    return runBrowserConversion(
      projectId,
      mainFile || record.state.mainFile,
      record.contents,
      formats,
      options,
    );
  }

  const res = await requestJson<BatchConversionResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/convert`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formats, options, mainFile }),
    },
  );
  return {
    ...res,
    zipDownloadUrl: prefixUrl(res.zipDownloadUrl),
    results: res.results.map((r) => ({
      ...r,
      downloadUrl: prefixUrl(r.downloadUrl),
      previewUrl: prefixUrl(r.previewUrl),
    })),
  };
}
