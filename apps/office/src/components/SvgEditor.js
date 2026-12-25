// Editor de SVG com Camadas — desenho vetorial puro em SVG, painel de camadas
// (visibilidade, bloqueio, opacidade, reordenação Z e hierarquia de objetos),
// traço livre suavizado, formas, texto com fontes customizadas, desfazer/refazer,
// importação/exportação .svg e exportação PDF binária.

import { icon } from '../core/icons.js';
import { uid, escapeHtml, sanitizeSvg, deepClone, debounce, clamp, downloadText, slugifyFilename, pickFile, readFileAsText } from '../core/utils.js';
import { getAllFontOptions } from '../core/fonts.js';
import {
  buildPolygonPoints,
  renderElementSvgMarkup,
  compileSvgModel,
  normalizeSvgContent,
} from '../core/svgModel.js';
import { exportSvgToPdf } from '../core/pdfExport.js';
import { updateItem } from '../core/store.js';
import { buildFileHeader } from './FileHeader.js';
import { createCustomSelect, createColorPicker } from './UIControls.js';
import { openPromptModal, openShortcutsModal, openFontsModal, openModal } from './Modals.js';
import { showToast } from './Toast.js';

const SHAPE_LABELS = {
  rect: 'Retângulo',
  ellipse: 'Elipse',
  polygon: 'Polígono',
  line: 'Linha',
  path: 'Traço',
  text: 'Texto',
};

