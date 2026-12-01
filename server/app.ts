import fs from 'node:fs/promises';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import archiver from 'archiver';
import type { ConversionOptions } from '../shared/types.js';
import { FORMAT_PRESETS, OUTPUT_FORMATS } from './formats.js';
import { SAMPLE_TEMPLATES } from './templates.js';
import {
  cleanupStaleWorkspaces,
  createProjectFromFiles,
  createProjectFromTemplate,
  deleteProjectFile,
  ensureWorkspaceRoot,
  extractSafeZipEntries,
  getJobDir,
  getProjectState,
  readProjectTextFile,
  resolveSafeProjectPath,
  setProjectMainFile,
  upsertProjectFiles,
  writeProjectTextFile,
} from './projectStore.js';
import { checkEngineHealth, runBatchConversion } from './converter.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 60,
  },
});

const FORMATS_BY_EXT_DESC = [...OUTPUT_FORMATS].sort(
  (a, b) => b.extension.length - a.extension.length,
);

function getMimeTypeForOutput(filename: string): string {
  const match = FORMATS_BY_EXT_DESC.find((f) => filename.endsWith(f.extension));
  return match?.mimeType || 'application/octet-stream';
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

function collectUploadedEntries(
  files: Express.Multer.File[],
  relativePathsRaw?: unknown,
): Array<{ path: string; content: Buffer }> {
  const relativePaths = Array.isArray(relativePathsRaw)
    ? relativePathsRaw.map(String)
    : typeof relativePathsRaw === 'string'
      ? [relativePathsRaw]
      : [];

  const entries: Array<{ path: string; content: Buffer }> = [];
  files.forEach((file, idx) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.zip') {
      entries.push(...extractSafeZipEntries(file.buffer));
    } else {
      const chosenPath = relativePaths[idx] || file.originalname;
      entries.push({
        path: chosenPath.replace(/\\/g, '/').replace(/^\/+/, ''),
        content: file.buffer,
      });
    }
  });
  return entries;
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '15mb' }));

  void cleanupStaleWorkspaces().catch(() => {});

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      await ensureWorkspaceRoot();
      const engines = await checkEngineHealth();
      res.json({
        ok: engines.pandocAvailable || engines.tectonicAvailable,
        engines,
        formatsCount: OUTPUT_FORMATS.length,
      });
    }),
  );

  app.get('/api/formats', (_req, res) => {
    res.json({
      formats: OUTPUT_FORMATS,
      presets: FORMAT_PRESETS,
    });
  });

  app.get('/api/templates', (_req, res) => {
    res.json({
      templates: SAMPLE_TEMPLATES,
    });
  });

  app.post(
    '/api/projects/template',
    asyncHandler(async (req, res) => {
      const templateId = String(req.body?.templateId || SAMPLE_TEMPLATES[0].id);
      const project = await createProjectFromTemplate(templateId);
      res.status(201).json(project);
    }),
  );

  app.post(
    '/api/projects/create',
    asyncHandler(async (req, res) => {
      const name = String(req.body?.name || 'Untitled Project');
      const filesMap = req.body?.files as Record<string, string> | undefined;
      if (!filesMap || typeof filesMap !== 'object' || Object.keys(filesMap).length === 0) {
        res.status(400).json({ error: 'Provide at least one file in "files".' });
        return;
      }
      const entries = Object.entries(filesMap).map(([filePath, content]) => ({
        path: filePath,
        content: String(content ?? ''),
      }));
      const preferredMain = req.body?.mainFile ? String(req.body.mainFile) : undefined;
      const project = await createProjectFromFiles(name, entries, preferredMain);
      res.status(201).json(project);
    }),
  );

  app.post(
    '/api/projects/upload',
    upload.array('files', 60),
    asyncHandler(async (req, res) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files uploaded.' });
        return;
      }
      const entries = collectUploadedEntries(files, req.body?.paths);
      if (entries.length === 0) {
        res.status(400).json({ error: 'Uploaded files were empty.' });
        return;
      }
      const defaultName =
        files.length === 1
          ? path.basename(files[0].originalname, path.extname(files[0].originalname))
          : 'Uploaded LaTeX Project';
      const name = req.body?.name ? String(req.body.name) : defaultName;
      const project = await createProjectFromFiles(name, entries);
      res.status(201).json(project);
    }),
  );

  app.get(
    '/api/projects/:projectId',
    asyncHandler(async (req, res) => {
      const project = await getProjectState(String(req.params.projectId));
      res.json(project);
    }),
  );

  app.get(
    '/api/projects/:projectId/file',
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const relPath = String(req.query.path || '');
      if (!relPath) {
        res.status(400).json({ error: 'Missing "path" query parameter.' });
        return;
      }
      const content = await readProjectTextFile(projectId, relPath);
      res.json({ path: relPath, content });
    }),
  );

  app.put(
    '/api/projects/:projectId/file',
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const relPath = String(req.body?.path || '');
      const content = String(req.body?.content ?? '');
      if (!relPath) {
        res.status(400).json({ error: 'Missing "path" in request body.' });
        return;
      }
      const project = await writeProjectTextFile(projectId, relPath, content);
      res.json(project);
    }),
  );

  app.delete(
    '/api/projects/:projectId/file',
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const relPath = String(req.query.path || '');
      if (!relPath) {
        res.status(400).json({ error: 'Missing "path" query parameter.' });
        return;
      }
      const project = await deleteProjectFile(projectId, relPath);
      res.json(project);
    }),
  );

  app.post(
    '/api/projects/:projectId/upload',
    upload.array('files', 60),
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files uploaded.' });
        return;
      }
      const entries = collectUploadedEntries(files, req.body?.paths);
      const project = await upsertProjectFiles(projectId, entries);
      res.json(project);
    }),
  );

  app.put(
    '/api/projects/:projectId/main',
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const mainFile = String(req.body?.mainFile || '');
      if (!mainFile) {
        res.status(400).json({ error: 'Missing "mainFile" in request body.' });
        return;
      }
      const project = await setProjectMainFile(projectId, mainFile);
      res.json(project);
    }),
  );

  app.post(
    '/api/projects/:projectId/convert',
    asyncHandler(async (req, res) => {
      const projectId = String(req.params.projectId);
      const formats = Array.isArray(req.body?.formats)
        ? req.body.formats.map(String)
        : [];
      const options = (req.body?.options || {}) as Partial<ConversionOptions>;
      const mainFile = req.body?.mainFile ? String(req.body.mainFile) : undefined;
      const result = await runBatchConversion(projectId, formats, options, mainFile);
      res.json(result);
    }),
  );

  app.get(
    '/api/jobs/:jobId/files/:filename',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId);
      const filename = String(req.params.filename);
      const jobDir = getJobDir(jobId);
      const filePath = resolveSafeProjectPath(jobDir, filename);
      await fs.access(filePath);

      const mimeType = getMimeTypeForOutput(filename);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const forceDownload = req.query.download === '1';
      res.setHeader(
        'Content-Disposition',
        `${forceDownload ? 'attachment' : 'inline'}; filename="${path.basename(filename).replace(/"/g, '')}"`,
      );
      res.sendFile(filePath);
    }),
  );

  app.get(
    '/api/jobs/:jobId/bundle.zip',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId);
      const jobDir = getJobDir(jobId);
      const entries = await fs.readdir(jobDir, { withFileTypes: true });
      const outputFiles = entries.filter(
        (e) => e.isFile() && !e.name.startsWith('.texforge-'),
      );

      if (outputFiles.length === 0) {
        res.status(404).json({ error: 'No converted outputs found in this job.' });
        return;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="texforge-bundle-${jobId.slice(0, 8)}.zip"`,
      );

      const archive = archiver('zip', { zlib: { level: 9 } });
      archive.on('error', (err) => {
        if (!res.headersSent) {
          res.status(500).json({ error: err.message });
        } else {
          res.end();
        }
      });

      archive.pipe(res);
      for (const file of outputFiles) {
        archive.file(path.join(jobDir, file.name), { name: file.name });
      }
      await archive.finalize();
    }),
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    const isClientError =
      /invalid|unsafe|missing|provide|no files|empty|select at least|enoent/i.test(message);
    res.status(isClientError ? 400 : 500).json({ error: message });
  });

  return app;
}
