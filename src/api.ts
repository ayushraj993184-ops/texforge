import type {
  BatchConversionResponse,
  ConversionOptions,
  EngineHealth,
  OutputFormat,
  ProjectState,
  TemplateInfo,
} from '../shared/types';

export interface FormatPreset {
  id: string;
  label: string;
  description: string;
  formatIds: string[];
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchHealth(): Promise<{
  ok: boolean;
  engines: EngineHealth;
  formatsCount: number;
}> {
  return requestJson('/api/health');
}

export function fetchFormats(): Promise<{
  formats: OutputFormat[];
  presets: FormatPreset[];
}> {
  return requestJson('/api/formats');
}

export function fetchTemplates(): Promise<{ templates: TemplateInfo[] }> {
  return requestJson('/api/templates');
}

export function createProjectFromTemplate(templateId: string): Promise<ProjectState> {
  return requestJson('/api/projects/template', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ templateId }),
  });
}

export function createProjectFromText(
  name: string,
  files: Record<string, string>,
  mainFile?: string,
): Promise<ProjectState> {
  return requestJson('/api/projects/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, files, mainFile }),
  });
}

export function uploadNewProject(files: File[], name?: string): Promise<ProjectState> {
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

export function uploadFilesToProject(projectId: string, files: File[]): Promise<ProjectState> {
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

export function fetchProjectFile(
  projectId: string,
  filePath: string,
): Promise<{ path: string; content: string }> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
  );
}

export function saveProjectFile(
  projectId: string,
  filePath: string,
  content: string,
): Promise<ProjectState> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath, content }),
  });
}

export function deleteProjectFileApi(
  projectId: string,
  filePath: string,
): Promise<ProjectState> {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
    { method: 'DELETE' },
  );
}

export function setMainFileApi(projectId: string, mainFile: string): Promise<ProjectState> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/main`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mainFile }),
  });
}

export function convertProject(
  projectId: string,
  formats: string[],
  options: ConversionOptions,
  mainFile?: string,
): Promise<BatchConversionResponse> {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/convert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ formats, options, mainFile }),
  });
}
