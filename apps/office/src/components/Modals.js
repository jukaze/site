// Todos os modais customizados da suíte (zero alert/confirm/prompt nativos)

import { icon, toolDisplayName, fileTypeLabel } from '../core/icons.js';
import { escapeHtml, sanitizeSvg, formatBytes, pickFile, readFileAsText, downloadText } from '../core/utils.js';
import { SHORTCUTS } from '../core/shortcuts.js';
import { MATH_CATEGORIES, MATH_TEMPLATES } from '../core/mathSymbols.js';
import { getCustomFonts, importFontFile, removeCustomFont } from '../core/fonts.js';
import {
  getActiveItems,
  analyzeBackupDependencies,
  buildBackupPayload,
  importBackupPayload,
} from '../core/store.js';
import {
  evaluateWorkbook,
  parseRangeRef,
  rangeToString,
  cellKey,
  indexToCol,
} from '../core/formulas.js';
import { createCustomCheckbox, createCustomSelect } from './UIControls.js';
import { showToast } from './Toast.js';

let activeModalClose = null;

export function closeModal() {
  if (activeModalClose) {
    activeModalClose();
    activeModalClose = null;
  }
}

export function openModal({ title, iconName = null, size = '', bodyEl, footerButtons = [], onClose = null }) {
  closeModal();
  const root = document.getElementById('overlay-root') || document.body;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const dialog = document.createElement('div');
  dialog.className = `modal-dialog ${size}`;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');

  const header = document.createElement('div');
  header.className = 'modal-header';
  header.innerHTML = `<h2 class="modal-title">${iconName ? icon(iconName, 'icon-sm') : ''}<span>${escapeHtml(title)}</span></h2>`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-icon btn-sm';
  closeBtn.title = 'Fechar (Esc)';
  closeBtn.innerHTML = icon('close', 'icon-sm');
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'modal-body';
  if (typeof bodyEl === 'string') body.innerHTML = bodyEl;
  else if (bodyEl) body.appendChild(bodyEl);

  const footer = document.createElement('div');
  footer.className = 'modal-footer';

  const cleanup = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    onClose?.();
    if (activeModalClose === cleanup) activeModalClose = null;
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cleanup();
    }
  };
  closeBtn.addEventListener('click', cleanup);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) cleanup();
  });
  document.addEventListener('keydown', onKey);

  footerButtons.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${b.primary ? 'btn-primary' : ''} ${b.danger ? 'btn-danger' : ''}`;
    btn.textContent = b.label;
    btn.addEventListener('click', () => {
      const keep = b.onClick?.(cleanup);
      if (keep !== true) cleanup();
    });
    footer.appendChild(btn);
  });

  dialog.append(header, body);
  if (footerButtons.length) dialog.appendChild(footer);
  backdrop.appendChild(dialog);
  root.appendChild(backdrop);

  activeModalClose = cleanup;
  return { backdrop, dialog, body, close: cleanup };
}

export function openConfirmModal({ title, message, confirmLabel = 'Confirmar', danger = false, onConfirm }) {
  openModal({
    title,
    iconName: danger ? 'trash' : 'help',
    bodyEl: `<p style="margin:0;color:var(--text-secondary);font-size:13px;">${escapeHtml(message)}</p>`,
    footerButtons: [
      { label: 'Cancelar' },
      { label: confirmLabel, primary: !danger, danger, onClick: () => onConfirm?.() },
    ],
  });
}

export function openPromptModal({ title, label, initialValue = '', placeholder = '', confirmLabel = 'Salvar', onSubmit }) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  wrap.innerHTML = `<label class="field-label">${escapeHtml(label)}</label>`;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'input';
  input.value = initialValue;
  input.placeholder = placeholder;
  wrap.appendChild(input);

  const modal = openModal({
    title,
    bodyEl: wrap,
    footerButtons: [
      { label: 'Cancelar' },
      {
        label: confirmLabel,
        primary: true,
        onClick: () => {
          const val = input.value.trim();
          if (!val) {
            input.focus();
            return true;
          }
          onSubmit?.(val);
        },
      },
    ],
  });

  setTimeout(() => {
    input.focus();
    input.select();
  }, 20);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const val = input.value.trim();
      if (val) {
        onSubmit?.(val);
        modal.close();
      }
    }
  });
}

export function openShortcutsModal(scope = 'explorer') {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '16px';

  const makeTable = (heading, list) => {
    const sec = document.createElement('div');
    sec.innerHTML = `<div class="field-label" style="margin-bottom:6px;">${escapeHtml(heading)}</div>`;
    const tbl = document.createElement('table');
    tbl.className = 'shortcut-table';
    list.forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td style="width:185px;"><span class="kbd">${escapeHtml(row.keys)}</span></td><td>${escapeHtml(row.desc)}</td>`;
      tbl.appendChild(tr);
    });
    sec.appendChild(tbl);
    return sec;
  };

  wrap.appendChild(makeTable(`Atalhos — ${toolDisplayName(scope)}`, SHORTCUTS[scope] || SHORTCUTS.explorer));
  wrap.appendChild(makeTable('Atalhos Globais', SHORTCUTS.global));

  openModal({
    title: 'Teclas de atalho (Ctrl+?)',
    iconName: 'keyboard',
    size: '',
    bodyEl: wrap,
    footerButtons: [{ label: 'Fechar', primary: true }],
  });
}

