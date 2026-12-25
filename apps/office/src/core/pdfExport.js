// Gerador binário PDF 1.4 100% puro em JavaScript (zero dependências, zero popups, zero window.print)
// Funciona em qualquer navegador, PWA offline e iframes com sandbox restrito.

import { downloadBlob, slugifyFilename } from './utils.js';
import { getAllFontOptions } from './fonts.js';
import { cellKey, indexToCol, evaluateWorkbook, parseRangeRef } from './formulas.js';
import { renderChartSvg } from './chartSvg.js';
import { getItemById } from './store.js';

// ==========================================================================
// 1. Empacotador PDF 1.4 a partir de páginas em JPEG (DCTDecode)
// ==========================================================================

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Empacota uma lista de { canvas, widthPt, heightPt } em um Blob PDF 1.4 válido.
 */
function buildPdfBlob(pages) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const offsets = [0]; // índice 0 livre

  const pushBytes = (bytes) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str) => pushBytes(enc.encode(str));

  const startObj = () => {
    offsets.push(offset);
    const id = offsets.length - 1;
    pushStr(`${id} 0 obj\n`);
    return id;
  };
  const endObj = () => {
    pushStr('\nendobj\n');
  };

  // Cabeçalho binário PDF 1.4
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Reservamos IDs: 1 = Catalog, 2 = Pages
  const pageCount = pages.length;
  // Pré-calcula IDs para facilitar referências
  const pageObjIds = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(3 + i * 3);
  }

  // Obj 1: Catalog
  startObj();
  pushStr(`<< /Type /Catalog /Pages 2 0 R >>`);
  endObj();

  // Obj 2: Pages
  startObj();
  pushStr(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  endObj();

  // Para cada página: Page (3+3i), Image XObject (4+3i), Content Stream (5+3i)
  for (let i = 0; i < pageCount; i++) {
    const p = pages[i];
    const jpegDataUrl = p.canvas.toDataURL('image/jpeg', 0.92);
    const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
    const wPx = p.canvas.width;
    const hPx = p.canvas.height;
    const wPt = Number(p.widthPt.toFixed(2));
    const hPt = Number(p.heightPt.toFixed(2));
    const imgName = `/Im${i}`;

    const pageId = 3 + i * 3;
    const imgId = pageId + 1;
    const contentId = pageId + 2;

    // Obj Page
    startObj();
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << ${imgName} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    endObj();

    // Obj Image XObject
    startObj();
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream');
    endObj();

    // Obj Content Stream
    const contentStr = `q ${wPt} 0 0 ${hPt} 0 0 cm ${imgName} Do Q`;
    const contentBytes = enc.encode(contentStr);
    startObj();
    pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('\nendstream');
    endObj();
  }

  // Xref
  const xrefOffset = offset;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < offsets.length; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}

// ==========================================================================
// 2. Utilitários de Canvas 2D (imagens, SVG, quebra de linha)
// ==========================================================================

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function normalizeSvgForCanvas(svgString, fallbackW = 500, fallbackH = 260) {
  if (!svgString) return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg) return '';
    if (!svg.getAttribute('xmlns')) {
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const vb = svg.getAttribute('viewBox');
    let w = parseFloat(svg.getAttribute('width'));
    let h = parseFloat(svg.getAttribute('height'));
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        if (!Number.isFinite(w) || w <= 0) w = parts[2];
        if (!Number.isFinite(h) || h <= 0) h = parts[3];
      }
    }
    if (!Number.isFinite(w) || w <= 0) w = fallbackW;
    if (!Number.isFinite(h) || h <= 0) h = fallbackH;
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    // Remove foreignObject para não contaminar canvas
    svg.querySelectorAll('script, foreignObject').forEach((el) => el.remove());
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return '';
  }
}

async function drawSvgString(ctx, svgString, x, y, w, h) {
  const clean = normalizeSvgForCanvas(svgString, w, h);
  if (!clean) return false;
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  const img = await loadImage(dataUrl);
  if (!img) return false;
  const natW = img.naturalWidth || img.width || w;
  const natH = img.naturalHeight || img.height || h;
  const scale = Math.min(w / natW, h / natH);
  const dw = natW * scale;
  const dh = natH * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  return true;
}

function wrapTextLines(ctx, text, maxWidth) {
  const paragraphs = String(text ?? '').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let cur = '';
    for (const part of words) {
      const test = cur + part;
      if (ctx.measureText(test).width <= maxWidth) {
        cur = test;
      } else if (cur.trim().length > 0) {
        lines.push(cur.trimEnd());
        const trimmed = part.trimStart();
        if (ctx.measureText(trimmed).width <= maxWidth) {
          cur = trimmed;
        } else {
          // Quebra palavra muito longa caractere por caractere
          cur = '';
          for (const ch of trimmed) {
            if (ctx.measureText(cur + ch).width > maxWidth && cur.length > 0) {
              lines.push(cur);
              cur = ch;
            } else {
              cur += ch;
            }
          }
        }
      } else {
        let piece = '';
        for (const ch of part) {
          if (ctx.measureText(piece + ch).width > maxWidth && piece.length > 0) {
            lines.push(piece);
            piece = ch;
          } else {
            piece += ch;
          }
        }
        cur = piece;
      }
    }
    lines.push(cur.trimEnd());
  }
  return lines;
}

