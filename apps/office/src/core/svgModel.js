// Modelo vetorial SVG com camadas, compilação para SVG padrão e importação de SVG existente

import { uid, escapeHtml } from './utils.js';
import { getAllFontOptions } from './fonts.js';

export function buildPolygonPoints(kind = 'triangle') {
  switch (kind) {
    case 'star': {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const angle = (-Math.PI / 2) + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 48 : 20;
        const px = Math.round((50 + Math.cos(angle) * r) * 10) / 10;
        const py = Math.round((50 + Math.sin(angle) * r) * 10) / 10;
        pts.push(`${px},${py}`);
      }
      return pts.join(' ');
    }
    case 'hexagon': {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const angle = (-Math.PI / 2) + (i * Math.PI) / 3;
        const px = Math.round((50 + Math.cos(angle) * 46) * 10) / 10;
        const py = Math.round((50 + Math.sin(angle) * 46) * 10) / 10;
        pts.push(`${px},${py}`);
      }
      return pts.join(' ');
    }
    case 'diamond':
      return '50,4 96,50 50,96 4,50';
    case 'triangle':
    default:
      return '50,4 96,94 4,94';
  }
}

export function createDefaultSvgModel() {
  const model = {
    width: 640,
    height: 420,
    background: '#221f22',
    layers: [
      {
        id: uid('layer'),
        name: 'Camada 1 — Fundo e Grade',
        visible: true,
        locked: false,
        opacity: 1,
        elements: [
          {
            id: uid('vec'),
            name: 'Cartão Base',
            type: 'rect',
            x: 40,
            y: 40,
            w: 560,
            h: 340,
            rx: 14,
            fill: '#2d2a2e',
            stroke: '#403e41',
            strokeWidth: 2,
            opacity: 1,
            rotation: 0,
          },
        ],
      },
      {
        id: uid('layer'),
        name: 'Camada 2 — Formas Vetoriais',
        visible: true,
        locked: false,
        opacity: 1,
        elements: [
          {
            id: uid('vec'),
            name: 'Círculo Ciano',
            type: 'ellipse',
            x: 110,
            y: 120,
            w: 140,
            h: 140,
            fill: '#78dce8',
            stroke: '#fcfcfa',
            strokeWidth: 0,
            opacity: 0.9,
            rotation: 0,
          },
          {
            id: uid('vec'),
            name: 'Círculo Verde',
            type: 'ellipse',
            x: 196,
            y: 120,
            w: 140,
            h: 140,
            fill: '#a9dc76',
            stroke: '#fcfcfa',
            strokeWidth: 0,
            opacity: 0.84,
            rotation: 0,
          },
          {
            id: uid('vec'),
            name: 'Estrela Destaque',
            type: 'polygon',
            shapeKind: 'star',
            points: buildPolygonPoints('star'),
            baseW: 100,
            baseH: 100,
            x: 384,
            y: 106,
            w: 116,
            h: 116,
            fill: '#ffd866',
            stroke: '#fc9867',
            strokeWidth: 2,
            opacity: 1,
            rotation: 0,
          },
          {
            id: uid('vec'),
            name: 'Curva Vetorial',
            type: 'path',
            d: 'M 4 54 C 76 6 140 94 216 32 C 268 -6 312 68 376 18',
            baseW: 380,
            baseH: 76,
            x: 120,
            y: 274,
            w: 380,
            h: 64,
            fill: 'none',
            stroke: '#ff6188',
            strokeWidth: 4,
            opacity: 1,
            rotation: 0,
          },
        ],
      },
      {
        id: uid('layer'),
        name: 'Camada 3 — Rótulos',
        visible: true,
        locked: false,
        opacity: 1,
        elements: [
          {
            id: uid('vec'),
            name: 'Título SVG',
            type: 'text',
            x: 72,
            y: 66,
            w: 360,
            h: 36,
            text: 'Ilustração Vetorial em Camadas',
            fontSize: 22,
            fontWeight: '700',
            fontFamily: 'sys-sans',
            align: 'left',
            fill: '#fcfcfa',
            stroke: 'none',
            strokeWidth: 0,
            opacity: 1,
            rotation: 0,
          },
        ],
      },
    ],
  };
  return {
    ...model,
    svg: compileSvgModel(model),
    mime: 'image/svg+xml',
  };
}