// ==========================================================================
// Modal de Backup JSON Seletivo com Detecção Automática de Dependências
// ==========================================================================
const BACKUP_CATS = [
  { id: 'doc', label: 'Documentos', sub: 'Textos, equações LaTeX e formatação' },
  { id: 'sheet', label: 'Planilhas', sub: 'Abas, fórmulas, filtros, tabelas dinâmicas e gráficos' },
  { id: 'slide', label: 'Slides', sub: 'Apresentações, transições e animações com keyframes' },
  { id: 'assets', label: 'Imagens e SVGs', sub: 'Imagens em base64 e desenhos SVG com camadas' },
  { id: 'fonts', label: 'Fontes customizadas', sub: 'Arquivos TTF, OTF e WOFF2 importados' },
];

export function openBackupModal({ onImported } = {}) {
  let selected = new Set(['doc', 'sheet', 'slide', 'assets', 'fonts']);
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  const listBox = document.createElement('div');
  listBox.style.display = 'flex';
  listBox.style.flexDirection = 'column';
  listBox.style.gap = '8px';

  const noticeBox = document.createElement('div');
  const exportBtnWrap = document.createElement('div');

  const renderState = () => {
    const { required, reasons } = analyzeBackupDependencies(Array.from(selected));
    const reqSet = new Set(required);
    listBox.innerHTML = '';

    BACKUP_CATS.forEach((cat) => {
      const isLocked = reqSet.has(cat.id);
      const isChecked = selected.has(cat.id) || isLocked;
      const reasonTxt = isLocked
        ? `Obrigatório por dependência: ${reasons
            .filter((r) => r.depCat === cat.id)
            .slice(0, 2)
            .map((r) => `"${r.fromName}" → "${r.depName}"`)
            .join(', ')}`
        : cat.sub;

      const cb = createCustomCheckbox({
        checked: isChecked,
        locked: isLocked,
        label: cat.label,
        sub: reasonTxt,
        onChange: (nextVal) => {
          if (nextVal) selected.add(cat.id);
          else selected.delete(cat.id);
          renderState();
        },
      });
      listBox.appendChild(cb);
    });

    if (required.length) {
      const names = required.map((id) => BACKUP_CATS.find((c) => c.id === id)?.label || id).join(', ');
      noticeBox.className = 'info-box is-warn';
      noticeBox.textContent = `Dependência detectada: ${names} ${required.length > 1 ? 'foram incluídos' : 'foi incluído'} automaticamente porque existem arquivos selecionados que referenciam esses dados.`;
      noticeBox.style.display = 'block';
    } else {
      noticeBox.className = 'info-box';
      noticeBox.textContent = 'Selecione quais ferramentas incluir no backup JSON. Referências cruzadas serão protegidas automaticamente.';
      noticeBox.style.display = 'block';
    }

    exportBtnWrap.innerHTML = '';
    const effective = new Set([...selected, ...required]);
    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'btn btn-primary';
    expBtn.disabled = effective.size === 0;
    expBtn.innerHTML = `${icon('download', 'icon-sm')}<span>Exportar Backup JSON</span>`;
    expBtn.addEventListener('click', () => {
      const payload = buildBackupPayload(Array.from(selected));
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(JSON.stringify(payload, null, 2), `escritorio-backup-${stamp}.json`, 'application/json;charset=utf-8');
      showToast(`Backup exportado com ${payload.items.length} itens.`, { type: 'success' });
      closeModal();
    });
    exportBtnWrap.appendChild(expBtn);
  };

  wrap.appendChild(noticeBox);
  wrap.appendChild(listBox);

  const importSection = document.createElement('div');
  importSection.style.borderTop = '1px solid var(--border)';
  importSection.style.paddingTop = '12px';
  importSection.style.marginTop = '4px';
  importSection.style.display = 'flex';
  importSection.style.alignItems = 'center';
  importSection.style.justifyContent = 'space-between';
  importSection.style.gap = '10px';
  importSection.innerHTML = `<div>
    <div style="font-size:12.5px;font-weight:600;">Importar Backup JSON</div>
    <div style="font-size:11px;color:var(--text-muted);">Restaura arquivos, pastas, imagens base64 e fontes.</div>
  </div>`;

  let importMode = 'merge';
  const actionsDiv = document.createElement('div');
  actionsDiv.style.display = 'flex';
  actionsDiv.style.gap = '6px';
  actionsDiv.style.alignItems = 'center';

  const modeSelect = createCustomSelect({
    value: 'merge',
    width: '116px',
    options: [
      { value: 'merge', label: 'Mesclar' },
      { value: 'replace', label: 'Substituir' },
    ],
    onChange: (v) => { importMode = v; },
  });

  const impBtn = document.createElement('button');
  impBtn.type = 'button';
  impBtn.className = 'btn';
  impBtn.innerHTML = `${icon('upload', 'icon-sm')}<span>Importar</span>`;
  impBtn.addEventListener('click', async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const txt = await readFileAsText(file);
      const parsed = JSON.parse(txt);
      const res = await importBackupPayload(parsed, { mode: importMode });
      showToast(`Backup importado: ${res.itemCount} itens e ${res.fontCount} fontes.`, { type: 'success' });
      onImported?.();
      closeModal();
    } catch (err) {
      showToast(err?.message || 'Erro ao importar JSON.', { type: 'error' });
    }
  });

  actionsDiv.append(modeSelect, impBtn);
  importSection.appendChild(actionsDiv);
  wrap.appendChild(importSection);
  wrap.appendChild(exportBtnWrap);
  exportBtnWrap.style.display = 'flex';
  exportBtnWrap.style.justifyContent = 'flex-end';

  renderState();

  openModal({
    title: 'Backup e Restauração (JSON)',
    iconName: 'database',
    size: 'modal-lg',
    bodyEl: wrap,
  });
}