function drawLineWithDecoration(ctx, text, x, y, { align = 'left', underline = false, strike = false, color = '#1f1b20', fontSize = 13 } = {}) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  if (underline || strike) {
    const w = ctx.measureText(text).width;
    let lx = x;
    if (align === 'center') lx = x - w / 2;
    else if (align === 'right') lx = x - w;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, fontSize / 14);
    if (underline) {
      const uy = y + fontSize * 0.14;
      ctx.beginPath();
      ctx.moveTo(lx, uy);
      ctx.lineTo(lx + w, uy);
      ctx.stroke();
    }
    if (strike) {
      const sy = y - fontSize * 0.28;
      ctx.beginPath();
      ctx.moveTo(lx, sy);
      ctx.lineTo(lx + w, sy);
      ctx.stroke();
    }
  }
}

function resolveFontFamily(fontIdOrFamily) {
  if (!fontIdOrFamily) {
    return '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
  }
  const opts = getAllFontOptions();
  const match = opts.find((f) => f.id === fontIdOrFamily);
  return match ? match.family : fontIdOrFamily;
}

function parseAlign(el) {
  const ta = el.style?.textAlign || getComputedStyle(el).textAlign || 'left';
  if (ta === 'center' || ta === 'right') return ta;
  return 'left';
}

function resolveNodeFontFamily(el, fallbackFont) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return fallbackFont;
  const fid = el.getAttribute('data-font-id');
  if (fid) return resolveFontFamily(fid);
  if (el.style?.fontFamily) return el.style.fontFamily;
  const face = el.getAttribute('face');
  if (face) return face;
  if (el.classList?.contains('doc-math-inline')) return '"Cambria Math", Georgia, serif';
  if (el.tagName === 'CODE' || el.tagName === 'PRE') return 'ui-monospace, Menlo, Consolas, monospace';
  return fallbackFont;
}

function parseInlineFontSize(el, currentSize) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return currentSize;
  const raw = el.style?.fontSize;
  if (raw) {
    const num = parseFloat(raw);
    if (!Number.isNaN(num) && num > 0) {
      if (raw.endsWith('pt')) return Math.round(num * 1.333 * 10) / 10;
      return num;
    }
  }
  if (el.tagName === 'FONT' && el.hasAttribute('size')) {
    const n = parseInt(el.getAttribute('size'), 10);
    const map = [10, 12, 14, 16, 20, 26, 34];
    if (n >= 1 && n <= 7) return map[n - 1];
  }
  if (el.tagName === 'CODE') return Math.max(10.5, Math.round(currentSize * 0.9 * 10) / 10);
  return currentSize;
}

function collectInlineRuns(rootNode, baseState) {
  const runs = [];
  const walk = (n, state) => {
    if (!n) return;
    if (n.nodeType === Node.TEXT_NODE) {
      const clean = (n.textContent || '').replace(/\u200B/g, '').replace(/[\r\n\t]+/g, ' ');
      const collapsed = clean.replace(/ {2,}/g, ' ');
      if (collapsed) runs.push({ text: collapsed, ...state });
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;

    const tag = n.tagName.toLowerCase();
    if (tag === 'br') {
      runs.push({ br: true, ...state });
      return;
    }

    const deco = (n.style?.textDecorationLine || n.style?.textDecoration || '').toLowerCase();
    const bgRaw = (n.style?.backgroundColor || '').trim();
    const hasBg = bgRaw && bgRaw !== 'transparent' && bgRaw !== 'rgba(0, 0, 0, 0)' && bgRaw !== 'inherit' && bgRaw !== 'initial';
    const nextColor = (n.style?.color || n.getAttribute('color') || (tag === 'a' ? '#14748a' : '')).trim() || state.color;

    const nextState = {
      fontFamily: resolveNodeFontFamily(n, state.fontFamily),
      fontSize: parseInlineFontSize(n, state.fontSize),
      bold: state.bold || tag === 'strong' || tag === 'b' || tag === 'th' || ['600', '700', '800', '900', 'bold'].includes((n.style?.fontWeight || '').toLowerCase()),
      italic: state.italic || tag === 'em' || tag === 'i' || (n.style?.fontStyle || '').toLowerCase() === 'italic',
      underline: state.underline || tag === 'u' || tag === 'a' || deco.includes('underline'),
      strike: state.strike || tag === 's' || tag === 'strike' || tag === 'del' || deco.includes('line-through'),
      color: nextColor,
      bg: hasBg ? bgRaw : (tag === 'code' && !state.bg ? '#f1ecea' : state.bg),
    };

    for (const child of Array.from(n.childNodes)) {
      walk(child, nextState);
    }
  };
  walk(rootNode, baseState);
  return runs;
}

function buildInlineLines(ctx, runs, maxWidth) {
  const lines = [[]];
  const widths = [0];

  const makeSeg = (text, style) => {
    const fontStr = `${style.italic ? 'italic ' : ''}${style.bold ? '700' : '400'} ${style.fontSize}px ${style.fontFamily}`;
    ctx.font = fontStr;
    return {
      text,
      fontStr,
      fontSize: style.fontSize,
      color: style.color,
      bg: style.bg,
      underline: style.underline,
      strike: style.strike,
      w: ctx.measureText(text).width,
    };
  };

  const pushNewLine = () => {
    lines.push([]);
    widths.push(0);
  };

  for (const run of runs) {
    if (run.br) {
      pushNewLine();
      continue;
    }
    const tokens = String(run.text || '').split(/(\s+)/);
    for (const tok of tokens) {
      if (!tok) continue;
      const isSpace = /^\s+$/.test(tok);
      let idx = lines.length - 1;
      if (isSpace && lines[idx].length === 0) continue; // Evita espaço no início da linha

      const seg = makeSeg(tok, run);
      if (widths[idx] + seg.w <= maxWidth || (lines[idx].length === 0 && seg.w <= maxWidth)) {
        lines[idx].push(seg);
        widths[idx] += seg.w;
      } else if (isSpace) {
        pushNewLine();
      } else if (seg.w <= maxWidth) {
        pushNewLine();
        idx = lines.length - 1;
        lines[idx].push(seg);
        widths[idx] += seg.w;
      } else {
        // Palavra maior que a largura útil: quebra por caractere
        let piece = '';
        for (const ch of tok) {
          const testSeg = makeSeg(piece + ch, run);
          idx = lines.length - 1;
          if (widths[idx] + testSeg.w > maxWidth && (piece.length > 0 || lines[idx].length > 0)) {
            if (piece) {
              const pSeg = makeSeg(piece, run);
              lines[idx].push(pSeg);
              widths[idx] += pSeg.w;
            }
            pushNewLine();
            piece = ch;
          } else {
            piece += ch;
          }
        }
        if (piece) {
          idx = lines.length - 1;
          const pSeg = makeSeg(piece, run);
          lines[idx].push(pSeg);
          widths[idx] += pSeg.w;
        }
      }
    }
  }

  // Remove espaço final em cada linha para alinhamento exato
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    while (ln.length > 0 && /^\s+$/.test(ln[ln.length - 1].text)) {
      const removed = ln.pop();
      widths[i] -= removed.w;
    }
  }

  return lines.map((segs, i) => ({ segs, width: Math.max(0, widths[i]) }));
}

