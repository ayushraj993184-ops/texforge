import { describe, expect, it } from 'vitest';
import request from 'supertest';
import AdmZip from 'adm-zip';
import { createApp } from '../server/app.js';

describe('TeXForge HTTP API', () => {
  const app = createApp();

  it('returns health, formats catalog, and templates', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.engines.pandocAvailable).toBe(true);
    expect(health.body.engines.tectonicAvailable).toBe(true);

    const formats = await request(app).get('/api/formats').expect(200);
    expect(formats.body.formats.length).toBeGreaterThanOrEqual(25);
    expect(formats.body.presets.length).toBeGreaterThan(0);

    const templates = await request(app).get('/api/templates').expect(200);
    expect(templates.body.templates.length).toBeGreaterThan(0);
  });

  it('uploads a .zip LaTeX project, converts batch formats, and downloads bundle.zip', async () => {
    const zip = new AdmZip();
    zip.addFile(
      'paper/thesis.tex',
      Buffer.from(`\\documentclass{article}
\\usepackage{amsmath}
\\title{API Test Paper}
\\begin{document}
\\maketitle
\\section{Intro}
Energy is $E = mc^2$ \\cite{einstein1905}.
\\bibliographystyle{plain}
\\bibliography{refs}
\\end{document}`),
    );
    zip.addFile(
      'paper/refs.bib',
      Buffer.from(`@article{einstein1905,
  author={Albert Einstein},
  title={On the Electrodynamics of Moving Bodies},
  journal={Annalen der Physik},
  year={1905}
}`),
    );

    const uploadRes = await request(app)
      .post('/api/projects/upload')
      .attach('files', zip.toBuffer(), 'thesis-project.zip')
      .expect(201);

    expect(uploadRes.body.mainFile).toBe('thesis.tex');
    const projectId = uploadRes.body.projectId as string;

    const convertRes = await request(app)
      .post(`/api/projects/${projectId}/convert`)
      .send({
        formats: ['pdf', 'docx', 'html5', 'typst', 'markdown'],
        options: {
          pdfEngine: 'tectonic',
          useCitations: true,
          mathMode: 'katex',
        },
      })
      .expect(200);

    expect(convertRes.body.results).toHaveLength(5);
    for (const item of convertRes.body.results) {
      expect(item.status).toBe('success');
    }

    const pdfItem = convertRes.body.results.find((r: { formatId: string }) => r.formatId === 'pdf');
    const pdfDownload = await request(app)
      .get(pdfItem.downloadUrl)
      .buffer(true)
      .expect(200);
    expect(pdfDownload.headers['content-type']).toContain('application/pdf');
    expect(pdfDownload.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const bundleRes = await request(app)
      .get(convertRes.body.zipDownloadUrl)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const outZip = new AdmZip(bundleRes.body as Buffer);
    const outNames = outZip.getEntries().map((e) => e.entryName);
    expect(outNames).toContain('thesis.pdf');
    expect(outNames).toContain('thesis.docx');
    expect(outNames).toContain('thesis.html');
    expect(outNames).toContain('thesis.typ');
    expect(outNames).toContain('thesis.md');
  }, 90_000);

  it('rejects invalid project IDs cleanly with 400 JSON error', async () => {
    const res = await request(app).get('/api/projects/..%2Fbad').expect(400);
    expect(res.body.error).toMatch(/invalid/i);
  });
});
