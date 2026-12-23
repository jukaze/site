import { escapeHtml, sanitizeUrl } from './utils.js';
import { normalizeCodeLang, highlightCode } from './syntax.js';

/* =========================================================
   MOTOR DE MARKDOWN (INLINE & BLOCO)
   ========================================================= */
export function extractInlineCodeTokens(rawText, tokens) {
  let out = '';
  let i = 0;

  while (i < rawText.length) {
    if (rawText[i] === '`') {
      let tickCount = 0;
      while (i + tickCount < rawText.length && rawText[i + tickCount] === '`') {
        tickCount++;
      }

      let searchPos = i + tickCount;
      let closePos = -1;

      while (searchPos < rawText.length) {
        if (rawText[searchPos] === '`') {
          let closeCount = 0;
          while (
            searchPos + closeCount < rawText.length &&
            rawText[searchPos + closeCount] === '`'
          ) {
            closeCount++;
          }
          if (closeCount === tickCount) {
            closePos = searchPos;
            break;
          }
          searchPos += closeCount;
        } else {
          searchPos++;
        }
      }

      if (closePos !== -1) {
        let code = rawText.slice(i + tickCount, closePos);
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
          code = code.slice(1, -1);
        }
        const idx = tokens.length;
        tokens.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
        out += `\uE000TK${idx}\uE001`;
        i = closePos + tickCount;
        continue;
      }

      out += rawText.slice(i, i + tickCount);
      i += tickCount;
      continue;
    }

    out += rawText[i];
    i++;
  }

  return out;
}

export function applyInlineEmphasis(str) {
  return str
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
}

export function parseInlineMarkdown(rawText) {
  const tokens = [];
  let text = extractInlineCodeTokens(rawText, tokens);
  text = escapeHtml(text);

  text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    const idx = tokens.length;
    tokens.push(`<img src="${escapeHtml(sanitizeUrl(url))}" alt="${alt}" loading="lazy" />`);
    return `\uE000TK${idx}\uE001`;
  });

  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const idx = tokens.length;
    const safe = sanitizeUrl(url);
    tokens.push(
      `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${applyInlineEmphasis(label)}</a>`
    );
    return `\uE000TK${idx}\uE001`;
  });

  text = applyInlineEmphasis(text);

  const restore = (str) => str.replace(/\uE000TK(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');
  return restore(restore(text));
}

export function parseMarkdownBlocks(markdown) {
  const lines = (markdown || '').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const fenceMatch = line.match(/^```(.*)$/);
    if (fenceMatch) {
      const start = i;
      const lang = fenceMatch[1].trim();
      i++;
      const codeLines = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      const end = i < lines.length ? i : lines.length - 1;
      if (i < lines.length) i++;
      blocks.push({
        type: 'code',
        startLine: start,
        endLine: end,
        lang,
        raw: lines.slice(start, end + 1).join('\n'),
        code: codeLines.join('\n')
      });
      continue;
    }

    if (
      /^\|.+\|\s*$/.test(line) &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])
    ) {
      const start = i;
      while (i < lines.length && /^\|.+\|\s*$/.test(lines[i])) {
        i++;
      }
      const end = i - 1;
      blocks.push({
        type: 'table',
        startLine: start,
        endLine: end,
        raw: lines.slice(start, end + 1).join('\n')
      });
      continue;
    }

    blocks.push({
      type: 'line',
      startLine: i,
      endLine: i,
      raw: line
    });
    i++;
  }

  return blocks;
}

export function renderSingleBlockHtml(block) {
  if (block.type === 'code') {
    const normLang = normalizeCodeLang(block.lang);
    const langLabel = escapeHtml(normLang || block.lang || 'código');
    const codeClass = normLang ? ` class="language-${escapeHtml(normLang)}"` : '';
    const highlightedCode = highlightCode(block.code, block.lang);
    return `
      <div class="md-code-block"${normLang ? ` data-lang="${escapeHtml(normLang)}"` : ''}>
        <div class="md-code-header">
          <span>${langLabel}</span>
          <button type="button" class="md-code-copy" data-copy-code="${escapeHtml(block.code)}">Copiar</button>
        </div>
        <pre><code${codeClass}>${highlightedCode || ' '}</code></pre>
      </div>
    `;
  }

  if (block.type === 'table') {
    const rows = block.raw.split('\n').map((r) =>
      r
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
    );
    const header = rows[0] || [];
    const bodyRows = rows.slice(2);
    const thead = `<thead><tr>${header.map((h) => `<th>${parseInlineMarkdown(h)}</th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${bodyRows
      .map((row) => `<tr>${row.map((cell) => `<td>${parseInlineMarkdown(cell)}</td>`).join('')}</tr>`)
      .join('')}</tbody>`;
    return `<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`;
  }

  const line = block.raw;
  if (!line.trim()) {
    return '<div class="is-empty-line"></div>';
  }
  if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
    return '<hr />';
  }

  const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
  if (hMatch) {
    const level = hMatch[1].length;
    return `<h${level}>${parseInlineMarkdown(hMatch[2])}</h${level}>`;
  }

  const qMatch = line.match(/^>\s?(.*)$/);
  if (qMatch) {
    return `<blockquote>${parseInlineMarkdown(qMatch[1])}</blockquote>`;
  }

  const taskMatch = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+(.*)$/);
  if (taskMatch) {
    const indent = Math.min(taskMatch[1].length * 10, 40);
    const checked = taskMatch[2].toLowerCase() === 'x';
    return `
      <div class="md-list-line" style="padding-left:${indent}px">
        <input type="checkbox" class="md-task-checkbox" data-line-index="${block.startLine}" ${checked ? 'checked' : ''} />
        <span class="${checked ? 'md-task-done' : ''}">${parseInlineMarkdown(taskMatch[3])}</span>
      </div>
    `;
  }

  const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
  if (ulMatch) {
    const indent = Math.min(ulMatch[1].length * 10, 40);
    return `
      <div class="md-list-line" style="padding-left:${indent}px">
        <span class="md-list-bullet">•</span>
        <span>${parseInlineMarkdown(ulMatch[2])}</span>
      </div>
    `;
  }

  const olMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
  if (olMatch) {
    const indent = Math.min(olMatch[1].length * 10, 40);
    return `
      <div class="md-list-line" style="padding-left:${indent}px">
        <span class="md-list-num">${escapeHtml(olMatch[2])}</span>
        <span>${parseInlineMarkdown(olMatch[3])}</span>
      </div>
    `;
  }

  return `<p>${parseInlineMarkdown(line)}</p>`;
}

export function renderFullMarkdownHtml(markdown) {
  return parseMarkdownBlocks(markdown)
    .map((b) => renderSingleBlockHtml(b))
    .join('');
}