function drawInlineRunsBlock(ctx, runs, startX, startY, maxWidth, { defaultLineH = 22, align = 'left' } = {}) {
  const layoutLines = buildInlineLines(ctx, runs, maxWidth);
  let y = startY;
  for (const { segs, width } of layoutLines) {
    const maxFs = segs.reduce((m, s) => Math.max(m, s.fontSize || 14), 14);
    const step = Math.max(defaultLineH, Math.round(maxFs * 1.45));
    y += step;
    if (!segs.length) continue;

    let cx = startX;
    if (align === 'center') cx = startX + (maxWidth - width) / 2;
    else if (align === 'right') cx = startX + maxWidth - width;

    const baselineY = y - 4;
    ctx.textAlign = 'left';
    for (const seg of segs) {
      if (seg.bg) {
        ctx.fillStyle = seg.bg;
        ctx.fillRect(cx, baselineY - seg.fontSize * 0.85, seg.w, seg.fontSize * 1.12);
      }
      ctx.font = seg.fontStr;
      ctx.fillStyle = seg.color || '#221f22';
      ctx.fillText(seg.text, cx, baselineY);
      if (seg.underline || seg.strike) {
        ctx.strokeStyle = seg.color || '#221f22';
        ctx.lineWidth = Math.max(1, seg.fontSize / 14);
        if (seg.underline) {
          const uy = baselineY + seg.fontSize * 0.14;
          ctx.beginPath();
          ctx.moveTo(cx, uy);
          ctx.lineTo(cx + seg.w, uy);
          ctx.stroke();
        }
        if (seg.strike) {
          const sy = baselineY - seg.fontSize * 0.28;
          ctx.beginPath();
          ctx.moveTo(cx, sy);
          ctx.lineTo(cx + seg.w, sy);
          ctx.stroke();
        }
      }
      cx += seg.w;
    }
  }
  return y;
}

// ==========================================================================
// 3. Exportador de DOCUMENTOS (A4 Retrato paginado fielmente às folhas A4)
// ==========================================================================

