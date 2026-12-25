// Renderizador SVG puro para gráficos de planilha (barras, linhas, área, pizza)

import { escapeHtml } from './utils.js';
import { evaluateWorkbook, parseRangeRef, cellKey } from './formulas.js';

const CHART_PALETTE = ['#78dce8', '#a9dc76', '#fc9867', '#ab9df2', '#ffd866', '#ff6188'];

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

export function extractChartData(workbook, chartConfig) {
  const sheet =
    (workbook?.sheets || []).find((s) => s.id === chartConfig.sheetId) ||
    workbook?.sheets?.[0];
  if (!sheet) return { labels: [], series: [] };

  const parsed = parseRangeRef(chartConfig.range || 'A1:B5');
  if (!parsed) return { labels: [], series: [] };

  const ev = evaluateWorkbook(workbook);
  const cols = parsed.c2 - parsed.c1 + 1;
  const rows = parsed.r2 - parsed.r1 + 1;
  if (rows < 1 || cols < 1) return { labels: [], series: [] };

  // Detecta cabeçalho na primeira linha
  const hasHeader = chartConfig.hasHeader !== false && rows > 1;
  const startR = hasHeader ? parsed.r1 + 1 : parsed.r1;
  const labels = [];
  for (let r = startR; r <= parsed.r2; r++) {
    labels.push(ev.getDisplay(sheet, cellKey(r, parsed.c1)) || `L${r + 1}`);
  }

  const series = [];
  const startC = cols > 1 ? parsed.c1 + 1 : parsed.c1;
  for (let c = startC; c <= parsed.c2; c++) {
    const name = hasHeader
      ? ev.getDisplay(sheet, cellKey(parsed.r1, c)) || `Série ${series.length + 1}`
      : `Série ${series.length + 1}`;
    const values = [];
    for (let r = startR; r <= parsed.r2; r++) {
      values.push(toNum(ev.getValue(sheet, cellKey(r, c))));
    }
    series.push({
      name,
      values,
      color: CHART_PALETTE[series.length % CHART_PALETTE.length],
    });
  }

  return { labels, series };
}

