// Importação e exportação de planilhas em formato CSV puro (zero dependências)

import { cellKey, parseCellRef, evaluateWorkbook } from './formulas.js';
import { downloadText, slugifyFilename, readFileAsText } from './utils.js';

function getMaxUsedRow(sheet) {
  let max = 0;
  Object.keys(sheet?.cells || {}).forEach((k) => {
    const p = parseCellRef(k);
    if (p && p.r > max) max = p.r;
  });
  Object.keys(sheet?.styles || {}).forEach((k) => {
    const p = parseCellRef(k);
    if (p && p.r > max) max = p.r;
  });
  return max;
}

function getMaxUsedCol(sheet) {
  let max = 0;
  Object.keys(sheet?.cells || {}).forEach((k) => {
    const p = parseCellRef(k);
    if (p && p.c > max) max = p.c;
  });
  Object.keys(sheet?.styles || {}).forEach((k) => {
    const p = parseCellRef(k);
    if (p && p.c > max) max = p.c;
  });
  return max;
}

export function exportSheetToCsv(workbook, sheet, filename) {
  const ev = evaluateWorkbook(workbook);
  const rows = Math.max(sheet?.rows || 20, getMaxUsedRow(sheet) + 1);
  const cols = Math.max(sheet?.cols || 8, getMaxUsedCol(sheet) + 1);
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const vals = [];
    let hasData = false;
    for (let c = 0; c < cols; c++) {
      const v = ev.getDisplay(sheet, cellKey(r, c));
      if (v !== '') hasData = true;
      if (/[";,\n]/.test(v)) {
        vals.push(`"${v.replace(/"/g, '""')}"`);
      } else {
        vals.push(v);
      }
    }
    if (hasData || r < 5) lines.push(vals.join(';'));
  }
  downloadText('\uFEFF' + lines.join('\r\n'), slugifyFilename(filename, 'csv'), 'text/csv;charset=utf-8');
}

export function parseCsvText(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

export function rowsToCellsMap(rows) {
  const cells = {};
  let maxC = 10;
  rows.forEach((row, r) => {
    if (row.length > maxC) maxC = row.length;
    row.forEach((val, c) => {
      if (val !== '' && val !== null && val !== undefined) {
        cells[cellKey(r, c)] = String(val);
      }
    });
  });
  return { cells, styles: {}, rows: Math.max(30, rows.length + 10), cols: Math.max(12, maxC + 2) };
}

export async function importSpreadsheetFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext !== 'csv' && ext !== 'txt') {
    throw new Error('Apenas arquivos .csv ou .txt são aceitos para importação de planilhas.');
  }
  const text = await readFileAsText(file);
  const rows = parseCsvText(text);
  const mapped = rowsToCellsMap(rows);
  return {
    sheets: [{
      id: `aba_csv_${Date.now().toString(36)}`,
      name: file.name.replace(/\.[^.]+$/, '') || 'Planilha 1',
      ...mapped,
      colWidths: {},
      rowHeights: {},
      merges: [],
      hiddenRows: {},
      filters: [],
      filterMatch: 'all',
    }],
    charts: [],
    definedNames: {},
  };
}
