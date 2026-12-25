// Editor de Planilhas — múltiplas abas, fontes e formatação de células (cores, estilos,
// linhas alternadas), menu Fórmulas, seleção via mouse, gráficos SVG, filtros avançados,
// tabela dinâmica, CSV/XLSX e exportação PDF binária.

import { icon } from '../core/icons.js';
import { uid, escapeHtml, pickFile, debounce, deepClone } from '../core/utils.js';
import { getAllFontOptions } from '../core/fonts.js';
import {
  cellKey,
  indexToCol,
  rangeToString,
  parseRangeRef,
  evaluateWorkbook,
  extractRefsFromFormula,
  NUMBER_FORMATS,
  parseFormattedNumber,
} from '../core/formulas.js';
import { renderChartSvg } from '../core/chartSvg.js';
import { exportSheetToCsv, importSpreadsheetFile } from '../core/csv.js';
import { exportSheetToPdf } from '../core/pdfExport.js';
import { updateItem } from '../core/store.js';
import { buildFileHeader } from './FileHeader.js';
import { createCustomSelect, createColorPicker, mountFloating, closeActiveFloating } from './UIControls.js';
import { openPromptModal, openShortcutsModal, openConfirmModal, openFontsModal } from './Modals.js';
import { showToast } from './Toast.js';

const FORMULA_CATEGORIES = [
  {
    label: 'Matemática e Estatística',
    items: [
      { name: 'SOMA', syntax: 'SOMA(intervalo)', desc: 'Soma todos os valores numéricos', build: (rng) => `=SOMA(${rng})` },
      { name: 'MÉDIA', syntax: 'MÉDIA(intervalo)', desc: 'Calcula a média aritmética', build: (rng) => `=MÉDIA(${rng})` },
      { name: 'MÍN', syntax: 'MÍN(intervalo)', desc: 'Retorna o menor valor', build: (rng) => `=MÍN(${rng})` },
      { name: 'MÁX', syntax: 'MÁX(intervalo)', desc: 'Retorna o maior valor', build: (rng) => `=MÁX(${rng})` },
      { name: 'CONT.NÚM', syntax: 'CONT.NÚM(intervalo)', desc: 'Conta células com números', build: (rng) => `=CONT.NÚM(${rng})` },
      { name: 'CONT.VALORES', syntax: 'CONT.VALORES(intervalo)', desc: 'Conta células preenchidas', build: (rng) => `=CONT.VALORES(${rng})` },
      { name: 'SOMASE', syntax: 'SOMASE(interv; crit; [soma])', desc: 'Soma células que atendem ao critério', build: (rng) => `=SOMASE(${rng};">0")` },
      { name: 'CONT.SE', syntax: 'CONT.SE(intervalo; critério)', desc: 'Conta células que atendem ao critério', build: (rng) => `=CONT.SE(${rng};">0")` },
      { name: 'POTÊNCIA', syntax: 'POTÊNCIA(base; exp)', desc: 'Eleva um número à potência', build: (_rng, k) => `=POTÊNCIA(${k};2)` },
      { name: 'RAIZ', syntax: 'RAIZ(número)', desc: 'Calcula a raiz quadrada', build: (_rng, k) => `=RAIZ(${k})` },
      { name: 'ARRED', syntax: 'ARRED(número; casas)', desc: 'Arredonda para casas decimais', build: (_rng, k) => `=ARRED(${k};2)` },
      { name: 'ABS', syntax: 'ABS(número)', desc: 'Retorna o valor absoluto', build: (_rng, k) => `=ABS(${k})` },
      { name: 'MOD', syntax: 'MOD(dividendo; divisor)', desc: 'Resto da divisão inteira', build: (_rng, k) => `=MOD(${k};2)` },
      { name: 'INT', syntax: 'INT(número)', desc: 'Parte inteira inferior', build: (_rng, k) => `=INT(${k})` },
    ],
  },
  {
    label: 'Lógica e Pesquisa',
    items: [
      { name: 'SE', syntax: 'SE(condição; verd; falso)', desc: 'Retorna um valor conforme condição', build: (_rng, k) => `=SE(${k}>0;"Sim";"Não")` },
      { name: 'SEERRO', syntax: 'SEERRO(valor; fallback)', desc: 'Trata erros em fórmulas', build: (_rng, k) => `=SEERRO(${k};0)` },
      { name: 'E', syntax: 'E(cond1; cond2)', desc: 'Verdadeiro se todas as condições forem verdadeiras', build: (rng) => `=E(${rng})` },
      { name: 'OU', syntax: 'OU(cond1; cond2)', desc: 'Verdadeiro se alguma condição for verdadeira', build: (rng) => `=OU(${rng})` },
      { name: 'PROCV', syntax: 'PROCV(valor; tabela; col; 0)', desc: 'Procura valor na 1ª coluna da tabela', build: (rng) => `=PROCV("";${rng};2;0)` },
    ],
  },
  {
    label: 'Texto',
    items: [
      { name: 'CONCAT', syntax: 'CONCAT(texto1; texto2)', desc: 'Concatena vários textos', build: (rng) => `=CONCAT(${rng})` },
      { name: 'MAIÚSCULA', syntax: 'MAIÚSCULA(texto)', desc: 'Converte texto para maiúsculas', build: (_rng, k) => `=MAIÚSCULA(${k})` },
    ],
  },
  {
    label: 'Data e Constantes',
    items: [
      { name: 'HOJE', syntax: 'HOJE()', desc: 'Retorna a data de hoje', build: () => `=HOJE()` },
      { name: 'AGORA', syntax: 'AGORA()', desc: 'Retorna data e hora atuais', build: () => `=AGORA()` },
      { name: 'DATA', syntax: 'DATA(ano; mês; dia)', desc: 'Cria uma data válida', build: () => `=DATA(2026;1;15)` },
      { name: 'PI', syntax: 'PI()', desc: 'Retorna a constante π', build: () => `=PI()` },
    ],
  },
];