// ==========================================================================
// Gerenciador de Fontes Customizadas (TTF, OTF, WOFF2)
// ==========================================================================
export function openFontsModal({ onChange } = {}) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  const topRow = document.createElement('div');
  topRow.style.display = 'flex';
  topRow.style.alignItems = 'center';
  topRow.style.justifyContent = 'space-between';
  topRow.innerHTML = `<div style="font-size:12px;color:var(--text-secondary);">Importe arquivos <strong>.TTF</strong>, <strong>.OTF</strong> ou <strong>.WOFF2</strong>. Eles ficam salvos no IndexedDB e disponíveis em todas as ferramentas.</div>`;

  const impBtn = document.createElement('button');
  impBtn.type = 'button';
  impBtn.className = 'btn btn-primary';
  impBtn.innerHTML = `${icon('upload', 'icon-sm')}<span>Importar Fonte</span>`;
  topRow.appendChild(impBtn);

  const listEl = document.createElement('div');
  listEl.style.display = 'flex';
  listEl.style.flexDirection = 'column';
  listEl.style.gap = '8px';

  const renderList = () => {
    const fonts = getCustomFonts();
    listEl.innerHTML = '';
    if (!fonts.length) {
      listEl.innerHTML = `<div class="info-box">Nenhuma fonte customizada importada ainda. As fontes nativas do navegador estão em uso por padrão.</div>`;
      return;
    }
    fonts.forEach((f) => {
      const row = document.createElement('div');
      row.className = 'check-row';
      row.style.cursor = 'default';
      row.innerHTML = `
        <div style="flex:1;min-width:0;">
          <div style="font-family:'${escapeHtml(f.familyName)}',sans-serif;font-size:17px;color:var(--text-primary);">${escapeHtml(f.name)} — Aa Bb Cc 0123</div>
          <div style="font-size:11px;color:var(--text-muted);">${f.format.toUpperCase()} · ${formatBytes(f.size)}</div>
        </div>
      `;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn-icon btn-sm is-danger';
      del.title = 'Remover fonte';
      del.innerHTML = icon('trash', 'icon-sm');
      del.addEventListener('click', () => {
        removeCustomFont(f.id);
        renderList();
        onChange?.();
        showToast('Fonte removida.', { duration: 1800 });
      });
      row.appendChild(del);
      listEl.appendChild(row);
    });
  };

  impBtn.addEventListener('click', async () => {
    const file = await pickFile('.ttf,.otf,.woff2');
    if (!file) return;
    try {
      const entry = await importFontFile(file);
      showToast(`Fonte "${entry.name}" importada!`, { type: 'success' });
      renderList();
      onChange?.();
    } catch (err) {
      showToast(err?.message || 'Erro ao importar fonte.', { type: 'error' });
    }
  });

  renderList();
  wrap.append(topRow, listEl);

  openModal({
    title: 'Fontes Customizadas',
    iconName: 'font',
    size: 'modal-lg',
    bodyEl: wrap,
    footerButtons: [{ label: 'Concluir', primary: true }],
  });
}

