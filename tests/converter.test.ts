import fs from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import AdmZip from 'adm-zip';
import {
  createProjectFromFiles,
  createProjectFromTemplate,
  extractSafeZipEntries,
  getJobDir,
  resolveSafeProjectPath,
} from '../server/projectStore.js';
import {
  checkEngineHealth,
  isFullLatexDocument,
  runBatchConversion,
} from '../server/converter.js';
import { OUTPUT_FORMATS } from '../server/formats.js';

describe('Security & Project Store', () => {
  it('blocks path traversal attempts', () => {
    const base = '/tmp/safe-project';
    expect(() => resolveSafeProjectPath(base, '../secret.txt')).toThrow(/traversal/i);
    expect(() => resolveSafeProjectPath(base, 'sub/../../etc/passwd')).toThrow(/traversal/i);
    expect(() => resolveSafeProjectPath(base, 'bad\0file.tex')).toThrow(/invalid/i);
    expect(resolveSafeProjectPath(base, 'chapters/intro.tex')).toBe(
      '/tmp/safe-project/chapters/intro.tex',
    );
  });

  it('extracts valid ZIPs while stripping single root folder and rejecting zip-slip', () => {
    const goodZip = new AdmZip();
    goodZip.addFile('my-paper/main.tex', Buffer.from('\\documentclass{article}\\begin{document}Hi\\end{document}'));
    goodZip.addFile('my-paper/refs.bib', Buffer.from('@misc{a, title={A}}'));
    goodZip.addFile('__MACOSX/._main.tex', Buffer.from('junk'));

    const entries = extractSafeZipEntries(goodZip.toBuffer());
    expect(entries.map((e) => e.path)).toEqual(['main.tex', 'refs.bib']);

    const badZip = new AdmZip();
    badZip.addFile('placeholder.txt', Buffer.from('bad'));
    badZip.getEntries()[0].entryName = '../../evil.txt';
    expect(() => extractSafeZipEntries(badZip.toBuffer())).toThrow(/unsafe/i);
  });

  it('detects full LaTeX documents vs snippets', () => {
    expect(isFullLatexDocument('\\documentclass[11pt]{article}\\begin{document}x\\end{document}')).toBe(true);
    expect(isFullLatexDocument('Hello $E=mc^2$')).toBe(false);
  });
});

describe('Converter Engine & All 28 Output Formats', () => {
  it('reports pandoc and tectonic available', async () => {
    const health = await checkEngineHealth();
    expect(health.pandocAvailable).toBe(true);
    expect(health.tectonicAvailable).toBe(true);
  });

  it('converts academic template into ALL 28 supported formats', async () => {
    const project = await createProjectFromTemplate('academic-paper');
    const allIds = OUTPUT_FORMATS.map((f) => f.id);

    const batch = await runBatchConversion(project.projectId, allIds, {
      pdfEngine: 'tectonic',
      toc: true,
      numberSections: true,
      useCitations: true,
      mathMode: 'katex',
    });

    expect(batch.results).toHaveLength(OUTPUT_FORMATS.length);
    const failures = batch.results.filter((r) => r.status !== 'success');
    expect(
      failures.map((f) => `${f.formatId}: ${f.logs}`),
      'All 28 formats should succeed',
    ).toEqual([]);
    for (const res of batch.results) {
      expect(res.outputSize).toBeGreaterThan(0);
      expect(res.outputFilename).toBeTruthy();
    }

    // Verify PDF magic header and DOCX OOXML structure
    const jobDir = getJobDir(batch.jobId);
    const pdfRes = batch.results.find((r) => r.formatId === 'pdf')!;
    const pdfBytes = await fs.readFile(resolveSafeProjectPath(jobDir, pdfRes.outputFilename!));
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const docxRes = batch.results.find((r) => r.formatId === 'docx')!;
    const docxZip = new AdmZip(resolveSafeProjectPath(jobDir, docxRes.outputFilename!));
    const entryNames = docxZip.getEntries().map((e) => e.entryName);
    expect(entryNames).toContain('word/document.xml');
  }, 180_000);

  it('converts PDF via pandoc-tectonic engine and wraps bare LaTeX snippets', async () => {
    const snippetProject = await createProjectFromFiles('Snippet', [
      {
        path: 'snippet.tex',
        content: '\\section{Quick Formula}\nEuler identity: $e^{i\\pi} + 1 = 0$.',
      },
    ]);

    const tectonicSnippet = await runBatchConversion(snippetProject.projectId, ['pdf', 'docx'], {
      pdfEngine: 'tectonic',
      titleOverride: 'Snippet Test',
    });
    expect(tectonicSnippet.results.every((r) => r.status === 'success')).toBe(true);

    const pandocPdf = await runBatchConversion(snippetProject.projectId, ['pdf'], {
      pdfEngine: 'pandoc-tectonic',
      pageSize: 'letter',
      marginMm: 20,
    });
    expect(pandocPdf.results[0].status, pandocPdf.results[0].logs).toBe('success');
    expect(pandocPdf.results[0].engineUsed).toBe('pandoc+tectonic');
  }, 180_000);
});
