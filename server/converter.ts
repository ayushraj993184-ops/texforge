import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  BatchConversionResponse,
  ConversionOptions,
  ConversionResultItem,
  EngineHealth,
  OutputFormat,
} from '../shared/types.js';
import { DEFAULT_CONVERSION_OPTIONS } from '../shared/types.js';
import { FORMAT_BY_ID } from './formats.js';
import {
  getJobDir,
  getProjectDir,
  getProjectState,
  resolveSafeProjectPath,
} from './projectStore.js';

const execFileAsync = promisify(execFile);

const CONVERSION_TIMEOUT_MS = 180_000;
const MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const BATCH_CONCURRENCY = 3;

async function runBinary(
  cmd: string,
  args: string[],
  cwd?: string,
): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(cmd, args, {
    cwd,
    timeout: CONVERSION_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER_BYTES,
    env: {
      ...process.env,
      NO_COLOR: '1',
      TERM: 'dumb',
    },
  });
  return { stdout: stdout ?? '', stderr: stderr ?? '' };
}

export async function checkEngineHealth(): Promise<EngineHealth> {
  const [pandocRes, tectonicRes] = await Promise.allSettled([
    runBinary('pandoc', ['--version']),
    runBinary('tectonic', ['--version']),
  ]);

  let pandocVersion: string | null = null;
  if (pandocRes.status === 'fulfilled') {
    const firstLine = pandocRes.value.stdout.split(/\r?\n/)[0]?.trim();
    pandocVersion = firstLine || 'installed';
  }

  let tectonicVersion: string | null = null;
  if (tectonicRes.status === 'fulfilled') {
    const firstLine = tectonicRes.value.stdout.split(/\r?\n/)[0]?.trim();
    tectonicVersion = firstLine || 'installed';
  }

  return {
    pandocAvailable: pandocVersion !== null,
    pandocVersion,
    tectonicAvailable: tectonicVersion !== null,
    tectonicVersion,
  };
}

export function isFullLatexDocument(texContent: string): boolean {
  return /\\documentclass(?:\[[^\]]*\])?\{/.test(texContent);
}

export function wrapLatexSnippet(snippet: string, options: ConversionOptions): string {
  const paper =
    options.pageSize === 'letter'
      ? 'letterpaper'
      : options.pageSize === 'a5'
        ? 'a5paper'
        : options.pageSize === 'legal'
          ? 'legalpaper'
          : 'a4paper';

  const titleBlock = options.titleOverride
    ? `\\title{${options.titleOverride}}\n`
    : '';
  const authorBlock = options.authorOverride
    ? `\\author{${options.authorOverride}}\n`
    : '';
  const dateBlock = options.dateOverride
    ? `\\date{${options.dateOverride}}\n`
    : '\\date{}\n';
  const makeTitle = options.titleOverride ? '\\maketitle\n' : '';
  const tocBlock = options.toc ? '\\tableofcontents\n\\newpage\n' : '';

  return `\\documentclass[11pt,${paper}]{article}
\\usepackage[margin=${Math.max(5, Math.min(60, options.marginMm))}mm]{geometry}
\\usepackage{amsmath, amssymb}
\\usepackage{booktabs}
\\usepackage{graphicx}
\\usepackage{hyperref}
${titleBlock}${authorBlock}${dateBlock}\\begin{document}
${makeTitle}${tocBlock}${snippet}
\\end{document}
`;
}

async function resolveBibliographyFiles(
  projectDir: string,
  texContent: string,
  options: ConversionOptions,
): Promise<string[]> {
  if (!options.useCitations) return [];

  if (options.bibFile) {
    try {
      const candidate = resolveSafeProjectPath(projectDir, options.bibFile);
      await fs.access(candidate);
      return [candidate];
    } catch {
      return [];
    }
  }

  const found = new Set<string>();
  const bibRegex = /\\(?:bibliography|addbibresource)\{([^}]+)\}/g;
  for (const match of texContent.matchAll(bibRegex)) {
    const names = match[1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const rawName of names) {
      const withExt = rawName.endsWith('.bib') ? rawName : `${rawName}.bib`;
      try {
        const candidate = resolveSafeProjectPath(projectDir, withExt);
        await fs.access(candidate);
        found.add(candidate);
      } catch {
        // ignore missing referenced bib file
      }
    }
  }

  return Array.from(found);
}

function sanitizeOutputBaseName(mainFile: string): string {
  const base = path.basename(mainFile, path.extname(mainFile));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'document';
}

function normalizeOptions(partial?: Partial<ConversionOptions>): ConversionOptions {
  return {
    ...DEFAULT_CONVERSION_OPTIONS,
    ...partial,
    tocDepth: Math.max(1, Math.min(6, Number(partial?.tocDepth ?? DEFAULT_CONVERSION_OPTIONS.tocDepth) || 3)),
    marginMm: Math.max(5, Math.min(60, Number(partial?.marginMm ?? DEFAULT_CONVERSION_OPTIONS.marginMm) || 22)),
  };
}