// ==========================================================================
// Seletor de Símbolos Matemáticos e Fórmulas
// ==========================================================================
export function openMathModal({ onInsertSymbol, onInsertEquation }) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  let activeCat = MATH_CATEGORIES[0].id;
  const tabRow = document.createElement('div');
  tabRow.className = 'segmented';
  tabRow.style.flexWrap = 'wrap';

  const grid = document.createElement('div');
  grid.className = 'math-grid';

  const renderGrid = () => {
    const cat = MATH_CATEGORIES.find((c) => c.id === activeCat);
    grid.innerHTML = '';
    (cat?.symbols || []).forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'math-sym-btn';
      btn.title = `${s.name} (${s.tex})`;
      btn.innerHTML = `<span class="math-sym-glyph">${escapeHtml(s.glyph)}</span><span class="math-sym-tex">${escapeHtml(s.tex)}</span>`;
      btn.addEventListener('click', () => {
        onInsertSymbol?.(s);
        closeModal();
      });
      grid.appendChild(btn);
    });
  };

  MATH_CATEGORIES.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `segmented-btn${c.id === activeCat ? ' is-active' : ''}`;
    b.textContent = c.label;
    b.addEventListener('click', () => {
      activeCat = c.id;
      tabRow.querySelectorAll('.segmented-btn').forEach((x) => x.classList.remove('is-active'));
      b.classList.add('is-active');
      renderGrid();
    });
    tabRow.appendChild(b);
  });

  renderGrid();

  // Equações modelo & bloco livre LaTeX
  const eqBox = document.createElement('div');
  eqBox.style.borderTop = '1px solid var(--border)';
  eqBox.style.paddingTop = '12px';
  eqBox.style.display = 'flex';
  eqBox.style.flexDirection = 'column';
  eqBox.style.gap = '8px';
  eqBox.innerHTML = `<div class="field-label">Inserir Equação em Bloco</div>`;

  const tplRow = document.createElement('div');
  tplRow.style.display = 'flex';
  tplRow.style.flexWrap = 'wrap';
  tplRow.style.gap = '6px';

  const uniIn = document.createElement('input');
  uniIn.className = 'input';
  uniIn.placeholder = 'Exibição visual (ex: x = (−b ± √(b² − 4ac)) / 2a)';

  const texIn = document.createElement('input');
  texIn.className = 'input mono';
  texIn.placeholder = 'Código LaTeX (ex: x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a})';

  MATH_TEMPLATES.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm';
    b.textContent = t.label;
    b.addEventListener('click', () => {
      uniIn.value = t.unicode;
      texIn.value = t.tex;
    });
    tplRow.appendChild(b);
  });

  eqBox.append(tplRow, uniIn, texIn);
  wrap.append(tabRow, grid, eqBox);

  openModal({
    title: 'Símbolos Matemáticos e Equações',
    iconName: 'sigma',
    size: 'modal-lg',
    bodyEl: wrap,
    footerButtons: [
      { label: 'Fechar' },
      {
        label: 'Inserir Equação em Bloco',
        primary: true,
        onClick: () => {
          const u = uniIn.value.trim();
          const tx = texIn.value.trim() || u;
          if (!u && !tx) return true;
          onInsertEquation?.({ unicode: u || tx, tex: tx });
        },
      },
    ],
  });
}