export function renderChartSvg(workbook, chartConfig, { width = 520, height = 280, lightBg = false } = {}) {
  const { labels, series } = extractChartData(workbook, chartConfig);
  const bg = lightBg ? '#ffffff' : '#221f22';
  const fg = lightBg ? '#29242a' : '#fcfcfa';
  const muted = lightBg ? '#6f6570' : '#939293';
  const grid = lightBg ? '#e5dcd8' : '#403e41';
  const title = escapeHtml(chartConfig.title || 'Gráfico');

  if (!labels.length || !series.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}">
      <rect width="${width}" height="${height}" fill="${bg}" rx="4" stroke="${grid}"/>
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="${muted}" font-size="13" font-family="sans-serif">Selecione um intervalo com dados para gerar o gráfico</text>
    </svg>`;
  }

  const type = chartConfig.type || 'bar';

  if (type === 'pie') {
    const s = series[0];
    const total = s.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = width * 0.36;
    const cy = height * 0.56;
    const r = Math.min(width * 0.25, height * 0.34);
    let angle = -Math.PI / 2;
    let slices = '';
    let legend = '';

    s.values.forEach((val, i) => {
      const safe = Math.max(0, val);
      const frac = safe / total;
      const next = angle + frac * Math.PI * 2;
      const color = CHART_PALETTE[i % CHART_PALETTE.length];
      if (frac >= 0.999) {
        slices += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="${bg}" stroke-width="2"/>`;
      } else if (frac > 0) {
        const x1 = cx + r * Math.cos(angle);
        const y1 = cy + r * Math.sin(angle);
        const x2 = cx + r * Math.cos(next);
        const y2 = cy + r * Math.sin(next);
        const large = frac > 0.5 ? 1 : 0;
        slices += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color}" stroke="${bg}" stroke-width="2"/>`;
      }
      angle = next;

      const ly = 56 + i * 22;
      if (ly < height - 12) {
        const pct = Math.round(frac * 100);
        legend += `<rect x="${width * 0.66}" y="${ly - 9}" width="11" height="11" rx="2" fill="${color}"/>`;
        legend += `<text x="${width * 0.66 + 17}" y="${ly}" fill="${fg}" font-size="11" font-family="sans-serif">${escapeHtml(String(labels[i]).slice(0, 18))} (${pct}%)</text>`;
      }
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%">
      <rect width="${width}" height="${height}" fill="${bg}" rx="4" stroke="${grid}"/>
      <text x="16" y="26" fill="${fg}" font-size="13.5" font-weight="600" font-family="sans-serif">${title}</text>
      ${slices}
      ${legend}
    </svg>`;
  }

  const padL = 52;
  const padR = 20;
  const padT = 44;
  const padB = series.length > 1 ? 56 : 38;
  const pw = width - padL - padR;
  const ph = height - padT - padB;

  let maxVal = 0;
  let minVal = 0;
  series.forEach((s) =>
    s.values.forEach((v) => {
      if (v > maxVal) maxVal = v;
      if (v < minVal) minVal = v;
    })
  );
  if (maxVal === minVal) maxVal = minVal + 10;
  const range = maxVal - minVal;
  const yFor = (v) => padT + ph - ((v - minVal) / range) * ph;
  const zeroY = yFor(0);

  // Linhas de grade horizontais
  let gridLines = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = minVal + (range * i) / ticks;
    const y = yFor(val);
    gridLines += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="${grid}" stroke-width="1"/>`;
    const fmt = Math.abs(val) >= 1000 ? `${(val / 1000).toFixed(1)}k` : String(Math.round(val * 10) / 10);
    gridLines += `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${muted}" font-size="10" font-family="monospace">${fmt}</text>`;
  }

  let body = '';
  const slotW = pw / labels.length;

  // Rótulos X
  labels.forEach((lbl, i) => {
    const x = padL + slotW * i + slotW / 2;
    body += `<text x="${x.toFixed(1)}" y="${padT + ph + 16}" text-anchor="middle" fill="${muted}" font-size="10.5" font-family="sans-serif">${escapeHtml(String(lbl).slice(0, 11))}</text>`;
  });

  if (type === 'bar') {
    const groupW = slotW * 0.72;
    const barW = Math.max(4, groupW / series.length - 2);
    series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        const x = padL + slotW * i + (slotW - groupW) / 2 + si * (barW + 2);
        const y = Math.min(yFor(v), zeroY);
        const h = Math.max(1, Math.abs(zeroY - yFor(v)));
        body += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${s.color}" rx="1"/>`;
      });
    });
  } else {
    // Linha ou Área
    series.forEach((s) => {
      const pts = s.values.map((v, i) => {
        const x = padL + slotW * i + slotW / 2;
        const y = yFor(v);
        return { x, y };
      });
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      if (type === 'area' && pts.length > 0) {
        const areaD = `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;
        body += `<path d="${areaD}" fill="${s.color}" fill-opacity="0.22"/>`;
      }
      body += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2"/>`;
      pts.forEach((p) => {
        body += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${bg}" stroke="${s.color}" stroke-width="2"/>`;
      });
    });
  }

  let legend = '';
  if (series.length > 1) {
    let lx = padL;
    const ly = height - 12;
    series.forEach((s) => {
      legend += `<rect x="${lx}" y="${ly - 8}" width="10" height="10" rx="2" fill="${s.color}"/>`;
      legend += `<text x="${lx + 14}" y="${ly + 1}" fill="${fg}" font-size="10.5" font-family="sans-serif">${escapeHtml(s.name.slice(0, 16))}</text>`;
      lx += 26 + Math.min(16, s.name.length) * 6.5;
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%">
    <rect width="${width}" height="${height}" fill="${bg}" rx="4" stroke="${grid}"/>
    <text x="16" y="26" fill="${fg}" font-size="13.5" font-weight="600" font-family="sans-serif">${title}</text>
    ${gridLines}
    ${body}
    ${legend}
  </svg>`;
}
