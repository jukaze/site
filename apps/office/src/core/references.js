// Renderização ao vivo de referências cruzadas (snippets de planilhas, docs, imagens e SVGs)

import { getItemById } from './store.js';
import { evaluateWorkbook, parseRangeRef, cellKey } from './formulas.js';
import { renderChartSvg } from './chartSvg.js';
import { escapeHtml, sanitizeSvg } from './utils.js';

export function buildSheetTableHtml(workbookFile, sheetId, rangeStr = 'A1:E6', { compact = false } = {}) {
  if (!workbookFile || !workbookFile.content) {
    return '<div style="font-size:12px;color:#b8214b;">Planilha referenciada não encontrada ou movida para a lixeira.</div>';
  }
  const wb = workbookFile.content;
  const sheet = (wb.sheets || []).find((s) => s.id === sheetId) || wb.sheets?.[0];
  if (!sheet) return '<div>Aba não encontrada.</div>';

  const parsed = parseRangeRef(rangeStr, sheet) || { r1: 0, c1: 0, r2: 4, c2: 3 };
  const ev = evaluateWorkbook(wb);

  const mergeOrigin = new Map();
  const mergeCovered = new Set();
  (sheet.merges || []).forEach((m) => {
    const r1 = Math.max(parsed.r1, Math.min(m.r1, m.r2));
    const r2 = Math.min(parsed.r2, Math.max(m.r1, m.r2));
    const c1 = Math.max(parsed.c1, Math.min(m.c1, m.c2));
    const c2 = Math.min(parsed.c2, Math.max(m.c1, m.c2));
    if (r1 > r2 || c1 > c2 || (r1 === r2 && c1 === c2)) return;
    mergeOrigin.set(`${r1},${c1}`, { rowspan: r2 - r1 + 1, colspan: c2 - c1 + 1 });
    for (let rr = r1; rr <= r2; rr++) {
      for (let cc = c1; cc <= c2; cc++) {
        if (rr !== r1 || cc !== c1) mergeCovered.add(`${rr},${cc}`);
      }
    }
  });

  let html = `<table class="ref-sheet-table" style="width:100%;max-width:100%;table-layout:fixed;border-collapse:collapse;font-size:${compact ? '10.5px' : '11.5px'};margin:0;">`;
  for (let r = parsed.r1; r <= parsed.r2; r++) {
    if (sheet.hiddenRows?.[r]) continue;
    html += '<tr>';
    const isHdr = r === parsed.r1;
    for (let c = parsed.c1; c <= parsed.c2; c++) {
      if (mergeCovered.has(`${r},${c}`)) continue;
      const k = cellKey(r, c);
      const st = sheet.styles?.[k] || {};
      const rawVal = ev.getValue(sheet, k);
      const val = ev.getDisplay(sheet, k);
      const tag = isHdr ? 'th' : 'td';
      const isNum = !isHdr && typeof rawVal === 'number' && st.numFormat !== 'text';
      let cellBg = isHdr ? '#e8e2df' : '#ffffff';
      let cellFg = '#221f22';
      if (st.bg && st.bg !== 'transparent') {
        cellBg = st.bg;
        if (st.color) cellFg = st.color;
      } else if (st.zebra === 'alt') {
        cellBg = st.zebraColor && st.zebraColor !== 'transparent' ? st.zebraColor : '#f2ece9';
      }
      const textAlign = st.align || (isNum ? 'right' : 'left');
      const mInfo = mergeOrigin.get(`${r},${c}`);
      const spanAttrs = mInfo ? `${mInfo.rowspan > 1 ? ` rowspan="${mInfo.rowspan}"` : ''}${mInfo.colspan > 1 ? ` colspan="${mInfo.colspan}"` : ''}` : '';
      const boldCss = st.bold ? 'font-weight:700;' : '';
      const italicCss = st.italic ? 'font-style:italic;' : '';
      html += `<${tag}${spanAttrs} style="border:1px solid #b8b0ad;padding:${compact ? '3px 4px' : '4px 6px'};text-align:${textAlign};background:${escapeHtml(cellBg)};color:${escapeHtml(cellFg)};${boldCss}${italicCss}font-variant-numeric:tabular-nums;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(val)}</${tag}>`;
    }
    html += '</tr>';
  }
  html += '</table>';
  return html;
}