function extractExecErrorText(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { stderr?: string; stdout?: string; message?: string };
    const combined = [e.stderr, e.stdout, e.message].filter(Boolean).join('\n').trim();
    return combined || 'Unknown conversion error';
  }
  return String(err);
}

async function convertViaTectonic(
  projectDir: string,
  mainFile: string,
  texContent: string,
  jobOutDir: string,
  outPath: string,
  options: ConversionOptions,
): Promise<{ logs: string; engineUsed: string }> {
  let inputFileRel = mainFile;
  let tempSnippetPath: string | null = null;

  if (!isFullLatexDocument(texContent)) {
    const snippetName = `.texforge-snippet-${crypto.randomBytes(4).toString('hex')}.tex`;
    tempSnippetPath = resolveSafeProjectPath(projectDir, snippetName);
    await fs.writeFile(tempSnippetPath, wrapLatexSnippet(texContent, options), 'utf8');
    inputFileRel = snippetName;
  }

  try {
    const { stdout, stderr } = await runBinary(
      'tectonic',
      ['--untrusted', '--color', 'never', '-o', jobOutDir, inputFileRel],
      projectDir,
    );

    const expectedPdfName = `${path.basename(inputFileRel, path.extname(inputFileRel))}.pdf`;
    const producedPdf = path.join(jobOutDir, expectedPdfName);
    if (producedPdf !== outPath) {
      await fs.rename(producedPdf, outPath);
    }

    return {
      logs: [stdout, stderr].filter(Boolean).join('\n').trim() || 'Compiled successfully with Tectonic.',
      engineUsed: 'tectonic',
    };
  } finally {
    if (tempSnippetPath) {
      await fs.rm(tempSnippetPath, { force: true }).catch(() => {});
    }
  }
}

async function convertViaPandoc(
  projectDir: string,
  mainFile: string,
  texContent: string,
  outPath: string,
  format: OutputFormat,
  options: ConversionOptions,
): Promise<{ logs: string; engineUsed: string }> {
  const args: string[] = [
    mainFile,
    '-f',
    'latex',
    '-t',
    format.pandocFormat,
    '--resource-path',
    projectDir,
    '-o',
    outPath,
  ];

  const isPdf = format.id === 'pdf';
  const isBinaryDoc = ['docx', 'odt', 'epub', 'pptx'].includes(format.id);
  const omitStandalone = ['json', 'ipynb'].includes(format.id);

  if (isPdf) {
    const paper =
      options.pageSize === 'letter'
        ? 'letterpaper'
        : options.pageSize === 'a5'
          ? 'a5paper'
          : options.pageSize === 'legal'
            ? 'legalpaper'
            : 'a4paper';
    args.push(
      '--pdf-engine=tectonic',
      '--pdf-engine-opt=--untrusted',
      '--pdf-engine-opt=--color=never',
      '-V',
      `geometry:${paper}`,
      '-V',
      `geometry:margin=${options.marginMm}mm`,
    );
  }

  if (!omitStandalone && (options.standalone || isPdf || isBinaryDoc)) {
    args.push('--standalone');
  }

  if (options.toc && format.id !== 'json' && format.id !== 'plain') {
    args.push('--toc', `--toc-depth=${options.tocDepth}`);
  }

  if (options.numberSections && format.id !== 'json' && format.id !== 'plain') {
    args.push('--number-sections');
  }

  if (format.id === 'html5' || format.id === 'revealjs') {
    if (options.mathMode === 'katex') args.push('--katex');
    else if (options.mathMode === 'mathjax') args.push('--mathjax');
    else if (options.mathMode === 'mathml') args.push('--mathml');
  }

  if (options.titleOverride?.trim()) {
    args.push('-M', `title=${options.titleOverride.trim()}`);
  }
  if (options.authorOverride?.trim()) {
    args.push('-M', `author=${options.authorOverride.trim()}`);
  }
  if (options.dateOverride?.trim()) {
    args.push('-M', `date=${options.dateOverride.trim()}`);
  }

  if (format.id !== 'json') {
    const bibFiles = await resolveBibliographyFiles(projectDir, texContent, options);
    if (bibFiles.length > 0) {
      args.push('--citeproc');
      for (const bib of bibFiles) {
        args.push(`--bibliography=${bib}`);
      }
      if (options.cslFile) {
        try {
          const cslPath = resolveSafeProjectPath(projectDir, options.cslFile);
          await fs.access(cslPath);
          args.push(`--csl=${cslPath}`);
        } catch {
          // ignore missing csl file
        }
      }
    }
  }

  const { stdout, stderr } = await runBinary('pandoc', args, projectDir);
  const logs =
    [stdout, stderr].filter(Boolean).join('\n').trim() ||
    `Converted cleanly via Pandoc (${format.pandocFormat}).`;

  return {
    logs,
    engineUsed: isPdf ? 'pandoc+tectonic' : `pandoc (${format.pandocFormat})`,
  };
}