export async function exportDocumentToPdf(filename, pageElements, { fontFamily = null } = {}) {
  if (document.fonts?.ready) await document.fonts.ready;

  const SCALE = 2;
  const A4_W = 794;
  const A4_H = 1123;
  const MARGIN_X = 56;
  const MARGIN_Y = 56;
  const CONTENT_W = A4_W - MARGIN_X * 2;
  const baseFont = resolveFontFamily(fontFamily);

  const pdfPages = [];

  for (let pIdx = 0; pIdx < pageElements.length; pIdx++) {
    const pageEl = pageElements[pIdx];
    const canvas = document.createElement('canvas');
    canvas.width = A4_W * SCALE;
    canvas.height = A4_H * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, A4_W, A4_H);
    ctx.textBaseline = 'alphabetic';

    let y = MARGIN_Y;

    const drawTableEl = async (tableEl, startX, startY, availW) => {
      const rows = Array.from(tableEl.querySelectorAll('tr'));
      if (!rows.length) return startY;
      const colCount = Math.max(...rows.map((r) => r.querySelectorAll('th,td').length), 1);
      const colW = availW / colCount;
      const fontSize = colCount > 6 ? 10 : 11.5;
      const padX = 6;
      const padY = 5;
      const lineH = fontSize * 1.35;
      let curY = startY;

      for (const row of rows) {
        const cells = Array.from(row.querySelectorAll('th,td'));
        const isHdr = cells.some((c) => c.tagName === 'TH');
        const cellLayouts = cells.map((c) => {
          const runs = collectInlineRuns(c, {
            fontFamily: resolveNodeFontFamily(c, baseFont),
            fontSize,
            bold: isHdr,
            italic: false,
            underline: false,
            strike: false,
            color: '#221f22',
            bg: '',
          });
          return buildInlineLines(ctx, runs, Math.max(20, colW - padX * 2));
        });
        const maxLines = Math.max(...cellLayouts.map((l) => Math.max(1, l.length)), 1);
        const rowH = maxLines * lineH + padY * 2;

        cells.forEach((cell, ci) => {
          const cx = startX + ci * colW;
          ctx.fillStyle = isHdr ? '#ebe4e1' : '#ffffff';
          ctx.fillRect(cx, curY, colW, rowH);
          ctx.strokeStyle = '#b8b0ad';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(cx, curY, colW, rowH);

          const isRight = cell.style?.textAlign === 'right';
          const lines = cellLayouts[ci];
          lines.forEach((lineObj, li) => {
            let tx = isRight ? cx + colW - padX - lineObj.width : cx + padX;
            const baseline = curY + padY + fontSize + li * lineH - 2;
            ctx.textAlign = 'left';
            for (const seg of lineObj.segs) {
              ctx.font = seg.fontStr;
              ctx.fillStyle = seg.color || '#221f22';
              ctx.fillText(seg.text, tx, baseline);
              tx += seg.w;
            }
          });
        });
        curY += rowH;
      }
      ctx.textAlign = 'left';
      return curY + 12;
    };

    const drawNode = async (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = (node.textContent || '').replace(/\u200B/g, '').trim();
        if (!txt) return;
        y = drawInlineRunsBlock(ctx, [{
          text: txt,
          fontFamily: baseFont,
          fontSize: 14,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          color: '#221f22',
          bg: '',
        }], MARGIN_X, y, CONTENT_W, { defaultLineH: 22, align: 'left' });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toLowerCase();

      if (node.classList.contains('doc-math-block')) {
        const txt = (node.textContent || '').trim();
        ctx.font = `400 18px "Cambria Math", Georgia, serif`;
        const lines = wrapTextLines(ctx, txt, CONTENT_W - 32);
        const boxH = lines.length * 26 + 24;
        ctx.fillStyle = '#f4efed';
        ctx.fillRect(MARGIN_X, y, CONTENT_W, boxH);
        ctx.strokeStyle = '#d5cbc7';
        ctx.lineWidth = 1;
        ctx.strokeRect(MARGIN_X, y, CONTENT_W, boxH);
        ctx.fillStyle = '#221f22';
        ctx.textAlign = 'center';
        lines.forEach((l, li) => {
          ctx.fillText(l, MARGIN_X + CONTENT_W / 2, y + 28 + li * 26);
        });
        ctx.textAlign = 'left';
        y += boxH + 14;
        return;
      }

      if (node.classList.contains('embedded-ref-block')) {
        const titleTxt = node.querySelector('.embedded-ref-title')?.textContent?.trim() || 'Referência';
        const table = node.querySelector('table');
        const svg = node.querySelector('svg');
        ctx.fillStyle = '#f7fbfc';
        ctx.strokeStyle = '#9bbec7';
        ctx.lineWidth = 1;
        const innerPad = 10;
        const startY = y;
        ctx.fillRect(MARGIN_X, y, CONTENT_W, 24);
        ctx.fillStyle = '#14748a';
        ctx.font = `600 11px ${baseFont}`;
        ctx.textAlign = 'left';
        ctx.fillText(titleTxt, MARGIN_X + innerPad, y + 16);
        y += 28;
        if (table) {
          y = await drawTableEl(table, MARGIN_X + innerPad, y, CONTENT_W - innerPad * 2);
        } else if (svg) {
          const rect = svg.getBoundingClientRect();
          const targetH = Math.min(280, Math.max(160, rect.height || 230));
          await drawSvgString(ctx, svg.outerHTML, MARGIN_X + innerPad, y, CONTENT_W - innerPad * 2, targetH);
          y += targetH + 10;
        }
        ctx.strokeStyle = '#9bbec7';
        ctx.strokeRect(MARGIN_X, startY, CONTENT_W, y - startY);
        y += 14;
        return;
      }

      if (node.classList.contains('doc-svg-wrap')) {
        const svg = node.querySelector('svg');
        if (svg) {
          const targetH = 220;
          await drawSvgString(ctx, svg.outerHTML, MARGIN_X, y, CONTENT_W, targetH);
          y += targetH + 14;
        }
        return;
      }

      if (tag === 'img' || (tag === 'p' && node.children.length === 1 && node.children[0].tagName === 'IMG')) {
        const imgEl = tag === 'img' ? node : node.children[0];
        const img = await loadImage(imgEl.src);
        if (img) {
          const natW = img.naturalWidth || 400;
          const natH = img.naturalHeight || 250;
          const scale = Math.min(CONTENT_W / natW, 380 / natH, 1);
          const dw = natW * scale;
          const dh = natH * scale;
          ctx.drawImage(img, MARGIN_X + (CONTENT_W - dw) / 2, y, dw, dh);
          y += dh + 14;
        }
        return;
      }

      if (tag === 'table') {
        y = await drawTableEl(node, MARGIN_X, y, CONTENT_W);
        return;
      }

      if (tag === 'pre') {
        const preFont = resolveNodeFontFamily(node, 'ui-monospace, Menlo, Consolas, monospace');
        ctx.font = `400 11.5px ${preFont}`;
        const lines = wrapTextLines(ctx, node.textContent || '', CONTENT_W - 24);
        const boxH = lines.length * 16 + 20;
        ctx.fillStyle = '#221f22';
        ctx.fillRect(MARGIN_X, y, CONTENT_W, boxH);
        ctx.fillStyle = '#fcfcfa';
        ctx.textAlign = 'left';
        lines.forEach((l, li) => {
          ctx.fillText(l, MARGIN_X + 12, y + 20 + li * 16);
        });
        y += boxH + 14;
        return;
      }

      if (tag === 'blockquote') {
        const runs = collectInlineRuns(node, {
          fontFamily: resolveNodeFontFamily(node, baseFont),
          fontSize: 14,
          bold: false,
          italic: true,
          underline: false,
          strike: false,
          color: '#3d3740',
          bg: '',
        });
        const layoutLines = buildInlineLines(ctx, runs, CONTENT_W - 30);
        const boxH = Math.max(1, layoutLines.length) * 21 + 16;
        ctx.fillStyle = '#f3eff0';
        ctx.fillRect(MARGIN_X, y, CONTENT_W, boxH);
        ctx.strokeStyle = '#d5cbc7';
        ctx.lineWidth = 1;
        ctx.strokeRect(MARGIN_X, y, CONTENT_W, boxH);
        drawInlineRunsBlock(ctx, runs, MARGIN_X + 14, y + 5, CONTENT_W - 30, { defaultLineH: 21, align: parseAlign(node) });
        y += boxH + 14;
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(node.children).filter((c) => c.tagName.toLowerCase() === 'li');
        items.forEach((li, idx) => {
          const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
          const runs = collectInlineRuns(li, {
            fontFamily: resolveNodeFontFamily(li, baseFont),
            fontSize: 14,
            bold: false,
            italic: false,
            underline: false,
            strike: false,
            color: '#221f22',
            bg: '',
          });
          ctx.font = `600 14px ${baseFont}`;
          ctx.fillStyle = '#221f22';
          ctx.textAlign = 'left';
          ctx.fillText(prefix, MARGIN_X + 6, y + 16);
          y = drawInlineRunsBlock(ctx, runs, MARGIN_X + 24, y, CONTENT_W - 26, { defaultLineH: 20, align: 'left' });
          y += 4;
        });
        y += 10;
        return;
      }

      // Headings, spans de nível raiz e Parágrafos com suporte a múltiplas fontes
      const cfg =
        tag === 'h1' ? { size: 25, bold: true, lineH: 32, gapTop: 2, gapBot: 12 } :
        tag === 'h2' ? { size: 19, bold: true, lineH: 25, gapTop: 10, gapBot: 8 } :
        tag === 'h3' ? { size: 15.5, bold: true, lineH: 21, gapTop: 8, gapBot: 6 } :
                       { size: 14, bold: false, lineH: 22, gapTop: 0, gapBot: 10 };

      const text = (node.innerText || node.textContent || '').replace(/\u200B/g, '').trim();
      if (!text) {
        y += 12;
        return;
      }

      y += cfg.gapTop;
      const align = parseAlign(node);
      const runs = collectInlineRuns(node, {
        fontFamily: resolveNodeFontFamily(node, baseFont),
        fontSize: cfg.size,
        bold: cfg.bold,
        italic: false,
        underline: false,
        strike: false,
        color: node.style?.color || '#221f22',
        bg: '',
      });
      y = drawInlineRunsBlock(ctx, runs, MARGIN_X, y, CONTENT_W, { defaultLineH: cfg.lineH, align });
      y += cfg.gapBot;
    };

    for (const child of Array.from(pageEl.childNodes)) {
      await drawNode(child);
    }

    // Rodapé com numeração de página
    ctx.font = `400 10px ${baseFont}`;
    ctx.fillStyle = '#766d77';
    ctx.textAlign = 'center';
    ctx.fillText(`Página ${pIdx + 1} de ${pageElements.length}`, A4_W / 2, A4_H - 22);

    pdfPages.push({ canvas, widthPt: 595.28, heightPt: 841.89 });
  }

  const blob = buildPdfBlob(pdfPages);
  downloadBlob(blob, slugifyFilename(filename, 'pdf'));
}

