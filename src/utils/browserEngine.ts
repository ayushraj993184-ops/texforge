import JSZip from 'jszip';
import katex from 'katex';
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type FileChild,
} from 'docx';
import { FORMAT_BY_ID } from '../../shared/formats';
import type {
  BatchConversionResponse,
  ConversionOptions,
  ConversionResultItem,
  ProjectFile,
  ProjectFileKind,
} from '../../shared/types';
import { renderInstantLatexPreview } from './latexPreview';

export type InlineSegment =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'math'; tex: string }
  | { kind: 'link'; label: string; url: string }
  | { kind: 'cite'; keys: string };

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; numbered: boolean; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'math'; tex: string }
  | { type: 'code'; code: string }
  | { type: 'list'; ordered: boolean; items: Array<{ label?: string; text: string }> }
  | { type: 'table'; caption?: string; rows: string[][] }
  | { type: 'quote'; text: string };

export interface ParsedBibEntry {
  key: string;
  citation: string;
}

export interface ParsedDocument {
  title: string;
  author: string;
  date: string;
  abstract: string;
  blocks: DocBlock[];
  references: ParsedBibEntry[];
}

export function classifyBrowserFile(relPath: string): {
  kind: ProjectFileKind;
  isText: boolean;
} {
  const ext = relPath.includes('.') ? `.${relPath.split('.').pop()!.toLowerCase()}` : '';
  if (ext === '.tex' || ext === '.ltx') return { kind: 'tex', isText: true };
  if (ext === '.bib' || ext === '.bst') return { kind: 'bib', isText: true };
  if (ext === '.sty' || ext === '.cls' || ext === '.def') return { kind: 'style', isText: true };
  if (ext === '.csl') return { kind: 'csl', isText: true };
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.eps', '.pdf'].includes(ext)) {
    return { kind: 'image', isText: ext === '.svg' };
  }
  const textExts = new Set(['.txt', '.md', '.css', '.json', '.yaml', '.yml', '.csv', '.svg']);
  return { kind: 'other', isText: textExts.has(ext) };
}

export function detectMainTexPath(files: ProjectFile[], contents: Record<string, string>): string {
  const texFiles = files.filter((f) => f.kind === 'tex');
  if (texFiles.length === 0) return '';
  let best = texFiles[0].path;
  let bestScore = -999;

  for (const f of texFiles) {
    let score = -(f.path.split('/').length * 10);
    const base = f.path.split('/').pop()?.toLowerCase() || '';
    if (base === 'main.tex') score += 40;
    else if (base === 'index.tex' || base === 'paper.tex' || base === 'document.tex') score += 25;
    const text = contents[f.path] || '';
    if (/\\documentclass(\[[^\]]*\])?\{/.test(text)) score += 100;
    if (/\\begin\{document\}/.test(text)) score += 50;
    if (score > bestScore) {
      bestScore = score;
      best = f.path;
    }
  }
  return best;
}

export async function extractZipInBrowser(
  file: File,
): Promise<Array<{ path: string; content: string; size: number }>> {
  const zip = await JSZip.loadAsync(file);
  const rawEntries: Array<{ rawPath: string; entry: JSZip.JSZipObject }> = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      !normalized ||
      normalized.startsWith('__MACOSX/') ||
      normalized.includes('/._') ||
      normalized.endsWith('/.DS_Store') ||
      normalized === '.DS_Store'
    ) {
      return;
    }
    if (normalized.startsWith('../') || normalized.includes('/../') || normalized === '..') {
      throw new Error(`Unsafe ZIP entry rejected: ${relativePath}`);
    }
    rawEntries.push({ rawPath: normalized, entry });
  });

  if (rawEntries.length === 0) {
    throw new Error('The uploaded ZIP archive contains no readable files.');
  }

  const topSegments = new Set(
    rawEntries.map((e) => (e.rawPath.includes('/') ? e.rawPath.split('/')[0] : '')),
  );
  const stripRoot =
    topSegments.size === 1 &&
    !topSegments.has('') &&
    rawEntries.every((e) => e.rawPath.includes('/'));

  const out: Array<{ path: string; content: string; size: number }> = [];
  for (const { rawPath, entry } of rawEntries) {
    const cleanPath = stripRoot ? rawPath.slice(rawPath.indexOf('/') + 1) : rawPath;
    const { isText } = classifyBrowserFile(cleanPath);
    const bytes = await entry.async('uint8array');
    const content = isText ? new TextDecoder('utf-8').decode(bytes) : '';
    out.push({ path: cleanPath, content, size: bytes.byteLength });
  }
  return out;
}

function extractBalancedArg(source: string, command: string): string {
  const idx = source.indexOf(`\\${command}{`);
  if (idx === -1) return '';
  let i = idx + command.length + 2;
  let depth = 1;
  let out = '';
  while (i < source.length && depth > 0) {
    const ch = source[i];
    if (ch === '\\' && i + 1 < source.length) {
      out += ch + source[i + 1];
      i += 2;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth > 0) out += ch;
    i++;
  }
  return out.trim();
}

function cleanPlainMacros(text: string): string {
  return text
    .replace(/\\LaTeX\{\}|\\LaTeX\b/g, 'LaTeX')
    .replace(/\\TeX\{\}|\\TeX\b/g, 'TeX')
    .replace(/\\today\b/g, new Date().toLocaleDateString())
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\_/g, '_')
    .replace(/\\#/g, '#')
    .replace(/\\textasciitilde\{\}|~/g, ' ')
    .replace(/\\quad\b|\\qquad\b/g, '  ')
    .replace(/\\hfill\b/g, ' — ')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/\\\\/g, '\n')
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(?:ref|eqref|autoref)\{([^{}]*)\}/g, '[§$1]');
}