export async function convertSingleFormat(
  projectId: string,
  jobId: string,
  formatId: string,
  rawOptions?: Partial<ConversionOptions>,
  mainFileOverride?: string,
): Promise<ConversionResultItem> {
  const format = FORMAT_BY_ID.get(formatId);
  if (!format) {
    return {
      formatId,
      label: formatId,
      extension: '',
      mimeType: 'application/octet-stream',
      previewMode: 'binary',
      status: 'error',
      durationMs: 0,
      engineUsed: 'none',
      logs: '',
      error: `Unsupported format: ${formatId}`,
    };
  }

  const start = Date.now();
  const options = normalizeOptions(rawOptions);
  const project = await getProjectState(projectId);
  const mainFile = mainFileOverride || project.mainFile;
  if (!mainFile) {
    return {
      formatId: format.id,
      label: format.label,
      extension: format.extension,
      mimeType: format.mimeType,
      previewMode: format.previewMode,
      status: 'error',
      durationMs: Date.now() - start,
      engineUsed: 'none',
      logs: '',
      error: 'No main .tex file found in project.',
    };
  }

  const projectDir = getProjectDir(projectId);
  const mainTexAbs = resolveSafeProjectPath(projectDir, mainFile);
  const texContent = await fs.readFile(mainTexAbs, 'utf8');

  const jobOutDir = getJobDir(jobId);
  await fs.mkdir(jobOutDir, { recursive: true });

  const baseName = sanitizeOutputBaseName(mainFile);
  const outputFilename = `${baseName}${format.extension}`;
  const outPath = resolveSafeProjectPath(jobOutDir, outputFilename);

  try {
    const { logs, engineUsed } =
      format.id === 'pdf' && options.pdfEngine === 'tectonic'
        ? await convertViaTectonic(projectDir, mainFile, texContent, jobOutDir, outPath, options)
        : await convertViaPandoc(projectDir, mainFile, texContent, outPath, format, options);

    const stat = await fs.stat(outPath);
    const encodedName = encodeURIComponent(outputFilename);

    return {
      formatId: format.id,
      label: format.label,
      extension: format.extension,
      mimeType: format.mimeType,
      previewMode: format.previewMode,
      status: 'success',
      outputFilename,
      outputSize: stat.size,
      durationMs: Date.now() - start,
      engineUsed,
      logs,
      downloadUrl: `/api/jobs/${jobId}/files/${encodedName}?download=1`,
      previewUrl: `/api/jobs/${jobId}/files/${encodedName}`,
    };
  } catch (err) {
    const errText = extractExecErrorText(err);
    return {
      formatId: format.id,
      label: format.label,
      extension: format.extension,
      mimeType: format.mimeType,
      previewMode: format.previewMode,
      status: 'error',
      durationMs: Date.now() - start,
      engineUsed: format.id === 'pdf' ? options.pdfEngine : 'pandoc',
      logs: errText,
      error: errText.split(/\r?\n/)[0] || 'Conversion failed',
    };
  }
}

export async function runBatchConversion(
  projectId: string,
  formatIds: string[],
  rawOptions?: Partial<ConversionOptions>,
  mainFileOverride?: string,
): Promise<BatchConversionResponse> {
  const uniqueFormats = Array.from(new Set(formatIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueFormats.length === 0) {
    throw new Error('Select at least one output format.');
  }

  const project = await getProjectState(projectId);
  const mainFile = mainFileOverride || project.mainFile;
  const jobId = crypto.randomBytes(8).toString('hex');
  await fs.mkdir(getJobDir(jobId), { recursive: true });

  const results: ConversionResultItem[] = new Array(uniqueFormats.length);
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueFormats.length) {
      const idx = cursor++;
      results[idx] = await convertSingleFormat(
        projectId,
        jobId,
        uniqueFormats[idx],
        rawOptions,
        mainFile,
      );
    }
  }

  const workers = Array.from(
    { length: Math.min(BATCH_CONCURRENCY, uniqueFormats.length) },
    () => worker(),
  );
  await Promise.all(workers);

  const hasSuccess = results.some((r) => r.status === 'success');
  return {
    jobId,
    projectId,
    mainFile,
    results,
    zipDownloadUrl: hasSuccess ? `/api/jobs/${jobId}/bundle.zip` : undefined,
  };
}