// ==========================================================================
// 4. Exportador de PLANILHAS (A4 Paisagem/Retrato com estilos, cores e zebra)
// ==========================================================================

export async function exportSheetToPdf(filename, workbook, sheet) {
  if (document.fonts?.ready) await document.fonts.ready;

  const ev = evaluateWorkbook(workbook);
  let maxR = 1;
  let maxC = 1;
  Object.keys(sheet.cells || {}).forEach((k) => {
    const p = parseRangeRef(k);
    if (p) {
      if (p.r2 + 1 > maxR) maxR = p.r2 + 1;
      if (p.c2 + 1 > maxC) maxC = p.c2 + 1;
    }
  });
  maxR = Math.max(maxR, 1);
  maxC = Math.max(maxC, 1);

  const landscape = maxC > 5;
  const SCALE = 2;
  const PAGE_W = landscape ? 1123 : 794;
  const PAGE_H = landscape ? 794 : 1123;
  const W_PT = landscape ? 841.89 : 595.28;
  const H_PT = landscape ? 595.28 : 841.89;
  const MARGIN = 40;
  const HEADER_H = 38;
  const ROW_H = 26;
  const ROW_NUM_W = 36;
  const availW = PAGE_W - MARGIN * 2 - ROW_NUM_W;
  const colW = Math.max(60, Math.min(180, availW / maxC));
  const colsPerPage = Math.max(1, Math.floor(availW / colW));
  const rowsPerPage = Math.max(1, Math.floor((PAGE_H - MARGIN * 2 - HEADER_H - ROW_H) / ROW_H));

  const styles = sheet.styles || {};

  const pdfPages = [];

  for (let cStart = 0; cStart < maxC; cStart += colsPerPage) {
    const cEnd = Math.min(maxC, cStart + colsPerPage);
    for (let rStart = 0; rStart < maxR; rStart += rowsPerPage) {
      const rEnd = Math.min(maxR, rStart + rowsPerPage);

      const canvas = document.createElement('canvas');
      canvas.width = PAGE_W * SCALE;
      canvas.height = PAGE_H * SCALE;
      const ctx = canvas.getContext('2d');
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);

      // Título
      ctx.fillStyle = '#221f22';
      ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${filename} — ${sheet.name}`, MARGIN, MARGIN + 18);

      let y = MARGIN + HEADER_H;

      // Cabeçalho de colunas
      ctx.fillStyle = '#eae2df';
      ctx.fillRect(MARGIN, y, ROW_NUM_W, ROW_H);
      ctx.strokeStyle = '#b4a7a2';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(MARGIN, y, ROW_NUM_W, ROW_H);

      for (let c = cStart; c < cEnd; c++) {
        const cx = MARGIN + ROW_NUM_W + (c - cStart) * colW;
        ctx.fillStyle = '#eae2df';
        ctx.fillRect(cx, y, colW, ROW_H);
        ctx.strokeStyle = '#b4a7a2';
        ctx.strokeRect(cx, y, colW, ROW_H);
        ctx.fillStyle = '#564f57';
        ctx.font = '600 11px -apple-system, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(indexToCol(c), cx + colW / 2, y + 17);
      }
      y += ROW_H;

      // Linhas de dados
      for (let r = rStart; r < rEnd; r++) {
        ctx.fillStyle = '#f0e9e6';
        ctx.fillRect(MARGIN, y, ROW_NUM_W, ROW_H);
        ctx.strokeStyle = '#b4a7a2';
        ctx.strokeRect(MARGIN, y, ROW_NUM_W, ROW_H);
        ctx.fillStyle = '#564f57';
        ctx.font = '600 10.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(r + 1), MARGIN + ROW_NUM_W / 2, y + 17);

        for (let c = cStart; c < cEnd; c++) {
          const cx = MARGIN + ROW_NUM_W + (c - cStart) * colW;
          const k = cellKey(r, c);
          const st = styles[k] || {};
          const val = ev.getValue(sheet, k);
          const disp = ev.getDisplay(sheet, k);

          let bg = '#ffffff';
          if (st.bg && st.bg !== 'transparent') {
            bg = st.bg;
          } else if (st.zebra === 'alt') {
            bg = st.zebraColor && st.zebraColor !== 'transparent' ? st.zebraColor : '#f2ece9';
          }

          ctx.fillStyle = bg;
          ctx.fillRect(cx, y, colW, ROW_H);
          ctx.strokeStyle = '#d5cbc7';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(cx, y, colW, ROW_H);

          if (st.borders) {
            const sides = [
              ['top', cx, y, cx + colW, y],
              ['right', cx + colW, y, cx + colW, y + ROW_H],
              ['bottom', cx, y + ROW_H, cx + colW, y + ROW_H],
              ['left', cx, y, cx, y + ROW_H],
            ];
            for (const [side, x1, y1, x2, y2] of sides) {
              const bd = st.borders[side];
              if (!bd) continue;
              ctx.save();
              ctx.strokeStyle = bd.color || '#6e6770';
              ctx.lineWidth = bd.style === 'thick' ? 2.4 : bd.style === 'medium' ? 1.6 : 1;
              if (bd.style === 'dashed') ctx.setLineDash([4, 2]);
              else if (bd.style === 'dotted') ctx.setLineDash([1.5, 2]);
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
              ctx.stroke();
              ctx.restore();
            }
          }

          if (disp !== '') {
            const fSize = Math.min(16, Math.max(9, Number(st.fontSize) || 11.5));
            const fFamily = resolveFontFamily(st.fontFamily);
            const fWeight = st.bold ? '700' : '400';
            const fStyle = st.italic ? 'italic' : 'normal';
            ctx.font = `${fStyle} ${fWeight} ${fSize}px ${fFamily}`;

            const align = st.align || (typeof val === 'number' && st.numFormat !== 'text' ? 'right' : 'left');
            let fg = st.color || (typeof disp === 'string' && disp.startsWith('#') ? '#cc2957' : '#221f22');
            // Em fundo branco no PDF, se uma cor clara sem fundo tiver sido usada no tema escuro, garante leitura no papel branco
            if (bg === '#ffffff' && st.color && /^#f[0-9a-f]{5}$/i.test(st.color)) {
              fg = '#221f22';
            }
            const tx = align === 'right' ? cx + colW - 6 : align === 'center' ? cx + colW / 2 : cx + 6;

            ctx.save();
            ctx.beginPath();
            ctx.rect(cx + 2, y + 2, colW - 4, ROW_H - 4);
            ctx.clip();
            drawLineWithDecoration(ctx, disp, tx, y + 17, {
              align,
              color: fg,
              fontSize: fSize,
              underline: Boolean(st.underline),
              strike: Boolean(st.strike),
            });
            ctx.restore();
          }
        }
        y += ROW_H;
      }

      pdfPages.push({ canvas, widthPt: W_PT, heightPt: H_PT });
    }
  }

  // Página(s) de gráficos
  const charts = workbook.charts || [];
  if (charts.length) {
    for (let i = 0; i < charts.length; i++) {
      const ch = charts[i];
      const canvas = document.createElement('canvas');
      canvas.width = PAGE_W * SCALE;
      canvas.height = PAGE_H * SCALE;
      const ctx = canvas.getContext('2d');
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);
      ctx.fillStyle = '#221f22';
      ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Gráfico — ${ch.title || 'Visualização'}`, MARGIN, MARGIN + 18);

      const svg = renderChartSvg(workbook, ch, { width: 760, height: 400, lightBg: true });
      await drawSvgString(ctx, svg, MARGIN, MARGIN + 48, PAGE_W - MARGIN * 2, PAGE_H - MARGIN * 2 - 64);
      pdfPages.push({ canvas, widthPt: W_PT, heightPt: H_PT });
    }
  }

  const blob = buildPdfBlob(pdfPages);
  downloadBlob(blob, slugifyFilename(filename, 'pdf'));
}

