import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import type { ProjectFile, ProjectFileKind, ProjectState } from '../shared/types.js';
import { SAMPLE_TEMPLATES } from './templates.js';

const WORKSPACE_ROOT = path.join(
  process.env.TMPDIR || os.tmpdir(),
  'texforge-workspaces',
);

const TEXT_EXTENSIONS = new Set([
  '.tex',
  '.ltx',
  '.bib',
  '.bst',
  '.sty',
  '.cls',
  '.def',
  '.csl',
  '.txt',
  '.md',
  '.css',
  '.json',
  '.yaml',
  '.yml',
  '.csv',
  '.svg',
]);

const PROJECT_TTL_MS = 2 * 60 * 60 * 1000;

export function getWorkspaceRoot(): string {
  return WORKSPACE_ROOT;
}

export async function ensureWorkspaceRoot(): Promise<void> {
  await fs.mkdir(path.join(WORKSPACE_ROOT, 'projects'), { recursive: true });
  await fs.mkdir(path.join(WORKSPACE_ROOT, 'jobs'), { recursive: true });
}

export function sanitizeProjectId(id: string): string {
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(id)) {
    throw new Error('Invalid project or job identifier.');
  }
  return id;
}

export function resolveSafeProjectPath(baseDir: string, unsafeRelPath: string): string {
  if (!unsafeRelPath || unsafeRelPath.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const normalized = unsafeRelPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.startsWith('../') || normalized.includes('/../') || normalized === '..') {
    throw new Error(`Unsafe path traversal rejected: ${unsafeRelPath}`);
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, normalized);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Path escapes project directory: ${unsafeRelPath}`);
  }
  return resolvedTarget;
}

export function classifyFile(relPath: string): { kind: ProjectFileKind; isText: boolean } {
  const ext = path.extname(relPath).toLowerCase();
  if (ext === '.tex' || ext === '.ltx') return { kind: 'tex', isText: true };
  if (ext === '.bib' || ext === '.bst') return { kind: 'bib', isText: true };
  if (ext === '.sty' || ext === '.cls' || ext === '.def') return { kind: 'style', isText: true };
  if (ext === '.csl') return { kind: 'csl', isText: true };
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.eps', '.pdf'].includes(ext)) {
    return { kind: 'image', isText: ext === '.svg' };
  }
  return { kind: 'other', isText: TEXT_EXTENSIONS.has(ext) };
}

export function getProjectDir(projectId: string): string {
  return path.join(WORKSPACE_ROOT, 'projects', sanitizeProjectId(projectId));
}

export function getJobDir(jobId: string): string {
  return path.join(WORKSPACE_ROOT, 'jobs', sanitizeProjectId(jobId));
}

interface ProjectMeta {
  projectId: string;
  name: string;
  mainFile: string;
  createdAt: string;
}

async function listFilesRecursive(dir: string, rootDir = dir): Promise<ProjectFile[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: ProjectFile[] = [];

  for (const entry of entries) {
    if (entry.name === '.texforge-meta.json') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await listFilesRecursive(fullPath, rootDir);
      results.push(...nested);
    } else if (entry.isFile()) {
      const stat = await fs.stat(fullPath);
      const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
      const { kind, isText } = classifyFile(relPath);
      results.push({
        path: relPath,
        size: stat.size,
        kind,
        isText,
      });
    }
  }

  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}

export async function detectMainTexFile(projectDir: string, files: ProjectFile[]): Promise<string> {
  const texFiles = files.filter((f) => f.kind === 'tex');
  if (texFiles.length === 0) return '';

  const scored: Array<{ path: string; score: number }> = [];
  for (const file of texFiles) {
    let score = 0;
    const base = path.basename(file.path).toLowerCase();
    const depth = file.path.split('/').length;
    score -= depth * 10;

    if (base === 'main.tex') score += 40;
    else if (base === 'index.tex' || base === 'paper.tex' || base === 'document.tex') score += 25;

    try {
      const content = await fs.readFile(resolveSafeProjectPath(projectDir, file.path), 'utf8');
      if (/\\documentclass(\[[^\]]*\])?\{/.test(content)) score += 100;
      if (/\\begin\{document\}/.test(content)) score += 50;
    } catch {
      // ignore unreadable file during heuristic scoring
    }
    scored.push({ path: file.path, score });
  }

  scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return scored[0].path;
}

async function readMeta(projectDir: string): Promise<ProjectMeta> {
  const metaPath = path.join(projectDir, '.texforge-meta.json');
  const raw = await fs.readFile(metaPath, 'utf8');
  return JSON.parse(raw) as ProjectMeta;
}

async function writeMeta(projectDir: string, meta: ProjectMeta): Promise<void> {
  const metaPath = path.join(projectDir, '.texforge-meta.json');
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
}

export async function getProjectState(projectId: string): Promise<ProjectState> {
  const projectDir = getProjectDir(projectId);
  const meta = await readMeta(projectDir);
  const files = await listFilesRecursive(projectDir);
  if (!meta.mainFile || !files.some((f) => f.path === meta.mainFile)) {
    meta.mainFile = await detectMainTexFile(projectDir, files);
    await writeMeta(projectDir, meta);
  }
  return {
    ...meta,
    files,
  };
}

export async function createProjectFromFiles(
  name: string,
  entries: Array<{ path: string; content: Buffer | string }>,
  preferredMainFile?: string,
): Promise<ProjectState> {
  await ensureWorkspaceRoot();
  const projectId = crypto.randomBytes(8).toString('hex');
  const projectDir = getProjectDir(projectId);
  await fs.mkdir(projectDir, { recursive: true });

  for (const entry of entries) {
    const cleanRel = entry.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel) continue;
    const destPath = resolveSafeProjectPath(projectDir, cleanRel);
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, entry.content);
  }

  const files = await listFilesRecursive(projectDir);
  const detectedMain =
    preferredMainFile && files.some((f) => f.path === preferredMainFile)
      ? preferredMainFile
      : await detectMainTexFile(projectDir, files);

  const meta: ProjectMeta = {
    projectId,
    name: name || 'Untitled LaTeX Project',
    mainFile: detectedMain,
    createdAt: new Date().toISOString(),
  };
  await writeMeta(projectDir, meta);

  return {
    ...meta,
    files,
  };
}

export async function createProjectFromTemplate(templateId: string): Promise<ProjectState> {
  const template = SAMPLE_TEMPLATES.find((t) => t.id === templateId) || SAMPLE_TEMPLATES[0];
  const entries = Object.entries(template.files).map(([filePath, content]) => ({
    path: filePath,
    content,
  }));
  return createProjectFromFiles(template.name, entries, template.mainFile);
}

export function extractSafeZipEntries(
  zipBuffer: Buffer,
): Array<{ path: string; content: Buffer }> {
  const zip = new AdmZip(zipBuffer);
  const rawEntries = zip.getEntries();

  const fileEntries: Array<{ rawPath: string; content: Buffer }> = [];
  for (const entry of rawEntries) {
    if (entry.isDirectory) continue;
    const normalized = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized) continue;
    if (
      normalized.startsWith('__MACOSX/') ||
      normalized.includes('/._') ||
      path.basename(normalized) === '.DS_Store'
    ) {
      continue;
    }
    if (
      normalized.startsWith('../') ||
      normalized.includes('/../') ||
      normalized === '..' ||
      normalized.includes('\0') ||
      /^[a-zA-Z]:/.test(normalized)
    ) {
      throw new Error(`Unsafe ZIP entry rejected: ${entry.entryName}`);
    }
    fileEntries.push({
      rawPath: normalized,
      content: entry.getData(),
    });
  }

  if (fileEntries.length === 0) {
    throw new Error('The uploaded ZIP archive contains no readable files.');
  }

  // Strip single common root wrapper directory if all files share one
  const topSegments = new Set(
    fileEntries.map((e) => (e.rawPath.includes('/') ? e.rawPath.split('/')[0] : '')),
  );
  const shouldStripRoot =
    topSegments.size === 1 && !topSegments.has('') && fileEntries.every((e) => e.rawPath.includes('/'));

  return fileEntries.map((e) => ({
    path: shouldStripRoot ? e.rawPath.slice(e.rawPath.indexOf('/') + 1) : e.rawPath,
    content: e.content,
  }));
}

export async function upsertProjectFiles(
  projectId: string,
  entries: Array<{ path: string; content: Buffer | string }>,
): Promise<ProjectState> {
  const projectDir = getProjectDir(projectId);
  await readMeta(projectDir);
  for (const entry of entries) {
    const dest = resolveSafeProjectPath(projectDir, entry.path);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, entry.content);
  }
  return getProjectState(projectId);
}

export async function readProjectTextFile(projectId: string, relPath: string): Promise<string> {
  const projectDir = getProjectDir(projectId);
  const target = resolveSafeProjectPath(projectDir, relPath);
  return fs.readFile(target, 'utf8');
}

export async function writeProjectTextFile(
  projectId: string,
  relPath: string,
  content: string,
): Promise<ProjectState> {
  const projectDir = getProjectDir(projectId);
  await readMeta(projectDir);
  const target = resolveSafeProjectPath(projectDir, relPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
  return getProjectState(projectId);
}

export async function deleteProjectFile(projectId: string, relPath: string): Promise<ProjectState> {
  const projectDir = getProjectDir(projectId);
  await readMeta(projectDir);
  const target = resolveSafeProjectPath(projectDir, relPath);
  await fs.rm(target, { force: true });
  return getProjectState(projectId);
}

export async function setProjectMainFile(projectId: string, mainFile: string): Promise<ProjectState> {
  const projectDir = getProjectDir(projectId);
  const meta = await readMeta(projectDir);
  resolveSafeProjectPath(projectDir, mainFile);
  meta.mainFile = mainFile;
  await writeMeta(projectDir, meta);
  return getProjectState(projectId);
}

export async function cleanupStaleWorkspaces(): Promise<void> {
  await ensureWorkspaceRoot();
  const cutoff = Date.now() - PROJECT_TTL_MS;
  for (const bucket of ['projects', 'jobs']) {
    const bucketDir = path.join(WORKSPACE_ROOT, bucket);
    const entries = await fs.readdir(bucketDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(bucketDir, entry.name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && stat.mtimeMs < cutoff) {
        await fs.rm(full, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
}