export function tokenizeInlineLatex(input: string): InlineSegment[] {
  const normalized = cleanPlainMacros(input);
  const segments: InlineSegment[] = [];
  const tokenPattern =
    /(\$(?!\$)[^$\n]+?\$|\\\([\s\S]+?\\\)|\\textbf\{[^{}]*\}|\\textit\{[^{}]*\}|\\emph\{[^{}]*\}|\\texttt\{[^{}]*\}|\\underline\{[^{}]*\}|\\href\{[^{}]*\}\{[^{}]*\}|\\url\{[^{}]*\}|\\cite(?:\[[^\]]*\])?\{[^{}]*\})/g;

  let lastIdx = 0;
  for (const match of normalized.matchAll(tokenPattern)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      segments.push({ kind: 'text', text: normalized.slice(lastIdx, idx) });
    }
    const raw = match[0];
    if (raw.startsWith('$') && raw.endsWith('$')) {
      segments.push({ kind: 'math', tex: raw.slice(1, -1).trim() });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      segments.push({ kind: 'math', tex: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('\\textbf{')) {
      segments.push({ kind: 'bold', text: raw.slice(8, -1) });
    } else if (raw.startsWith('\\textit{')) {
      segments.push({ kind: 'italic', text: raw.slice(8, -1) });
    } else if (raw.startsWith('\\emph{')) {
      segments.push({ kind: 'italic', text: raw.slice(6, -1) });
    } else if (raw.startsWith('\\texttt{')) {
      segments.push({ kind: 'code', text: raw.slice(8, -1) });
    } else if (raw.startsWith('\\underline{')) {
      segments.push({ kind: 'text', text: raw.slice(11, -1) });
    } else if (raw.startsWith('\\href{')) {
      const m = raw.match(/^\\href\{([^{}]*)\}\{([^{}]*)\}$/);
      if (m) segments.push({ kind: 'link', url: m[1], label: m[2] });
    } else if (raw.startsWith('\\url{')) {
      const url = raw.slice(5, -1);
      segments.push({ kind: 'link', url, label: url });
    } else if (raw.startsWith('\\cite')) {
      const m = raw.match(/\{([^{}]*)\}$/);
      segments.push({ kind: 'cite', keys: m ? m[1] : '' });
    }
    lastIdx = idx + raw.length;
  }

  if (lastIdx < normalized.length) {
    segments.push({ kind: 'text', text: normalized.slice(lastIdx) });
  }
  return segments;
}

function parseBibEntries(bibContent: string): ParsedBibEntry[] {
  const entries: ParsedBibEntry[] = [];
  const entryRe = /@\w+\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\}/g;
  for (const m of bibContent.matchAll(entryRe)) {
    const key = m[1].trim();
    const body = m[2];
    const getField = (field: string): string => {
      const fm = body.match(new RegExp(`${field}\\s*=\\s*[\\{"]([^\\}"]+)[\\}"]`, 'i'));
      return fm ? fm[1].trim() : '';
    };
    const author = getField('author');
    const title = getField('title');
    const year = getField('year');
    const publisher = getField('publisher') || getField('journal') || getField('note');
    const parts = [author, title ? `"${title}"` : '', publisher, year].filter(Boolean);
    entries.push({ key, citation: parts.join(', ') || key });
  }
  return entries;
}