// ==========================================================================
// 5. Exportador de SLIDES (16:9 paisagem, um slide por página)
// ==========================================================================

export async function exportSlidesToPdf(filename, deck) {
  if (document.fonts?.ready) await document.fonts.ready;

  const SCALE = 2;
  const W = 960;
  const H = 540;
  const pdfPages = [];

  for (const slide of deck.slides || []) {
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = slide.background || '#ffffff';
    ctx.fillRect(0, 0, W, H);

    for (const el of slide.elements || []) {
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      const cx = el.x + el.w / 2;
      const cy = el.y + el.h / 2;
      if (el.rotation) {
        ctx.translate(cx, cy);
        ctx.rotate((el.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }

      if (el.type === 'shape') {
        const bg = el.bg || '#ffd866';
        const border = el.border && el.border !== 'transparent' ? el.border : null;
        const bw = Number(el.borderWidth) || 0;
        ctx.beginPath();
        if (el.shape === 'circle') {
          ctx.ellipse(cx, cy, el.w / 2, el.h / 2, 0, 0, Math.PI * 2);
        } else if (el.shape === 'triangle') {
          ctx.moveTo(el.x + el.w / 2, el.y + 2);
          ctx.lineTo(el.x + el.w - 2, el.y + el.h - 2);
          ctx.lineTo(el.x + 2, el.y + el.h - 2);
          ctx.closePath();
        } else {
          const r = Math.min(Number(el.radius) || 0, el.w / 2, el.h / 2);
          if (r > 0 && ctx.roundRect) {
            ctx.roundRect(el.x, el.y, el.w, el.h, r);
          } else {
            ctx.rect(el.x, el.y, el.w, el.h);
          }
        }
        if (bg !== 'transparent') {
          ctx.fillStyle = bg;
          ctx.fill();
        }
        if (border && bw > 0) {
          ctx.strokeStyle = border;
          ctx.lineWidth = bw;
          ctx.stroke();
        }
      } else if (el.type === 'text') {
        if (el.bg && el.bg !== 'transparent') {
          ctx.fillStyle = el.bg;
          ctx.fillRect(el.x, el.y, el.w, el.h);
        }
        const fSize = Number(el.fontSize) || 24;
        const fWeight = el.fontWeight || '400';
        const fFamily = resolveFontFamily(el.fontFamily);
        ctx.font = `${fWeight} ${fSize}px ${fFamily}`;
        ctx.fillStyle = el.color || '#221f22';
        ctx.textBaseline = 'top';
        const align = el.align || 'left';
        ctx.textAlign = align;
        const pad = 6;
        const lineH = fSize * 1.22;
        const lines = wrapTextLines(ctx, el.text || '', Math.max(20, el.w - pad * 2));
        const tx = align === 'center' ? el.x + el.w / 2 : align === 'right' ? el.x + el.w - pad : el.x + pad;
        lines.forEach((l, li) => {
          const ly = el.y + pad + li * lineH;
          if (ly + fSize <= el.y + el.h + lineH) {
            ctx.fillText(l, tx, ly);
          }
        });
      } else if (el.type === 'image') {
        const asset = getItemById(el.refId);
        if (asset?.content?.dataUrl) {
          const img = await loadImage(asset.content.dataUrl);
          if (img) {
            const natW = img.naturalWidth || el.w;
            const natH = img.naturalHeight || el.h;
            const sc = Math.min(el.w / natW, el.h / natH);
            const dw = natW * sc;
            const dh = natH * sc;
            ctx.drawImage(img, el.x + (el.w - dw) / 2, el.y + (el.h - dh) / 2, dw, dh);
          }
        }
      } else if (el.type === 'svg') {
        const asset = getItemById(el.refId);
        if (asset?.content?.svg) {
          await drawSvgString(ctx, asset.content.svg, el.x, el.y, el.w, el.h);
        }
      } else if (el.type === 'sheet-chart') {
        const sheetFile = getItemById(el.refId);
        const chart = (sheetFile?.content?.charts || []).find((c) => c.id === el.chartId);
        if (sheetFile && chart) {
          const svg = renderChartSvg(sheetFile.content, chart, { width: Math.max(200, el.w), height: Math.max(140, el.h), lightBg: true });
          await drawSvgString(ctx, svg, el.x, el.y, el.w, el.h);
        }
      } else if (el.type === 'sheet-table') {
        const sheetFile = getItemById(el.refId);
        const wb = sheetFile?.content;
        const sh = wb?.sheets?.find((s) => s.id === el.sheetId) || wb?.sheets?.[0];
        if (wb && sh) {
          const ev = evaluateWorkbook(wb);
          const p = parseRangeRef(el.range || 'A1:D5') || { r1: 0, c1: 0, r2: 4, c2: 3 };
          const rc = p.r2 - p.r1 + 1;
          const cc = p.c2 - p.c1 + 1;
          const cw = el.w / cc;
          const rh = el.h / rc;
          for (let r = 0; r < rc; r++) {
            for (let c = 0; c < cc; c++) {
              const cx = el.x + c * cw;
              const cy = el.y + r * rh;
              const isHdr = r === 0;
              ctx.fillStyle = isHdr ? '#e8e2df' : '#ffffff';
              ctx.fillRect(cx, cy, cw, rh);
              ctx.strokeStyle = '#b8b0ad';
              ctx.lineWidth = 0.8;
              ctx.strokeRect(cx, cy, cw, rh);
              ctx.fillStyle = '#221f22';
              ctx.font = `${isHdr ? '600' : '400'} ${Math.min(12, rh * 0.52)}px -apple-system, Arial, sans-serif`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText(ev.getDisplay(sh, cellKey(p.r1 + r, p.c1 + c)).slice(0, 22), cx + 5, cy + rh / 2);
            }
          }
        }
      } else if (el.type === 'doc-excerpt') {
        const docFile = getItemById(el.refId);
        const tmp = document.createElement('div');
        tmp.innerHTML = docFile?.content?.html || '';
        const txt = (tmp.textContent || '').trim().slice(0, 380);
        ctx.fillStyle = '#fcfcfa';
        ctx.fillRect(el.x, el.y, el.w, el.h);
        ctx.strokeStyle = '#d5cbc7';
        ctx.strokeRect(el.x, el.y, el.w, el.h);
        ctx.fillStyle = '#221f22';
        ctx.font = '400 13px -apple-system, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const lines = wrapTextLines(ctx, txt, el.w - 24);
        lines.forEach((l, li) => {
          const ly = el.y + 12 + li * 19;
          if (ly + 16 < el.y + el.h) ctx.fillText(l, el.x + 12, ly);
        });
      }

      ctx.restore();
    }

    pdfPages.push({ canvas, widthPt: 841.89, heightPt: 473.56 });
  }

  const blob = buildPdfBlob(pdfPages);
  downloadBlob(blob, slugifyFilename(filename, 'pdf'));
}

// ==========================================================================
// 5. Exportador de DESENHOS SVG (A4 Paisagem ou Retrato conforme proporção)
// ==========================================================================

export async function exportSvgToPdf(filename, svgMarkup, svgWidth = 640, svgHeight = 420) {
  if (document.fonts?.ready) await document.fonts.ready;

  const landscape = svgWidth >= svgHeight;
  const SCALE = 2;
  const PAGE_W = landscape ? 1123 : 794;
  const PAGE_H = landscape ? 794 : 1123;
  const W_PT = landscape ? 841.89 : 595.28;
  const H_PT = landscape ? 595.28 : 841.89;
  const MARGIN = 44;

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  const availW = PAGE_W - MARGIN * 2;
  const availH = PAGE_H - MARGIN * 2;
  const ratio = Math.min(availW / Math.max(1, svgWidth), availH / Math.max(1, svgHeight));
  const drawW = svgWidth * ratio;
  const drawH = svgHeight * ratio;
  const dx = MARGIN + (availW - drawW) / 2;
  const dy = MARGIN + (availH - drawH) / 2;

  await drawSvgString(ctx, svgMarkup, dx, dy, drawW, drawH);

  const blob = buildPdfBlob([{ canvas, widthPt: W_PT, heightPt: H_PT }]);
  downloadBlob(blob, slugifyFilename(filename, 'pdf'));
}