// ==========================================================================
// Modal de Inserir Referência Cruzada (Planilha Tabela / Gráfico / Doc)
// ==========================================================================
export function openReferenceModal({ allowDocExcerpt = false, onInsert }) {
  const active = getActiveItems();
  const sheets = active.filter((it) => it.type === 'sheet');
  const docs = active.filter((it) => it.type === 'doc');

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  let mode = 'sheet-table';
  let chosenFileId = sheets[0]?.id || docs[0]?.id || '';
  let chosenSheetId = sheets[0]?.content?.sheets?.[0]?.id || '';
  let chosenChartId = sheets[0]?.content?.charts?.[0]?.id || '';
  let rangeVal = 'A1:E8';
  let cleanupPreviewDrag = null;

  const tabs = document.createElement('div');
  tabs.className = 'segmented';

  const form = document.createElement('div');
  form.style.display = 'flex';
  form.style.flexDirection = 'column';
  form.style.gap = '10px';

  const computePopulatedBounds = (sheet) => {
    let maxR = 0;
    let maxC = 0;
    let hasData = false;
    Object.entries(sheet?.cells || {}).forEach(([k, val]) => {
      if (val === undefined || val === null || String(val) === '') return;
      const p = parseRangeRef(k);
      if (!p) return;
      hasData = true;
      if (p.r2 > maxR) maxR = p.r2;
      if (p.c2 > maxC) maxC = p.c2;
    });
    return {
      r1: 0,
      c1: 0,
      r2: hasData ? maxR : 4,
      c2: hasData ? maxC : 3,
      hasData,
    };
  };

  const renderForm = () => {
    cleanupPreviewDrag?.();
    cleanupPreviewDrag = null;
    form.innerHTML = '';

    if (mode === 'sheet-table' || mode === 'sheet-chart') {
      if (!sheets.length) {
        form.innerHTML = '<div class="info-box">Crie uma planilha primeiro para poder referenciá-la.</div>';
        return;
      }
      if (!sheets.find((s) => s.id === chosenFileId)) chosenFileId = sheets[0].id;
      const curSheetFile = sheets.find((s) => s.id === chosenFileId);
      const wbSheets = curSheetFile?.content?.sheets || [];
      if (!wbSheets.find((s) => s.id === chosenSheetId)) chosenSheetId = wbSheets[0]?.id || '';
      const charts = curSheetFile?.content?.charts || [];
      if (!charts.find((c) => c.id === chosenChartId)) chosenChartId = charts[0]?.id || '';

      const f1 = document.createElement('div');
      f1.className = 'field';
      f1.innerHTML = '<label class="field-label">Planilha de origem</label>';
      f1.appendChild(
        createCustomSelect({
          value: chosenFileId,
          width: '100%',
          options: sheets.map((s) => ({ value: s.id, label: s.name, icon: 'sheet' })),
          onChange: (v) => {
            chosenFileId = v;
            const nextFile = sheets.find((s) => s.id === v);
            chosenSheetId = nextFile?.content?.sheets?.[0]?.id || '';
            chosenChartId = nextFile?.content?.charts?.[0]?.id || '';
            renderForm();
          },
        })
      );

      if (mode === 'sheet-table') {
        const curSheet = wbSheets.find((s) => s.id === chosenSheetId) || wbSheets[0];

        const topGrid = document.createElement('div');
        topGrid.style.display = 'grid';
        topGrid.style.gridTemplateColumns = '1fr 1fr';
        topGrid.style.gap = '10px';

        const f2 = document.createElement('div');
        f2.className = 'field';
        f2.innerHTML = '<label class="field-label">Aba</label>';
        f2.appendChild(
          createCustomSelect({
            value: chosenSheetId,
            width: '100%',
            options: wbSheets.map((s) => ({ value: s.id, label: s.name })),
            onChange: (v) => {
              chosenSheetId = v;
              renderForm();
            },
          })
        );
        topGrid.append(f1, f2);
        form.appendChild(topGrid);

        const f3 = document.createElement('div');
        f3.className = 'field';
        f3.innerHTML = '<label class="field-label">Intervalo de células</label>';

        const rangeRow = document.createElement('div');
        rangeRow.className = 'ref-range-row';

        const inp = document.createElement('input');
        inp.className = 'input mono';
        inp.value = rangeVal;
        inp.placeholder = 'Ex: A1:E8';

        const popBounds = computePopulatedBounds(curSheet);
        const snapBtn = document.createElement('button');
        snapBtn.type = 'button';
        snapBtn.className = 'btn btn-sm';
        snapBtn.title = 'Selecionar toda a área preenchida da aba';
        snapBtn.textContent = `Área preenchida (${rangeToString(0, 0, popBounds.r2, popBounds.c2)})`;

        const rangeMeta = document.createElement('span');
        rangeMeta.className = 'ref-range-meta';

        rangeRow.append(inp, snapBtn, rangeMeta);
        f3.appendChild(rangeRow);

        // Pré-visualização interativa da planilha selecionada
        const previewBox = document.createElement('div');
        previewBox.className = 'ref-sheet-preview-box';

        const previewHead = document.createElement('div');
        previewHead.className = 'ref-sheet-preview-head';
        previewHead.innerHTML = `<span class="truncate">Pré-visualização · ${escapeHtml(curSheetFile.name)}${curSheet ? ` — ${escapeHtml(curSheet.name)}` : ''}</span><span class="ref-sheet-preview-hint">Clique ou arraste nas células para escolher o intervalo</span>`;

        const previewScroll = document.createElement('div');
        previewScroll.className = 'ref-sheet-preview-scroll';

        previewBox.append(previewHead, previewScroll);
        f3.appendChild(previewBox);
        form.appendChild(f3);

        if (curSheet) {
          const ev = evaluateWorkbook(curSheetFile.content);
          let visRows = Math.min(Math.max(12, popBounds.r2 + 3), curSheet.rows || 60, 60);
          let visCols = Math.min(Math.max(8, popBounds.c2 + 2), curSheet.cols || 26, 26);

          const initialParsed = parseRangeRef(rangeVal, curSheet);
          if (initialParsed) {
            visRows = Math.min(Math.max(visRows, initialParsed.r2 + 2), 60);
            visCols = Math.min(Math.max(visCols, initialParsed.c2 + 2), 26);
          }

          let dragMode = null; // 'cell' | 'col' | 'row'
          let anchorR = 0;
          let anchorC = 0;

          const updateRangeMeta = (parsed) => {
            if (!parsed) {
              rangeMeta.textContent = 'Intervalo inválido';
              rangeMeta.classList.add('is-invalid');
            } else {
              const rCount = parsed.r2 - parsed.r1 + 1;
              const cCount = parsed.c2 - parsed.c1 + 1;
              rangeMeta.textContent = `${rCount} × ${cCount}`;
              rangeMeta.classList.remove('is-invalid');
            }
          };

          const updatePreviewHighlight = () => {
            const parsed = parseRangeRef(rangeVal, curSheet);
            updateRangeMeta(parsed);

            const cells = previewScroll.querySelectorAll('td.ref-pv-cell');
            cells.forEach((td) => {
              const r = parseInt(td.dataset.r, 10);
              const c = parseInt(td.dataset.c, 10);
              const r2 = parseInt(td.dataset.r2 || td.dataset.r, 10);
              const c2 = parseInt(td.dataset.c2 || td.dataset.c, 10);
              const inRange = parsed && r2 >= parsed.r1 && r <= parsed.r2 && c2 >= parsed.c1 && c <= parsed.c2;
              td.classList.toggle('is-in-range', Boolean(inRange));
              td.classList.toggle('is-range-top', Boolean(inRange && r <= parsed.r1));
              td.classList.toggle('is-range-bottom', Boolean(inRange && r2 >= parsed.r2));
              td.classList.toggle('is-range-left', Boolean(inRange && c <= parsed.c1));
              td.classList.toggle('is-range-right', Boolean(inRange && c2 >= parsed.c2));
            });

            previewScroll.querySelectorAll('th.ref-pv-col-hdr').forEach((th) => {
              const c = parseInt(th.dataset.c, 10);
              th.classList.toggle('is-hdr-selected', Boolean(parsed && c >= parsed.c1 && c <= parsed.c2));
            });
            previewScroll.querySelectorAll('th.ref-pv-row-hdr').forEach((th) => {
              const r = parseInt(th.dataset.r, 10);
              th.classList.toggle('is-hdr-selected', Boolean(parsed && r >= parsed.r1 && r <= parsed.r2));
            });
          };

          const buildPreviewGrid = () => {
            previewScroll.innerHTML = '';

            const mergeOrigin = new Map();
            const mergeCovered = new Set();
            (curSheet.merges || []).forEach((m) => {
              const r1 = Math.max(0, Math.min(m.r1, m.r2));
              const r2 = Math.min(visRows - 1, Math.max(m.r1, m.r2));
              const c1 = Math.max(0, Math.min(m.c1, m.c2));
              const c2 = Math.min(visCols - 1, Math.max(m.c1, m.c2));
              if (r1 > r2 || c1 > c2 || (r1 === r2 && c1 === c2)) return;
              mergeOrigin.set(`${r1},${c1}`, {
                rowspan: r2 - r1 + 1,
                colspan: c2 - c1 + 1,
                r2,
                c2,
              });
              for (let rr = r1; rr <= r2; rr++) {
                for (let cc = c1; cc <= c2; cc++) {
                  if (rr !== r1 || cc !== c1) mergeCovered.add(`${rr},${cc}`);
                }
              }
            });

            const table = document.createElement('table');
            table.className = 'ref-preview-table';

            const thead = document.createElement('thead');
            const hRow = document.createElement('tr');
            const corner = document.createElement('th');
            corner.className = 'ref-pv-corner';
            corner.title = 'Selecionar área preenchida';
            corner.textContent = '◢';
            corner.addEventListener('mousedown', (e) => {
              e.preventDefault();
              rangeVal = rangeToString(0, 0, popBounds.r2, popBounds.c2);
              inp.value = rangeVal;
              updatePreviewHighlight();
            });
            hRow.appendChild(corner);

            for (let c = 0; c < visCols; c++) {
              const th = document.createElement('th');
              th.className = 'ref-pv-col-hdr';
              th.dataset.c = String(c);
              th.textContent = indexToCol(c);
              if (curSheet.colWidths?.[c]) {
                const w = Math.max(46, Math.min(180, Math.round(curSheet.colWidths[c] * 0.85)));
                th.style.width = `${w}px`;
                th.style.minWidth = `${w}px`;
              }
              th.addEventListener('mousedown', (e) => {
                e.preventDefault();
                dragMode = 'col';
                if (e.shiftKey) {
                  rangeVal = rangeToString(0, Math.min(anchorC, c), popBounds.r2, Math.max(anchorC, c));
                } else {
                  anchorC = c;
                  rangeVal = rangeToString(0, c, popBounds.r2, c);
                }
                inp.value = rangeVal;
                updatePreviewHighlight();
              });
              th.addEventListener('mouseenter', () => {
                if (dragMode !== 'col') return;
                rangeVal = rangeToString(0, Math.min(anchorC, c), popBounds.r2, Math.max(anchorC, c));
                inp.value = rangeVal;
                updatePreviewHighlight();
              });
              hRow.appendChild(th);
            }
            thead.appendChild(hRow);
            table.appendChild(thead);

            const tbody = document.createElement('tbody');
            for (let r = 0; r < visRows; r++) {
              if (curSheet.hiddenRows?.[r]) continue;
              const tr = document.createElement('tr');
              const rTh = document.createElement('th');
              rTh.className = 'ref-pv-row-hdr';
              rTh.dataset.r = String(r);
              rTh.textContent = String(r + 1);
              rTh.addEventListener('mousedown', (e) => {
                e.preventDefault();
                dragMode = 'row';
                if (e.shiftKey) {
                  rangeVal = rangeToString(Math.min(anchorR, r), 0, Math.max(anchorR, r), popBounds.c2);
                } else {
                  anchorR = r;
                  rangeVal = rangeToString(r, 0, r, popBounds.c2);
                }
                inp.value = rangeVal;
                updatePreviewHighlight();
              });
              rTh.addEventListener('mouseenter', () => {
                if (dragMode !== 'row') return;
                rangeVal = rangeToString(Math.min(anchorR, r), 0, Math.max(anchorR, r), popBounds.c2);
                inp.value = rangeVal;
                updatePreviewHighlight();
              });
              tr.appendChild(rTh);

              for (let c = 0; c < visCols; c++) {
                if (mergeCovered.has(`${r},${c}`)) continue;
                const td = document.createElement('td');
                td.className = 'ref-pv-cell';
                td.dataset.r = String(r);
                td.dataset.c = String(c);

                const mInfo = mergeOrigin.get(`${r},${c}`);
                if (mInfo) {
                  if (mInfo.rowspan > 1) td.rowSpan = mInfo.rowspan;
                  if (mInfo.colspan > 1) td.colSpan = mInfo.colspan;
                  td.dataset.r2 = String(mInfo.r2);
                  td.dataset.c2 = String(mInfo.c2);
                }

                const k = cellKey(r, c);
                const st = curSheet.styles?.[k] || {};
                const rawVal = ev.getValue(curSheet, k);
                const disp = ev.getDisplay(curSheet, k);
                const isNum = typeof rawVal === 'number' && st.numFormat !== 'text';

                td.textContent = disp;
                td.title = disp ? `${k}: ${disp}` : k;

                if (st.bg && st.bg !== 'transparent') {
                  td.style.background = st.bg;
                  if (st.color) td.style.color = st.color;
                } else {
                  if (st.zebra === 'alt') {
                    td.style.background = st.zebraColor && st.zebraColor !== 'transparent' ? st.zebraColor : 'var(--bg-sidebar)';
                  }
                  if (st.color) td.style.color = st.color;
                }
                if (st.bold) td.style.fontWeight = '700';
                if (st.italic) td.style.fontStyle = 'italic';
                td.style.textAlign = st.align || (isNum ? 'right' : 'left');
                if (typeof disp === 'string' && disp.startsWith('#')) {
                  td.style.color = 'var(--danger)';
                  td.style.fontWeight = '600';
                }

                td.addEventListener('mousedown', (e) => {
                  e.preventDefault();
                  dragMode = 'cell';
                  const endR = mInfo ? mInfo.r2 : r;
                  const endC = mInfo ? mInfo.c2 : c;
                  if (e.shiftKey) {
                    rangeVal = rangeToString(
                      Math.min(anchorR, r),
                      Math.min(anchorC, c),
                      Math.max(anchorR, endR),
                      Math.max(anchorC, endC)
                    );
                  } else {
                    anchorR = r;
                    anchorC = c;
                    rangeVal = rangeToString(r, c, endR, endC);
                  }
                  inp.value = rangeVal;
                  updatePreviewHighlight();
                });

                td.addEventListener('mouseenter', () => {
                  if (dragMode !== 'cell') return;
                  const endR = mInfo ? mInfo.r2 : r;
                  const endC = mInfo ? mInfo.c2 : c;
                  rangeVal = rangeToString(
                    Math.min(anchorR, r),
                    Math.min(anchorC, c),
                    Math.max(anchorR, endR),
                    Math.max(anchorC, endC)
                  );
                  inp.value = rangeVal;
                  updatePreviewHighlight();
                });

                tr.appendChild(td);
              }
              tbody.appendChild(tr);
            }
            table.appendChild(tbody);
            previewScroll.appendChild(table);
            updatePreviewHighlight();
          };

          const stopDrag = () => {
            dragMode = null;
          };
          document.addEventListener('mouseup', stopDrag);
          cleanupPreviewDrag = () => document.removeEventListener('mouseup', stopDrag);

          snapBtn.addEventListener('click', () => {
            rangeVal = rangeToString(0, 0, popBounds.r2, popBounds.c2);
            inp.value = rangeVal;
            anchorR = 0;
            anchorC = 0;
            updatePreviewHighlight();
          });

          inp.addEventListener('input', () => {
            rangeVal = inp.value.trim().toUpperCase();
            const parsed = parseRangeRef(rangeVal, curSheet);
            if (parsed && (parsed.r2 + 1 > visRows || parsed.c2 + 1 > visCols) && (visRows < 60 || visCols < 26)) {
              visRows = Math.min(Math.max(visRows, parsed.r2 + 2), 60);
              visCols = Math.min(Math.max(visCols, parsed.c2 + 2), 26);
              buildPreviewGrid();
            } else {
              updatePreviewHighlight();
            }
          });

          buildPreviewGrid();
        }
      } else {
        form.appendChild(f1);
        const f2 = document.createElement('div');
        f2.className = 'field';
        f2.innerHTML = '<label class="field-label">Gráfico salvo na planilha</label>';
        if (!charts.length) {
          f2.innerHTML += '<div class="info-box is-warn">Esta planilha ainda não possui gráficos salvos. Abra-a e crie um gráfico no painel de Gráficos.</div>';
        } else {
          f2.appendChild(
            createCustomSelect({
              value: chosenChartId,
              width: '100%',
              options: charts.map((c) => ({ value: c.id, label: `${c.title} (${c.range})`, icon: 'chart' })),
              onChange: (v) => { chosenChartId = v; },
            })
          );
        }
        form.appendChild(f2);
      }
    } else if (mode === 'doc-excerpt') {
      if (!docs.length) {
        form.innerHTML = '<div class="info-box">Nenhum documento encontrado.</div>';
        return;
      }
      if (!docs.find((d) => d.id === chosenFileId)) chosenFileId = docs[0].id;
      const f1 = document.createElement('div');
      f1.className = 'field';
      f1.innerHTML = '<label class="field-label">Documento de origem</label>';
      f1.appendChild(
        createCustomSelect({
          value: chosenFileId,
          width: '100%',
          options: docs.map((d) => ({ value: d.id, label: d.name, icon: 'doc' })),
          onChange: (v) => { chosenFileId = v; },
        })
      );
      form.appendChild(f1);
    }
  };

  const tabDefs = [
    { id: 'sheet-table', label: 'Tabela de Planilha' },
    { id: 'sheet-chart', label: 'Gráfico de Planilha' },
    ...(allowDocExcerpt ? [{ id: 'doc-excerpt', label: 'Trecho de Documento' }] : []),
  ];

  tabDefs.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `segmented-btn${t.id === mode ? ' is-active' : ''}`;
    b.textContent = t.label;
    b.addEventListener('click', () => {
      mode = t.id;
      tabs.querySelectorAll('.segmented-btn').forEach((x) => x.classList.remove('is-active'));
      b.classList.add('is-active');
      renderForm();
    });
    tabs.appendChild(b);
  });

  renderForm();
  wrap.append(tabs, form);

  openModal({
    title: 'Inserir Referência de Outro Arquivo',
    iconName: 'link',
    size: 'modal-lg',
    bodyEl: wrap,
    onClose: () => {
      cleanupPreviewDrag?.();
      cleanupPreviewDrag = null;
    },
    footerButtons: [
      { label: 'Cancelar' },
      {
        label: 'Inserir Referência',
        primary: true,
        onClick: () => {
          if (mode === 'sheet-table' && (!chosenFileId || !chosenSheetId)) return true;
          if (mode === 'sheet-chart' && (!chosenFileId || !chosenChartId)) return true;
          onInsert?.({
            type: mode,
            refId: chosenFileId,
            sheetId: chosenSheetId,
            range: rangeVal || 'A1:E8',
            chartId: chosenChartId,
          });
        },
      },
    ],
  });
}