export function parseLatexDocument(
  texSource: string,
  allFiles: Record<string, string>,
  options: ConversionOptions,
): ParsedDocument {
  const withoutComments = texSource
    .split(/\r?\n/)
    .map((line) => line.replace(/(?<!\\)%.*$/, ''))
    .join('\n');

  const title = cleanPlainMacros(
    options.titleOverride?.trim() || extractBalancedArg(withoutComments, 'title'),
  ).replace(/\s+/g, ' ');
  const author = cleanPlainMacros(
    options.authorOverride?.trim() || extractBalancedArg(withoutComments, 'author'),
  ).replace(/\n/g, ' · ');
  const date = cleanPlainMacros(
    options.dateOverride?.trim() || extractBalancedArg(withoutComments, 'date'),
  );

  const docStart = withoutComments.match(/\\begin\{document\}/);
  const docEnd = withoutComments.match(/\\end\{document\}/);
  let body = withoutComments;
  if (docStart && docStart.index !== undefined) {
    const start = docStart.index + docStart[0].length;
    const end = docEnd && docEnd.index !== undefined ? docEnd.index : withoutComments.length;
    body = withoutComments.slice(start, end);
  }

  let abstract = '';
  body = body.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g, (_m, inner: string) => {
    abstract = inner.trim();
    return '';
  });

  const blocks: DocBlock[] = [];
  const placeholders = new Map<string, DocBlock>();
  const stash = (block: DocBlock): string => {
    const token = `\n\n@@BLOCK_${placeholders.size}@@\n\n`;
    placeholders.set(token.trim(), block);
    return token;
  };

  for (const env of ['equation', 'equation\\*', 'align', 'align\\*', 'gather', 'gather\\*']) {
    const re = new RegExp(`\\\\begin\\{${env}\\}([\\s\\S]*?)\\\\end\\{${env}\\}`, 'g');
    body = body.replace(re, (_m, inner: string) => stash({ type: 'math', tex: inner.trim() }));
  }
  body = body.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner: string) =>
    stash({ type: 'math', tex: inner.trim() }),
  );
  body = body.replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner: string) =>
    stash({ type: 'math', tex: inner.trim() }),
  );

  body = body.replace(
    /\\begin\{(?:verbatim|lstlisting)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{(?:verbatim|lstlisting)\}/g,
    (_m, code: string) => stash({ type: 'code', code: code.trim() }),
  );

  body = body.replace(
    /\\begin\{quote\}([\s\S]*?)\\end\{quote\}/g,
    (_m, inner: string) => stash({ type: 'quote', text: inner.trim() }),
  );

  body = body.replace(
    /\\begin\{table\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{table\}/g,
    (_m, inner: string) => {
      const cap = inner.match(/\\caption\{([^{}]*)\}/)?.[1]?.trim();
      const tab = inner.match(/\\begin\{tabular\}([\s\S]*?)\\end\{tabular\}/);
      if (!tab) return '';
      const cleaned = tab[1]
        .replace(/^\{[^}]*\}/, '')
        .replace(/\\(toprule|midrule|bottomrule|hline)\b/g, '')
        .trim();
      const rows = cleaned
        .split(/\\\\/)
        .map((r) => r.trim())
        .filter(Boolean)
        .map((r) => r.split('&').map((c) => c.trim()));
      return rows.length > 0 ? stash({ type: 'table', caption: cap, rows }) : '';
    },
  );

  body = body.replace(
    /\\begin\{tabular\}([\s\S]*?)\\end\{tabular\}/g,
    (_m, inner: string) => {
      const cleaned = inner
        .replace(/^\{[^}]*\}/, '')
        .replace(/\\(toprule|midrule|bottomrule|hline)\b/g, '')
        .trim();
      const rows = cleaned
        .split(/\\\\/)
        .map((r) => r.trim())
        .filter(Boolean)
        .map((r) => r.split('&').map((c) => c.trim()));
      return rows.length > 0 ? stash({ type: 'table', rows }) : '';
    },
  );

  for (const listEnv of ['itemize', 'enumerate', 'description'] as const) {
    const re = new RegExp(`\\\\begin\\{${listEnv}\\}(?:\\[[^\\]]*\\])?([\\s\\S]*?)\\\\end\\{${listEnv}\\}`, 'g');
    body = body.replace(re, (_m, inner: string) => {
      const rawItems = inner.split(/\\item\b/).map((s) => s.trim()).filter(Boolean);
      const items = rawItems.map((raw) => {
        if (listEnv === 'description') {
          const dm = raw.match(/^\[([^\]]*)\]([\s\S]*)$/);
          if (dm) return { label: dm[1].trim(), text: dm[2].trim() };
        }
        return { text: raw };
      });
      return stash({ type: 'list', ordered: listEnv === 'enumerate', items });
    });
  }

  body = body.replace(/\\section(\*)?\{([^{}]*)\}/g, (_m, star: string | undefined, text: string) =>
    stash({ type: 'heading', level: 1, numbered: !star && options.numberSections, text: text.trim() }),
  );
  body = body.replace(/\\subsection(\*)?\{([^{}]*)\}/g, (_m, star: string | undefined, text: string) =>
    stash({ type: 'heading', level: 2, numbered: !star && options.numberSections, text: text.trim() }),
  );
  body = body.replace(/\\subsubsection(\*)?\{([^{}]*)\}/g, (_m, star: string | undefined, text: string) =>
    stash({ type: 'heading', level: 3, numbered: !star && options.numberSections, text: text.trim() }),
  );

  body = body
    .replace(/\\maketitle\b/g, '')
    .replace(/\\tableofcontents\b/g, '')
    .replace(/\\bibliographystyle\{[^{}]*\}/g, '')
    .replace(/\\bibliography\{[^{}]*\}/g, '')
    .replace(/\\centering\b/g, '')
    .replace(/\\(?:newpage|clearpage|pagebreak)\b/g, '');

  const chunks = body.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean);
  for (const chunk of chunks) {
    const stashed = placeholders.get(chunk);
    if (stashed) {
      blocks.push(stashed);
    } else {
      blocks.push({ type: 'paragraph', text: chunk.replace(/\s*\n\s*/g, ' ').trim() });
    }
  }

  let references: ParsedBibEntry[] = [];
  if (options.useCitations) {
    const bibFiles = Object.entries(allFiles).filter(([p]) => p.endsWith('.bib'));
    for (const [, bibContent] of bibFiles) {
      references.push(...parseBibEntries(bibContent));
    }
  }

  return { title, author, date, abstract, blocks, references };
}

function inlineToPlain(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'math') return seg.tex;
      if (seg.kind === 'link') return `${seg.label} (${seg.url})`;
      if (seg.kind === 'cite') return `[${seg.keys}]`;
      return seg.text;
    })
    .join('');
}

function inlineToMarkdown(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'bold') return `**${seg.text}**`;
      if (seg.kind === 'italic') return `*${seg.text}*`;
      if (seg.kind === 'code') return `\`${seg.text}\``;
      if (seg.kind === 'math') return `$${seg.tex}$`;
      if (seg.kind === 'link') return `[${seg.label}](${seg.url})`;
      if (seg.kind === 'cite') return `[@${seg.keys}]`;
      return seg.text;
    })
    .join('');
}

function inlineToTypst(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'bold') return `*${seg.text}*`;
      if (seg.kind === 'italic') return `_${seg.text}_`;
      if (seg.kind === 'code') return `\`${seg.text}\``;
      if (seg.kind === 'math') return `$${seg.tex}$`;
      if (seg.kind === 'link') return `#link("${seg.url}")[${seg.label}]`;
      if (seg.kind === 'cite') return `@${seg.keys.split(',')[0].trim()}`;
      return seg.text;
    })
    .join('');
}