function pointsToSmoothPath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 1} ${pts[0].y + 1}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = Math.round(((pts[i].x + pts[i + 1].x) / 2) * 10) / 10;
    const my = Math.round(((pts[i].y + pts[i + 1].y) / 2) * 10) / 10;
    d += ` Q ${pts[i].x} ${pts[i].y} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export function createSvgEditor(file, { onBack, onTrash, onToggleTheme }) {
  let model = normalizeSvgContent(deepClone(file.content));
  let activeLayerId = model.layers[model.layers.length - 1]?.id || model.layers[0]?.id;
  let selectedElId = null;
  let activeTool = 'select'; // 'select' | 'rect' | 'ellipse' | 'triangle' | 'star' | 'hexagon' | 'line' | 'path' | 'text'
  let zoom = 1;
  let showGrid = true;
  let defaultFill = '#78dce8';
  let defaultStroke = '#fcfcfa';
  let defaultStrokeWidth = 2;

  const undoStack = [];
  const redoStack = [];

  const pushHistory = () => {
    undoStack.push(deepClone(model));
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
  };

  const getActiveLayer = () => model.layers.find((l) => l.id === activeLayerId) || model.layers[model.layers.length - 1];

  const findElement = (elId = selectedElId) => {
    if (!elId) return null;
    for (const layer of model.layers) {
      const el = (layer.elements || []).find((x) => x.id === elId);
      if (el) return { layer, el };
    }
    return null;
  };

  const shell = document.createElement('div');
  shell.className = 'editor-shell';

  const saveNow = (silent = false) => {
    try {
      const compiled = compileSvgModel(model);
      model.svg = compiled;
      updateItem(file.id, { content: deepClone({ ...model, svg: compiled, mime: 'image/svg+xml' }) });
      if (!silent) showToast('Desenho SVG salvo.', { type: 'success', duration: 1500 });
    } catch (err) {
      showToast(err?.message || 'Erro ao salvar SVG.', { type: 'error' });
    }
  };
  const debouncedSave = debounce(() => saveNow(true), 320);

  const exportSvgFile = () => {
    const svg = compileSvgModel(model);
    downloadText(svg, slugifyFilename(file.name, 'svg'), 'image/svg+xml;charset=utf-8');
    showToast('Arquivo .svg exportado!', { type: 'success' });
  };

  const exportPdf = async () => {
    try {
      showToast('Gerando PDF do desenho SVG...', { duration: 1500 });
      const svg = compileSvgModel(model);
      await exportSvgToPdf(file.name, svg, model.width, model.height);
      showToast('PDF exportado com sucesso!', { type: 'success' });
    } catch (err) {
      showToast(err?.message || 'Erro ao exportar PDF.', { type: 'error' });
    }
  };

  const importSvgIntoCanvas = async () => {
    const picked = await pickFile('.svg,image/svg+xml');
    if (!picked) return;
    try {
      const raw = await readFileAsText(picked);
      const clean = sanitizeSvg(raw);
      if (!clean) throw new Error('SVG inválido.');
      pushHistory();
      const parsed = normalizeSvgContent({ svg: clean });
      parsed.layers.forEach((l, i) => {
        model.layers.push({
          ...l,
          id: uid('layer'),
          name: `${picked.name.replace(/\.svg$/i, '')} (${i + 1})`,
        });
      });
      activeLayerId = model.layers[model.layers.length - 1].id;
      selectedElId = null;
      saveNow(true);
      renderAll();
      showToast('Camadas SVG importadas para o desenho.', { type: 'success' });
    } catch (err) {
      showToast(err?.message || 'Falha ao importar SVG.', { type: 'error' });
    }
  };

  const openCodeModal = () => {
    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '10px';
    wrap.innerHTML = `<div style="font-size:12px;color:var(--text-secondary);">Código SVG vetorial gerado a partir das camadas visíveis. Você também pode colar um código SVG personalizado e aplicá-lo em camadas.</div>`;
    const ta = document.createElement('textarea');
    ta.className = 'input mono';
    ta.style.minHeight = '240px';
    ta.style.fontSize = '11.5px';
    ta.value = compileSvgModel(model);
    wrap.appendChild(ta);

    openModal({
      title: 'Código Fonte SVG',
      iconName: 'code',
      size: 'modal-lg',
      bodyEl: wrap,
      footerButtons: [
        {
          label: 'Copiar código',
          onClick: () => {
            navigator.clipboard?.writeText(ta.value);
            showToast('Código SVG copiado.', { type: 'success' });
            return true;
          },
        },
        {
          label: 'Aplicar SVG editado',
          primary: true,
          onClick: () => {
            const clean = sanitizeSvg(ta.value);
            if (!clean) {
              showToast('Código SVG inválido.', { type: 'error' });
              return true;
            }
            pushHistory();
            model = normalizeSvgContent({ svg: clean });
            activeLayerId = model.layers[model.layers.length - 1]?.id || model.layers[0]?.id;
            selectedElId = null;
            saveNow(true);
            renderAll();
            showToast('SVG atualizado em camadas.', { type: 'success' });
          },
        },
      ],
    });
  };

  const header = buildFileHeader(file, {
    onBack: () => { saveNow(true); onBack(); },
    onTrash: () => onTrash(file),
    onToggleTheme,
    onShowShortcuts: () => openShortcutsModal('svg'),
    onSave: () => saveNow(false),
    extraActions: [
      { label: 'Importar SVG', icon: 'upload', onClick: importSvgIntoCanvas },
      { label: 'Código SVG', icon: 'code', onClick: openCodeModal },
      { label: 'Exportar .svg', icon: 'download', onClick: exportSvgFile },
      { label: 'PDF', icon: 'pdf', primary: true, onClick: exportPdf },
    ],
  });

  const toolbar = document.createElement('div');
  toolbar.className = 'editor-toolbar';

  const workspace = document.createElement('div');
  workspace.className = 'svg-workspace';

  const layersPane = document.createElement('aside');
  layersPane.className = 'svg-layers-pane';

  const stageWrap = document.createElement('div');
  stageWrap.className = 'svg-stage-wrap';

  const inspectorPane = document.createElement('aside');
  inspectorPane.className = 'svg-inspector-pane';

  workspace.append(layersPane, stageWrap, inspectorPane);
  shell.append(header, toolbar, workspace);

  const undo = () => {
    if (!undoStack.length) return;
    redoStack.push(deepClone(model));
    model = undoStack.pop();
    if (!model.layers.some((l) => l.id === activeLayerId)) {
      activeLayerId = model.layers[model.layers.length - 1]?.id;
    }
    if (!findElement(selectedElId)) selectedElId = null;
    saveNow(true);
    renderAll();
  };

  const redo = () => {
    if (!redoStack.length) return;
    undoStack.push(deepClone(model));
    model = redoStack.pop();
    if (!model.layers.some((l) => l.id === activeLayerId)) {
      activeLayerId = model.layers[model.layers.length - 1]?.id;
    }
    if (!findElement(selectedElId)) selectedElId = null;
    saveNow(true);
    renderAll();
  };

  const addLayer = () => {
    pushHistory();
    const layer = {
      id: uid('layer'),
      name: `Camada ${model.layers.length + 1}`,
      visible: true,
      locked: false,
      opacity: 1,
      elements: [],
    };
    model.layers.push(layer);
    activeLayerId = layer.id;
    selectedElId = null;
    saveNow(true);
    renderAll();
  };

  const duplicateSelectedElement = () => {
    const found = findElement();
    if (!found) return;
    pushHistory();
    const copy = deepClone(found.el);
    copy.id = uid('vec');
    copy.name = `${copy.name || SHAPE_LABELS[copy.type] || 'Objeto'} (cópia)`;
    copy.x = (copy.x || 0) + 18;
    copy.y = (copy.y || 0) + 18;
    found.layer.elements.push(copy);
    selectedElId = copy.id;
    activeLayerId = found.layer.id;
    saveNow(true);
    renderAll();
  };

  const deleteSelectedElement = () => {
    const found = findElement();
    if (!found) return;
    pushHistory();
    found.layer.elements = found.layer.elements.filter((x) => x.id !== found.el.id);
    selectedElId = null;
    saveNow(true);
    renderAll();
  };

  // Barra de ferramentas
  const renderToolbar = () => {
    toolbar.innerHTML = '';
    const sep = () => {
      const s = document.createElement('div');
      s.className = 'tb-sep';
      return s;
    };
    const mkToolBtn = (id, ico, title) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-icon btn-sm${activeTool === id ? ' is-active' : ''}`;
      b.title = title;
      b.innerHTML = icon(ico, 'icon-sm');
      b.addEventListener('click', () => {
        activeTool = id;
        renderToolbar();
        renderStage();
      });
      return b;
    };
    const mkBtn = (ico, title, active, onClick, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn-icon btn-sm${active ? ' is-active' : ''}`;
      b.title = title;
      b.disabled = disabled;
      b.innerHTML = icon(ico, 'icon-sm');
      b.addEventListener('click', onClick);
      return b;
    };

    const undoBtn = mkBtn('undo', 'Desfazer (Ctrl+Z)', false, undo, undoStack.length === 0);
    const redoBtn = mkBtn('redo', 'Refazer (Ctrl+Y)', false, redo, redoStack.length === 0);

    const tools = [
      ['select', 'pointer', 'Selecionar e Mover (V)'],
      ['rect', 'square', 'Retângulo (R)'],
      ['ellipse', 'circle', 'Círculo / Elipse (O)'],
      ['triangle', 'triangle', 'Triângulo'],
      ['star', 'starShape', 'Estrela'],
      ['hexagon', 'svgFile', 'Hexágono'],
      ['line', 'lineTool', 'Linha (L)'],
      ['path', 'pen', 'Traço livre / Caminho (P)'],
      ['text', 'type', 'Texto vetorial (T)'],
    ];

    const fillPicker = createColorPicker({
      value: defaultFill,
      label: 'Preench.',
      title: 'Cor de preenchimento padrão',
      allowTransparent: true,
      onChange: (c) => {
        defaultFill = c === 'transparent' ? 'none' : c;
        const found = findElement();
        if (found && found.el.type !== 'line') {
          pushHistory();
          found.el.fill = defaultFill;
          saveNow(true);
          renderAll();
        }
      },
    });

    const strokePicker = createColorPicker({
      value: defaultStroke,
      label: 'Traço',
      title: 'Cor de traço padrão',
      allowTransparent: true,
      onChange: (c) => {
        defaultStroke = c === 'transparent' ? 'none' : c;
        const found = findElement();
        if (found) {
          pushHistory();
          found.el.stroke = defaultStroke;
          if (defaultStroke !== 'none' && !found.el.strokeWidth) found.el.strokeWidth = 2;
          saveNow(true);
          renderAll();
        }
      },
    });

    const gridBtn = mkBtn('grid', 'Mostrar/ocultar grade de alinhamento', showGrid, () => {
      showGrid = !showGrid;
      renderToolbar();
      renderStage();
    });

    const zoomSel = createCustomSelect({
      value: String(zoom),
      width: '86px',
      title: 'Zoom da prancheta',
      options: [
        { value: '0.5', label: '50%' },
        { value: '0.75', label: '75%' },
        { value: '1', label: '100%' },
        { value: '1.25', label: '125%' },
        { value: '1.5', label: '150%' },
        { value: '2', label: '200%' },
      ],
      onChange: (v) => {
        zoom = parseFloat(v) || 1;
        renderStage();
      },
    });

    const newLayerBtn = document.createElement('button');
    newLayerBtn.type = 'button';
    newLayerBtn.className = 'btn btn-sm';
    newLayerBtn.innerHTML = `${icon('layers', 'icon-sm')}<span>+ Camada</span>`;
    newLayerBtn.addEventListener('click', addLayer);

    toolbar.append(
      undoBtn,
      redoBtn,
      sep(),
      ...tools.map(([id, ico, title]) => mkToolBtn(id, ico, title)),
      sep(),
      fillPicker,
      strokePicker,
      sep(),
      gridBtn,
      zoomSel,
      sep(),
      newLayerBtn
    );
  };

  // Painel Esquerdo: Camadas & Objetos
  const renderLayersPane = () => {
    layersPane.innerHTML = '';

    const hdr = document.createElement('div');
    hdr.className = 'panel-header';
    hdr.innerHTML = `<span>Camadas (${model.layers.length})</span>`;
    const hdrActs = document.createElement('div');
    hdrActs.style.display = 'flex';
    hdrActs.style.gap = '4px';
    const addB = document.createElement('button');
    addB.type = 'button';
    addB.className = 'btn-icon btn-sm';
    addB.title = 'Nova camada (Ctrl+Shift+N)';
    addB.innerHTML = icon('plus', 'icon-sm');
    addB.addEventListener('click', addLayer);
    hdr.appendChild(hdrActs);
    hdrActs.appendChild(addB);
    layersPane.appendChild(hdr);

    const body = document.createElement('div');
    body.className = 'svg-layers-scroll';

    // Exibe do topo (Z-order mais alto) para a base
    const reversed = [...model.layers].map((layer, idx) => ({ layer, idx })).reverse();

    reversed.forEach(({ layer, idx }) => {
      const isActive = layer.id === activeLayerId;
      const card = document.createElement('div');
      card.className = `svg-layer-card${isActive ? ' is-active' : ''}${layer.visible === false ? ' is-hidden-layer' : ''}`;

      const row = document.createElement('div');
      row.className = 'svg-layer-row';
      row.addEventListener('click', () => {
        activeLayerId = layer.id;
        renderLayersPane();
        renderInspector();
      });

      const visBtn = document.createElement('button');
      visBtn.type = 'button';
      visBtn.className = 'btn-icon btn-sm';
      visBtn.title = layer.visible === false ? 'Mostrar camada' : 'Ocultar camada';
      visBtn.innerHTML = icon(layer.visible === false ? 'eyeOff' : 'eye', 'icon-sm');
      visBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushHistory();
        layer.visible = layer.visible === false;
        saveNow(true);
        renderAll();
      });

      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = `btn-icon btn-sm${layer.locked ? ' is-active' : ''}`;
      lockBtn.title = layer.locked ? 'Desbloquear camada' : 'Bloquear camada';
      lockBtn.innerHTML = icon(layer.locked ? 'lock' : 'unlock', 'icon-sm');
      lockBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushHistory();
        layer.locked = !layer.locked;
        if (layer.locked && (layer.elements || []).some((el) => el.id === selectedElId)) {
          selectedElId = null;
        }
        saveNow(true);
        renderAll();
      });

      const title = document.createElement('span');
      title.className = 'svg-layer-name truncate';
      title.textContent = layer.name || `Camada ${idx + 1}`;
      title.title = 'Duplo clique para renomear camada';
      title.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        openPromptModal({
          title: 'Renomear Camada',
          label: 'Nome da camada',
          initialValue: layer.name || `Camada ${idx + 1}`,
          onSubmit: (v) => {
            pushHistory();
            layer.name = v;
            saveNow(true);
            renderLayersPane();
            renderInspector();
          },
        });
      });

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn-icon btn-sm';
      upBtn.title = 'Subir camada (frente)';
      upBtn.disabled = idx === model.layers.length - 1;
      upBtn.innerHTML = icon('chevronUp', 'icon-sm');
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (idx >= model.layers.length - 1) return;
        pushHistory();
        [model.layers[idx], model.layers[idx + 1]] = [model.layers[idx + 1], model.layers[idx]];
        saveNow(true);
        renderAll();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn-icon btn-sm';
      downBtn.title = 'Descer camada (trás)';
      downBtn.disabled = idx === 0;
      downBtn.innerHTML = icon('chevronDown', 'icon-sm');
      downBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (idx <= 0) return;
        pushHistory();
        [model.layers[idx], model.layers[idx - 1]] = [model.layers[idx - 1], model.layers[idx]];
        saveNow(true);
        renderAll();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-icon btn-sm is-danger';
      delBtn.title = 'Excluir camada';
      delBtn.disabled = model.layers.length <= 1;
      delBtn.innerHTML = icon('trash', 'icon-sm');
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (model.layers.length <= 1) return;
        pushHistory();
        if ((layer.elements || []).some((el) => el.id === selectedElId)) selectedElId = null;
        model.layers.splice(idx, 1);
        if (!model.layers.some((l) => l.id === activeLayerId)) {
          activeLayerId = model.layers[model.layers.length - 1].id;
        }
        saveNow(true);
        renderAll();
      });

      row.append(visBtn, lockBtn, title, upBtn, downBtn, delBtn);
      card.appendChild(row);

      // Lista de objetos dentro da camada (topo para base)
      const els = [...(layer.elements || [])].map((el, eIdx) => ({ el, eIdx })).reverse();
      if (els.length) {
        const sub = document.createElement('div');
        sub.className = 'svg-layer-items';
        els.forEach(({ el, eIdx }) => {
          const item = document.createElement('div');
          item.className = `svg-layer-el${el.id === selectedElId ? ' is-selected' : ''}`;
          const icoName =
            el.type === 'rect' ? 'square' :
            el.type === 'ellipse' ? 'circle' :
            el.type === 'line' ? 'lineTool' :
            el.type === 'path' ? 'pen' :
            el.type === 'text' ? 'type' :
            el.shapeKind === 'star' ? 'starShape' : 'triangle';

          const lbl = document.createElement('span');
          lbl.className = 'truncate';
          lbl.style.flex = '1';
          lbl.textContent = el.name || SHAPE_LABELS[el.type] || el.type;

          const eUp = document.createElement('button');
          eUp.type = 'button';
          eUp.className = 'btn-icon btn-sm';
          eUp.title = 'Trazer para frente na camada';
          eUp.disabled = eIdx === layer.elements.length - 1;
          eUp.innerHTML = icon('chevronUp', 'icon-sm');
          eUp.addEventListener('click', (e) => {
            e.stopPropagation();
            if (eIdx >= layer.elements.length - 1) return;
            pushHistory();
            [layer.elements[eIdx], layer.elements[eIdx + 1]] = [layer.elements[eIdx + 1], layer.elements[eIdx]];
            saveNow(true);
            renderAll();
          });

          const eDown = document.createElement('button');
          eDown.type = 'button';
          eDown.className = 'btn-icon btn-sm';
          eDown.title = 'Enviar para trás na camada';
          eDown.disabled = eIdx === 0;
          eDown.innerHTML = icon('chevronDown', 'icon-sm');
          eDown.addEventListener('click', (e) => {
            e.stopPropagation();
            if (eIdx <= 0) return;
            pushHistory();
            [layer.elements[eIdx], layer.elements[eIdx - 1]] = [layer.elements[eIdx - 1], layer.elements[eIdx]];
            saveNow(true);
            renderAll();
          });

          item.innerHTML = icon(icoName, 'icon-sm');
          item.append(lbl, eUp, eDown);
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            activeLayerId = layer.id;
            if (layer.locked) {
              showToast(`Camada "${layer.name}" está bloqueada.`, { type: 'warning', duration: 1800 });
              selectedElId = null;
            } else {
              selectedElId = el.id;
            }
            renderAll();
          });
          sub.appendChild(item);
        });
        card.appendChild(sub);
      } else {
        const emp = document.createElement('div');
        emp.className = 'svg-layer-empty';
        emp.textContent = 'Camada vazia';
        card.appendChild(emp);
      }

      body.appendChild(card);
    });

    layersPane.appendChild(body);
  };

  // Prancheta Central (SVG Interativo + Seleção + Desenho)
  const renderStage = () => {
    stageWrap.innerHTML = '';

    const board = document.createElement('div');
    board.className = `svg-artboard${model.background === 'transparent' ? ' is-checker' : ''}`;
    board.style.width = `${Math.round(model.width * zoom)}px`;
    board.style.height = `${Math.round(model.height * zoom)}px`;
    if (model.background && model.background !== 'transparent') {
      board.style.background = model.background;
    }

    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('viewBox', `0 0 ${model.width} ${model.height}`);
    svgEl.setAttribute('width', '100%');
    svgEl.setAttribute('height', '100%');
    svgEl.style.display = 'block';
    svgEl.style.cursor = activeTool === 'select' ? 'default' : 'crosshair';

    if (showGrid) {
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.innerHTML = `<pattern id="svg-editor-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(147,146,147,0.18)" stroke-width="1"/></pattern>`;
      svgEl.appendChild(defs);
    }

    const layersMarkup = model.layers
      .filter((l) => l.visible !== false)
      .map((layer) => {
        const inner = (layer.elements || []).map((el) => renderElementSvgMarkup(el)).join('');
        return `<g data-layer-id="${escapeHtml(layer.id)}" opacity="${layer.opacity ?? 1}" style="${layer.locked ? 'pointer-events:none;' : ''}">${inner}</g>`;
      })
      .join('');

    const gridRect = showGrid ? `<rect width="${model.width}" height="${model.height}" fill="url(#svg-editor-grid)" style="pointer-events:none;"/>` : '';
    const temp = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    temp.innerHTML = layersMarkup + gridRect;
    while (temp.firstChild) svgEl.appendChild(temp.firstChild);

    board.appendChild(svgEl);

    // Caixa de seleção com alças de redimensionamento
    const found = findElement();
    if (found && found.layer.visible !== false && !found.layer.locked) {
      const el = found.el;
      const box = document.createElement('div');
      box.className = 'svg-selection-box';
      box.style.left = `${(el.x || 0) * zoom}px`;
      box.style.top = `${(el.y || 0) * zoom}px`;
      box.style.width = `${Math.max(4, (el.w || 20) * zoom)}px`;
      box.style.height = `${Math.max(4, (el.h || 20) * zoom)}px`;
      if (el.rotation) box.style.transform = `rotate(${el.rotation}deg)`;

      // Drag para mover pelo box de seleção
      box.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('resize-handle')) return;
        if (e.button !== 0 || activeTool !== 'select') return;
        e.stopPropagation();
        startMoveDrag(e, el);
      });

      ['nw', 'ne', 'sw', 'se'].forEach((dir) => {
        const h = document.createElement('div');
        h.className = `resize-handle ${dir}`;
        h.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          startResizeDrag(e, el, dir);
        });
        box.appendChild(h);
      });
      board.appendChild(box);
    }

    // Conversão de mouse para coordenadas do viewBox SVG
    const clientToSvg = (clientX, clientY) => {
      const r = svgEl.getBoundingClientRect();
      return {
        x: Math.round(((clientX - r.left) / zoom) * 10) / 10,
        y: Math.round(((clientY - r.top) / zoom) * 10) / 10,
      };
    };

    const startMoveDrag = (downEv, el) => {
      downEv.preventDefault();
      pushHistory();
      const startX = downEv.clientX;
      const startY = downEv.clientY;
      const origX = el.x || 0;
      const origY = el.y || 0;

      const onMove = (ev) => {
        el.x = Math.round((origX + (ev.clientX - startX) / zoom) * 10) / 10;
        el.y = Math.round((origY + (ev.clientY - startY) / zoom) * 10) / 10;
        const g = svgEl.querySelector(`g[data-el-id="${el.id}"]`);
        if (g) {
          const rot = Number(el.rotation || 0);
          g.setAttribute('transform', `translate(${el.x}, ${el.y})${rot ? ` rotate(${rot}, ${(el.w || 40) / 2}, ${(el.h || 40) / 2})` : ''}`);
        }
        const selBox = board.querySelector('.svg-selection-box');
        if (selBox) {
          selBox.style.left = `${el.x * zoom}px`;
          selBox.style.top = `${el.y * zoom}px`;
        }
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        debouncedSave();
        renderInspector();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    };

    const startResizeDrag = (downEv, el, dir) => {
      downEv.preventDefault();
      pushHistory();
      const startX = downEv.clientX;
      const startY = downEv.clientY;
      const ox = el.x || 0;
      const oy = el.y || 0;
      const ow = el.w || 40;
      const oh = el.h || 40;

      const onMove = (ev) => {
        const dx = (ev.clientX - startX) / zoom;
        const dy = (ev.clientY - startY) / zoom;
        if (dir.includes('e')) el.w = Math.max(8, Math.round((ow + dx) * 10) / 10);
        if (dir.includes('s')) el.h = Math.max(8, Math.round((oh + dy) * 10) / 10);
        if (dir.includes('w')) {
          const nw = Math.max(8, Math.round((ow - dx) * 10) / 10);
          el.x = Math.round((ox + (ow - nw)) * 10) / 10;
          el.w = nw;
        }
        if (dir.includes('n')) {
          const nh = Math.max(8, Math.round((oh - dy) * 10) / 10);
          el.y = Math.round((oy + (oh - nh)) * 10) / 10;
          el.h = nh;
        }
        renderStage();
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        debouncedSave();
        renderInspector();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    };

    // Interação direta no SVG (seleção ou desenho)
    svgEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (activeTool === 'select') {
        const hitG = e.target.closest('g[data-el-id]');
        if (hitG) {
          const id = hitG.getAttribute('data-el-id');
          const res = findElement(id);
          if (res && !res.layer.locked) {
            selectedElId = id;
            activeLayerId = res.layer.id;
            renderLayersPane();
            renderInspector();
            renderStage();
            // Inicia arrasto imediato após re-render
            const freshFound = findElement(id);
            if (freshFound) startMoveDrag(e, freshFound.el);
            return;
          }
        }
        if (selectedElId !== null) {
          selectedElId = null;
          renderLayersPane();
          renderInspector();
          renderStage();
        }
        return;
      }

      // Desenhando na camada ativa
      const layer = getActiveLayer();
      if (!layer || layer.locked || layer.visible === false) {
        showToast('Selecione uma camada visível e desbloqueada para desenhar.', { type: 'warning' });
        return;
      }

      e.preventDefault();
      const startPt = clientToSvg(e.clientX, e.clientY);

      if (activeTool === 'path') {
        const pts = [{ x: startPt.x, y: startPt.y }];
        const preview = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        preview.setAttribute('fill', 'none');
        preview.setAttribute('stroke', defaultStroke === 'none' ? '#ff6188' : defaultStroke);
        preview.setAttribute('stroke-width', String(Math.max(2, defaultStrokeWidth || 3)));
        preview.setAttribute('stroke-linecap', 'round');
        preview.setAttribute('stroke-linejoin', 'round');
        preview.setAttribute('d', pointsToSmoothPath(pts));
        svgEl.appendChild(preview);

        const onMove = (ev) => {
          const pt = clientToSvg(ev.clientX, ev.clientY);
          const last = pts[pts.length - 1];
          if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
            pts.push(pt);
            preview.setAttribute('d', pointsToSmoothPath(pts));
          }
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          preview.remove();
          if (pts.length < 2) return;
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          pts.forEach((p) => {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          });
          const w = Math.max(8, Math.round((maxX - minX) * 10) / 10);
          const h = Math.max(8, Math.round((maxY - minY) * 10) / 10);
          const localPts = pts.map((p) => ({
            x: Math.round((p.x - minX) * 10) / 10,
            y: Math.round((p.y - minY) * 10) / 10,
          }));
          pushHistory();
          const newEl = {
            id: uid('vec'),
            name: 'Traço livre',
            type: 'path',
            d: pointsToSmoothPath(localPts),
            baseW: w,
            baseH: h,
            x: minX,
            y: minY,
            w,
            h,
            fill: 'none',
            stroke: defaultStroke === 'none' ? '#ff6188' : defaultStroke,
            strokeWidth: Math.max(2, defaultStrokeWidth || 3),
            opacity: 1,
            rotation: 0,
          };
          layer.elements.push(newEl);
          selectedElId = newEl.id;
          saveNow(true);
          renderAll();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return;
      }

      // Formas com arrasto de retângulo delimitador
      const preview = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      preview.setAttribute('x', String(startPt.x));
      preview.setAttribute('y', String(startPt.y));
      preview.setAttribute('width', '2');
      preview.setAttribute('height', '2');
      preview.setAttribute('fill', 'rgba(120, 220, 232, 0.14)');
      preview.setAttribute('stroke', '#78dce8');
      preview.setAttribute('stroke-dasharray', '4 3');
      preview.setAttribute('stroke-width', '1.5');
      svgEl.appendChild(preview);

      let curPt = { ...startPt };
      const onMove = (ev) => {
        curPt = clientToSvg(ev.clientX, ev.clientY);
        const rx = Math.min(startPt.x, curPt.x);
        const ry = Math.min(startPt.y, curPt.y);
        const rw = Math.max(2, Math.abs(curPt.x - startPt.x));
        const rh = Math.max(2, Math.abs(curPt.y - startPt.y));
        preview.setAttribute('x', String(rx));
        preview.setAttribute('y', String(ry));
        preview.setAttribute('width', String(rw));
        preview.setAttribute('height', String(rh));
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        preview.remove();

        const dragged = Math.hypot(curPt.x - startPt.x, curPt.y - startPt.y) > 8;
        const x = dragged ? Math.min(startPt.x, curPt.x) : startPt.x;
        const y = dragged ? Math.min(startPt.y, curPt.y) : startPt.y;
        const w = dragged ? Math.max(12, Math.round(Math.abs(curPt.x - startPt.x))) : activeTool === 'text' ? 180 : 100;
        const h = dragged ? Math.max(12, Math.round(Math.abs(curPt.y - startPt.y))) : activeTool === 'text' ? 38 : 90;

        pushHistory();
        let newEl = null;
        if (activeTool === 'rect') {
          newEl = { id: uid('vec'), name: 'Retângulo', type: 'rect', x, y, w, h, rx: 6, fill: defaultFill, stroke: defaultStroke, strokeWidth: defaultStrokeWidth, opacity: 1, rotation: 0 };
        } else if (activeTool === 'ellipse') {
          newEl = { id: uid('vec'), name: 'Elipse', type: 'ellipse', x, y, w, h, fill: defaultFill, stroke: defaultStroke, strokeWidth: defaultStrokeWidth, opacity: 1, rotation: 0 };
        } else if (activeTool === 'triangle' || activeTool === 'star' || activeTool === 'hexagon') {
          const names = { triangle: 'Triângulo', star: 'Estrela', hexagon: 'Hexágono' };
          newEl = { id: uid('vec'), name: names[activeTool], type: 'polygon', shapeKind: activeTool, points: buildPolygonPoints(activeTool), baseW: 100, baseH: 100, x, y, w, h, fill: defaultFill, stroke: defaultStroke, strokeWidth: defaultStrokeWidth, opacity: 1, rotation: 0 };
        } else if (activeTool === 'line') {
          const flipY = dragged ? (curPt.x - startPt.x) * (curPt.y - startPt.y) < 0 : false;
          newEl = { id: uid('vec'), name: 'Linha', type: 'line', x, y, w, h: dragged ? Math.max(2, Math.abs(curPt.y - startPt.y)) : 2, flipY, fill: 'none', stroke: defaultStroke === 'none' ? '#78dce8' : defaultStroke, strokeWidth: Math.max(2, defaultStrokeWidth || 3), opacity: 1, rotation: 0 };
        } else if (activeTool === 'text') {
          newEl = { id: uid('vec'), name: 'Texto', type: 'text', x, y, w, h, text: 'Novo texto', fontSize: 22, fontWeight: '600', fontFamily: 'sys-sans', align: 'left', fill: defaultFill === 'none' ? '#fcfcfa' : defaultFill, stroke: 'none', strokeWidth: 0, opacity: 1, rotation: 0 };
        }

        if (newEl) {
          layer.elements.push(newEl);
          selectedElId = newEl.id;
          activeTool = 'select';
          saveNow(true);
          renderAll();
        }
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    stageWrap.appendChild(board);
  };

  // Inspetor Direito
  const renderInspector = () => {
    inspectorPane.innerHTML = '';
    const found = findElement();

    const field = (label, el) => {
      const f = document.createElement('div');
      f.className = 'field';
      f.innerHTML = `<label class="field-label">${escapeHtml(label)}</label>`;
      f.appendChild(el);
      return f;
    };

    const numIn = (val, onCh, min = -9999, max = 9999, step = 1) => {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'input input-sm tabular';
      inp.value = String(Math.round((Number(val) || 0) * 10) / 10);
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.addEventListener('change', () => {
        pushHistory();
        onCh(parseFloat(inp.value) || 0);
        saveNow(true);
        renderStage();
      });
      return inp;
    };

    if (!found) {
      const layer = getActiveLayer();
      const hdr = document.createElement('div');
      hdr.className = 'panel-header';
      hdr.innerHTML = '<span>Camada & Prancheta</span>';
      inspectorPane.appendChild(hdr);

      const body = document.createElement('div');
      body.className = 'panel-body';

      if (layer) {
        const lName = document.createElement('input');
        lName.className = 'input input-sm';
        lName.value = layer.name || '';
        lName.addEventListener('change', () => {
          pushHistory();
          layer.name = lName.value.trim() || 'Camada';
          saveNow(true);
          renderLayersPane();
        });

        const opSel = createCustomSelect({
          value: String(Math.round((layer.opacity ?? 1) * 100)),
          width: '100%',
          options: [100, 90, 80, 70, 50, 30, 15].map((p) => ({ value: String(p), label: `${p}%` })),
          onChange: (v) => {
            pushHistory();
            layer.opacity = Number(v) / 100;
            saveNow(true);
            renderStage();
          },
        });

        body.append(
          field('Nome da camada ativa', lName),
          field('Opacidade da camada', opSel)
        );
      }

      const sep = document.createElement('div');
      sep.style.borderTop = '1px solid var(--border)';
      sep.style.margin = '4px 0';
      body.appendChild(sep);

      const dimRow = document.createElement('div');
      dimRow.style.display = 'grid';
      dimRow.style.gridTemplateColumns = '1fr 1fr';
      dimRow.style.gap = '6px';
      dimRow.append(
        field('Largura (px)', numIn(model.width, (v) => { model.width = clamp(v, 64, 2400); }, 64, 2400)),
        field('Altura (px)', numIn(model.height, (v) => { model.height = clamp(v, 64, 2400); }, 64, 2400))
      );

      const bgPick = createColorPicker({
        value: model.background || 'transparent',
        label: model.background === 'transparent' ? 'Transparente' : model.background,
        allowTransparent: true,
        onChange: (c) => {
          pushHistory();
          model.background = c;
          saveNow(true);
          renderAll();
        },
      });

      const codeBtn = document.createElement('button');
      codeBtn.type = 'button';
      codeBtn.className = 'btn btn-sm';
      codeBtn.innerHTML = `${icon('code', 'icon-sm')}<span>Editar código SVG</span>`;
      codeBtn.addEventListener('click', openCodeModal);

      body.append(dimRow, field('Fundo da prancheta', bgPick), codeBtn);
      inspectorPane.appendChild(body);
      return;
    }

    const { layer, el } = found;
    const hdr = document.createElement('div');
    hdr.className = 'panel-header';
    hdr.innerHTML = `<span>Objeto · ${SHAPE_LABELS[el.type] || el.type}</span>`;
    inspectorPane.appendChild(hdr);

    const body = document.createElement('div');
    body.className = 'panel-body';

    const nameIn = document.createElement('input');
    nameIn.className = 'input input-sm';
    nameIn.value = el.name || SHAPE_LABELS[el.type] || '';
    nameIn.addEventListener('change', () => {
      pushHistory();
      el.name = nameIn.value.trim() || SHAPE_LABELS[el.type];
      saveNow(true);
      renderLayersPane();
    });

    const layerSel = createCustomSelect({
      value: layer.id,
      width: '100%',
      options: model.layers.map((l) => ({ value: l.id, label: l.name })),
      onChange: (targetId) => {
        if (targetId === layer.id) return;
        const dst = model.layers.find((l) => l.id === targetId);
        if (!dst) return;
        pushHistory();
        layer.elements = layer.elements.filter((x) => x.id !== el.id);
        dst.elements.push(el);
        activeLayerId = dst.id;
        saveNow(true);
        renderAll();
      },
    });

    const g1 = document.createElement('div');
    g1.style.display = 'grid';
    g1.style.gridTemplateColumns = '1fr 1fr';
    g1.style.gap = '6px';
    g1.append(
      field('X', numIn(el.x, (v) => { el.x = v; })),
      field('Y', numIn(el.y, (v) => { el.y = v; })),
      field('Largura', numIn(el.w, (v) => { el.w = Math.max(4, v); }, 4)),
      field('Altura', numIn(el.h, (v) => { el.h = Math.max(4, v); }, 4))
    );

    const g2 = document.createElement('div');
    g2.style.display = 'grid';
    g2.style.gridTemplateColumns = '1fr 1fr';
    g2.style.gap = '6px';
    g2.append(
      field('Rotação (°)', numIn(el.rotation || 0, (v) => { el.rotation = v; }, -360, 360)),
      field('Espessura traço', numIn(el.strokeWidth ?? 0, (v) => { el.strokeWidth = Math.max(0, v); }, 0, 40))
    );

    const opSel = createCustomSelect({
      value: String(Math.round((el.opacity ?? 1) * 100)),
      width: '100%',
      options: [100, 90, 80, 70, 50, 30, 15].map((p) => ({ value: String(p), label: `${p}%` })),
      onChange: (v) => {
        pushHistory();
        el.opacity = Number(v) / 100;
        saveNow(true);
        renderStage();
      },
    });

    body.append(field('Nome', nameIn), field('Camada', layerSel), g1, g2, field('Opacidade', opSel));

    if (el.type === 'rect') {
      body.appendChild(field('Raio da borda (rx)', numIn(el.rx || 0, (v) => { el.rx = Math.max(0, v); }, 0, 200)));
    }

    if (el.type !== 'line') {
      body.appendChild(
        field(
          'Preenchimento',
          createColorPicker({
            value: el.fill === 'none' ? 'transparent' : (el.fill || 'transparent'),
            label: el.fill === 'none' ? 'Sem preenchimento' : el.fill,
            allowTransparent: true,
            onChange: (c) => {
              pushHistory();
              el.fill = c === 'transparent' ? 'none' : c;
              saveNow(true);
              renderStage();
            },
          })
        )
      );
    }

    body.appendChild(
      field(
        'Traço (borda)',
        createColorPicker({
          value: el.stroke === 'none' ? 'transparent' : (el.stroke || 'transparent'),
          label: el.stroke === 'none' ? 'Sem traço' : el.stroke,
          allowTransparent: true,
          onChange: (c) => {
            pushHistory();
            el.stroke = c === 'transparent' ? 'none' : c;
            if (el.stroke !== 'none' && !el.strokeWidth) el.strokeWidth = 2;
            saveNow(true);
            renderStage();
            renderInspector();
          },
        })
      )
    );

    if (el.type === 'text') {
      const ta = document.createElement('textarea');
      ta.className = 'input';
      ta.style.minHeight = '64px';
      ta.value = el.text || '';
      ta.addEventListener('input', () => {
        el.text = ta.value;
        debouncedSave();
        renderStage();
      });

      const fontOpts = getAllFontOptions().map((f) => ({ value: f.id, label: f.name, previewFont: f.family }));
      const fontSel = createCustomSelect({
        value: el.fontFamily || 'sys-sans',
        width: '100%',
        options: fontOpts,
        onChange: (v) => {
          pushHistory();
          el.fontFamily = v;
          saveNow(true);
          renderStage();
        },
      });
      const fontBtn = document.createElement('button');
      fontBtn.type = 'button';
      fontBtn.className = 'btn btn-sm';
      fontBtn.innerHTML = `${icon('font', 'icon-sm')}<span>Fontes TTF/OTF/WOFF2</span>`;
      fontBtn.addEventListener('click', () => openFontsModal({ onChange: renderInspector }));

      body.append(
        field('Conteúdo do texto', ta),
        field('Tamanho da fonte', numIn(el.fontSize || 22, (v) => { el.fontSize = clamp(v, 8, 180); }, 8, 180)),
        field('Fonte', fontSel),
        fontBtn
      );
    }

    if (el.type === 'path') {
      const dIn = document.createElement('textarea');
      dIn.className = 'input mono';
      dIn.style.minHeight = '54px';
      dIn.style.fontSize = '11px';
      dIn.value = el.d || '';
      dIn.addEventListener('change', () => {
        pushHistory();
        el.d = dIn.value.trim();
        saveNow(true);
        renderStage();
      });
      body.appendChild(field('Dados do caminho (d)', dIn));
    }

    const actRow = document.createElement('div');
    actRow.style.display = 'flex';
    actRow.style.gap = '6px';
    actRow.style.marginTop = '4px';
    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'btn btn-sm';
    dupBtn.style.flex = '1';
    dupBtn.innerHTML = `${icon('copy', 'icon-sm')}<span>Duplicar</span>`;
    dupBtn.addEventListener('click', duplicateSelectedElement);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.style.flex = '1';
    delBtn.innerHTML = `${icon('trash', 'icon-sm')}<span>Excluir</span>`;
    delBtn.addEventListener('click', deleteSelectedElement);

    actRow.append(dupBtn, delBtn);
    body.appendChild(actRow);

    inspectorPane.appendChild(body);
  };

  const renderAll = () => {
    renderToolbar();
    renderLayersPane();
    renderStage();
    renderInspector();
  };

  const handleKeyDown = (e) => {
    if (e.target.closest('input, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();

    if (mod && k === 's') { e.preventDefault(); saveNow(false); return; }
    if (mod && k === 'z') { e.preventDefault(); undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicateSelectedElement(); return; }
    if (mod && e.shiftKey && k === 'n') { e.preventDefault(); addLayer(); return; }
    if (mod && k === 'e') { e.preventDefault(); exportSvgFile(); return; }
    if (mod && k === 'p') { e.preventDefault(); exportPdf(); return; }
    if (mod && k === 'h') { e.preventDefault(); saveNow(true); onBack(); return; }

    if (!mod && !e.altKey) {
      if (k === 'v') { activeTool = 'select'; renderToolbar(); renderStage(); return; }
      if (k === 'r') { activeTool = 'rect'; renderToolbar(); renderStage(); return; }
      if (k === 'o') { activeTool = 'ellipse'; renderToolbar(); renderStage(); return; }
      if (k === 'l') { activeTool = 'line'; renderToolbar(); renderStage(); return; }
      if (k === 'p') { activeTool = 'path'; renderToolbar(); renderStage(); return; }
      if (k === 't') { activeTool = 'text'; renderToolbar(); renderStage(); return; }
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (findElement()) {
        e.preventDefault();
        deleteSelectedElement();
      }
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      const found = findElement();
      if (!found || found.layer.locked) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowUp') found.el.y -= step;
      if (e.key === 'ArrowDown') found.el.y += step;
      if (e.key === 'ArrowLeft') found.el.x -= step;
      if (e.key === 'ArrowRight') found.el.x += step;
      debouncedSave();
      renderStage();
      renderInspector();
    }
  };

  renderAll();

  return {
    el: shell,
    handleKeyDown,
    destroy() {
      saveNow(true);
    },
  };
}