// ==========================================================================
// Seletor de Imagem Base64 ou SVG da Biblioteca do Explorador
// ==========================================================================
export function openAssetPickerModal({ onPick, onlyType = null }) {
  const assets = getActiveItems().filter((it) => {
    if (onlyType) return it.type === onlyType;
    return it.type === 'image' || it.type === 'svg';
  });

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  if (!assets.length) {
    wrap.innerHTML = `<div class="info-box">Nenhuma imagem ou SVG armazenado no explorador ainda. Importe arquivos na página inicial para reutilizá-los em qualquer ferramenta.</div>`;
  } else {
    const grid = document.createElement('div');
    grid.className = 'file-grid';
    assets.forEach((asset) => {
      const tile = document.createElement('div');
      tile.className = 'file-tile';
      const prev = asset.type === 'image'
        ? `<img src="${asset.content?.dataUrl || ''}" alt="${escapeHtml(asset.name)}"/>`
        : `<div class="svg-preview-box">${sanitizeSvg(asset.content?.svg || '')}</div>`;
      tile.innerHTML = `
        <div class="file-tile-preview">${prev}</div>
        <div class="file-tile-meta">
          <div class="file-tile-title truncate">${escapeHtml(asset.name)}</div>
          <div class="file-tile-sub">${fileTypeLabel(asset.type)} · ${formatBytes(asset.size)}</div>
        </div>`;
      tile.addEventListener('click', () => {
        onPick?.(asset);
        closeModal();
      });
      grid.appendChild(tile);
    });
    wrap.appendChild(grid);
  }

  openModal({
    title: onlyType === 'svg' ? 'Escolher SVG da Biblioteca' : 'Escolher Imagem ou SVG',
    iconName: onlyType === 'svg' ? 'svgFile' : 'image',
    size: 'modal-lg',
    bodyEl: wrap,
    footerButtons: [{ label: 'Fechar' }],
  });
}