export function createSheetEditor(file, { onBack, onTrash, onToggleTheme }) {
  const wb = deepClone(
    file.content || {
      activeSheetId: 'aba_1',
      sheets: [{ id: 'aba_1', name: 'Planilha 1', rows: 30, cols: 12, cells: {}, styles: {}, filters: [], filterMatch: 'all' }],
      charts: [],
    }
  );
  if (!Array.isArray(wb.sheets) || !wb.sheets.length) {
    wb.sheets = [{ id: uid('aba'), name: 'Planilha 1', rows: 30, cols: 12, cells: {}, styles: {}, filters: [], filterMatch: 'all' }];
  }
  wb.sheets.forEach((s) => {
    if (!s.styles) s.styles = {};
    delete s.zebra;
    delete s.zebraColor;
  });
  if (!Array.isArray(wb.charts)) wb.charts = [];

  let activeSheetId = wb.activeSheetId || wb.sheets[0].id;
  let sel = { r1: 0, c1: 0, r2: 0, c2: 0 };
  let editingCell = null; // { r, c }
  let isFormulaPicking = false;
  let formulaDragStart = null;
  let isSelecting = false;
  let selectionDragMode = null; // null | 'cell' | 'col' | 'row'
  let formulaColDragStart = null;
  let formulaRowDragStart = null;
  let sidePanel = null; // null | 'charts' | 'filters' | 'pivot'

  const getActiveSheet = () => wb.sheets.find((s) => s.id === activeSheetId) || wb.sheets[0];
  const getCellStyle = (r, c) => getActiveSheet().styles?.[cellKey(r, c)] || {};

  const applyStyleToSelection = (patch) => {
    const sheet = getActiveSheet();
    if (!sheet.styles) sheet.styles = {};
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const k = cellKey(r, c);
        const cur = { ...(sheet.styles[k] || {}) };
        Object.entries(patch).forEach(([prop, val]) => {
          if (val === undefined || val === null || val === '') delete cur[prop];
          else cur[prop] = val;
        });
        if (Object.keys(cur).length) sheet.styles[k] = cur;
        else delete sheet.styles[k];
      }
    }
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const clearSelectionStyles = () => {
    const sheet = getActiveSheet();
    if (!sheet.styles) return;
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        delete sheet.styles[cellKey(r, c)];
      }
    }
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const toggleMergeSelection = () => {
    const sheet = getActiveSheet();
    if (!Array.isArray(sheet.merges)) sheet.merges = [];
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    const existingIdx = sheet.merges.findIndex(
      (m) => !(m.r2 < minR || m.r1 > maxR || m.c2 < minC || m.c1 > maxC)
    );
    if (existingIdx >= 0) {
      sheet.merges = sheet.merges.filter(
        (m) => m.r2 < minR || m.r1 > maxR || m.c2 < minC || m.c1 > maxC
      );
      saveNow(true);
      renderToolbar();
      renderGrid();
      return;
    }
    if (minR === maxR && minC === maxC) {
      showToast('Selecione 2 ou mais células para mesclar.', { type: 'info' });
      return;
    }
    sheet.merges.push({ r1: minR, c1: minC, r2: maxR, c2: maxC });
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const toggleBorderSelection = () => {
    const cur = getCellStyle(sel.r1, sel.c1);
    if (cur.borders && Object.keys(cur.borders).length) {
      applyStyleToSelection({ borders: undefined });
    } else {
      const b = { style: 'thin', color: '#766d77' };
      applyStyleToSelection({ borders: { top: b, right: b, bottom: b, left: b } });
    }
  };

  const getSelectionZebraInfo = () => {
    const sheet = getActiveSheet();
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    let any = false;
    let all = true;
    let zebraColor = '';
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const st = sheet.styles?.[cellKey(r, c)];
        if (st?.zebra) {
          any = true;
          if (!zebraColor && st.zebraColor) zebraColor = st.zebraColor;
        } else {
          all = false;
        }
      }
    }
    return { any, all, zebraColor, minR, maxR, minC, maxC };
  };

  const toggleZebraOnSelection = () => {
    const sheet = getActiveSheet();
    if (!sheet.styles) sheet.styles = {};
    const info = getSelectionZebraInfo();
    const { minR, maxR, minC, maxC } = info;
    if (info.all) {
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const k = cellKey(r, c);
          const cur = { ...(sheet.styles[k] || {}) };
          delete cur.zebra;
          delete cur.zebraColor;
          if (Object.keys(cur).length) sheet.styles[k] = cur;
          else delete sheet.styles[k];
        }
      }
    } else {
      if (minR === maxR) {
        showToast('Selecione células em pelo menos 2 linhas para aplicar linhas alternadas.', { type: 'info' });
        return;
      }
      const preservedColor = info.zebraColor || '';
      for (let r = minR; r <= maxR; r++) {
        const role = (r - minR) % 2 === 1 ? 'alt' : 'base';
        for (let c = minC; c <= maxC; c++) {
          const k = cellKey(r, c);
          const cur = { ...(sheet.styles[k] || {}), zebra: role };
          if (preservedColor) cur.zebraColor = preservedColor;
          else delete cur.zebraColor;
          sheet.styles[k] = cur;
        }
      }
    }
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const applyZebraColorToSelection = (col) => {
    const sheet = getActiveSheet();
    if (!sheet.styles) sheet.styles = {};
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const k = cellKey(r, c);
        const cur = { ...(sheet.styles[k] || {}) };
        if (!cur.zebra) continue;
        if (!col || col === 'transparent') delete cur.zebraColor;
        else cur.zebraColor = col;
        sheet.styles[k] = cur;
      }
    }
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const adjustDecimals = (delta) => {
    const sheet = getActiveSheet();
    if (!sheet.styles) sheet.styles = {};
    const ev = evaluateWorkbook(wb);
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);

    const activeK = cellKey(sel.r1, sel.c1);
    const activeStyle = sheet.styles[activeK] || {};
    let baseDec = activeStyle.decimals;
    if (!Number.isInteger(baseDec)) {
      const def = NUMBER_FORMATS.find((f) => f.id === (activeStyle.numFormat || 'auto'));
      if (def && Number.isInteger(def.defaultDecimals)) {
        baseDec = def.defaultDecimals;
      } else {
        const val = ev.getValue(sheet, activeK);
        if (typeof val === 'number' && !Number.isInteger(val)) {
          const frac = String(val).split('.')[1] || '';
          baseDec = Math.min(6, frac.length);
        } else {
          baseDec = 0;
        }
      }
    }
    const nextDec = Math.max(0, Math.min(6, baseDec + delta));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const k = cellKey(r, c);
        const cur = { ...(sheet.styles[k] || {}) };
        if (cur.numFormat === 'text') continue;
        cur.decimals = nextDec;
        sheet.styles[k] = cur;
      }
    }
    saveNow(true);
    renderToolbar();
    renderGrid();
  };

  const shell = document.createElement('div');
  shell.className = 'editor-shell';

  const saveNow = (silent = false) => {
    wb.activeSheetId = activeSheetId;
    try {
      updateItem(file.id, { content: deepClone(wb) });
      if (!silent) showToast('Planilha salva.', { type: 'success', duration: 1500 });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };
  const debouncedSave = debounce(() => saveNow(true), 400);

  // Exportar PDF binário real
  const exportPdf = async () => {
    try {
      showToast('Gerando PDF da planilha...', { duration: 1500 });
      await exportSheetToPdf(file.name, wb, getActiveSheet());
      showToast('PDF exportado com sucesso!', { type: 'success' });
    } catch (err) {
      showToast(err?.message || 'Erro ao exportar PDF.', { type: 'error' });
    }
  };

  // Cabeçalho
  const header = buildFileHeader(file, {
    onBack: () => { saveNow(true); onBack(); },
    onTrash: () => onTrash(file),
    onToggleTheme,
    onShowShortcuts: () => openShortcutsModal('sheet'),
    onSave: () => saveNow(false),
    extraActions: [
      { label: 'Importar CSV', icon: 'upload', onClick: () => handleImport() },
      { label: 'CSV', icon: 'download', title: 'Exportar aba atual em CSV', onClick: () => { exportSheetToCsv(wb, getActiveSheet(), `${file.name}-${getActiveSheet().name}`); showToast('CSV exportado.', { type: 'success' }); } },
      { label: 'PDF', icon: 'pdf', primary: true, onClick: exportPdf },
    ],
  });

  // Barra de ferramentas
  const toolbar = document.createElement('div');
  toolbar.className = 'editor-toolbar';

  const mkTbBtn = (ico, label, active, onClick, title = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`;
    if (title) b.title = title;
    b.innerHTML = `${ico ? icon(ico, 'icon-sm') : ''}<span>${label}</span>`;
    b.addEventListener('click', onClick);
    return b;
  };

  const mkIconBtn = (ico, title, active, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn-icon btn-sm${active ? ' is-active' : ''}`;
    b.title = title;
    b.innerHTML = icon(ico, 'icon-sm');
    b.addEventListener('click', onClick);
    return b;
  };

  const openFormulasMenu = (anchorBtn) => {
    const pop = document.createElement('div');
    pop.className = 'custom-popover';
    pop.style.width = '300px';
    pop.style.maxHeight = '380px';
    pop.style.overflowY = 'auto';

    FORMULA_CATEGORIES.forEach((cat, ci) => {
      if (ci > 0) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        pop.appendChild(sep);
      }
      const lbl = document.createElement('div');
      lbl.className = 'menu-group-label';
      lbl.textContent = cat.label;
      pop.appendChild(lbl);

      cat.items.forEach((fn) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'formula-menu-item';
        item.innerHTML = `
          <span class="formula-menu-syntax">${escapeHtml(fn.syntax)}</span>
          <span class="formula-menu-desc">${escapeHtml(fn.desc)}</span>
        `;
        item.addEventListener('click', () => {
          closeActiveFloating();
          const rng = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
          const curK = cellKey(sel.r1, sel.c1);
          const formula = fn.build(rng, curK);
          formulaInput.value = formula;
          formulaInput.focus();
          const openP = formula.indexOf('(');
          if (openP >= 0 && formula.endsWith(')') && openP + 1 < formula.length - 1) {
            formulaInput.setSelectionRange(openP + 1, formula.length - 1);
          }
          updateFormulaHighlights(formula);
        });
        pop.appendChild(item);
      });
    });

    mountFloating(pop, anchorBtn.getBoundingClientRect(), { minWidth: 290 });
  };

  const togglePanel = (name) => {
    sidePanel = sidePanel === name ? null : name;
    renderToolbar();
    renderSidePanel();
  };

  const renderToolbar = () => {
    toolbar.innerHTML = '';
    const sheet = getActiveSheet();
    const curStyle = getCellStyle(sel.r1, sel.c1);

    const sep = () => {
      const s = document.createElement('div');
      s.className = 'tb-sep';
      return s;
    };

    // Menu Fórmulas
    const formulasBtn = document.createElement('button');
    formulasBtn.type = 'button';
    formulasBtn.className = 'btn btn-sm';
    formulasBtn.title = 'Abrir catálogo de fórmulas';
    formulasBtn.innerHTML = `${icon('sigma', 'icon-sm')}<span>Fórmulas</span>${icon('chevronDown', 'icon-sm')}`;
    formulasBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFormulasMenu(formulasBtn);
    });

    // Fonte (com fontes customizadas importadas!)
    const fontOpts = getAllFontOptions().map((f) => ({
      value: f.id,
      label: f.name,
      previewFont: f.family,
    }));
    const curFontVal = curStyle.fontFamily || 'sys-sans';
    if (curFontVal && !fontOpts.some((o) => o.value === curFontVal)) {
      const cleanFontLabel = curFontVal.split(',')[0].replace(/["']/g, '').trim() || 'Importada';
      fontOpts.push({ value: curFontVal, label: cleanFontLabel, previewFont: curFontVal });
    }
    const fontSel = createCustomSelect({
      value: curFontVal,
      width: '138px',
      title: 'Fonte das células selecionadas',
      options: fontOpts,
      onChange: (v) => applyStyleToSelection({ fontFamily: v === 'sys-sans' ? undefined : v }),
    });

    const manageFontsBtn = mkIconBtn('font', 'Importar/Gerenciar fontes TTF/OTF/WOFF2', false, () =>
      openFontsModal({ onChange: renderToolbar })
    );

    // Tamanho da fonte
    const sizeSel = createCustomSelect({
      value: String(curStyle.fontSize || 12.5),
      width: '72px',
      title: 'Tamanho da fonte',
      options: ['10', '11', '12', '12.5', '14', '16', '18', '20', '24', '28'].map((s) => ({
        value: s,
        label: `${s} px`,
      })),
      onChange: (v) => applyStyleToSelection({ fontSize: v === '12.5' ? undefined : Number(v) }),
    });

    // Formatação (Negrito, Itálico, Sublinhado, Tachado)
    const boldBtn = mkIconBtn('bold', 'Negrito', Boolean(curStyle.bold), () =>
      applyStyleToSelection({ bold: !curStyle.bold })
    );
    const italicBtn = mkIconBtn('italic', 'Itálico', Boolean(curStyle.italic), () =>
      applyStyleToSelection({ italic: !curStyle.italic })
    );
    const underBtn = mkIconBtn('underline', 'Sublinhado', Boolean(curStyle.underline), () =>
      applyStyleToSelection({ underline: !curStyle.underline })
    );
    const strikeBtn = mkIconBtn('strike', 'Tachado', Boolean(curStyle.strike), () =>
      applyStyleToSelection({ strike: !curStyle.strike })
    );

    // Cores de texto (foreground) e fundo (background)
    const fgPicker = createColorPicker({
      value: curStyle.color || '#fcfcfa',
      label: 'A',
      title: 'Cor do texto da célula (foreground)',
      allowTransparent: false,
      onChange: (col) => applyStyleToSelection({ color: col }),
    });
    const bgPicker = createColorPicker({
      value: curStyle.bg || 'transparent',
      label: 'Fundo',
      title: 'Cor de fundo da célula (background)',
      allowTransparent: true,
      onChange: (col) => applyStyleToSelection({ bg: col === 'transparent' ? undefined : col }),
    });

    // Alinhamento
    const alignL = mkIconBtn('alignLeft', 'Alinhar à esquerda', curStyle.align === 'left', () =>
      applyStyleToSelection({ align: 'left' })
    );
    const alignC = mkIconBtn('alignCenter', 'Centralizar', curStyle.align === 'center', () =>
      applyStyleToSelection({ align: 'center' })
    );
    const alignR = mkIconBtn('alignRight', 'Alinhar à direita', curStyle.align === 'right', () =>
      applyStyleToSelection({ align: 'right' })
    );

    const numFmtOptions = NUMBER_FORMATS.map((f) =>
      f.separator ? { separator: true } : { value: f.id, label: f.label }
    );
    const numFmtSel = createCustomSelect({
      value: curStyle.numFormat || 'auto',
      width: '164px',
      title: 'Tipo numérico / formato da célula',
      options: numFmtOptions,
      onChange: (v) =>
        applyStyleToSelection({
          numFormat: v === 'auto' ? undefined : v,
          decimals: v === 'auto' || v === 'text' ? undefined : curStyle.decimals,
        }),
    });

    const curFmt = curStyle.numFormat || 'auto';
    const brlBtn = mkTbBtn(
      '',
      'R$',
      curFmt === 'currency_brl',
      () => applyStyleToSelection({ numFormat: curFmt === 'currency_brl' ? undefined : 'currency_brl' }),
      'Formatar seleção como Moeda (R$)'
    );
    const pctBtn = mkTbBtn(
      '',
      '%',
      curFmt === 'percent',
      () => applyStyleToSelection({ numFormat: curFmt === 'percent' ? undefined : 'percent' }),
      'Formatar seleção como Porcentagem (%)'
    );
    const decMinusBtn = mkTbBtn('', '.0−', false, () => adjustDecimals(-1), 'Diminuir casas decimais');
    const decPlusBtn = mkTbBtn('', '.0+', false, () => adjustDecimals(1), 'Aumentar casas decimais');

    const clearFmtBtn = mkIconBtn('refresh', 'Limpar formatação da seleção', false, clearSelectionStyles);

    // Linhas alternadas (aplicadas somente às células selecionadas)
    const zebraInfo = getSelectionZebraInfo();
    const zebraBtn = mkTbBtn(
      'list',
      'Linhas alternadas',
      zebraInfo.any,
      toggleZebraOnSelection,
      'Aplicar ou remover cores alternadas apenas nas células selecionadas'
    );

    const zebraColorPicker = zebraInfo.any
      ? createColorPicker({
          value: zebraInfo.zebraColor || 'transparent',
          label: '',
          title: 'Cor das linhas alternadas nas células selecionadas',
          allowTransparent: true,
          onChange: applyZebraColorToSelection,
        })
      : null;

    const wrapBtn = mkTbBtn(
      '',
      'Quebra',
      Boolean(curStyle.wrapText),
      () => applyStyleToSelection({ wrapText: !curStyle.wrapText }),
      'Ativar/desativar quebra automática de texto na célula'
    );
    const mergeBtn = mkTbBtn(
      '',
      'Mesclar',
      Boolean((sheet.merges || []).some((m) => sel.r1 >= m.r1 && sel.r1 <= m.r2 && sel.c1 >= m.c1 && sel.c1 <= m.c2)),
      toggleMergeSelection,
      'Mesclar ou desmesclar células selecionadas'
    );
    const borderBtn = mkTbBtn(
      '',
      'Bordas',
      Boolean(curStyle.borders && Object.keys(curStyle.borders).length),
      toggleBorderSelection,
      'Aplicar ou remover bordas na seleção'
    );

    toolbar.append(
      formulasBtn,
      sep(),
      fontSel,
      manageFontsBtn,
      sizeSel,
      sep(),
      boldBtn,
      italicBtn,
      underBtn,
      strikeBtn,
      fgPicker,
      bgPicker,
      borderBtn,
      sep(),
      numFmtSel,
      brlBtn,
      pctBtn,
      decMinusBtn,
      decPlusBtn,
      sep(),
      alignL,
      alignC,
      alignR,
      wrapBtn,
      mergeBtn,
      clearFmtBtn,
      sep(),
      zebraBtn
    );
    if (zebraColorPicker) toolbar.appendChild(zebraColorPicker);

    toolbar.append(
      sep(),
      mkTbBtn('plus', '+ Linha', false, () => { getActiveSheet().rows += 5; saveNow(true); renderGrid(); }),
      mkTbBtn('plus', '+ Coluna', false, () => { getActiveSheet().cols += 2; saveNow(true); renderGrid(); }),
      sep(),
      mkTbBtn('chart', 'Gráficos', sidePanel === 'charts', () => togglePanel('charts')),
      mkTbBtn('filter', `Filtros${(getActiveSheet().filters || []).length ? ` (${getActiveSheet().filters.length})` : ''}`, sidePanel === 'filters', () => togglePanel('filters')),
      mkTbBtn('pivot', 'Tabela Dinâmica', sidePanel === 'pivot', () => togglePanel('pivot'))
    );
  };

  // Barra de fórmulas
  const formulaBar = document.createElement('div');
  formulaBar.className = 'sheet-formula-bar';
  const cellRefBadge = document.createElement('span');
  cellRefBadge.className = 'formula-cell-ref';
  cellRefBadge.textContent = 'A1';
  const fxLbl = document.createElement('span');
  fxLbl.className = 'formula-fx-label';
  fxLbl.textContent = 'fx';
  const formulaInput = document.createElement('input');
  formulaInput.type = 'text';
  formulaInput.className = 'formula-input';
  formulaInput.placeholder = 'Valor ou fórmula (ex: =SOMA(A1:A5)) — clique em células para inserir referências';
  formulaBar.append(cellRefBadge, fxLbl, formulaInput);

  // Split principal (Grid + Painel Lateral)
  const split = document.createElement('div');
  split.className = 'sheet-main-split';
  const gridScroll = document.createElement('div');
  gridScroll.className = 'sheet-grid-scroll';
  const sideEl = document.createElement('aside');
  sideEl.className = 'sheet-side-panel';
  sideEl.style.display = 'none';
  split.append(gridScroll, sideEl);

  // Abas inferiores
  const tabsBar = document.createElement('div');
  tabsBar.className = 'sheet-tabs-bar';

  // Helper: verifica se a linha é visível (oculta + filtros avançados)
  const getVisibleRowIndices = (sheet, ev) => {
    const filters = sheet.filters || [];
    const hidden = sheet.hiddenRows || {};
    const indices = [];
    for (let r = 0; r < sheet.rows; r++) {
      if (hidden[r]) continue;
      if (r === 0 || !filters.length) {
        indices.push(r);
        continue;
      }
      const matchFn = (f) => {
        const colIdx = Number(f.col);
        const raw = ev.getDisplay(sheet, cellKey(r, colIdx));
        const val = String(raw || '').toLowerCase();
        const target = String(f.value || '').toLowerCase();
        const numR = parseFloat(String(raw).replace(',', '.'));
        const numT = parseFloat(String(f.value).replace(',', '.'));
        switch (f.op) {
          case 'contains': return val.includes(target);
          case 'equals': return val === target;
          case 'neq': return val !== target;
          case 'gt': return !Number.isNaN(numR) && !Number.isNaN(numT) && numR > numT;
          case 'lt': return !Number.isNaN(numR) && !Number.isNaN(numT) && numR < numT;
          case 'notempty': return val.trim() !== '';
          case 'empty': return val.trim() === '';
          default: return true;
        }
      };
      const pass = sheet.filterMatch === 'any' ? filters.some(matchFn) : filters.every(matchFn);
      if (pass) indices.push(r);
    }
    return indices;
  };

  // Destaca células referenciadas pela fórmula atual
  const updateFormulaHighlights = (formulaStr) => {
    gridScroll.querySelectorAll('.sheet-cell').forEach((td) => {
      td.classList.remove('is-ref-1', 'is-ref-2', 'is-ref-3', 'is-ref-4');
    });
    if (!formulaStr || !formulaStr.startsWith('=')) return;
    const refs = extractRefsFromFormula(formulaStr);
    const activeName = getActiveSheet().name.toLowerCase();
    refs.forEach((ref, idx) => {
      if (ref.sheetName && ref.sheetName.toLowerCase() !== activeName) return;
      const p = parseRangeRef(ref.range);
      if (!p) return;
      const cls = `is-ref-${(idx % 4) + 1}`;
      for (let r = p.r1; r <= p.r2; r++) {
        for (let c = p.c1; c <= p.c2; c++) {
          const td = gridScroll.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
          if (td) td.classList.add(cls);
        }
      }
    });
  };

  const syncFormulaBar = () => {
    const sheet = getActiveSheet();
    const k = cellKey(sel.r1, sel.c1);
    const rng = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
    cellRefBadge.textContent = rng;
    formulaInput.value = sheet.cells[k] ?? '';
    updateFormulaHighlights(formulaInput.value);
  };

  const commitCellValue = (r, c, value) => {
    const sheet = getActiveSheet();
    const k = cellKey(r, c);
    if (value === '' || value === null || value === undefined) {
      delete sheet.cells[k];
    } else {
      const str = String(value).trim();
      const curStyle = sheet.styles?.[k] || {};
      if (!str.startsWith('=') && curStyle.numFormat !== 'text') {
        let detectedFmt = null;
        if (/^-?R\$\s*[\d.,]+$/i.test(str) || /^R\$\s*-[\d.,]+$/i.test(str)) detectedFmt = 'currency_brl';
        else if (/^-?US\$\s*[\d.,]+$/i.test(str) || /^US\$\s*-[\d.,]+$/i.test(str)) detectedFmt = 'currency_usd';
        else if (/^-?€\s*[\d.,]+$/.test(str) || /^€\s*-[\d.,]+$/.test(str)) detectedFmt = 'currency_eur';
        else if (/^-?£\s*[\d.,]+$/.test(str) || /^£\s*-[\d.,]+$/.test(str)) detectedFmt = 'currency_gbp';
        else if (/^[-+]?[\d.,]+\s*%$/.test(str)) detectedFmt = 'percent';

        if (detectedFmt) {
          const parsed = parseFormattedNumber(str);
          if (!Number.isNaN(parsed)) {
            sheet.cells[k] = String(parsed);
            if (!curStyle.numFormat) {
              if (!sheet.styles) sheet.styles = {};
              sheet.styles[k] = { ...curStyle, numFormat: detectedFmt };
            }
            debouncedSave();
            return;
          }
        }
      }
      sheet.cells[k] = value;
    }
    debouncedSave();
  };

  const insertPickedRef = (refStr) => {
    const pos = formulaInput.selectionStart ?? formulaInput.value.length;
    const before = formulaInput.value.slice(0, pos);
    const after = formulaInput.value.slice(formulaInput.selectionEnd ?? pos);
    const cleanedBefore = before.replace(/\$?[A-Za-z]+\$?\d+(?::\$?[A-Za-z]+\$?\d+)?$/, (m) => {
      return isFormulaPicking ? '' : m;
    });
    const nextVal = cleanedBefore + refStr + after;
    formulaInput.value = nextVal;
    const nextPos = (cleanedBefore + refStr).length;
    formulaInput.focus();
    formulaInput.setSelectionRange(nextPos, nextPos);
    isFormulaPicking = true;
    updateFormulaHighlights(nextVal);
  };

  const shouldPickRef = () => {
    const val = formulaInput.value;
    if (!val.startsWith('=')) return false;
    const focused = document.activeElement === formulaInput;
    if (!focused && !isFormulaPicking) return false;
    if (isFormulaPicking) return true;
    const pos = formulaInput.selectionStart ?? val.length;
    const before = val.slice(0, pos).trimEnd();
    return /[=(;,+\-*/^&<>]$/.test(before);
  };

  const mapBorderCss = (b) => {
    if (!b || !b.style) return '';
    const s = String(b.style).toLowerCase();
    const color = b.color || '#766d77';
    if (s === 'medium' || s === 'mediumdashed') return `2px ${s.includes('dashed') ? 'dashed' : 'solid'} ${color}`;
    if (s === 'thick') return `3px solid ${color}`;
    if (s === 'dashed' || s === 'dashdot' || s === 'slantdashdot') return `1px dashed ${color}`;
    if (s === 'dotted') return `1px dotted ${color}`;
    if (s === 'double') return `3px double ${color}`;
    return `1px solid ${color}`;
  };

  // Render Grade principal com estilos individuais, mesclas, larguras e bordas
  const renderGrid = () => {
    const sheet = getActiveSheet();
    const ev = evaluateWorkbook(wb);
    const visibleRows = getVisibleRowIndices(sheet, ev);
    const visibleRowSet = new Set(visibleRows);
    const allFonts = getAllFontOptions();
    const stylesMap = sheet.styles || {};
    const colWidths = sheet.colWidths || {};
    const rowHeights = sheet.rowHeights || {};

    // Mapa de células mescladas
    const mergeOrigin = new Map();
    const mergeCovered = new Set();
    (sheet.merges || []).forEach((m) => {
      const r1 = Math.max(0, Math.min(m.r1, m.r2));
      const r2 = Math.min(sheet.rows - 1, Math.max(m.r1, m.r2));
      const c1 = Math.max(0, Math.min(m.c1, m.c2));
      const c2 = Math.min(sheet.cols - 1, Math.max(m.c1, m.c2));
      if (r1 === r2 && c1 === c2) return;
      let visOriginR = -1;
      let visRowSpan = 0;
      for (let rr = r1; rr <= r2; rr++) {
        if (visibleRowSet.has(rr)) {
          if (visOriginR === -1) visOriginR = rr;
          visRowSpan++;
        }
      }
      if (visOriginR === -1) return;
      mergeOrigin.set(`${visOriginR},${c1}`, {
        rowspan: visRowSpan,
        colspan: c2 - c1 + 1,
        r1, c1, r2, c2,
      });
      for (let rr = r1; rr <= r2; rr++) {
        for (let cc = c1; cc <= c2; cc++) {
          if (rr !== visOriginR || cc !== c1) mergeCovered.add(`${rr},${cc}`);
        }
      }
    });

    const table = document.createElement('table');
    table.className = 'sheet-table';

    const colgroup = document.createElement('colgroup');
    const rowNumCol = document.createElement('col');
    rowNumCol.style.width = '44px';
    colgroup.appendChild(rowNumCol);
    const colEls = [];
    for (let c = 0; c < sheet.cols; c++) {
      const colEl = document.createElement('col');
      colEl.style.width = `${colWidths[c] || 112}px`;
      colgroup.appendChild(colEl);
      colEls.push(colEl);
    }
    table.appendChild(colgroup);

    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);

    const thead = document.createElement('thead');
    const hRow = document.createElement('tr');
    const corner = document.createElement('th');
    const isAllSelected = minR === 0 && maxR === sheet.rows - 1 && minC === 0 && maxC === sheet.cols - 1;
    corner.className = `corner-hdr${isAllSelected ? ' is-hdr-selected' : ''}`;
    corner.title = 'Selecionar toda a planilha';
    corner.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (editingCell) finishCellEdit(true);
      if (shouldPickRef()) {
        e.preventDefault();
        insertPickedRef(rangeToString(0, 0, sheet.rows - 1, sheet.cols - 1));
        return;
      }
      sel = { r1: 0, c1: 0, r2: sheet.rows - 1, c2: sheet.cols - 1 };
      updateSelectionClasses();
      syncFormulaBar();
      renderToolbar();
    });
    hRow.appendChild(corner);

    for (let c = 0; c < sheet.cols; c++) {
      const th = document.createElement('th');
      th.className = `col-hdr${c >= minC && c <= maxC ? ' is-hdr-selected' : ''}`;
      th.dataset.col = String(c);
      th.textContent = indexToCol(c);
      th.title = `Selecionar coluna ${indexToCol(c)}`;

      const resizer = document.createElement('div');
      resizer.className = 'sheet-col-resizer';
      resizer.title = 'Arraste para ajustar largura da coluna';
      resizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = colWidths[c] || 112;
        const onMove = (me) => {
          const nextW = Math.max(46, Math.min(520, Math.round(startW + (me.clientX - startX))));
          if (!sheet.colWidths) sheet.colWidths = {};
          sheet.colWidths[c] = nextW;
          colEls[c].style.width = `${nextW}px`;
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          saveNow(true);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
      th.appendChild(resizer);

      th.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target === resizer) return;
        if (shouldPickRef()) {
          e.preventDefault();
          formulaColDragStart = c;
          insertPickedRef(rangeToString(0, c, sheet.rows - 1, c));
          return;
        }
        if (editingCell) finishCellEdit(true);
        isSelecting = true;
        selectionDragMode = 'col';
        sel = e.shiftKey
          ? { r1: 0, c1: sel.c1, r2: sheet.rows - 1, c2: c }
          : { r1: 0, c1: c, r2: sheet.rows - 1, c2: c };
        updateSelectionClasses();
        syncFormulaBar();
        renderToolbar();
      });
      th.addEventListener('mouseenter', () => {
        if (formulaColDragStart !== null) {
          insertPickedRef(rangeToString(0, formulaColDragStart, sheet.rows - 1, c));
          return;
        }
        if (isSelecting && selectionDragMode === 'col') {
          sel.c2 = c;
          updateSelectionClasses();
          cellRefBadge.textContent = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
        }
      });
      hRow.appendChild(th);
    }
    thead.appendChild(hRow);

    const tbody = document.createElement('tbody');

    visibleRows.forEach((r) => {
      const tr = document.createElement('tr');
      if (rowHeights[r]) tr.style.height = `${rowHeights[r]}px`;
      const rHdr = document.createElement('th');
      rHdr.className = `row-hdr${r >= minR && r <= maxR ? ' is-hdr-selected' : ''}`;
      rHdr.dataset.row = String(r);
      rHdr.textContent = String(r + 1);
      rHdr.title = `Selecionar linha ${r + 1}`;
      rHdr.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        if (shouldPickRef()) {
          e.preventDefault();
          formulaRowDragStart = r;
          insertPickedRef(rangeToString(r, 0, r, sheet.cols - 1));
          return;
        }
        if (editingCell) finishCellEdit(true);
        isSelecting = true;
        selectionDragMode = 'row';
        sel = e.shiftKey
          ? { r1: sel.r1, c1: 0, r2: r, c2: sheet.cols - 1 }
          : { r1: r, c1: 0, r2: r, c2: sheet.cols - 1 };
        updateSelectionClasses();
        syncFormulaBar();
        renderToolbar();
      });
      rHdr.addEventListener('mouseenter', () => {
        if (formulaRowDragStart !== null) {
          insertPickedRef(rangeToString(formulaRowDragStart, 0, r, sheet.cols - 1));
          return;
        }
        if (isSelecting && selectionDragMode === 'row') {
          sel.r2 = r;
          updateSelectionClasses();
          cellRefBadge.textContent = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
        }
      });
      tr.appendChild(rHdr);

      for (let c = 0; c < sheet.cols; c++) {
        if (mergeCovered.has(`${r},${c}`)) continue;

        const td = document.createElement('td');
        td.className = 'sheet-cell';
        td.dataset.r = String(r);
        td.dataset.c = String(c);

        const mInfo = mergeOrigin.get(`${r},${c}`);
        if (mInfo) {
          if (mInfo.rowspan > 1) td.rowSpan = mInfo.rowspan;
          if (mInfo.colspan > 1) td.colSpan = mInfo.colspan;
        }

        const k = cellKey(r, c);
        const st = stylesMap[k] || {};
        const val = ev.getValue(sheet, k);
        const disp = ev.getDisplay(sheet, k);
        td.textContent = disp;
        if (typeof val === 'number' && st.numFormat !== 'text') td.classList.add('is-num');
        if (typeof disp === 'string' && disp.startsWith('#')) td.classList.add('is-error');
        if (st.wrapText) td.classList.add('is-wrap');

        // Linhas alternadas apenas nas células selecionadas que receberam a formatação
        if (st.zebra === 'alt' && !st.bg) {
          if (st.zebraColor) {
            td.style.backgroundColor = st.zebraColor;
          } else {
            td.classList.add('is-zebra');
          }
        }

        // Estilos customizados por célula
        if (st.fontFamily) {
          const found = allFonts.find((f) => f.id === st.fontFamily);
          td.style.fontFamily = found ? found.family : st.fontFamily;
        }
        if (st.fontSize) td.style.fontSize = `${st.fontSize}px`;
        if (st.bold) td.style.fontWeight = '700';
        if (st.italic) td.style.fontStyle = 'italic';
        const decos = [];
        if (st.underline) decos.push('underline');
        if (st.strike) decos.push('line-through');
        if (decos.length) td.style.textDecoration = decos.join(' ');
        if (st.align) td.style.textAlign = st.align;
        if (st.vAlign) td.style.verticalAlign = st.vAlign;
        if (st.color) td.style.color = st.color;
        if (st.bg) td.style.backgroundColor = st.bg;

        if (st.borders) {
          if (st.borders.top) td.style.borderTop = mapBorderCss(st.borders.top);
          if (st.borders.right) td.style.borderRight = mapBorderCss(st.borders.right);
          if (st.borders.bottom) td.style.borderBottom = mapBorderCss(st.borders.bottom);
          if (st.borders.left) td.style.borderLeft = mapBorderCss(st.borders.left);
        }

        if (r >= minR && r <= maxR && c >= minC && c <= maxC) td.classList.add('is-in-range');
        if (r === sel.r1 && c === sel.c1) td.classList.add('is-active');

        td.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          if (shouldPickRef()) {
            e.preventDefault();
            formulaDragStart = { r, c };
            insertPickedRef(cellKey(r, c));
            return;
          }
          if (editingCell) finishCellEdit(true);
          isSelecting = true;
          selectionDragMode = 'cell';
          sel = mInfo
            ? { r1: mInfo.r1, c1: mInfo.c1, r2: mInfo.r2, c2: mInfo.c2 }
            : { r1: r, c1: c, r2: r, c2: c };
          updateSelectionClasses();
          syncFormulaBar();
          renderToolbar();
        });

        td.addEventListener('mouseenter', () => {
          if (formulaDragStart) {
            insertPickedRef(rangeToString(formulaDragStart.r, formulaDragStart.c, r, c));
            return;
          }
          if (isSelecting && selectionDragMode === 'cell') {
            sel.r2 = r;
            sel.c2 = c;
            updateSelectionClasses();
            cellRefBadge.textContent = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
          }
        });

        td.addEventListener('dblclick', () => startCellEdit(r, c));
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    gridScroll.innerHTML = '';
    gridScroll.appendChild(table);
    updateFormulaHighlights(formulaInput.value);
  };

  const onMouseUp = () => {
    isSelecting = false;
    selectionDragMode = null;
    formulaDragStart = null;
    formulaColDragStart = null;
    formulaRowDragStart = null;
  };
  document.addEventListener('mouseup', onMouseUp);

  const updateSelectionClasses = () => {
    const sheet = getActiveSheet();
    const minR = Math.min(sel.r1, sel.r2);
    const maxR = Math.max(sel.r1, sel.r2);
    const minC = Math.min(sel.c1, sel.c2);
    const maxC = Math.max(sel.c1, sel.c2);
    gridScroll.querySelectorAll('.sheet-cell').forEach((td) => {
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);
      td.classList.toggle('is-in-range', r >= minR && r <= maxR && c >= minC && c <= maxC);
      td.classList.toggle('is-active', r === sel.r1 && c === sel.c1);
    });
    const corner = gridScroll.querySelector('th.corner-hdr');
    if (corner) {
      corner.classList.toggle(
        'is-hdr-selected',
        minR === 0 && maxR === sheet.rows - 1 && minC === 0 && maxC === sheet.cols - 1
      );
    }
    gridScroll.querySelectorAll('th.col-hdr').forEach((th) => {
      const c = Number(th.dataset.col);
      th.classList.toggle('is-hdr-selected', c >= minC && c <= maxC);
    });
    gridScroll.querySelectorAll('th.row-hdr').forEach((th) => {
      const r = Number(th.dataset.row);
      th.classList.toggle('is-hdr-selected', r >= minR && r <= maxR);
    });
  };

  const startCellEdit = (r, c, initialChar = null) => {
    const td = gridScroll.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    if (!td) return;
    editingCell = { r, c };
    const sheet = getActiveSheet();
    const k = cellKey(r, c);
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'sheet-cell-editor';
    input.value = initialChar !== null ? initialChar : (sheet.cells[k] ?? '');
    td.appendChild(input);
    input.focus();
    if (initialChar === null) input.select();
    input.addEventListener('input', () => {
      formulaInput.value = input.value;
      updateFormulaHighlights(input.value);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitCellValue(r, c, input.value);
        editingCell = null;
        sel = { r1: Math.min(sheet.rows - 1, r + 1), c1: c, r2: Math.min(sheet.rows - 1, r + 1), c2: c };
        renderGrid();
        syncFormulaBar();
        renderToolbar();
        if (sidePanel) renderSidePanel();
      } else if (e.key === 'Escape') {
        editingCell = null;
        renderGrid();
        syncFormulaBar();
      }
    });
    input.addEventListener('blur', () => {
      if (!editingCell) return;
      commitCellValue(r, c, input.value);
      editingCell = null;
      renderGrid();
      syncFormulaBar();
      if (sidePanel) renderSidePanel();
    });
  };

  const finishCellEdit = (save) => {
    const inp = gridScroll.querySelector('.sheet-cell-editor');
    if (inp && editingCell && save) {
      commitCellValue(editingCell.r, editingCell.c, inp.value);
    }
    editingCell = null;
    if (inp) inp.remove();
  };

  formulaInput.addEventListener('input', () => {
    isFormulaPicking = false;
    updateFormulaHighlights(formulaInput.value);
  });
  formulaInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      isFormulaPicking = false;
      commitCellValue(sel.r1, sel.c1, formulaInput.value);
      const sheet = getActiveSheet();
      sel = { r1: Math.min(sheet.rows - 1, sel.r1 + 1), c1: sel.c1, r2: Math.min(sheet.rows - 1, sel.r1 + 1), c2: sel.c1 };
      renderGrid();
      syncFormulaBar();
      renderToolbar();
      if (sidePanel) renderSidePanel();
    } else if (e.key === 'Escape') {
      isFormulaPicking = false;
      syncFormulaBar();
      formulaInput.blur();
    }
  });

  // Painéis laterais (Gráficos, Filtros Avançados, Tabela Dinâmica)
  const renderSidePanel = () => {
    if (!sidePanel) {
      sideEl.style.display = 'none';
      return;
    }
    sideEl.style.display = 'flex';
    sideEl.innerHTML = '';

    const pHdr = document.createElement('div');
    pHdr.className = 'panel-header';
    const titles = { charts: 'Gráficos Automáticos', filters: 'Filtros Avançados', pivot: 'Tabela Dinâmica' };
    pHdr.innerHTML = `<span>${titles[sidePanel]}</span>`;
    const closeB = document.createElement('button');
    closeB.type = 'button';
    closeB.className = 'btn-icon btn-sm';
    closeB.innerHTML = icon('close', 'icon-sm');
    closeB.addEventListener('click', () => { sidePanel = null; renderToolbar(); renderSidePanel(); });
    pHdr.appendChild(closeB);

    const pBody = document.createElement('div');
    pBody.className = 'panel-body';
    sideEl.append(pHdr, pBody);

    const sheet = getActiveSheet();

    if (sidePanel === 'charts') {
      const rng = rangeToString(sel.r1, sel.c1, sel.r2, sel.c2);
      const form = document.createElement('div');
      form.className = 'chart-card';
      const titleIn = document.createElement('input');
      titleIn.className = 'input input-sm';
      titleIn.placeholder = 'Título do gráfico';
      titleIn.value = `Gráfico ${wb.charts.length + 1}`;
      const rangeIn = document.createElement('input');
      rangeIn.className = 'input input-sm mono';
      rangeIn.value = rng.includes(':') ? rng : 'A1:C6';
      let chartType = 'bar';
      const typeSel = createCustomSelect({
        value: 'bar',
        width: '100%',
        options: [
          { value: 'bar', label: 'Barras' },
          { value: 'line', label: 'Linhas' },
          { value: 'area', label: 'Área' },
          { value: 'pie', label: 'Pizza' },
        ],
        onChange: (v) => { chartType = v; },
      });
      const createB = document.createElement('button');
      createB.type = 'button';
      createB.className = 'btn btn-sm btn-primary';
      createB.innerHTML = `${icon('plus', 'icon-sm')}<span>Criar gráfico da seleção</span>`;
      createB.addEventListener('click', () => {
        wb.charts.push({
          id: uid('chart'),
          title: titleIn.value.trim() || 'Gráfico',
          type: chartType,
          sheetId: sheet.id,
          range: rangeIn.value.trim().toUpperCase(),
          hasHeader: true,
        });
        saveNow(true);
        renderSidePanel();
        showToast('Gráfico criado! Agora ele pode ser referenciado em Documentos e Slides.', { type: 'success' });
      });
      form.innerHTML = '<div class="field-label">Novo gráfico SVG</div>';
      form.append(titleIn, rangeIn, typeSel, createB);
      pBody.appendChild(form);

      if (!wb.charts.length) {
        pBody.innerHTML += '<div class="info-box">Selecione um intervalo com dados (ex: A1:C6) e clique em Criar gráfico.</div>';
      } else {
        wb.charts.forEach((ch) => {
          const card = document.createElement('div');
          card.className = 'chart-card';
          const top = document.createElement('div');
          top.style.display = 'flex';
          top.style.justifyContent = 'space-between';
          top.style.alignItems = 'center';
          top.innerHTML = `<span style="font-size:12px;font-weight:600;">${escapeHtml(ch.title)} · <span class="mono" style="color:var(--text-muted);">${escapeHtml(ch.range)}</span></span>`;
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'btn-icon btn-sm is-danger';
          del.innerHTML = icon('trash', 'icon-sm');
          del.addEventListener('click', () => {
            wb.charts = wb.charts.filter((x) => x.id !== ch.id);
            saveNow(true);
            renderSidePanel();
          });
          top.appendChild(del);
          const svgBox = document.createElement('div');
          svgBox.innerHTML = renderChartSvg(wb, ch, { width: 320, height: 185, lightBg: false });
          card.append(top, svgBox);
          pBody.appendChild(card);
        });
      }
    } else if (sidePanel === 'filters') {
      if (!Array.isArray(sheet.filters)) sheet.filters = [];
      const ev = evaluateWorkbook(wb);
      const colOpts = [];
      for (let c = 0; c < sheet.cols; c++) {
        const hdr = ev.getDisplay(sheet, cellKey(0, c));
        colOpts.push({ value: String(c), label: hdr ? `${indexToCol(c)} — ${hdr}` : `Coluna ${indexToCol(c)}` });
      }

      const matchRow = document.createElement('div');
      matchRow.className = 'field';
      matchRow.innerHTML = '<label class="field-label">Combinar regras com</label>';
      matchRow.appendChild(
        createCustomSelect({
          value: sheet.filterMatch || 'all',
          width: '100%',
          options: [
            { value: 'all', label: 'Todas as regras (E)' },
            { value: 'any', label: 'Qualquer regra (OU)' },
          ],
          onChange: (v) => { sheet.filterMatch = v; saveNow(true); renderGrid(); },
        })
      );
      pBody.appendChild(matchRow);

      sheet.filters.forEach((f, idx) => {
        const card = document.createElement('div');
        card.className = 'chart-card';
        const colS = createCustomSelect({
          value: String(f.col),
          width: '100%',
          options: colOpts,
          onChange: (v) => { f.col = v; saveNow(true); renderGrid(); },
        });
        const opS = createCustomSelect({
          value: f.op,
          width: '100%',
          options: [
            { value: 'contains', label: 'Contém' },
            { value: 'equals', label: 'Igual a' },
            { value: 'neq', label: 'Diferente de' },
            { value: 'gt', label: 'Maior que (>)' },
            { value: 'lt', label: 'Menor que (<)' },
            { value: 'notempty', label: 'Não vazio' },
            { value: 'empty', label: 'Vazio' },
          ],
          onChange: (v) => { f.op = v; saveNow(true); renderGrid(); },
        });
        const valIn = document.createElement('input');
        valIn.className = 'input input-sm';
        valIn.placeholder = 'Valor do filtro...';
        valIn.value = f.value || '';
        valIn.addEventListener('input', () => { f.value = valIn.value; debouncedSave(); renderGrid(); });
        const rem = document.createElement('button');
        rem.type = 'button';
        rem.className = 'btn btn-sm btn-danger';
        rem.textContent = 'Remover regra';
        rem.addEventListener('click', () => {
          sheet.filters.splice(idx, 1);
          saveNow(true);
          renderToolbar();
          renderGrid();
          renderSidePanel();
        });
        card.append(colS, opS, valIn, rem);
        pBody.appendChild(card);
      });

      const addB = document.createElement('button');
      addB.type = 'button';
      addB.className = 'btn btn-sm btn-primary';
      addB.innerHTML = `${icon('plus', 'icon-sm')}<span>Adicionar regra de filtro</span>`;
      addB.addEventListener('click', () => {
        sheet.filters.push({ col: '0', op: 'contains', value: '' });
        saveNow(true);
        renderToolbar();
        renderSidePanel();
      });
      pBody.appendChild(addB);
    } else if (sidePanel === 'pivot') {
      const ev = evaluateWorkbook(wb);
      const colOpts = [];
      let maxR = 0;
      for (let c = 0; c < sheet.cols; c++) {
        const hdr = ev.getDisplay(sheet, cellKey(0, c));
        if (hdr) colOpts.push({ value: String(c), label: `${indexToCol(c)} — ${hdr}` });
      }
      Object.keys(sheet.cells || {}).forEach((k) => {
        const p = parseRangeRef(k);
        if (p && p.r2 > maxR) maxR = p.r2;
      });
      if (!wb.pivot) wb.pivot = { rowField: '0', colField: '', valField: colOpts[1]?.value || '0', agg: 'SUM' };
      const pv = wb.pivot;

      const buildPivotMatrix = () => {
        const rCol = Number(pv.rowField || 0);
        const cCol = pv.colField !== '' && pv.colField !== undefined ? Number(pv.colField) : null;
        const vCol = Number(pv.valField || 0);
        const rowKeys = new Set();
        const colKeys = new Set();
        const buckets = new Map();

        for (let r = 1; r <= maxR; r++) {
          const rk = ev.getDisplay(sheet, cellKey(r, rCol)).trim();
          if (!rk || rk.toLowerCase() === 'total' || rk.toLowerCase() === 'média') continue;
          const ck = cCol !== null ? (ev.getDisplay(sheet, cellKey(r, cCol)).trim() || '(vazio)') : 'Valor';
          const numRaw = ev.getValue(sheet, cellKey(r, vCol));
          const num = typeof numRaw === 'number' ? numRaw : parseFloat(String(numRaw).replace(',', '.'));
          rowKeys.add(rk);
          colKeys.add(ck);
          const bk = `${rk}|||${ck}`;
          if (!buckets.has(bk)) buckets.set(bk, []);
          buckets.get(bk).push(Number.isNaN(num) ? 0 : num);
        }

        const aggVal = (arr) => {
          if (!arr || !arr.length) return 0;
          if (pv.agg === 'COUNT') return arr.length;
          if (pv.agg === 'AVG') return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100;
          if (pv.agg === 'MIN') return Math.min(...arr);
          if (pv.agg === 'MAX') return Math.max(...arr);
          return Math.round(arr.reduce((a, b) => a + b, 0) * 100) / 100;
        };

        return {
          rows: Array.from(rowKeys),
          cols: Array.from(colKeys),
          get: (rk, ck) => aggVal(buckets.get(`${rk}|||${ck}`)),
        };
      };

      const field = (lbl, el) => {
        const d = document.createElement('div');
        d.className = 'field';
        d.innerHTML = `<label class="field-label">${lbl}</label>`;
        d.appendChild(el);
        return d;
      };

      const outBox = document.createElement('div');
      const renderPivotTable = () => {
        const m = buildPivotMatrix();
        if (!m.rows.length) {
          outBox.innerHTML = '<div class="info-box">Adicione cabeçalhos na linha 1 e dados nas linhas seguintes para montar a tabela dinâmica.</div>';
          return;
        }
        let html = `<table class="pivot-table"><thead><tr><th>${escapeHtml(colOpts.find((o) => o.value === String(pv.rowField))?.label || 'Linha')}</th>`;
        m.cols.forEach((c) => { html += `<th>${escapeHtml(c)}</th>`; });
        html += '<th>Total</th></tr></thead><tbody>';
        m.rows.forEach((rk) => {
          let sum = 0;
          html += `<tr><td><strong>${escapeHtml(rk)}</strong></td>`;
          m.cols.forEach((ck) => {
            const v = m.get(rk, ck);
            sum += v;
            html += `<td class="num">${v}</td>`;
          });
          html += `<td class="num"><strong>${Math.round(sum * 100) / 100}</strong></td></tr>`;
        });
        html += '</tbody></table>';
        outBox.innerHTML = html;
      };

      pBody.append(
        field('Linhas (agrupar por)', createCustomSelect({ value: String(pv.rowField), width: '100%', options: colOpts.length ? colOpts : [{ value: '0', label: 'A' }], onChange: (v) => { pv.rowField = v; saveNow(true); renderPivotTable(); } })),
        field('Colunas (opcional)', createCustomSelect({ value: String(pv.colField || ''), width: '100%', options: [{ value: '', label: '(Nenhuma)' }, ...colOpts], onChange: (v) => { pv.colField = v; saveNow(true); renderPivotTable(); } })),
        field('Valores', createCustomSelect({ value: String(pv.valField), width: '100%', options: colOpts.length ? colOpts : [{ value: '0', label: 'A' }], onChange: (v) => { pv.valField = v; saveNow(true); renderPivotTable(); } })),
        field('Agregação', createCustomSelect({
          value: pv.agg || 'SUM',
          width: '100%',
          options: [
            { value: 'SUM', label: 'Soma' },
            { value: 'AVG', label: 'Média' },
            { value: 'COUNT', label: 'Contagem' },
            { value: 'MIN', label: 'Mínimo' },
            { value: 'MAX', label: 'Máximo' },
          ],
          onChange: (v) => { pv.agg = v; saveNow(true); renderPivotTable(); },
        })),
        outBox
      );

      const materializeBtn = document.createElement('button');
      materializeBtn.type = 'button';
      materializeBtn.className = 'btn btn-sm btn-primary';
      materializeBtn.textContent = 'Salvar em nova aba';
      materializeBtn.addEventListener('click', () => {
        const m = buildPivotMatrix();
        const cells = { A1: 'Grupo' };
        m.cols.forEach((ck, i) => { cells[cellKey(0, i + 1)] = ck; });
        cells[cellKey(0, m.cols.length + 1)] = 'Total';
        m.rows.forEach((rk, ri) => {
          cells[cellKey(ri + 1, 0)] = rk;
          let sum = 0;
          m.cols.forEach((ck, ci) => {
            const v = m.get(rk, ck);
            sum += v;
            cells[cellKey(ri + 1, ci + 1)] = String(v);
          });
          cells[cellKey(ri + 1, m.cols.length + 1)] = String(Math.round(sum * 100) / 100);
        });
        const pivotStyles = {};
        const totalPivotCols = m.cols.length + 1;
        for (let r = 0; r <= m.rows.length; r++) {
          const role = r % 2 === 1 ? 'alt' : 'base';
          for (let c = 0; c <= totalPivotCols; c++) {
            pivotStyles[cellKey(r, c)] = { zebra: role };
          }
        }
        const newSheet = { id: uid('aba'), name: `Dinâmica ${wb.sheets.length + 1}`, rows: Math.max(20, m.rows.length + 5), cols: Math.max(10, m.cols.length + 3), cells, styles: pivotStyles, filters: [], filterMatch: 'all' };
        wb.sheets.push(newSheet);
        activeSheetId = newSheet.id;
        saveNow(true);
        renderTabs();
        renderToolbar();
        renderGrid();
        showToast('Tabela dinâmica salva em nova aba.', { type: 'success' });
      });
      pBody.appendChild(materializeBtn);
      renderPivotTable();
    }
  };

  // Render Abas Inferiores
  const renderTabs = () => {
    tabsBar.innerHTML = '';
    wb.sheets.forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sheet-tab${s.id === activeSheetId ? ' is-active' : ''}`;
      btn.textContent = s.name;
      btn.addEventListener('click', () => {
        activeSheetId = s.id;
        sel = { r1: 0, c1: 0, r2: 0, c2: 0 };
        renderTabs();
        renderToolbar();
        renderGrid();
        syncFormulaBar();
        if (sidePanel) renderSidePanel();
      });
      btn.addEventListener('dblclick', () => {
        openPromptModal({
          title: 'Renomear Aba',
          label: 'Nome da aba',
          initialValue: s.name,
          onSubmit: (v) => { s.name = v; saveNow(true); renderTabs(); },
        });
      });
      tabsBar.appendChild(btn);
    });

    const addTab = document.createElement('button');
    addTab.type = 'button';
    addTab.className = 'btn-icon btn-sm';
    addTab.title = 'Adicionar nova aba';
    addTab.innerHTML = icon('plus', 'icon-sm');
    addTab.addEventListener('click', () => {
      const ns = { id: uid('aba'), name: `Aba ${wb.sheets.length + 1}`, rows: 30, cols: 12, cells: {}, styles: {}, filters: [], filterMatch: 'all' };
      wb.sheets.push(ns);
      activeSheetId = ns.id;
      saveNow(true);
      renderTabs();
      renderToolbar();
      renderGrid();
      syncFormulaBar();
    });
    tabsBar.appendChild(addTab);

    if (wb.sheets.length > 1) {
      const delTab = document.createElement('button');
      delTab.type = 'button';
      delTab.className = 'btn-icon btn-sm is-danger';
      delTab.title = 'Excluir aba atual';
      delTab.innerHTML = icon('trash', 'icon-sm');
      delTab.addEventListener('click', () => {
        openConfirmModal({
          title: 'Excluir aba',
          message: `Excluir permanentemente a aba "${getActiveSheet().name}"?`,
          confirmLabel: 'Excluir',
          danger: true,
          onConfirm: () => {
            wb.sheets = wb.sheets.filter((x) => x.id !== activeSheetId);
            activeSheetId = wb.sheets[0].id;
            saveNow(true);
            renderTabs();
            renderToolbar();
            renderGrid();
            syncFormulaBar();
          },
        });
      });
      tabsBar.appendChild(delTab);
    }
  };

  // Importar CSV
  const handleImport = async () => {
    const f = await pickFile('.csv,.txt');
    if (!f) return;
    try {
      const imported = await importSpreadsheetFile(f);
      const importedSheets = Array.isArray(imported) ? imported : (imported.sheets || []);
      const importedCharts = Array.isArray(imported?.charts) ? imported.charts : [];
      const importedNames = imported?.definedNames || {};

      const isOnlyBlankDefault =
        wb.sheets.length === 1 &&
        wb.sheets[0].name === 'Planilha 1' &&
        Object.keys(wb.sheets[0].cells || {}).length === 0 &&
        Object.keys(wb.sheets[0].styles || {}).length === 0;
      if (isOnlyBlankDefault && importedSheets.length) {
        wb.sheets = [];
      }

      const sheetIdMap = new Map();
      let firstNewId = null;

      importedSheets.forEach((s) => {
        const newId = uid('aba');
        if (s.id) sheetIdMap.set(s.id, newId);
        if (!firstNewId) firstNewId = newId;
        wb.sheets.push({
          id: newId,
          name: s.name,
          rows: s.rows,
          cols: s.cols,
          cells: s.cells || {},
          styles: s.styles || {},
          colWidths: s.colWidths || {},
          rowHeights: s.rowHeights || {},
          hiddenRows: s.hiddenRows || {},
          merges: s.merges || [],
          frozenRows: s.frozenRows || 0,
          frozenCols: s.frozenCols || 0,
          filters: s.filters || [],
          filterMatch: s.filterMatch || 'all',
        });
      });

      if (Object.keys(importedNames).length) {
        wb.definedNames = { ...(wb.definedNames || {}), ...importedNames };
      }

      if (importedCharts.length) {
        importedCharts.forEach((ch) => {
          wb.charts.push({
            ...ch,
            id: uid('chart'),
            sheetId: sheetIdMap.get(ch.sheetId) || firstNewId || wb.sheets[0]?.id,
          });
        });
      }

      activeSheetId = firstNewId || wb.sheets[wb.sheets.length - 1].id;
      sel = { r1: 0, c1: 0, r2: 0, c2: 0 };
      saveNow(true);
      renderTabs();
      renderToolbar();
      renderGrid();
      syncFormulaBar();
      if (sidePanel) renderSidePanel();
      const chartNote = importedCharts.length ? ` e ${importedCharts.length} ${importedCharts.length === 1 ? 'gráfico' : 'gráficos'}` : '';
      showToast(
        `${importedSheets.length} ${importedSheets.length === 1 ? 'aba' : 'abas'}${chartNote} com formatação preservada.`,
        { type: 'success' }
      );
    } catch (err) {
      showToast(err.message || 'Falha ao importar arquivo.', { type: 'error' });
    }
  };

  const workspace = document.createElement('div');
  workspace.className = 'sheet-workspace';
  workspace.append(formulaBar, split, tabsBar);

  shell.append(header, toolbar, workspace);

  renderToolbar();
  renderGrid();
  syncFormulaBar();
  renderTabs();

  const handleKeyDown = (e) => {
    if (e.target.closest('input, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const sheet = getActiveSheet();

    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(false); return; }
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); applyStyleToSelection({ bold: !getCellStyle(sel.r1, sel.c1).bold }); return; }
    if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); applyStyleToSelection({ italic: !getCellStyle(sel.r1, sel.c1).italic }); return; }
    if (mod && e.key.toLowerCase() === 'u') { e.preventDefault(); applyStyleToSelection({ underline: !getCellStyle(sel.r1, sel.c1).underline }); return; }
    if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); togglePanel('charts'); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); togglePanel('filters'); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); togglePanel('pivot'); return; }
    if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); exportPdf(); return; }
    if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); saveNow(true); onBack(); return; }

    if (e.key === 'ArrowUp') { e.preventDefault(); sel = { r1: Math.max(0, sel.r1 - 1), c1: sel.c1, r2: Math.max(0, sel.r1 - 1), c2: sel.c1 }; updateSelectionClasses(); syncFormulaBar(); renderToolbar(); }
    else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); sel = { r1: Math.min(sheet.rows - 1, sel.r1 + 1), c1: sel.c1, r2: Math.min(sheet.rows - 1, sel.r1 + 1), c2: sel.c1 }; updateSelectionClasses(); syncFormulaBar(); renderToolbar(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); sel = { r1: sel.r1, c1: Math.max(0, sel.c1 - 1), r2: sel.r1, c2: Math.max(0, sel.c1 - 1) }; updateSelectionClasses(); syncFormulaBar(); renderToolbar(); }
    else if (e.key === 'ArrowRight' || e.key === 'Tab') { e.preventDefault(); sel = { r1: sel.r1, c1: Math.min(sheet.cols - 1, sel.c1 + 1), r2: sel.r1, c2: Math.min(sheet.cols - 1, sel.c1 + 1) }; updateSelectionClasses(); syncFormulaBar(); renderToolbar(); }
    else if (e.key === 'F2') { e.preventDefault(); startCellEdit(sel.r1, sel.c1); }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const minR = Math.min(sel.r1, sel.r2);
      const maxR = Math.max(sel.r1, sel.r2);
      const minC = Math.min(sel.c1, sel.c2);
      const maxC = Math.max(sel.c1, sel.c2);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          delete sheet.cells[cellKey(r, c)];
        }
      }
      saveNow(true);
      renderGrid();
      syncFormulaBar();
      if (sidePanel) renderSidePanel();
    } else if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      startCellEdit(sel.r1, sel.c1, e.key);
    }
  };

  return {
    el: shell,
    handleKeyDown,
    destroy() {
      document.removeEventListener('mouseup', onMouseUp);
      saveNow(true);
    },
  };
}