function inlineToRst(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'bold') return `**${seg.text}**`;
      if (seg.kind === 'italic') return `*${seg.text}*`;
      if (seg.kind === 'code') return `\`\`${seg.text}\`\``;
      if (seg.kind === 'math') return `:math:\`${seg.tex}\``;
      if (seg.kind === 'link') return `\`${seg.label} <${seg.url}>\`_`;
      if (seg.kind === 'cite') return `[${seg.keys}]_`;
      return seg.text;
    })
    .join('');
}

function inlineToOrg(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'bold') return `*${seg.text}*`;
      if (seg.kind === 'italic') return `/${seg.text}/`;
      if (seg.kind === 'code') return `~${seg.text}~`;
      if (seg.kind === 'math') return `\\(${seg.tex}\\)`;
      if (seg.kind === 'link') return `[[${seg.url}][${seg.label}]]`;
      if (seg.kind === 'cite') return `[cite:@${seg.keys}]`;
      return seg.text;
    })
    .join('');
}

function inlineToAsciiDoc(text: string): string {
  return tokenizeInlineLatex(text)
    .map((seg) => {
      if (seg.kind === 'bold') return `*${seg.text}*`;
      if (seg.kind === 'italic') return `_${seg.text}_`;
      if (seg.kind === 'code') return `\`${seg.text}\``;
      if (seg.kind === 'math') return `latexmath:[${seg.tex}]`;
      if (seg.kind === 'link') return `${seg.url}[${seg.label}]`;
      if (seg.kind === 'cite') return `<<${seg.keys}>>`;
      return seg.text;
    })
    .join('');
}

function renderNumberPrefix(
  counters: [number, number, number],
  level: 1 | 2 | 3,
  numbered: boolean,
): string {
  if (!numbered) return '';
  if (level === 1) {
    counters[0]++;
    counters[1] = 0;
    counters[2] = 0;
    return `${counters[0]}. `;
  }
  if (level === 2) {
    counters[1]++;
    counters[2] = 0;
    return `${counters[0]}.${counters[1]} `;
  }
  counters[2]++;
  return `${counters[0]}.${counters[1]}.${counters[2]} `;
}