// ==========================================================================
// Visualizador de Imagem / SVG em tamanho ampliado
// ==========================================================================
export function openAssetViewerModal(asset) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.gap = '12px';

  const stage = document.createElement('div');
  stage.style.width = '100%';
  stage.style.minHeight = '320px';
  stage.style.maxHeight = '62vh';
  stage.style.display = 'flex';
  stage.style.alignItems = 'center';
  stage.style.justifyContent = 'center';
  stage.style.background = 'var(--bg-canvas)';
  stage.style.border = '1px solid var(--border)';
  stage.style.borderRadius = '6px';
  stage.style.padding = '16px';
  stage.style.overflow = 'auto';

  if (asset.type === 'image') {
    stage.innerHTML = `<img src="${asset.content?.dataUrl || ''}" alt="${escapeHtml(asset.name)}" style="max-width:100%;max-height:56vh;object-fit:contain;"/>`;
  } else {
    stage.innerHTML = sanitizeSvg(asset.content?.svg || '');
    const svgEl = stage.querySelector('svg');
    if (svgEl) {
      svgEl.style.maxWidth = '100%';
      svgEl.style.maxHeight = '54vh';
    }
  }

  const info = document.createElement('div');
  info.style.fontSize = '12px';
  info.style.color = 'var(--text-muted)';
  info.textContent = `${fileTypeLabel(asset.type)} · ${formatBytes(asset.size)} · Armazenado localmente em ${asset.type === 'image' ? 'base64' : 'SVG vetorial'}`;

  wrap.append(stage, info);

  openModal({
    title: asset.name,
    iconName: asset.type === 'svg' ? 'svgFile' : 'image',
    size: 'modal-lg',
    bodyEl: wrap,
    footerButtons: [{ label: 'Fechar', primary: true }],
  });
}

// ==========================================================================
// Aviso Desktop-Only para dispositivos móveis
// ==========================================================================
export function renderMobileWarning() {
  const overlay = document.createElement('div');
  overlay.className = 'mobile-warning-overlay';
  overlay.innerHTML = `
    <div class="mobile-warning-card">
      <div style="display:flex;align-items:center;gap:10px;color:var(--accent-yellow);">
        ${icon('monitor', 'icon-lg')}
        <strong style="font-size:16px;color:var(--text-primary);">Feito para computadores</strong>
      </div>
      <p style="margin:0;font-size:13.5px;color:var(--text-secondary);line-height:1.55;">
        A suíte <strong>Escritório</strong> foi projetada exclusivamente para uso em desktop, com suporte a mouse, atalhos de teclado, menus de botão direito e edição em telas amplas.
      </p>
      <p style="margin:0;font-size:12.5px;color:var(--text-muted);line-height:1.5;">
        Acesse este endereço em um computador para utilizar o explorador de arquivos e os editores de documentos, planilhas, slides e SVG.
      </p>
    </div>
  `;
  return overlay;
}
