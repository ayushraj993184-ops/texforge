import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { OUTPUT_FORMATS } from '../shared/formats.js';
import { SAMPLE_TEMPLATES } from '../shared/templates.js';
import { DEFAULT_CONVERSION_OPTIONS } from '../shared/types.js';
import {
  parseLatexDocument,
  revokeBrowserObjectUrls,
  runBrowserConversion,
} from '../src/utils/browserEngine.js';

describe('Browser Standalone Engine (GitHub Pages mode)', () => {
  it('parses LaTeX structure, math, tables, lists, and BibTeX references', () => {
    const tpl = SAMPLE_TEMPLATES[0];
    const parsed = parseLatexDocument(tpl.files[tpl.mainFile], tpl.files, DEFAULT_CONVERSION_OPTIONS);

    expect(parsed.title).toContain('Efficient Cross-Format Typesetting');
    expect(parsed.author).toContain('A. Researcher');
    expect(parsed.abstract).toContain('Modern scientific authoring');
    expect(parsed.blocks.some((b) => b.type === 'heading')).toBe(true);
    expect(parsed.blocks.some((b) => b.type === 'math')).toBe(true);
    expect(parsed.blocks.some((b) => b.type === 'table')).toBe(true);
    expect(parsed.blocks.some((b) => b.type === 'list')).toBe(true);
    expect(parsed.references.length).toBe(2);
  });

  it('converts sample project to all 16 browser-supported formats including valid DOCX and ZIP', async () => {
    const tpl = SAMPLE_TEMPLATES[0];
    const browserFormats = OUTPUT_FORMATS.filter((f) => f.browserSupported).map((f) => f.id);
    expect(browserFormats.length).toBe(16);

    const res = await runBrowserConversion(
      'browser-test',
      tpl.mainFile,
      tpl.files,
      browserFormats,
      DEFAULT_CONVERSION_OPTIONS,
    );

    expect(res.results).toHaveLength(browserFormats.length);
    for (const item of res.results) {
      expect(item.status, `${item.formatId} failed: ${item.logs}`).toBe('success');
      expect(item.outputSize).toBeGreaterThan(0);
    }

    const docxItem = res.results.find((r) => r.formatId === 'docx')!;
    const docxResp = await fetch(docxItem.downloadUrl!);
    const docxBytes = await docxResp.arrayBuffer();
    const docxZip = await JSZip.loadAsync(docxBytes);
    expect(Object.keys(docxZip.files)).toContain('word/document.xml');

    expect(res.zipDownloadUrl).toBeTruthy();
    const bundleResp = await fetch(res.zipDownloadUrl!);
    const bundleZip = await JSZip.loadAsync(await bundleResp.arrayBuffer());
    expect(Object.keys(bundleZip.files)).toContain('main.docx');
    expect(Object.keys(bundleZip.files)).toContain('main.html');
    expect(Object.keys(bundleZip.files)).toContain('main.md');

    revokeBrowserObjectUrls();
  });

  it('reports clear server-required error for server-only formats in browser mode', async () => {
    const tpl = SAMPLE_TEMPLATES[1];
    const res = await runBrowserConversion(
      'browser-test-2',
      tpl.mainFile,
      tpl.files,
      ['epub', 'odt'],
      DEFAULT_CONVERSION_OPTIONS,
    );
    expect(res.results.every((r) => r.status === 'error')).toBe(true);
    expect(res.results[0].error).toMatch(/server backend/i);
  });
});