export function renderEmbeddedRefInner(el) {
  const refType = el.getAttribute('data-ref-type');
  const refId = el.getAttribute('data-ref-id');
  const target = getItemById(refId);

  if (!target || target.trashedAt) {
    el.innerHTML = `<div class="embedded-ref-head">
      <span class="embedded-ref-title">Referência indisponível</span>
      <div class="embedded-ref-actions">
        <button type="button" class="embedded-ref-btn danger" data-ref-action="remove">Remover</button>
      </div>
    </div>
    <div style="font-size:12px;color:#b8214b;">O arquivo original não está mais disponível.</div>`;
    return;
  }

  let bodyHtml = '';
  let title = '';

  if (refType === 'sheet-table') {
    const sheetId = el.getAttribute('data-ref-sheet');
    const range = el.getAttribute('data-ref-range') || 'A1:E6';
    title = `Tabela · ${target.name} (${range})`;
    bodyHtml = buildSheetTableHtml(target, sheetId, range);
  } else if (refType === 'sheet-chart') {
    const chartId = el.getAttribute('data-ref-chart');
    const chart = (target.content?.charts || []).find((c) => c.id === chartId);
    if (!chart) {
      title = `Gráfico · ${target.name}`;
      bodyHtml = '<div style="font-size:12px;color:#b8214b;">Gráfico removido da planilha de origem.</div>';
    } else {
      title = `Gráfico · ${target.name} — ${chart.title}`;
      bodyHtml = renderChartSvg(target.content, chart, { width: 580, height: 260, lightBg: true });
    }
  } else if (refType === 'doc-excerpt') {
    title = `Trecho · ${target.name}`;
    const tmp = document.createElement('div');
    tmp.innerHTML = target.content?.html || '';
    const txt = (tmp.textContent || '').trim().slice(0, 320);
    bodyHtml = `<div style="font-size:12.5px;color:#29242a;line-height:1.5;">${escapeHtml(txt)}${txt.length >= 320 ? '…' : ''}</div>`;
  } else if (refType === 'svg-asset') {
    title = `SVG · ${target.name}`;
    bodyHtml = `<div style="display:flex;justify-content:center;">${sanitizeSvg(target.content?.svg || '')}</div>`;
  }

  el.innerHTML = `<div class="embedded-ref-head">
    <span class="embedded-ref-title">${escapeHtml(title)}</span>
    <div class="embedded-ref-actions">
      <button type="button" class="embedded-ref-btn" data-ref-action="open">Abrir origem</button>
      <button type="button" class="embedded-ref-btn" data-ref-action="refresh">Atualizar</button>
      <button type="button" class="embedded-ref-btn danger" data-ref-action="remove">Remover</button>
    </div>
  </div>
  <div class="embedded-ref-body">${bodyHtml}</div>`;
}

export function hydrateAllEmbeddedRefs(container, { onOpenSource, onChange } = {}) {
  container.querySelectorAll('.embedded-ref-block').forEach((el) => {
    el.setAttribute('contenteditable', 'false');
    renderEmbeddedRefInner(el);
    el.onclick = (e) => {
      const btn = e.target.closest('[data-ref-action]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const action = btn.getAttribute('data-ref-action');
      if (action === 'refresh') {
        renderEmbeddedRefInner(el);
      } else if (action === 'remove') {
        el.remove();
        onChange?.();
      } else if (action === 'open') {
        const refId = el.getAttribute('data-ref-id');
        if (refId) onOpenSource?.(refId);
      }
    };
  });
}
