// Editor de Slides — canvas 16:9 com drag/resize, formas, SVGs, imagens base64,
// referências ao vivo de planilhas/docs, transições, editor visual de keyframes,
// apresentação em tela cheia e exportação PDF.

import { icon } from '../core/icons.js';
import { uid, escapeHtml, sanitizeSvg, deepClone, debounce, clamp } from '../core/utils.js';
import { getAllFontOptions } from '../core/fonts.js';
import { renderChartSvg } from '../core/chartSvg.js';
import { buildSheetTableHtml } from '../core/references.js';
import { exportSlidesToPdf } from '../core/pdfExport.js';
import { getItemById, updateItem } from '../core/store.js';
import { buildFileHeader } from './FileHeader.js';
import { createCustomSelect, createColorPicker } from './UIControls.js';
import {
  openAssetPickerModal,
  openReferenceModal,
  openShortcutsModal,
  openFontsModal,
} from './Modals.js';
import { showToast } from './Toast.js';

const DYNAMIC_STYLE_ID = 'escritorio-dynamic-keyframes';

function ensureKeyframesStyle(rulesCss) {
  let styleEl = document.getElementById(DYNAMIC_STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = DYNAMIC_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = rulesCss;
}

function buildElementKeyframesCss(el, animName) {
  if (!el.animation || !Array.isArray(el.animation.keyframes) || !el.animation.keyframes.length) {
    return '';
  }
  const sorted = [...el.animation.keyframes].sort((a, b) => a.offset - b.offset);
  const stops = sorted
    .map(
      (kf) => `${clamp(kf.offset, 0, 100)}% {
        transform: translate(${kf.x || 0}px, ${kf.y || 0}px) scale(${kf.scale ?? 1}) rotate(${(el.rotation || 0) + (kf.rotate || 0)}deg);
        opacity: ${kf.opacity ?? 1};
        animation-timing-function: ${kf.easing || 'ease'};
      }`
    )
    .join('\n');
  return `@keyframes ${animName} {\n${stops}\n}`;
}

function renderElementContentHtml(el) {
  const fontOpts = getAllFontOptions();
  const fontEntry = fontOpts.find((f) => f.id === el.fontFamily) || fontOpts[0];

  if (el.type === 'text') {
    return `<div style="width:100%;height:100%;padding:6px;color:${escapeHtml(el.color || '#fcfcfa')};background:${escapeHtml(el.bg || 'transparent')};font-family:${escapeHtml(fontEntry.family)};font-size:${el.fontSize || 24}px;font-weight:${escapeHtml(el.fontWeight || '400')};text-align:${escapeHtml(el.align || 'left')};line-height:1.22;white-space:pre-wrap;overflow:hidden;word-break:break-word;">${escapeHtml(el.text || '')}</div>`;
  }
  if (el.type === 'shape') {
    if (el.shape === 'circle') {
      return `<div style="width:100%;height:100%;border-radius:50%;background:${escapeHtml(el.bg || '#78dce8')};border:${el.borderWidth || 0}px solid ${escapeHtml(el.border || 'transparent')};"></div>`;
    }
    if (el.shape === 'triangle') {
      return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:100%;"><polygon points="50,4 96,96 4,96" fill="${escapeHtml(el.bg || '#fc9867')}" stroke="${escapeHtml(el.border || 'transparent')}" stroke-width="${el.borderWidth || 0}"/></svg>`;
    }
    return `<div style="width:100%;height:100%;border-radius:${el.radius || 0}px;background:${escapeHtml(el.bg || '#ffd866')};border:${el.borderWidth || 0}px solid ${escapeHtml(el.border || 'transparent')};"></div>`;
  }
  if (el.type === 'image') {
    const asset = getItemById(el.refId);
    if (!asset?.content?.dataUrl) {
      return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#2d2a2e;color:#939293;font-size:12px;">Imagem ausente</div>';
    }
    return `<img src="${asset.content.dataUrl}" alt="${escapeHtml(asset.name)}" draggable="false" style="width:100%;height:100%;object-fit:contain;pointer-events:none;"/>`;
  }
  if (el.type === 'svg') {
    const asset = getItemById(el.refId);
    if (!asset?.content?.svg) {
      return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#2d2a2e;color:#939293;font-size:12px;">SVG ausente</div>';
    }
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;pointer-events:none;">${sanitizeSvg(asset.content.svg)}</div>`;
  }
  if (el.type === 'sheet-chart') {
    const sheetFile = getItemById(el.refId);
    const chart = (sheetFile?.content?.charts || []).find((c) => c.id === el.chartId);
    if (!sheetFile || !chart) {
      return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#2d2a2e;color:#ff6188;font-size:12px;">Gráfico não encontrado</div>';
    }
    return `<div style="width:100%;height:100%;pointer-events:none;">${renderChartSvg(sheetFile.content, chart, { width: Math.max(200, el.w), height: Math.max(140, el.h), lightBg: true })}</div>`;
  }
  if (el.type === 'sheet-table') {
    const sheetFile = getItemById(el.refId);
    return `<div style="width:100%;height:100%;background:#fff;padding:6px;overflow:hidden;pointer-events:none;">${buildSheetTableHtml(sheetFile, el.sheetId, el.range || 'A1:D5', { compact: true })}</div>`;
  }
  if (el.type === 'doc-excerpt') {
    const docFile = getItemById(el.refId);
    const tmp = document.createElement('div');
    tmp.innerHTML = docFile?.content?.html || '';
    const txt = (tmp.textContent || '').trim().slice(0, 380);
    return `<div style="width:100%;height:100%;background:#fcfcfa;color:#221f22;padding:12px;border:1px solid #d5cbc7;font-size:14px;line-height:1.45;overflow:hidden;pointer-events:none;">${escapeHtml(txt || 'Documento vazio')}</div>`;
  }
  return '';
}

export function createSlideEditor(file, { onBack, onTrash, onToggleTheme }) {
  const deck = deepClone(file.content || { activeSlideId: 'sl_1', slides: [{ id: 'sl_1', background: '#221f22', transition: 'fade', elements: [] }] });
  if (!Array.isArray(deck.slides) || !deck.slides.length) {
    deck.slides = [{ id: uid('sl'), background: '#221f22', transition: 'fade', elements: [] }];
  }

  let activeSlideId = deck.activeSlideId || deck.slides[0].id;
  let selectedElId = null;
  let activeKfIndex = 0;

  const getSlide = () => deck.slides.find((s) => s.id === activeSlideId) || deck.slides[0];
  const getEl = () => (getSlide().elements || []).find((e) => e.id === selectedElId) || null;

  const shell = document.createElement('div');
  shell.className = 'editor-shell';

  const saveNow = (silent = false) => {
    deck.activeSlideId = activeSlideId;
    try {
      updateItem(file.id, { content: deepClone(deck) });
      if (!silent) showToast('Apresentação salva.', { type: 'success', duration: 1500 });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };
  const debouncedSave = debounce(() => saveNow(true), 350);

  // Exportar PDF binário real (um slide por página em paisagem 16:9)
  const exportPdf = async () => {
    try {
      showToast('Gerando PDF dos slides...', { duration: 1500 });
      await exportSlidesToPdf(file.name, deck);
      showToast('PDF exportado com sucesso!', { type: 'success' });
    } catch (err) {
      showToast(err?.message || 'Erro ao exportar PDF.', { type: 'error' });
    }
  };

  // Apresentação em tela cheia no navegador
  const startPresentation = () => {
    let idx = Math.max(0, deck.slides.findIndex((s) => s.id === activeSlideId));
    const overlay = document.createElement('div');
    overlay.className = 'present-overlay';

    const stageScaler = document.createElement('div');
    stageScaler.style.width = '960px';
    stageScaler.style.height = '540px';
    stageScaler.style.flexShrink = '0';
    stageScaler.style.transformOrigin = 'center center';

    const stage = document.createElement('div');
    stage.className = 'slide-canvas';
    stage.style.border = 'none';
    stageScaler.appendChild(stage);

    const controls = document.createElement('div');
    controls.className = 'present-controls';

    const fitStage = () => {
      const vw = overlay.clientWidth || window.innerWidth;
      const vh = overlay.clientHeight || window.innerHeight;
      const scaleX = vw / 960;
      const scaleY = vh / 540;
      const scale = Math.min(scaleX, scaleY);
      stageScaler.style.transform = `scale(${scale})`;
    };

    const renderPresentSlide = () => {
      const slide = deck.slides[idx];
      stage.style.background = slide.background || '#ffffff';
      stage.className = 'slide-canvas';
      void stage.offsetWidth;
      if (slide.transition && slide.transition !== 'none') {
        stage.classList.add(`trans-${slide.transition}`);
      }

      let css = '';
      stage.innerHTML = '';
      (slide.elements || []).forEach((el) => {
        const node = document.createElement('div');
        node.className = 'slide-el';
        node.style.cursor = 'default';
        node.style.left = `${el.x}px`;
        node.style.top = `${el.y}px`;
        node.style.width = `${el.w}px`;
        node.style.height = `${el.h}px`;
        node.style.opacity = String(el.opacity ?? 1);
        node.style.transform = `rotate(${el.rotation || 0}deg)`;
        node.innerHTML = renderElementContentHtml(el);
        node.querySelectorAll('svg').forEach((s) => {
          s.style.maxWidth = '100%';
          s.style.maxHeight = '100%';
        });

        if (el.animation?.keyframes?.length) {
          const animName = `pres_${el.id}`;
          css += buildElementKeyframesCss(el, animName) + '\n';
          node.style.animation = `${animName} ${el.animation.duration || 700}ms ${el.animation.delay || 0}ms both`;
          node.style.animationIterationCount = el.animation.iterations === 0 ? 'infinite' : String(el.animation.iterations || 1);
        }
        stage.appendChild(node);
      });
      ensureKeyframesStyle(css);

      controls.innerHTML = '';
      const prev = document.createElement('button');
      prev.type = 'button';
      prev.className = 'btn-icon btn-sm';
      prev.style.color = '#fcfcfa';
      prev.disabled = idx === 0;
      prev.innerHTML = icon('chevronRight', 'icon-sm');
      prev.style.transform = 'rotate(180deg)';
      prev.addEventListener('click', (e) => { e.stopPropagation(); if (idx > 0) { idx--; renderPresentSlide(); } });

      const count = document.createElement('span');
      count.className = 'tabular';
      count.textContent = `${idx + 1} / ${deck.slides.length}`;

      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'btn-icon btn-sm';
      next.style.color = '#fcfcfa';
      next.disabled = idx >= deck.slides.length - 1;
      next.innerHTML = icon('chevronRight', 'icon-sm');
      next.addEventListener('click', (e) => { e.stopPropagation(); if (idx < deck.slides.length - 1) { idx++; renderPresentSlide(); } });

      const exit = document.createElement('button');
      exit.type = 'button';
      exit.className = 'btn btn-sm';
      exit.textContent = 'Sair (Esc)';
      exit.addEventListener('click', (e) => { e.stopPropagation(); closePresent(); });

      controls.append(prev, count, next, exit);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') { closePresent(); }
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        if (idx < deck.slides.length - 1) { idx++; renderPresentSlide(); }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (idx > 0) { idx--; renderPresentSlide(); }
      }
    };

    const closePresent = () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', fitStage);
      if (document.fullscreenElement === overlay) {
        document.exitFullscreen?.().catch(() => {});
      }
      overlay.remove();
    };

    let enteredFs = false;
    const onFsChange = () => {
      if (document.fullscreenElement === overlay) {
        enteredFs = true;
        requestAnimationFrame(fitStage);
      } else if (enteredFs && !document.fullscreenElement) {
        closePresent();
      }
    };

    overlay.addEventListener('click', () => {
      if (idx < deck.slides.length - 1) { idx++; renderPresentSlide(); }
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', fitStage);

    overlay.append(stageScaler, controls);
    document.body.appendChild(overlay);
    fitStage();
    renderPresentSlide();
    overlay.requestFullscreen?.().catch(() => {});
  };

  // Header
  const header = buildFileHeader(file, {
    onBack: () => { saveNow(true); onBack(); },
    onTrash: () => onTrash(file),
    onToggleTheme,
    onShowShortcuts: () => openShortcutsModal('slide'),
    onSave: () => saveNow(false),
    extraActions: [
      { label: 'Exportar PDF', icon: 'pdf', title: 'Exportar PDF (Ctrl+P)', onClick: exportPdf },
      { label: 'Apresentar', icon: 'play', title: 'Tela cheia (F5)', primary: true, onClick: startPresentation },
    ],
  });

  // Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'editor-toolbar';

  const addElement = (elData) => {
    const el = {
      id: uid('el'),
      x: 120,
      y: 120,
      w: 220,
      h: 90,
      opacity: 1,
      rotation: 0,
      animation: null,
      ...elData,
    };
    getSlide().elements.push(el);
    selectedElId = el.id;
    activeKfIndex = 0;
    saveNow(true);
    renderAll();
  };

  const addBtn = (ico, label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm btn-ghost';
    b.innerHTML = `${icon(ico, 'icon-sm')}<span>${label}</span>`;
    b.addEventListener('click', fn);
    return b;
  };

  toolbar.append(
    addBtn('type', 'Texto', () =>
      addElement({
        type: 'text',
        w: 360,
        h: 72,
        text: 'Novo texto',
        color: getSlide().background === '#ffffff' || getSlide().background === '#faf4f2' ? '#221f22' : '#fcfcfa',
        bg: 'transparent',
        fontSize: 28,
        fontWeight: '600',
        fontFamily: 'sys-sans',
        align: 'left',
      })
    ),
    addBtn('square', 'Retângulo', () => addElement({ type: 'shape', shape: 'rect', w: 180, h: 120, bg: '#ffd866', border: 'transparent', borderWidth: 0, radius: 6 })),
    addBtn('circle', 'Círculo', () => addElement({ type: 'shape', shape: 'circle', w: 130, h: 130, bg: '#78dce8', border: 'transparent', borderWidth: 0 })),
    addBtn('triangle', 'Triângulo', () => addElement({ type: 'shape', shape: 'triangle', w: 140, h: 130, bg: '#fc9867', border: 'transparent', borderWidth: 0 })),
    (() => { const s = document.createElement('div'); s.className = 'tb-sep'; return s; })(),
    addBtn('image', 'Imagem / SVG', () =>
      openAssetPickerModal({
        onPick: (asset) => {
          addElement({
            type: asset.type === 'svg' ? 'svg' : 'image',
            refId: asset.id,
            w: 260,
            h: 190,
          });
        },
      })
    ),
    addBtn('chart', 'Referenciar Gráfico/Tabela', () =>
      openReferenceModal({
        allowDocExcerpt: true,
        onInsert: (ref) => {
          if (ref.type === 'sheet-chart') {
            addElement({ type: 'sheet-chart', refId: ref.refId, chartId: ref.chartId, w: 500, h: 270 });
          } else if (ref.type === 'sheet-table') {
            addElement({ type: 'sheet-table', refId: ref.refId, sheetId: ref.sheetId, range: ref.range, w: 480, h: 240 });
          } else if (ref.type === 'doc-excerpt') {
            addElement({ type: 'doc-excerpt', refId: ref.refId, w: 420, h: 180 });
          }
        },
      })
    ),
    addBtn('font', 'Fontes', () => openFontsModal({ onChange: () => renderInspector() }))
  );

  // Layout 3 colunas
  const workspace = document.createElement('div');
  workspace.className = 'slide-workspace';

  const thumbsPane = document.createElement('aside');
  thumbsPane.className = 'slide-thumbs-pane';
  const centerPane = document.createElement('div');
  centerPane.className = 'slide-center-pane';
  const stageScroll = document.createElement('div');
  stageScroll.className = 'slide-stage-scroll';
  const timelinePane = document.createElement('div');
  timelinePane.className = 'slide-timeline-pane';
  centerPane.append(stageScroll, timelinePane);

  const inspectorPane = document.createElement('aside');
  inspectorPane.className = 'slide-inspector-pane';

  workspace.append(thumbsPane, centerPane, inspectorPane);
  shell.append(header, toolbar, workspace);

  const canvas = document.createElement('div');
  canvas.className = 'slide-canvas';
  stageScroll.appendChild(canvas);

  const fitCanvasScale = () => {
    const availW = stageScroll.clientWidth - 48;
    const availH = stageScroll.clientHeight - 48;
    if (availW <= 0 || availH <= 0) return;
    const scale = Math.min(1, availW / 960, availH / 540);
    canvas.style.transform = `scale(${scale})`;
  };
  const ro = new ResizeObserver(fitCanvasScale);
  ro.observe(stageScroll);

  // Render Miniaturas
  const renderThumbs = () => {
    thumbsPane.innerHTML = '';
    const hdr = document.createElement('div');
    hdr.className = 'panel-header';
    hdr.innerHTML = `<span>Slides (${deck.slides.length})</span>`;
    const addB = document.createElement('button');
    addB.type = 'button';
    addB.className = 'btn-icon btn-sm';
    addB.title = 'Novo slide (Ctrl+M)';
    addB.innerHTML = icon('plus', 'icon-sm');
    addB.addEventListener('click', addNewSlide);
    hdr.appendChild(addB);

    const list = document.createElement('div');
    list.className = 'slide-thumb-list';
    deck.slides.forEach((s, idx) => {
      const card = document.createElement('div');
      card.className = `slide-thumb-card${s.id === activeSlideId ? ' is-active' : ''}`;
      const frame = document.createElement('div');
      frame.className = 'slide-thumb-frame';
      frame.style.background = s.background || '#ffffff';

      const miniInner = document.createElement('div');
      miniInner.style.position = 'absolute';
      miniInner.style.width = '960px';
      miniInner.style.height = '540px';
      miniInner.style.transformOrigin = 'top left';
      miniInner.style.transform = 'scale(0.175)';
      miniInner.style.pointerEvents = 'none';
      (s.elements || []).forEach((el) => {
        const d = document.createElement('div');
        d.style.position = 'absolute';
        d.style.left = `${el.x}px`;
        d.style.top = `${el.y}px`;
        d.style.width = `${el.w}px`;
        d.style.height = `${el.h}px`;
        d.style.opacity = String(el.opacity ?? 1);
        d.style.transform = `rotate(${el.rotation || 0}deg)`;
        d.innerHTML = renderElementContentHtml(el);
        miniInner.appendChild(d);
      });
      frame.appendChild(miniInner);

      const lbl = document.createElement('div');
      lbl.className = 'slide-thumb-label';
      lbl.innerHTML = `<span>${idx + 1}</span><span>${s.transition && s.transition !== 'none' ? s.transition : ''}</span>`;

      card.append(frame, lbl);
      card.addEventListener('click', () => {
        activeSlideId = s.id;
        selectedElId = null;
        renderAll();
      });
      list.appendChild(card);
    });

    thumbsPane.append(hdr, list);
  };

  // Render Stage Principal (Canvas 16:9 com drag e resize)
  const renderCanvas = () => {
    const slide = getSlide();
    canvas.style.background = slide.background || '#ffffff';
    canvas.innerHTML = '';

    canvas.onmousedown = (e) => {
      if (e.target === canvas) {
        selectedElId = null;
        renderAll();
      }
    };

    (slide.elements || []).forEach((el) => {
      const node = document.createElement('div');
      node.className = `slide-el${el.id === selectedElId ? ' is-selected' : ''}`;
      node.dataset.elId = el.id;
      node.style.left = `${el.x}px`;
      node.style.top = `${el.y}px`;
      node.style.width = `${el.w}px`;
      node.style.height = `${el.h}px`;
      node.style.opacity = String(el.opacity ?? 1);
      node.style.transform = `rotate(${el.rotation || 0}deg)`;
      node.innerHTML = renderElementContentHtml(el);
      node.querySelectorAll('svg').forEach((s) => {
        s.style.maxWidth = '100%';
        s.style.maxHeight = '100%';
      });

      // Drag
      node.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('slide-el-resize') || e.target.tagName === 'TEXTAREA') return;
        e.stopPropagation();
        selectedElId = el.id;
        activeKfIndex = 0;
        const rect = canvas.getBoundingClientRect();
        const scale = rect.width / 960 || 1;
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = el.x;
        const origY = el.y;

        const onMove = (ev) => {
          el.x = Math.round(origX + (ev.clientX - startX) / scale);
          el.y = Math.round(origY + (ev.clientY - startY) / scale);
          node.style.left = `${el.x}px`;
          node.style.top = `${el.y}px`;
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          saveNow(true);
          renderAll();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });

      // Duplo clique para editar texto
      if (el.type === 'text') {
        node.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          const ta = document.createElement('textarea');
          ta.value = el.text || '';
          ta.style.position = 'absolute';
          ta.style.inset = '0';
          ta.style.width = '100%';
          ta.style.height = '100%';
          ta.style.resize = 'none';
          ta.style.border = '2px solid var(--accent-yellow)';
          ta.style.background = '#221f22';
          ta.style.color = '#fcfcfa';
          ta.style.fontSize = `${Math.min(el.fontSize || 20, 28)}px`;
          ta.style.padding = '6px';
          ta.style.outline = 'none';
          node.appendChild(ta);
          ta.focus();
          ta.addEventListener('blur', () => {
            el.text = ta.value;
            saveNow(true);
            renderAll();
          });
        });
      }

      if (el.id === selectedElId) {
        const handle = document.createElement('div');
        handle.className = 'slide-el-resize';
        handle.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          const rect = canvas.getBoundingClientRect();
          const scale = rect.width / 960 || 1;
          const startX = e.clientX;
          const startY = e.clientY;
          const origW = el.w;
          const origH = el.h;
          const onMove = (ev) => {
            el.w = Math.max(30, Math.round(origW + (ev.clientX - startX) / scale));
            el.h = Math.max(20, Math.round(origH + (ev.clientY - startY) / scale));
            node.style.width = `${el.w}px`;
            node.style.height = `${el.h}px`;
          };
          const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            saveNow(true);
            renderAll();
          };
          document.addEventListener('mousemove', onMove);
          document.addEventListener('mouseup', onUp);
        });
        node.appendChild(handle);
      }

      canvas.appendChild(node);
    });
    fitCanvasScale();
  };

  // Render Timeline de Keyframes
  const renderTimeline = () => {
    timelinePane.innerHTML = '';
    const el = getEl();

    const hdr = document.createElement('div');
    hdr.className = 'kf-header';
    if (!el) {
      hdr.innerHTML = `<span style="color:var(--text-muted);display:inline-flex;align-items:center;gap:6px;">${icon('keyframe', 'icon-sm')}<span>Selecione um elemento no slide para editar animações e keyframes</span></span>`;
      timelinePane.appendChild(hdr);
      return;
    }

    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '8px';
    left.innerHTML = `<strong style="display:inline-flex;align-items:center;gap:5px;">${icon('keyframe', 'icon-sm')}<span>Animação (Keyframes)</span></strong>`;

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '6px';

    if (!el.animation) {
      const enableB = document.createElement('button');
      enableB.type = 'button';
      enableB.className = 'btn btn-sm btn-primary';
      enableB.innerHTML = `${icon('plus', 'icon-sm')}<span>Criar animação</span>`;
      enableB.addEventListener('click', () => {
        el.animation = {
          name: `anim_${el.id}`,
          duration: 700,
          delay: 0,
          iterations: 1,
          keyframes: [
            { offset: 0, x: 0, y: 24, scale: 0.9, rotate: 0, opacity: 0, easing: 'ease-out' },
            { offset: 100, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'ease-out' },
          ],
        };
        activeKfIndex = 0;
        saveNow(true);
        renderTimeline();
      });
      right.appendChild(enableB);
      hdr.append(left, right);
      timelinePane.appendChild(hdr);
      const hint = document.createElement('div');
      hint.style.padding = '16px';
      hint.style.fontSize = '12px';
      hint.style.color = 'var(--text-muted)';
      hint.textContent = 'Este elemento não possui animação. Clique em "Criar animação" para adicionar keyframes personalizados (posição, escala, rotação e opacidade).';
      timelinePane.appendChild(hint);
      return;
    }

    const anim = el.animation;
    const durIn = document.createElement('input');
    durIn.type = 'number';
    durIn.className = 'input input-sm mono';
    durIn.style.width = '76px';
    durIn.title = 'Duração (ms)';
    durIn.value = String(anim.duration || 700);
    durIn.addEventListener('change', () => { anim.duration = Math.max(100, Number(durIn.value) || 700); debouncedSave(); });

    const addKfB = document.createElement('button');
    addKfB.type = 'button';
    addKfB.className = 'btn btn-sm';
    addKfB.innerHTML = `${icon('plus', 'icon-sm')}<span>Keyframe</span>`;
    addKfB.addEventListener('click', () => {
      anim.keyframes.push({ offset: 50, x: 0, y: -12, scale: 1.05, rotate: 0, opacity: 1, easing: 'ease-in-out' });
      anim.keyframes.sort((a, b) => a.offset - b.offset);
      activeKfIndex = anim.keyframes.findIndex((k) => k.offset === 50);
      saveNow(true);
      renderTimeline();
    });

    const playB = document.createElement('button');
    playB.type = 'button';
    playB.className = 'btn btn-sm btn-primary';
    playB.innerHTML = `${icon('play', 'icon-sm')}<span>Pré-visualizar</span>`;
    playB.addEventListener('click', () => {
      const animName = `preview_${el.id}`;
      ensureKeyframesStyle(buildElementKeyframesCss(el, animName));
      const domNode = canvas.querySelector(`[data-el-id="${el.id}"]`);
      if (!domNode) return;
      domNode.style.animation = 'none';
      void domNode.offsetWidth;
      domNode.style.animation = `${animName} ${anim.duration || 700}ms ${anim.delay || 0}ms both`;
      setTimeout(() => {
        domNode.style.animation = '';
        domNode.style.transform = `rotate(${el.rotation || 0}deg)`;
        domNode.style.opacity = String(el.opacity ?? 1);
      }, (anim.duration || 700) + (anim.delay || 0) + 120);
    });

    const remAnimB = document.createElement('button');
    remAnimB.type = 'button';
    remAnimB.className = 'btn-icon btn-sm is-danger';
    remAnimB.title = 'Remover animação';
    remAnimB.innerHTML = icon('trash', 'icon-sm');
    remAnimB.addEventListener('click', () => {
      el.animation = null;
      saveNow(true);
      renderTimeline();
    });

    right.append(
      Object.assign(document.createElement('span'), { textContent: 'ms:', style: 'font-size:11px;color:var(--text-muted);' }),
      durIn,
      addKfB,
      playB,
      remAnimB
    );
    hdr.append(left, right);
    timelinePane.appendChild(hdr);

    // Body da timeline: régua + track + propriedades do keyframe selecionado
    const body = document.createElement('div');
    body.className = 'kf-body';

    const trackArea = document.createElement('div');
    trackArea.className = 'kf-track-area';
    trackArea.innerHTML = `<div class="kf-ruler"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>`;
    const track = document.createElement('div');
    track.className = 'kf-track';
    track.title = 'Clique na barra para adicionar um keyframe na porcentagem desejada';
    track.addEventListener('click', (e) => {
      if (e.target !== track) return;
      const rect = track.getBoundingClientRect();
      const pct = Math.round(clamp(((e.clientX - rect.left) / rect.width) * 100, 0, 100));
      anim.keyframes.push({ offset: pct, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'ease' });
      anim.keyframes.sort((a, b) => a.offset - b.offset);
      activeKfIndex = anim.keyframes.findIndex((k) => k.offset === pct);
      saveNow(true);
      renderTimeline();
    });

    anim.keyframes.forEach((kf, i) => {
      const dm = document.createElement('div');
      dm.className = `kf-diamond${i === activeKfIndex ? ' is-active' : ''}`;
      dm.style.left = `${clamp(kf.offset, 0, 100)}%`;
      dm.title = `${kf.offset}% — clique para editar`;
      dm.addEventListener('click', (e) => {
        e.stopPropagation();
        activeKfIndex = i;
        renderTimeline();
      });
      track.appendChild(dm);
    });
    trackArea.appendChild(track);

    const props = document.createElement('div');
    props.className = 'kf-props';
    if (activeKfIndex >= anim.keyframes.length) activeKfIndex = anim.keyframes.length - 1;
    const kf = anim.keyframes[activeKfIndex];
    if (kf) {
      const mkNum = (lbl, val, step, onCh) => {
        const d = document.createElement('label');
        d.style.display = 'flex';
        d.style.flexDirection = 'column';
        d.style.gap = '2px';
        d.style.fontSize = '10.5px';
        d.style.color = 'var(--text-muted)';
        d.textContent = lbl;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = String(step);
        inp.className = 'input input-sm mono';
        inp.value = String(val);
        inp.addEventListener('input', () => { onCh(Number(inp.value) || 0); debouncedSave(); });
        d.appendChild(inp);
        return d;
      };

      const grid1 = document.createElement('div');
      grid1.style.display = 'grid';
      grid1.style.gridTemplateColumns = 'repeat(3, 1fr)';
      grid1.style.gap = '6px';
      grid1.append(
        mkNum('%', kf.offset, 5, (v) => { kf.offset = clamp(v, 0, 100); }),
        mkNum('X (px)', kf.x || 0, 5, (v) => { kf.x = v; }),
        mkNum('Y (px)', kf.y || 0, 5, (v) => { kf.y = v; }),
        mkNum('Escala', kf.scale ?? 1, 0.1, (v) => { kf.scale = v; }),
        mkNum('Rot. (°)', kf.rotate || 0, 5, (v) => { kf.rotate = v; }),
        mkNum('Opac.', kf.opacity ?? 1, 0.1, (v) => { kf.opacity = clamp(v, 0, 1); })
      );

      const bottomRow = document.createElement('div');
      bottomRow.style.display = 'flex';
      bottomRow.style.gap = '6px';
      bottomRow.style.alignItems = 'center';
      bottomRow.appendChild(
        createCustomSelect({
          value: kf.easing || 'ease',
          width: '100%',
          options: [
            { value: 'linear', label: 'linear' },
            { value: 'ease', label: 'ease' },
            { value: 'ease-in', label: 'ease-in' },
            { value: 'ease-out', label: 'ease-out' },
            { value: 'ease-in-out', label: 'ease-in-out' },
          ],
          onChange: (v) => { kf.easing = v; saveNow(true); },
        })
      );
      if (anim.keyframes.length > 2) {
        const delKf = document.createElement('button');
        delKf.type = 'button';
        delKf.className = 'btn-icon btn-sm is-danger';
        delKf.title = 'Excluir keyframe';
        delKf.innerHTML = icon('trash', 'icon-sm');
        delKf.addEventListener('click', () => {
          anim.keyframes.splice(activeKfIndex, 1);
          activeKfIndex = Math.max(0, activeKfIndex - 1);
          saveNow(true);
          renderTimeline();
        });
        bottomRow.appendChild(delKf);
      }
      props.append(grid1, bottomRow);
    }

    body.append(trackArea, props);
    timelinePane.appendChild(body);
  };

  // Render Inspector Direito
  const renderInspector = () => {
    inspectorPane.innerHTML = '';
    const slide = getSlide();
    const el = getEl();

    const sSec = document.createElement('div');
    sSec.className = 'inspector-section';
    sSec.innerHTML = '<div class="inspector-title"><span>Slide Atual</span></div>';

    const bgRow = document.createElement('div');
    bgRow.style.display = 'flex';
    bgRow.style.alignItems = 'center';
    bgRow.style.justifyContent = 'space-between';
    bgRow.innerHTML = '<span class="field-label">Fundo</span>';
    bgRow.appendChild(
      createColorPicker({
        value: slide.background || '#221f22',
        label: 'Cor',
        allowTransparent: false,
        onChange: (col) => { slide.background = col; saveNow(true); renderAll(); },
      })
    );

    const trField = document.createElement('div');
    trField.className = 'field';
    trField.innerHTML = '<label class="field-label">Transição ao entrar</label>';
    trField.appendChild(
      createCustomSelect({
        value: slide.transition || 'none',
        width: '100%',
        options: [
          { value: 'none', label: 'Nenhuma' },
          { value: 'fade', label: 'Fade suave' },
          { value: 'slide-left', label: 'Deslizar da direita' },
          { value: 'slide-right', label: 'Deslizar da esquerda' },
          { value: 'slide-up', label: 'Subir' },
          { value: 'zoom', label: 'Zoom' },
        ],
        onChange: (v) => { slide.transition = v; saveNow(true); renderThumbs(); },
      })
    );

    const sActions = document.createElement('div');
    sActions.style.display = 'flex';
    sActions.style.gap = '6px';
    const dupS = document.createElement('button');
    dupS.type = 'button';
    dupS.className = 'btn btn-sm';
    dupS.style.flex = '1';
    dupS.textContent = 'Duplicar';
    dupS.addEventListener('click', () => {
      const copy = deepClone(slide);
      copy.id = uid('sl');
      copy.elements.forEach((x) => { x.id = uid('el'); });
      const idx = deck.slides.indexOf(slide);
      deck.slides.splice(idx + 1, 0, copy);
      activeSlideId = copy.id;
      saveNow(true);
      renderAll();
    });
    const delS = document.createElement('button');
    delS.type = 'button';
    delS.className = 'btn btn-sm btn-danger';
    delS.disabled = deck.slides.length <= 1;
    delS.textContent = 'Excluir';
    delS.addEventListener('click', () => {
      deck.slides = deck.slides.filter((x) => x.id !== slide.id);
      activeSlideId = deck.slides[0].id;
      selectedElId = null;
      saveNow(true);
      renderAll();
    });
    sActions.append(dupS, delS);
    sSec.append(bgRow, trField, sActions);
    inspectorPane.appendChild(sSec);

    if (!el) return;

    const eSec = document.createElement('div');
    eSec.className = 'inspector-section';
    eSec.innerHTML = `<div class="inspector-title"><span>Elemento (${el.type})</span></div>`;

    const mkNumIn = (lbl, val, onCh) => {
      const f = document.createElement('div');
      f.className = 'field';
      f.innerHTML = `<label class="field-label">${lbl}</label>`;
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'input input-sm mono';
      inp.value = String(val);
      inp.addEventListener('input', () => { onCh(Number(inp.value) || 0); debouncedSave(); renderCanvas(); renderThumbs(); });
      f.appendChild(inp);
      return f;
    };

    const g1 = document.createElement('div');
    g1.className = 'field-row';
    g1.append(
      mkNumIn('X', el.x, (v) => { el.x = v; }),
      mkNumIn('Y', el.y, (v) => { el.y = v; }),
      mkNumIn('Largura', el.w, (v) => { el.w = Math.max(20, v); }),
      mkNumIn('Altura', el.h, (v) => { el.h = Math.max(16, v); }),
      mkNumIn('Rotação (°)', el.rotation || 0, (v) => { el.rotation = v; }),
      mkNumIn('Opacidade (%)', Math.round((el.opacity ?? 1) * 100), (v) => { el.opacity = clamp(v / 100, 0, 1); })
    );
    eSec.appendChild(g1);

    if (el.type === 'text') {
      const fontF = document.createElement('div');
      fontF.className = 'field';
      fontF.innerHTML = '<label class="field-label">Fonte</label>';
      fontF.appendChild(
        createCustomSelect({
          value: el.fontFamily || 'sys-sans',
          width: '100%',
          options: getAllFontOptions().map((o) => ({ value: o.id, label: o.name, previewFont: o.family })),
          onChange: (v) => { el.fontFamily = v; saveNow(true); renderAll(); },
        })
      );
      const tRow = document.createElement('div');
      tRow.className = 'field-row';
      tRow.append(
        mkNumIn('Tamanho', el.fontSize || 24, (v) => { el.fontSize = Math.max(8, v); }),
        createCustomSelect({
          value: el.align || 'left',
          width: '100%',
          options: [
            { value: 'left', label: 'Esquerda' },
            { value: 'center', label: 'Centralizado' },
            { value: 'right', label: 'Direita' },
          ],
          onChange: (v) => { el.align = v; saveNow(true); renderAll(); },
        })
      );
      const cRow = document.createElement('div');
      cRow.style.display = 'flex';
      cRow.style.gap = '6px';
      cRow.append(
        createColorPicker({ value: el.color || '#fcfcfa', label: 'Texto', allowTransparent: false, onChange: (c) => { el.color = c; saveNow(true); renderAll(); } }),
        createColorPicker({ value: el.bg || 'transparent', label: 'Fundo', allowTransparent: true, onChange: (c) => { el.bg = c; saveNow(true); renderAll(); } })
      );
      eSec.append(fontF, tRow, cRow);
    }

    if (el.type === 'shape') {
      const cRow = document.createElement('div');
      cRow.style.display = 'flex';
      cRow.style.gap = '6px';
      cRow.append(
        createColorPicker({ value: el.bg || '#ffd866', label: 'Preench.', allowTransparent: true, onChange: (c) => { el.bg = c; saveNow(true); renderAll(); } }),
        createColorPicker({ value: el.border || 'transparent', label: 'Borda', allowTransparent: true, onChange: (c) => { el.border = c; saveNow(true); renderAll(); } })
      );
      eSec.appendChild(cRow);
    }

    const layerRow = document.createElement('div');
    layerRow.style.display = 'flex';
    layerRow.style.gap = '6px';
    const front = document.createElement('button');
    front.type = 'button';
    front.className = 'btn btn-sm';
    front.style.flex = '1';
    front.textContent = 'Trazer à frente';
    front.addEventListener('click', () => {
      slide.elements = slide.elements.filter((x) => x.id !== el.id);
      slide.elements.push(el);
      saveNow(true);
      renderAll();
    });
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-sm';
    back.style.flex = '1';
    back.textContent = 'Enviar atrás';
    back.addEventListener('click', () => {
      slide.elements = slide.elements.filter((x) => x.id !== el.id);
      slide.elements.unshift(el);
      saveNow(true);
      renderAll();
    });
    layerRow.append(front, back);

    const elDel = document.createElement('button');
    elDel.type = 'button';
    elDel.className = 'btn btn-sm btn-danger';
    elDel.innerHTML = `${icon('trash', 'icon-sm')}<span>Excluir elemento</span>`;
    elDel.addEventListener('click', () => {
      slide.elements = slide.elements.filter((x) => x.id !== el.id);
      selectedElId = null;
      saveNow(true);
      renderAll();
    });

    eSec.append(layerRow, elDel);
    inspectorPane.appendChild(eSec);
  };

  const addNewSlide = () => {
    const ns = { id: uid('sl'), background: getSlide().background || '#221f22', transition: 'fade', elements: [] };
    deck.slides.push(ns);
    activeSlideId = ns.id;
    selectedElId = null;
    saveNow(true);
    renderAll();
  };

  const renderAll = () => {
    renderThumbs();
    renderCanvas();
    renderTimeline();
    renderInspector();
  };

  renderAll();

  const handleKeyDown = (e) => {
    if (e.target.closest('input, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const el = getEl();

    if (e.key === 'F5' || (mod && e.key === 'Enter')) { e.preventDefault(); startPresentation(); return; }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(false); return; }
    if (mod && e.key.toLowerCase() === 'm') { e.preventDefault(); addNewSlide(); return; }
    if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); exportPdf(); return; }
    if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); saveNow(true); onBack(); return; }
    if (mod && e.key.toLowerCase() === 'd' && el) {
      e.preventDefault();
      const copy = deepClone(el);
      copy.id = uid('el');
      copy.x += 20;
      copy.y += 20;
      getSlide().elements.push(copy);
      selectedElId = copy.id;
      saveNow(true);
      renderAll();
      return;
    }
    if (mod && e.key.toLowerCase() === 'k' && el) {
      e.preventDefault();
      if (!el.animation) {
        el.animation = {
          name: `anim_${el.id}`,
          duration: 700,
          delay: 0,
          iterations: 1,
          keyframes: [
            { offset: 0, x: 0, y: 20, scale: 0.95, rotate: 0, opacity: 0, easing: 'ease-out' },
            { offset: 100, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'ease-out' },
          ],
        };
      } else {
        el.animation.keyframes.push({ offset: 50, x: 0, y: -10, scale: 1.04, rotate: 0, opacity: 1, easing: 'ease-in-out' });
        el.animation.keyframes.sort((a, b) => a.offset - b.offset);
      }
      saveNow(true);
      renderTimeline();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && el) {
      e.preventDefault();
      getSlide().elements = getSlide().elements.filter((x) => x.id !== el.id);
      selectedElId = null;
      saveNow(true);
      renderAll();
      return;
    }
    if (el && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowUp') el.y -= step;
      if (e.key === 'ArrowDown') el.y += step;
      if (e.key === 'ArrowLeft') el.x -= step;
      if (e.key === 'ArrowRight') el.x += step;
      debouncedSave();
      renderCanvas();
      renderInspector();
    }
  };

  return {
    el: shell,
    handleKeyDown,
    destroy() {
      ro.disconnect();
      saveNow(true);
    },
  };
}