function toMarkdown(doc: ParsedDocument): string {
  const lines: string[] = [];
  if (doc.title) lines.push(`# ${inlineToMarkdown(doc.title)}`, '');
  if (doc.author || doc.date) {
    lines.push(`*${[doc.author, doc.date].filter(Boolean).join(' · ')}*`, '');
  }
  if (doc.abstract) {
    lines.push(`> **Abstract:** ${inlineToMarkdown(doc.abstract)}`, '');
  }

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      lines.push(`${'#'.repeat(block.level + (doc.title ? 1 : 0))} ${inlineToMarkdown(block.text)}`, '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToMarkdown(block.text), '');
    } else if (block.type === 'math') {
      lines.push('$$', block.tex, '$$', '');
    } else if (block.type === 'code') {
      lines.push('```', block.code, '```', '');
    } else if (block.type === 'quote') {
      lines.push(`> ${inlineToMarkdown(block.text)}`, '');
    } else if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '- ';
        const label = item.label ? `**${item.label}** ` : '';
        lines.push(`${prefix}${label}${inlineToMarkdown(item.text)}`);
      });
      lines.push('');
    } else if (block.type === 'table') {
      if (block.caption) lines.push(`*${inlineToMarkdown(block.caption)}*`, '');
      const [header, ...rest] = block.rows;
      if (header) {
        lines.push(`| ${header.map(inlineToMarkdown).join(' | ')} |`);
        lines.push(`| ${header.map(() => '---').join(' | ')} |`);
        for (const row of rest) {
          lines.push(`| ${row.map(inlineToMarkdown).join(' | ')} |`);
        }
        lines.push('');
      }
    }
  }

  if (doc.references.length > 0) {
    lines.push('## References', '');
    doc.references.forEach((r, idx) => {
      lines.push(`${idx + 1}. [${r.key}] ${r.citation}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}

function toPlainText(doc: ParsedDocument): string {
  const lines: string[] = [];
  const counters: [number, number, number] = [0, 0, 0];
  if (doc.title) lines.push(inlineToPlain(doc.title).toUpperCase(), '='.repeat(Math.min(60, doc.title.length)), '');
  if (doc.author || doc.date) lines.push([doc.author, doc.date].filter(Boolean).join(' | '), '');
  if (doc.abstract) lines.push('ABSTRACT', inlineToPlain(doc.abstract), '');

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const prefix = renderNumberPrefix(counters, block.level, block.numbered);
      lines.push(`${prefix}${inlineToPlain(block.text)}`, '-'.repeat(Math.min(40, block.text.length + prefix.length)), '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToPlain(block.text), '');
    } else if (block.type === 'math') {
      lines.push(`  ${block.tex}`, '');
    } else if (block.type === 'code') {
      lines.push(block.code, '');
    } else if (block.type === 'quote') {
      lines.push(`  "${inlineToPlain(block.text)}"`, '');
    } else if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '• ';
        const label = item.label ? `${item.label} ` : '';
        lines.push(`  ${prefix}${label}${inlineToPlain(item.text)}`);
      });
      lines.push('');
    } else if (block.type === 'table') {
      if (block.caption) lines.push(`Table: ${inlineToPlain(block.caption)}`);
      for (const row of block.rows) {
        lines.push(`  ${row.map(inlineToPlain).join('  |  ')}`);
      }
      lines.push('');
    }
  }
  if (doc.references.length > 0) {
    lines.push('REFERENCES', '----------');
    doc.references.forEach((r, idx) => lines.push(`[${idx + 1}] ${r.citation}`));
  }
  return lines.join('\n');
}

function toRtf(doc: ParsedDocument): string {
  const escRtf = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/[^\x20-\x7E]/g, (c) => `\\u${c.charCodeAt(0)}?`);

  const parts: string[] = ['{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Georgia;}{\\f1 Courier New;}}'];
  if (doc.title) {
    parts.push(`{\\pard\\qc\\b\\fs36 ${escRtf(inlineToPlain(doc.title))}\\par}`);
  }
  if (doc.author || doc.date) {
    parts.push(`{\\pard\\qc\\fs20 ${escRtf([doc.author, doc.date].filter(Boolean).join(' · '))}\\par}`);
  }
  if (doc.abstract) {
    parts.push(`{\\pard\\sa160\\b Abstract: \\b0 ${escRtf(inlineToPlain(doc.abstract))}\\par}`);
  }
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const sz = block.level === 1 ? 28 : block.level === 2 ? 24 : 22;
      parts.push(`{\\pard\\sb200\\sa100\\b\\fs${sz} ${escRtf(inlineToPlain(block.text))}\\par}`);
    } else if (block.type === 'paragraph') {
      const runs = tokenizeInlineLatex(block.text)
        .map((seg) => {
          if (seg.kind === 'bold') return `{\\b ${escRtf(seg.text)}}`;
          if (seg.kind === 'italic') return `{\\i ${escRtf(seg.text)}}`;
          if (seg.kind === 'code') return `{\\f1 ${escRtf(seg.text)}}`;
          if (seg.kind === 'math') return `{\\i ${escRtf(seg.tex)}}`;
          if (seg.kind === 'link') return escRtf(`${seg.label} (${seg.url})`);
          if (seg.kind === 'cite') return escRtf(`[${seg.keys}]`);
          return escRtf(seg.text);
        })
        .join('');
      parts.push(`{\\pard\\sa140\\fs22 ${runs}\\par}`);
    } else if (block.type === 'math' || block.type === 'code') {
      const txt = block.type === 'math' ? block.tex : block.code;
      parts.push(`{\\pard\\li400\\sa140\\f1\\fs20 ${escRtf(txt)}\\par}`);
    } else if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '\\bullet  ';
        parts.push(`{\\pard\\li360\\sa80\\fs22 ${prefix}${escRtf(inlineToPlain(item.text))}\\par}`);
      });
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        parts.push(`{\\pard\\li200\\sa60\\fs20 ${escRtf(row.map(inlineToPlain).join('  |  '))}\\par}`);
      }
    }
  }
  parts.push('}');
  return parts.join('\n');
}

function toTypst(doc: ParsedDocument): string {
  const lines: string[] = [];
  if (doc.title) {
    lines.push(`#set document(title: "${doc.title.replace(/"/g, '\\"')}")`);
    lines.push(`#align(center)[= ${inlineToTypst(doc.title)}]`);
  }
  if (doc.author || doc.date) {
    lines.push(`#align(center)[_${[doc.author, doc.date].filter(Boolean).join(' · ')}_]`, '');
  }
  if (doc.abstract) {
    lines.push(`#quote(block: true)[*Abstract:* ${inlineToTypst(doc.abstract)}]`, '');
  }
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      lines.push(`${'='.repeat(block.level)} ${inlineToTypst(block.text)}`, '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToTypst(block.text), '');
    } else if (block.type === 'math') {
      lines.push(`$ ${block.tex} $`, '');
    } else if (block.type === 'code') {
      lines.push('```', block.code, '```', '');
    } else if (block.type === 'quote') {
      lines.push(`#quote[${inlineToTypst(block.text)}]`, '');
    } else if (block.type === 'list') {
      for (const item of block.items) {
        lines.push(`${block.ordered ? '+' : '-'} ${inlineToTypst(item.text)}`);
      }
      lines.push('');
    } else if (block.type === 'table') {
      const cols = block.rows[0]?.length || 1;
      lines.push(`#table(columns: ${cols},`);
      for (const row of block.rows) {
        lines.push(`  ${row.map((c) => `[${inlineToTypst(c)}]`).join(', ')},`);
      }
      lines.push(')', '');
    }
  }
  return lines.join('\n');
}

function toRst(doc: ParsedDocument): string {
  const lines: string[] = [];
  if (doc.title) {
    const t = inlineToPlain(doc.title);
    lines.push('='.repeat(t.length), t, '='.repeat(t.length), '');
  }
  if (doc.abstract) lines.push('.. admonition:: Abstract', '', `   ${inlineToRst(doc.abstract)}`, '');
  const marks = ['=', '-', '~'];
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const h = inlineToRst(block.text);
      lines.push(h, marks[block.level - 1].repeat(Math.max(3, h.length)), '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToRst(block.text), '');
    } else if (block.type === 'math') {
      lines.push('.. math::', '', `   ${block.tex}`, '');
    } else if (block.type === 'code') {
      lines.push('::', '', ...block.code.split('\n').map((l) => `   ${l}`), '');
    } else if (block.type === 'list') {
      block.items.forEach((item, i) => {
        lines.push(`${block.ordered ? `${i + 1}.` : '*'} ${inlineToRst(item.text)}`);
      });
      lines.push('');
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        lines.push(`* ${row.map(inlineToRst).join(' | ')}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

function toOrg(doc: ParsedDocument): string {
  const lines: string[] = [];
  if (doc.title) lines.push(`#+TITLE: ${inlineToPlain(doc.title)}`);
  if (doc.author) lines.push(`#+AUTHOR: ${doc.author}`);
  if (doc.date) lines.push(`#+DATE: ${doc.date}`);
  if (lines.length > 0) lines.push('');
  if (doc.abstract) lines.push('#+begin_quote', inlineToOrg(doc.abstract), '#+end_quote', '');
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      lines.push(`${'*'.repeat(block.level)} ${inlineToOrg(block.text)}`, '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToOrg(block.text), '');
    } else if (block.type === 'math') {
      lines.push('\\[', block.tex, '\\]', '');
    } else if (block.type === 'code') {
      lines.push('#+begin_src', block.code, '#+end_src', '');
    } else if (block.type === 'list') {
      block.items.forEach((item, i) => {
        lines.push(`${block.ordered ? `${i + 1}.` : '-'} ${inlineToOrg(item.text)}`);
      });
      lines.push('');
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        lines.push(`| ${row.map(inlineToOrg).join(' | ')} |`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

function toAsciiDoc(doc: ParsedDocument): string {
  const lines: string[] = [];
  if (doc.title) lines.push(`= ${inlineToAsciiDoc(doc.title)}`);
  if (doc.author) lines.push(doc.author);
  lines.push(':stem: latexmath', '');
  if (doc.abstract) lines.push('[abstract]', inlineToAsciiDoc(doc.abstract), '');
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      lines.push(`${'='.repeat(block.level + 1)} ${inlineToAsciiDoc(block.text)}`, '');
    } else if (block.type === 'paragraph') {
      lines.push(inlineToAsciiDoc(block.text), '');
    } else if (block.type === 'math') {
      lines.push('[latexmath]', '++++', block.tex, '++++', '');
    } else if (block.type === 'code') {
      lines.push('----', block.code, '----', '');
    } else if (block.type === 'list') {
      for (const item of block.items) {
        lines.push(`${block.ordered ? '.' : '*'} ${inlineToAsciiDoc(item.text)}`);
      }
      lines.push('');
    } else if (block.type === 'table') {
      lines.push('|===');
      for (const row of block.rows) {
        lines.push(`| ${row.map(inlineToAsciiDoc).join(' | ')}`);
      }
      lines.push('|===', '');
    }
  }
  return lines.join('\n');
}

function toIpynb(doc: ParsedDocument): string {
  const md = toMarkdown(doc);
  const sections = md.split(/\n(?=##? )/).filter(Boolean);
  const cells = sections.map((sec) => ({
    cell_type: 'markdown',
    metadata: {},
    source: sec.split('\n').map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l)),
  }));
  return JSON.stringify(
    {
      cells,
      metadata: {
        language_info: { name: 'markdown' },
      },
      nbformat: 4,
      nbformat_minor: 5,
    },
    null,
    2,
  );
}

function toStandaloneHtml(
  texSource: string,
  doc: ParsedDocument,
  options: ConversionOptions,
  isPrintSheet = false,
): string {
  const renderedBody = renderInstantLatexPreview(texSource);
  const refsHtml =
    doc.references.length > 0
      ? `<section class="mt-8 border-t pt-4"><h2>References</h2><ol>${doc.references
          .map((r) => `<li><strong>[${r.key}]</strong> ${r.citation}</li>`)
          .join('')}</ol></section>`
      : '';

  const margin = `${Math.max(8, Math.min(50, options.marginMm))}mm`;
  const pageSizeCss = options.pageSize.toUpperCase();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${doc.title || 'LaTeX Document'}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" />
  <style>
    @page { size: ${pageSizeCss}; margin: ${margin}; }
    body {
      font-family: Georgia, "Times New Roman", serif;
      line-height: 1.65;
      color: #0f172a;
      background: ${isPrintSheet ? '#ffffff' : '#f8fafc'};
      margin: 0;
      padding: ${isPrintSheet ? '0' : '2rem 1rem'};
    }
    main {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      padding: ${isPrintSheet ? '12mm' : '2.5rem 2.75rem'};
      ${isPrintSheet ? '' : 'border-radius: 12px; box-shadow: 0 4px 20px rgba(15,23,42,0.08);'}
    }
    h1.doc-title { font-size: 1.85rem; text-align: center; margin-bottom: 0.35rem; }
    .doc-meta { text-align: center; color: #475569; margin-bottom: 1.75rem; }
    .doc-abstract { background: #f8fafc; border-left: 3px solid #4f46e5; padding: 0.85rem 1rem; margin: 1.25rem 0; }
    h2 { font-size: 1.3rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.2rem; margin-top: 1.6rem; }
    h3 { font-size: 1.1rem; margin-top: 1.25rem; }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { border-bottom: 1px solid #cbd5e1; padding: 0.45rem 0.6rem; text-align: left; }
    th { border-top: 2px solid #0f172a; border-bottom: 1.5px solid #0f172a; }
    code { font-family: ui-monospace, monospace; background: #f1f5f9; padding: 0.1rem 0.3rem; border-radius: 4px; }
    pre { background: #0f172a; color: #e2e8f0; padding: 1rem; border-radius: 8px; overflow-x: auto; }
    .print-toolbar { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 1rem; }
    .print-btn { background: #4f46e5; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font: 600 13px system-ui, sans-serif; cursor: pointer; }
    @media print { .no-print { display: none !important; } body { background: #fff; padding: 0; } main { box-shadow: none; padding: 0; max-width: none; } }
  </style>
</head>
<body>
  <main>
    ${
      isPrintSheet
        ? `<div class="print-toolbar no-print"><button class="print-btn" onclick="window.print()">Print / Save as PDF</button></div>`
        : ''
    }
    ${renderedBody}
    ${refsHtml}
  </main>
</body>
</html>`;
}

function toRevealSlidesHtml(doc: ParsedDocument): string {
  const slides: string[] = [];
  if (doc.title) {
    slides.push(
      `<section><h1>${doc.title}</h1>${doc.author ? `<p>${doc.author}</p>` : ''}${doc.date ? `<p><small>${doc.date}</small></p>` : ''}</section>`,
    );
  }
  let currentSlide: string[] = [];
  const flushSlide = () => {
    if (currentSlide.length > 0) {
      slides.push(`<section>${currentSlide.join('\n')}</section>`);
      currentSlide = [];
    }
  };

  for (const block of doc.blocks) {
    if (block.type === 'heading' && block.level === 1) {
      flushSlide();
      currentSlide.push(`<h2>${inlineToPlain(block.text)}</h2>`);
    } else if (block.type === 'heading') {
      currentSlide.push(`<h3>${inlineToPlain(block.text)}</h3>`);
    } else if (block.type === 'paragraph') {
      currentSlide.push(`<p>${inlineToPlain(block.text)}</p>`);
    } else if (block.type === 'math') {
      currentSlide.push(`<div>${katex.renderToString(block.tex, { displayMode: true, throwOnError: false })}</div>`);
    } else if (block.type === 'list') {
      const tag = block.ordered ? 'ol' : 'ul';
      currentSlide.push(`<${tag}>${block.items.map((i) => `<li>${inlineToPlain(i.text)}</li>`).join('')}</${tag}>`);
    }
  }
  flushSlide();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${doc.title || 'Slides'}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5/dist/reveal.css" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5/dist/theme/black.css" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" />
</head>
<body>
  <div class="reveal"><div class="slides">${slides.join('\n')}</div></div>
  <script src="https://cdn.jsdelivr.net/npm/reveal.js@5/dist/reveal.js"></script>
  <script>Reveal.initialize({ hash: true });</script>
</body>
</html>`;
}

function buildDocxRuns(text: string): Array<TextRun | ExternalHyperlink> {
  return tokenizeInlineLatex(text).map((seg) => {
    if (seg.kind === 'bold') return new TextRun({ text: seg.text, bold: true });
    if (seg.kind === 'italic') return new TextRun({ text: seg.text, italics: true });
    if (seg.kind === 'code') return new TextRun({ text: seg.text, font: 'Courier New' });
    if (seg.kind === 'math') return new TextRun({ text: seg.tex, italics: true });
    if (seg.kind === 'cite') return new TextRun({ text: `[${seg.keys}]` });
    if (seg.kind === 'link') {
      return new ExternalHyperlink({
        link: seg.url,
        children: [new TextRun({ text: seg.label, style: 'Hyperlink' })],
      });
    }
    return new TextRun({ text: seg.text });
  });
}

async function toDocxBlob(doc: ParsedDocument): Promise<Blob> {
  const children: FileChild[] = [];
  const counters: [number, number, number] = [0, 0, 0];

  if (doc.title) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: inlineToPlain(doc.title), bold: true })],
      }),
    );
  }
  if (doc.author || doc.date) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 280 },
        children: [new TextRun({ text: [doc.author, doc.date].filter(Boolean).join(' · '), italics: true })],
      }),
    );
  }
  if (doc.abstract) {
    children.push(
      new Paragraph({
        spacing: { after: 240 },
        children: [
          new TextRun({ text: 'Abstract: ', bold: true }),
          ...buildDocxRuns(doc.abstract),
        ],
      }),
    );
  }

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const prefix = renderNumberPrefix(counters, block.level, block.numbered);
      const heading =
        block.level === 1
          ? HeadingLevel.HEADING_1
          : block.level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      children.push(
        new Paragraph({
          heading,
          spacing: { before: 240, after: 120 },
          children: [new TextRun({ text: `${prefix}${inlineToPlain(block.text)}` })],
        }),
      );
    } else if (block.type === 'paragraph') {
      children.push(
        new Paragraph({
          spacing: { after: 160 },
          children: buildDocxRuns(block.text),
        }),
      );
    } else if (block.type === 'math' || block.type === 'code') {
      const txt = block.type === 'math' ? block.tex : block.code;
      children.push(
        new Paragraph({
          indent: { left: 480 },
          spacing: { before: 120, after: 160 },
          children: [new TextRun({ text: txt, font: 'Courier New', size: 20 })],
        }),
      );
    } else if (block.type === 'quote') {
      children.push(
        new Paragraph({
          indent: { left: 480 },
          spacing: { after: 160 },
          children: [new TextRun({ text: inlineToPlain(block.text), italics: true })],
        }),
      );
    } else if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '• ';
        const labelRuns = item.label ? [new TextRun({ text: `${item.label} `, bold: true })] : [];
        children.push(
          new Paragraph({
            indent: { left: 420 },
            spacing: { after: 80 },
            children: [new TextRun({ text: prefix }), ...labelRuns, ...buildDocxRuns(item.text)],
          }),
        );
      });
    } else if (block.type === 'table') {
      if (block.caption) {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 80 },
            children: [new TextRun({ text: inlineToPlain(block.caption), italics: true })],
          }),
        );
      }
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: block.rows.map(
            (row, rowIdx) =>
              new TableRow({
                children: row.map(
                  (cell) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: inlineToPlain(cell),
                              bold: rowIdx === 0,
                            }),
                          ],
                        }),
                      ],
                    }),
                ),
              }),
          ),
        }),
      );
    }
  }

  if (doc.references.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 280, after: 120 },
        children: [new TextRun({ text: 'References' })],
      }),
    );
    doc.references.forEach((r, idx) => {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [new TextRun({ text: `[${idx + 1}] ${r.citation}` })],
        }),
      );
    });
  }

  const wordDoc = new Document({
    creator: 'TeXForge Browser Engine',
    title: doc.title || 'LaTeX Document',
    sections: [{ children }],
  });
  return Packer.toBlob(wordDoc);
}