export function renderElementSvgMarkup(el, { resolveFont = true } = {}) {
  const x = Math.round((el.x || 0) * 10) / 10;
  const y = Math.round((el.y || 0) * 10) / 10;
  const w = Math.max(1, Math.round((el.w || 40) * 10) / 10);
  const h = Math.max(1, Math.round((el.h || 40) * 10) / 10);
  const rot = Number(el.rotation || 0);
  const opacity = el.opacity ?? 1;
  const fill = el.fill || 'none';
  const stroke = el.stroke || 'none';
  const strokeWidth = stroke === 'none' || stroke === 'transparent' ? 0 : (el.strokeWidth ?? 2);

  const transformParts = [`translate(${x}, ${y})`];
  if (rot !== 0) {
    transformParts.push(`rotate(${rot}, ${w / 2}, ${h / 2})`);
  }

  let body = '';
  if (el.type === 'rect') {
    const rx = Math.max(0, Number(el.rx || 0));
    body = `<rect x="0" y="0" width="${w}" height="${h}" rx="${rx}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}"/>`;
  } else if (el.type === 'ellipse') {
    body = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}"/>`;
  } else if (el.type === 'line') {
    const y1 = el.flipY ? h : 0;
    const y2 = el.flipY ? 0 : h;
    const lineStroke = stroke === 'none' || stroke === 'transparent' ? (fill !== 'none' ? fill : '#78dce8') : stroke;
    const lineW = Math.max(1, strokeWidth || 3);
    body = `<line x1="0" y1="${y1}" x2="${w}" y2="${y2}" stroke="${escapeHtml(lineStroke)}" stroke-width="${lineW}" stroke-linecap="round"/>`;
  } else if (el.type === 'polygon') {
    const bw = Math.max(1, Number(el.baseW || 100));
    const bh = Math.max(1, Number(el.baseH || 100));
    const sx = w / bw;
    const sy = h / bh;
    const pts = el.points || buildPolygonPoints(el.shapeKind || 'triangle');
    body = `<g transform="scale(${sx.toFixed(4)}, ${sy.toFixed(4)})"><polygon points="${escapeHtml(pts)}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></g>`;
  } else if (el.type === 'path') {
    const bw = Math.max(1, Number(el.baseW || w));
    const bh = Math.max(1, Number(el.baseH || h));
    const sx = w / bw;
    const sy = h / bh;
    body = `<g transform="scale(${sx.toFixed(4)}, ${sy.toFixed(4)})"><path d="${escapeHtml(el.d || '')}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  } else if (el.type === 'text') {
    const fontSize = Math.max(6, Number(el.fontSize || 22));
    const align = el.align || 'left';
    const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
    const tx = align === 'center' ? w / 2 : align === 'right' ? w : 0;
    let fontFamily = 'sans-serif';
    if (resolveFont) {
      const opts = getAllFontOptions();
      const found = opts.find((f) => f.id === el.fontFamily);
      if (found) fontFamily = found.family;
      else if (el.fontFamily && !el.fontFamily.startsWith('sys-')) fontFamily = el.fontFamily;
    }
    const textFill = fill === 'none' || fill === 'transparent' ? '#fcfcfa' : fill;
    const lines = String(el.text || '').split('\n');
    const tspans = lines
      .map(
        (ln, i) =>
          `<tspan x="${tx}" dy="${i === 0 ? fontSize : Math.round(fontSize * 1.2)}">${escapeHtml(ln || ' ')}</tspan>`
      )
      .join('');
    body = `<text x="${tx}" y="0" text-anchor="${anchor}" fill="${escapeHtml(textFill)}" stroke="${escapeHtml(stroke)}" stroke-width="${strokeWidth}" font-family="${escapeHtml(fontFamily)}" font-size="${fontSize}" font-weight="${escapeHtml(el.fontWeight || '400')}">${tspans}</text>`;
  }

  return `<g data-el-id="${escapeHtml(el.id)}" transform="${transformParts.join(' ')}" opacity="${opacity}">${body}</g>`;
}

export function compileSvgModel(model) {
  const width = Math.max(64, Math.round(Number(model?.width) || 640));
  const height = Math.max(64, Math.round(Number(model?.height) || 420));
  const bg = model?.background && model.background !== 'transparent'
    ? `<rect width="${width}" height="${height}" fill="${escapeHtml(model.background)}"/>`
    : '';

  const layersXml = (model?.layers || [])
    .filter((l) => l.visible !== false)
    .map((layer) => {
      const inner = (layer.elements || []).map((el) => renderElementSvgMarkup(el)).join('');
      const op = layer.opacity ?? 1;
      return `<g data-layer-id="${escapeHtml(layer.id)}" data-layer-name="${escapeHtml(layer.name || 'Camada')}" opacity="${op}">${inner}</g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${bg}${layersXml}</svg>`;
}

function parseColorAttr(val, fallback = 'none') {
  if (!val || val === '') return fallback;
  return String(val).trim();
}

function parseTranslateTransform(str) {
  if (!str) return { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1 };
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  const tm = /translate\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\s*\)/.exec(str);
  if (tm) {
    tx = parseFloat(tm[1]) || 0;
    ty = parseFloat(tm[2]) || 0;
  }
  const rm = /rotate\(\s*([^,\s)]+)/.exec(str);
  if (rm) {
    rot = parseFloat(rm[1]) || 0;
  }
  const sm = /scale\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\s*\)/.exec(str);
  if (sm) {
    sx = parseFloat(sm[1]) || 1;
    sy = sm[2] !== undefined ? parseFloat(sm[2]) || sx : sx;
  }
  return { tx, ty, rot, sx, sy };
}

function estimatePointsBbox(ptsStr) {
  const nums = (ptsStr.match(/-?\d*\.?\d+(?:[eE][-+]?\d+)?/g) || []).map(Number);
  if (nums.length < 2) return { minX: 0, minY: 0, w: 100, h: 100, normalized: ptsStr };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pairs = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const px = nums[i];
    const py = nums[i + 1];
    pairs.push([px, py]);
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const w = Math.max(4, maxX - minX);
  const h = Math.max(4, maxY - minY);
  const normalized = pairs.map(([px, py]) => `${Math.round((px - minX) * 10) / 10},${Math.round((py - minY) * 10) / 10}`).join(' ');
  return { minX, minY, w, h, normalized };
}

function measurePathBbox(dStr, width, height) {
  try {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.position = 'fixed';
    svg.style.left = '-9999px';
    svg.style.top = '-9999px';
    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', dStr);
    svg.appendChild(p);
    document.body.appendChild(svg);
    const box = p.getBBox();
    svg.remove();
    if (box && Number.isFinite(box.width)) {
      return {
        x: box.x,
        y: box.y,
        w: Math.max(4, box.width),
        h: Math.max(4, box.height),
      };
    }
  } catch {
    // fallback se SVG DOM não medir
  }
  return { x: 0, y: 0, w: width, h: height };
}

function svgNodeToElement(node, canvasW, canvasH, offset = { tx: 0, ty: 0 }) {
  const tag = node.tagName?.toLowerCase();
  const fill = parseColorAttr(node.getAttribute('fill'), '#fcfcfa');
  const stroke = parseColorAttr(node.getAttribute('stroke'), 'none');
  const strokeWidth = parseFloat(node.getAttribute('stroke-width') || '0') || 0;
  const opacity = node.getAttribute('opacity') !== null ? parseFloat(node.getAttribute('opacity')) : 1;
  const tf = parseTranslateTransform(node.getAttribute('transform') || '');
  const ox = offset.tx + tf.tx;
  const oy = offset.ty + tf.ty;

  if (tag === 'rect') {
    const x = (parseFloat(node.getAttribute('x') || '0') || 0) + ox;
    const y = (parseFloat(node.getAttribute('y') || '0') || 0) + oy;
    const w = parseFloat(node.getAttribute('width') || '80') || 80;
    const h = parseFloat(node.getAttribute('height') || '60') || 60;
    const rx = parseFloat(node.getAttribute('rx') || '0') || 0;
    return {
      id: uid('vec'),
      name: 'Retângulo',
      type: 'rect',
      x,
      y,
      w: Math.max(4, w * tf.sx),
      h: Math.max(4, h * tf.sy),
      rx,
      fill,
      stroke,
      strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'circle') {
    const cx = (parseFloat(node.getAttribute('cx') || '40') || 40) + ox;
    const cy = (parseFloat(node.getAttribute('cy') || '40') || 40) + oy;
    const r = (parseFloat(node.getAttribute('r') || '30') || 30) * tf.sx;
    return {
      id: uid('vec'),
      name: 'Círculo',
      type: 'ellipse',
      x: cx - r,
      y: cy - r,
      w: Math.max(4, r * 2),
      h: Math.max(4, r * 2),
      fill,
      stroke,
      strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'ellipse') {
    const cx = (parseFloat(node.getAttribute('cx') || '40') || 40) + ox;
    const cy = (parseFloat(node.getAttribute('cy') || '40') || 40) + oy;
    const rx = (parseFloat(node.getAttribute('rx') || '40') || 40) * tf.sx;
    const ry = (parseFloat(node.getAttribute('ry') || '30') || 30) * tf.sy;
    return {
      id: uid('vec'),
      name: 'Elipse',
      type: 'ellipse',
      x: cx - rx,
      y: cy - ry,
      w: Math.max(4, rx * 2),
      h: Math.max(4, ry * 2),
      fill,
      stroke,
      strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'line') {
    const x1 = (parseFloat(node.getAttribute('x1') || '0') || 0) + ox;
    const y1 = (parseFloat(node.getAttribute('y1') || '0') || 0) + oy;
    const x2 = (parseFloat(node.getAttribute('x2') || '80') || 80) + ox;
    const y2 = (parseFloat(node.getAttribute('y2') || '0') || 0) + oy;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    const flipY = (x2 - x1) * (y2 - y1) < 0;
    return {
      id: uid('vec'),
      name: 'Linha',
      type: 'line',
      x: minX,
      y: minY,
      w: Math.max(2, Math.abs(x2 - x1)),
      h: Math.max(2, Math.abs(y2 - y1)),
      flipY,
      fill: 'none',
      stroke: stroke === 'none' ? '#78dce8' : stroke,
      strokeWidth: strokeWidth || 3,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const pts = node.getAttribute('points') || '';
    const box = estimatePointsBbox(pts);
    return {
      id: uid('vec'),
      name: tag === 'polyline' ? 'Polilinha' : 'Polígono',
      type: 'polygon',
      shapeKind: 'custom',
      points: box.normalized,
      baseW: box.w,
      baseH: box.h,
      x: box.minX + ox,
      y: box.minY + oy,
      w: Math.max(4, box.w * tf.sx),
      h: Math.max(4, box.h * tf.sy),
      fill: tag === 'polyline' ? 'none' : fill,
      stroke: tag === 'polyline' && stroke === 'none' ? '#fcfcfa' : stroke,
      strokeWidth: tag === 'polyline' ? (strokeWidth || 2) : strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'path') {
    const d = node.getAttribute('d') || '';
    const box = measurePathBbox(d, canvasW, canvasH);
    const shiftedD = box.x === 0 && box.y === 0
      ? d
      : d; // se precisarmos deslocar via transform, usamos translate(ox, oy) mantendo baseW/baseH
    return {
      id: uid('vec'),
      name: 'Caminho',
      type: 'path',
      d: shiftedD,
      baseW: box.x !== 0 || box.y !== 0 ? canvasW : box.w,
      baseH: box.x !== 0 || box.y !== 0 ? canvasH : box.h,
      x: ox,
      y: oy,
      w: (box.x !== 0 || box.y !== 0 ? canvasW : box.w) * tf.sx,
      h: (box.x !== 0 || box.y !== 0 ? canvasH : box.h) * tf.sy,
      fill,
      stroke,
      strokeWidth: stroke !== 'none' ? (strokeWidth || 2) : strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  if (tag === 'text') {
    const x = (parseFloat(node.getAttribute('x') || '0') || 0) + ox;
    const y = (parseFloat(node.getAttribute('y') || '24') || 24) + oy;
    const fontSize = parseFloat(node.getAttribute('font-size') || '20') || 20;
    const txt = (node.textContent || '').trim() || 'Texto';
    return {
      id: uid('vec'),
      name: 'Texto',
      type: 'text',
      x,
      y: Math.max(0, y - fontSize),
      w: Math.max(80, Math.round(txt.length * fontSize * 0.62)),
      h: Math.max(24, Math.round(fontSize * 1.4)),
      text: txt,
      fontSize,
      fontWeight: node.getAttribute('font-weight') || '400',
      fontFamily: 'sys-sans',
      align: 'left',
      fill: fill === 'none' ? '#fcfcfa' : fill,
      stroke,
      strokeWidth,
      opacity: Number.isFinite(opacity) ? opacity : 1,
      rotation: tf.rot,
    };
  }
  return null;
}

export function normalizeSvgContent(content) {
  if (content && Array.isArray(content.layers) && content.layers.length) {
    const model = {
      width: Math.max(64, Number(content.width) || 640),
      height: Math.max(64, Number(content.height) || 420),
      background: content.background || 'transparent',
      layers: content.layers.map((l, idx) => ({
        id: l.id || uid('layer'),
        name: l.name || `Camada ${idx + 1}`,
        visible: l.visible !== false,
        locked: Boolean(l.locked),
        opacity: l.opacity ?? 1,
        elements: Array.isArray(l.elements) ? l.elements : [],
      })),
    };
    return {
      ...model,
      svg: content.svg || compileSvgModel(model),
      mime: 'image/svg+xml',
    };
  }

  const rawSvg = content?.svg || '';
  if (!rawSvg.trim()) return createDefaultSvgModel();

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return createDefaultSvgModel();

    let width = parseFloat(svgEl.getAttribute('width') || '0') || 0;
    let height = parseFloat(svgEl.getAttribute('height') || '0') || 0;
    const vb = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every((n) => Number.isFinite(n))) {
      if (!width) width = vb[2];
      if (!height) height = vb[3];
    }
    width = Math.max(64, Math.round(width || 640));
    height = Math.max(64, Math.round(height || 420));

    const layers = [];
    let rootLayer = null;
    let background = 'transparent';

    const kids = Array.from(svgEl.children);
    kids.forEach((child, idx) => {
      const t = child.tagName?.toLowerCase();
      if (
        t === 'rect' &&
        idx === 0 &&
        (parseFloat(child.getAttribute('x') || '0') || 0) === 0 &&
        (parseFloat(child.getAttribute('y') || '0') || 0) === 0 &&
        parseFloat(child.getAttribute('width') || '0') >= width &&
        parseFloat(child.getAttribute('height') || '0') >= height &&
        (!child.getAttribute('rx') || parseFloat(child.getAttribute('rx')) === 0)
      ) {
        background = child.getAttribute('fill') || 'transparent';
        return;
      }

      if (t === 'g') {
        const tf = parseTranslateTransform(child.getAttribute('transform') || '');
        const elements = [];
        const walkGroup = (grp, off) => {
          Array.from(grp.children).forEach((sub) => {
            if (sub.tagName?.toLowerCase() === 'g') {
              const stf = parseTranslateTransform(sub.getAttribute('transform') || '');
              walkGroup(sub, { tx: off.tx + stf.tx, ty: off.ty + stf.ty });
            } else {
              const el = svgNodeToElement(sub, width, height, off);
              if (el) elements.push(el);
            }
          });
        };
        walkGroup(child, { tx: tf.tx, ty: tf.ty });
        const disp = child.getAttribute('display');
        layers.push({
          id: child.getAttribute('data-layer-id') || uid('layer'),
          name: child.getAttribute('data-layer-name') || child.getAttribute('id') || `Camada ${layers.length + 1}`,
          visible: disp !== 'none',
          locked: false,
          opacity: child.getAttribute('opacity') !== null ? parseFloat(child.getAttribute('opacity')) : 1,
          elements,
        });
      } else {
        const el = svgNodeToElement(child, width, height);
        if (el) {
          if (!rootLayer) {
            rootLayer = {
              id: uid('layer'),
              name: 'Camada 1',
              visible: true,
              locked: false,
              opacity: 1,
              elements: [],
            };
            layers.push(rootLayer);
          }
          rootLayer.elements.push(el);
        }
      }
    });

    if (!layers.length) {
      layers.push({ id: uid('layer'), name: 'Camada 1', visible: true, locked: false, opacity: 1, elements: [] });
    }

    const model = { width, height, background, layers };
    return {
      ...model,
      svg: compileSvgModel(model),
      mime: 'image/svg+xml',
    };
  } catch {
    return createDefaultSvgModel();
  }
}
