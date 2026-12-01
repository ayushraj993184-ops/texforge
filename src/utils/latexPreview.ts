import katex from 'katex';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMathSafely(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return `<code class="text-rose-600">${escapeHtml(tex)}</code>`;
  }
}

function extractBalancedCommandArg(source: string, command: string): string | null {
  const idx = source.indexOf(`\\${command}{`);
  if (idx === -1) return null;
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
  return out;
}

function renderInlineFormatting(input: string, mathTokens: string[]): string {
  let out = input;

  const stashMath = (tex: string, displayMode: boolean): string => {
    const token = `@@TEXMATH_${mathTokens.length}@@`;
    mathTokens.push(renderMathSafely(tex, displayMode));
    return token;
  };

  // Display math first
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_m, body: string) => stashMath(body, true));
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_m, body: string) => stashMath(body, true));

  // Inline math
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_m, body: string) => stashMath(body, false));
  out = out.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_m, body: string) => stashMath(body, false));

  // Escape raw HTML now before inserting our HTML markup
  out = escapeHtml(out);

  // Clean escaped LaTeX characters & symbols
  out = out
    .replace(/\\LaTeX\{\}|\\LaTeX\b/g, '<span class="font-serif tracking-tight">LaTeX</span>')
    .replace(/\\TeX\{\}|\\TeX\b/g, '<span class="font-serif">TeX</span>')
    .replace(/\\today\b/g, new Date().toLocaleDateString())
    .replace(/\\%/g, '%')
    .replace(/\\&amp;/g, '&amp;')
    .replace(/\\_/g, '_')
    .replace(/\\#/g, '#')
    .replace(/\\textasciitilde\{\}|~/g, '&nbsp;')
    .replace(/\\quad\b/g, '&emsp;')
    .replace(/\\qquad\b/g, '&emsp;&emsp;')
    .replace(/\\hfill\b/g, '<span class="inline-block w-6"></span>')
    .replace(/---/g, '&mdash;')
    .replace(/--/g, '&ndash;')
    .replace(/\\\\/g, '<br/>');

  // Text formatting macros (multiple passes for simple nesting)
  for (let pass = 0; pass < 3; pass++) {
    out = out
      .replace(/\\textbf\{([^{}]*)\}/g, '<strong>$1</strong>')
      .replace(/\\textit\{([^{}]*)\}/g, '<em>$1</em>')
      .replace(/\\emph\{([^{}]*)\}/g, '<em>$1</em>')
      .replace(/\\underline\{([^{}]*)\}/g, '<u>$1</u>')
      .replace(/\\texttt\{([^{}]*)\}/g, '<code>$1</code>')
      .replace(/\\textsc\{([^{}]*)\}/g, '<span class="uppercase text-[0.85em] tracking-wide">$1</span>')
      .replace(/\\href\{([^{}]*)\}\{([^{}]*)\}/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-indigo-600 underline">$2</a>')
      .replace(/\\url\{([^{}]*)\}/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-indigo-600 underline font-mono text-xs">$1</a>')
      .replace(/\\cite(?:\[[^\]]*\])?\{([^{}]*)\}/g, '<span class="inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700">[$1]</span>')
      .replace(/\\(?:ref|eqref|autoref)\{([^{}]*)\}/g, '<span class="rounded bg-slate-100 px-1 text-xs font-mono text-slate-700">[§$1]</span>');
  }

  // Restore stashed KaTeX HTML
  out = out.replace(/@@TEXMATH_(\d+)@@/g, (_m, idxStr: string) => mathTokens[Number(idxStr)] || '');

  return out;
}

function renderTabular(rawBody: string, mathTokens: string[]): string {
  const cleaned = rawBody
    .replace(/^\{[^}]*\}/, '')
    .replace(/\\(toprule|midrule|bottomrule|hline)\b/g, '')
    .trim();
  const rows = cleaned
    .split(/\\\\/)
    .map((r) => r.trim())
    .filter(Boolean);

  if (rows.length === 0) return '';

  const htmlRows = rows.map((row, rowIdx) => {
    const cells = row.split('&').map((c) => renderInlineFormatting(c.trim(), mathTokens));
    const tag = rowIdx === 0 ? 'th' : 'td';
    return `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
  });

  return `<div class="overflow-x-auto"><table>${htmlRows.join('')}</table></div>`;
}

export function renderInstantLatexPreview(texSource: string): string {
  const withoutComments = texSource
    .split(/\r?\n/)
    .map((line) => line.replace(/(?<!\\)%.*$/, ''))
    .join('\n');

  const rawTitle = extractBalancedCommandArg(withoutComments, 'title');
  const rawAuthor = extractBalancedCommandArg(withoutComments, 'author');
  const rawDate = extractBalancedCommandArg(withoutComments, 'date');

  const docStartMatch = withoutComments.match(/\\begin\{document\}/);
  const docEndMatch = withoutComments.match(/\\end\{document\}/);
  let body = withoutComments;
  if (docStartMatch && docStartMatch.index !== undefined) {
    const start = docStartMatch.index + docStartMatch[0].length;
    const end = docEndMatch && docEndMatch.index !== undefined ? docEndMatch.index : withoutComments.length;
    body = withoutComments.slice(start, end);
  }

  const mathTokens: string[] = [];
  const blockTokens: string[] = [];
  const stashBlock = (html: string): string => {
    const token = `\n\n@@TEXBLOCK_${blockTokens.length}@@\n\n`;
    blockTokens.push(html);
    return token;
  };

  // Multi-line math environments
  for (const env of ['equation', 'equation\\*', 'align', 'align\\*', 'gather', 'gather\\*', 'multline']) {
    const re = new RegExp(`\\\\begin\\{${env}\\}([\\s\\S]*?)\\\\end\\{${env}\\}`, 'g');
    const isAlign = env.startsWith('align') || env.startsWith('gather');
    body = body.replace(re, (_m, inner: string) => {
      const wrapped = isAlign ? `\\begin{aligned}${inner}\\end{aligned}` : inner;
      return stashBlock(`<div class="my-3">${renderMathSafely(wrapped, true)}</div>`);
    });
  }

  // Verbatim / lstlisting
  body = body.replace(
    /\\begin\{(?:verbatim|lstlisting)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{(?:verbatim|lstlisting)\}/g,
    (_m, code: string) => stashBlock(`<pre><code>${escapeHtml(code.trim())}</code></pre>`),
  );

  // Abstract
  body = body.replace(
    /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g,
    (_m, abs: string) =>
      stashBlock(
        `<div class="doc-abstract"><div class="font-bold text-xs uppercase tracking-wider text-indigo-700 mb-1">Abstract</div>${renderInlineFormatting(abs.trim(), mathTokens)}</div>`,
      ),
  );

  // Tables
  body = body.replace(
    /\\begin\{tabular\}([\s\S]*?)\\end\{tabular\}/g,
    (_m, inner: string) => stashBlock(renderTabular(inner, mathTokens)),
  );
  body = body.replace(/\\begin\{table\}(?:\[[^\]]*\])?/g, '').replace(/\\end\{table\}/g, '');
  body = body.replace(
    /\\begin\{figure\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{figure\}/g,
    (_m, inner: string) => {
      const imgs = Array.from(inner.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^{}]*)\}/g)).map(
        (im) => `<div class="my-1 inline-block rounded border border-dashed border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-600">Figure asset: ${escapeHtml(im[1])}</div>`,
      );
      const capMatch = inner.match(/\\caption\{([^{}]*)\}/);
      const capHtml = capMatch
        ? `<div class="text-xs font-semibold text-slate-600 mt-1">${renderInlineFormatting(capMatch[1], mathTokens)}</div>`
        : '';
      return stashBlock(
        `<div class="my-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">${imgs.join('')}${capHtml}</div>`,
      );
    },
  );
  body = body.replace(/\\centering\b/g, '');
  body = body.replace(/\\caption\{([^{}]*)\}/g, (_m, cap: string) =>
    stashBlock(`<div class="text-xs font-semibold text-slate-600 my-1">Caption: ${renderInlineFormatting(cap, mathTokens)}</div>`),
  );
  body = body.replace(/\\includegraphics(?:\[[^\]]*\])?\{([^{}]*)\}/g, (_m, img: string) =>
    stashBlock(`<div class="my-2 inline-block rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-mono text-slate-600">Image: ${escapeHtml(img)}</div>`),
  );
  body = body.replace(/\\label\{[^{}]*\}/g, '');

  // Lists
  body = body.replace(/\\begin\{itemize\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{itemize\}/g, (_m, inner: string) => {
    const items = inner.split(/\\item\b/).map((s) => s.trim()).filter(Boolean);
    return stashBlock(`<ul>${items.map((i) => `<li>${renderInlineFormatting(i, mathTokens)}</li>`).join('')}</ul>`);
  });
  body = body.replace(/\\begin\{enumerate\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{enumerate\}/g, (_m, inner: string) => {
    const items = inner.split(/\\item\b/).map((s) => s.trim()).filter(Boolean);
    return stashBlock(`<ol>${items.map((i) => `<li>${renderInlineFormatting(i, mathTokens)}</li>`).join('')}</ol>`);
  });
  body = body.replace(/\\begin\{description\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{description\}/g, (_m, inner: string) => {
    const items = inner.split(/\\item\b/).map((s) => s.trim()).filter(Boolean);
    const rendered = items.map((item) => {
      const m = item.match(/^\[([^\]]*)\]([\s\S]*)$/);
      if (m) {
        return `<li><strong>${renderInlineFormatting(m[1], mathTokens)}</strong> ${renderInlineFormatting(m[2], mathTokens)}</li>`;
      }
      return `<li>${renderInlineFormatting(item, mathTokens)}</li>`;
    });
    return stashBlock(`<ul class="list-none pl-0 space-y-1">${rendered.join('')}</ul>`);
  });

  // Remove structural macros handled elsewhere
  body = body
    .replace(/\\maketitle\b/g, '')
    .replace(/\\tableofcontents\b/g, stashBlock('<div class="my-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">[Table of Contents generated on compile]</div>'))
    .replace(/\\(?:newpage|clearpage|pagebreak)\b/g, stashBlock('<hr class="my-5 border-slate-200"/>'))
    .replace(/\\bibliographystyle\{[^{}]*\}/g, '')
    .replace(/\\bibliography\{([^{}]*)\}/g, (_m, b: string) =>
      stashBlock(`<div class="mt-6 border-t border-slate-200 pt-3 text-xs text-slate-500">References loaded from <code>${escapeHtml(b)}.bib</code> upon compile.</div>`),
    );

  // Headings with simple counters
  let secCount = 0;
  let subCount = 0;
  body = body.replace(/\\section(\*)?\{([^{}]*)\}/g, (_m, star: string | undefined, title: string) => {
    if (!star) {
      secCount++;
      subCount = 0;
    }
    const prefix = star ? '' : `${secCount}. `;
    return stashBlock(`<h2>${prefix}${renderInlineFormatting(title, mathTokens)}</h2>`);
  });
  body = body.replace(/\\subsection(\*)?\{([^{}]*)\}/g, (_m, star: string | undefined, title: string) => {
    if (!star) subCount++;
    const prefix = star ? '' : `${secCount}.${subCount} `;
    return stashBlock(`<h3>${prefix}${renderInlineFormatting(title, mathTokens)}</h3>`);
  });
  body = body.replace(/\\subsubsection(\*)?\{([^{}]*)\}/g, (_m, _star: string | undefined, title: string) =>
    stashBlock(`<h4>${renderInlineFormatting(title, mathTokens)}</h4>`),
  );

  // Split remaining text into paragraphs
  const paragraphs = body
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      if (/^@@TEXBLOCK_\d+@@$/.test(chunk)) {
        return chunk;
      }
      return `<p>${renderInlineFormatting(chunk, mathTokens)}</p>`;
    });

  let html = paragraphs.join('\n');
  html = html.replace(/@@TEXBLOCK_(\d+)@@/g, (_m, idxStr: string) => blockTokens[Number(idxStr)] || '');

  const headerParts: string[] = [];
  if (rawTitle) {
    headerParts.push(`<h1 class="doc-title">${renderInlineFormatting(rawTitle, mathTokens)}</h1>`);
  }
  if (rawAuthor || rawDate) {
    const metaPieces = [
      rawAuthor ? renderInlineFormatting(rawAuthor, mathTokens) : '',
      rawDate ? renderInlineFormatting(rawDate, mathTokens) : '',
    ].filter(Boolean);
    headerParts.push(`<div class="doc-meta">${metaPieces.join('<br/>')}</div>`);
  }

  return `${headerParts.join('\n')}${html}`;
}