const activeObjectUrls = new Set<string>();

export function revokeBrowserObjectUrls(): void {
  for (const url of activeObjectUrls) {
    URL.revokeObjectURL(url);
  }
  activeObjectUrls.clear();
}

export async function runBrowserConversion(
  projectId: string,
  mainFile: string,
  allFiles: Record<string, string>,
  formatIds: string[],
  options: ConversionOptions,
): Promise<BatchConversionResponse> {
  revokeBrowserObjectUrls();
  const texSource = allFiles[mainFile] || '';
  const parsed = parseLatexDocument(texSource, allFiles, options);
  const baseName =
    (mainFile.split('/').pop() || 'document').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_') ||
    'document';

  const jobId = `browser-${Date.now().toString(36)}`;
  const results: ConversionResultItem[] = [];
  const bundleFiles: Array<{ filename: string; blob: Blob }> = [];

  for (const formatId of Array.from(new Set(formatIds))) {
    const start = Date.now();
    const fmt = FORMAT_BY_ID.get(formatId);
    if (!fmt) {
      results.push({
        formatId,
        label: formatId,
        extension: '',
        mimeType: 'application/octet-stream',
        previewMode: 'binary',
        status: 'error',
        durationMs: 0,
        engineUsed: 'browser',
        logs: '',
        error: `Unsupported format: ${formatId}`,
      });
      continue;
    }

    if (!fmt.browserSupported) {
      results.push({
        formatId: fmt.id,
        label: fmt.label,
        extension: fmt.extension,
        mimeType: fmt.mimeType,
        previewMode: fmt.previewMode,
        status: 'error',
        durationMs: Date.now() - start,
        engineUsed: 'browser-standalone',
        logs: `${fmt.label} requires the TeXForge local/remote Pandoc backend server. Connect a running backend URL in the header or run locally with pnpm start.`,
        error: 'Requires TeXForge server backend (Pandoc)',
      });
      continue;
    }

    try {
      let blob: Blob;
      let outName = `${baseName}${fmt.extension}`;
      let previewMode = fmt.previewMode;
      let engineUsed = 'browser-js';
      let logs = `Converted client-side in browser (${fmt.id}).`;

      if (fmt.id === 'pdf') {
        const printHtml = toStandaloneHtml(texSource, parsed, options, true);
        blob = new Blob([printHtml], { type: 'text/html; charset=utf-8' });
        outName = `${baseName}.print.html`;
        previewMode = 'html';
        engineUsed = 'browser-print-pdf';
        logs =
          'Generated print-ready KaTeX document. Click "Print / Save as PDF" inside the preview pane to save a vector PDF, or connect a TeXForge server for native Tectonic compilation.';
      } else if (fmt.id === 'docx') {
        blob = await toDocxBlob(parsed);
        engineUsed = 'browser-docx';
      } else if (fmt.id === 'html5') {
        blob = new Blob([toStandaloneHtml(texSource, parsed, options, false)], { type: fmt.mimeType });
      } else if (fmt.id === 'revealjs') {
        blob = new Blob([toRevealSlidesHtml(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'markdown' || fmt.id === 'gfm' || fmt.id === 'commonmark') {
        blob = new Blob([toMarkdown(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'plain') {
        blob = new Blob([toPlainText(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'rtf') {
        blob = new Blob([toRtf(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'typst') {
        blob = new Blob([toTypst(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'rst') {
        blob = new Blob([toRst(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'org') {
        blob = new Blob([toOrg(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'asciidoc') {
        blob = new Blob([toAsciiDoc(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'ipynb') {
        blob = new Blob([toIpynb(parsed)], { type: fmt.mimeType });
      } else if (fmt.id === 'json') {
        blob = new Blob([JSON.stringify(parsed, null, 2)], { type: fmt.mimeType });
      } else {
        blob = new Blob([texSource], { type: fmt.mimeType });
      }

      const url = URL.createObjectURL(blob);
      activeObjectUrls.add(url);
      bundleFiles.push({ filename: outName, blob });

      results.push({
        formatId: fmt.id,
        label: fmt.label,
        extension: fmt.extension,
        mimeType: fmt.mimeType,
        previewMode,
        status: 'success',
        outputFilename: outName,
        outputSize: blob.size,
        durationMs: Math.max(1, Date.now() - start),
        engineUsed,
        logs,
        downloadUrl: url,
        previewUrl: url,
      });
    } catch (err) {
      results.push({
        formatId: fmt.id,
        label: fmt.label,
        extension: fmt.extension,
        mimeType: fmt.mimeType,
        previewMode: fmt.previewMode,
        status: 'error',
        durationMs: Date.now() - start,
        engineUsed: 'browser-js',
        logs: String(err),
        error: err instanceof Error ? err.message : 'Browser conversion failed',
      });
    }
  }

  let zipDownloadUrl: string | undefined;
  if (bundleFiles.length > 0) {
    const zip = new JSZip();
    for (const f of bundleFiles) {
      zip.file(f.filename, f.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    zipDownloadUrl = URL.createObjectURL(zipBlob);
    activeObjectUrls.add(zipDownloadUrl);
  }

  return {
    jobId,
    projectId,
    mainFile,
    results,
    zipDownloadUrl,
  };
}
