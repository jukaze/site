// Editor de Documentos — páginas A4 reais com paginação automática, tabelas contidas,
// formatação rica, fontes customizadas, símbolos matemáticos, referências e exportação PDF binário.

import { icon } from '../core/icons.js';
import { debounce, escapeHtml, sanitizeSvg, pickFile, readFileAsDataUrl, readFileAsText } from '../core/utils.js';
import { getAllFontOptions } from '../core/fonts.js';
import { exportDocumentToPdf } from '../core/pdfExport.js';
import { hydrateAllEmbeddedRefs } from '../core/references.js';
import { updateItem, createItem } from '../core/store.js';
import { buildFileHeader } from './FileHeader.js';
import { createCustomSelect, createColorPicker } from './UIControls.js';
import {
  openMathModal,
  openReferenceModal,
  openAssetPickerModal,
  openPromptModal,
  openShortcutsModal,
  openFontsModal,
} from './Modals.js';
import { showToast } from './Toast.js';

export function createDocEditor(file, { onBack, onTrash, onToggleTheme, onOpenFile }) {
  const shell = document.createElement('div');
  shell.className = 'editor-shell';

  const pagesStack = document.createElement('div');
  pagesStack.className = 'doc-pages-stack';

  const outlinePanel = document.createElement('aside');
  outlinePanel.className = 'doc-outline-panel';

  let currentFontId = file.content?.fontFamily || 'sys-sans';
  let savedRange = null;
  let activePage = null;
  let isPaginating = false;

  const getPages = () => Array.from(pagesStack.querySelectorAll('.doc-a4-page'));

  const fontOptions = () => getAllFontOptions();

  const normalizeFontToken = (str) =>
    String(str || '')
      .toLowerCase()
      .replace(/["']/g, '')
      .split(',')[0]
      .trim();

  const matchFontOptionFromStyle = (cssFontFamily) => {
    if (!cssFontFamily) return null;
    const raw = String(cssFontFamily).toLowerCase();
    const first = normalizeFontToken(cssFontFamily);
    const opts = fontOptions();
    for (const opt of opts) {
      if (normalizeFontToken(opt.family) === first) return opt.id;
    }
    if (raw.includes('monospace') || raw.includes('courier') || raw.includes('consolas') || raw.includes('menlo')) {
      return raw.includes('courier') ? 'sys-courier' : 'sys-mono';
    }
    if (raw.includes('georgia')) return 'sys-georgia';
    if (raw.includes('times new roman')) return 'sys-times';
    if (raw.includes('serif') && !raw.includes('sans-serif')) return 'sys-serif';
    if (raw.includes('trebuchet')) return 'sys-trebuchet';
    if (raw.includes('verdana')) return 'sys-verdana';
    if (raw.includes('arial')) return 'sys-arial';
    return null;
  };

  const detectFontIdForNode = (node) => {
    const opts = fontOptions();
    const validIds = new Set(opts.map((o) => o.id));
    let cur = node?.nodeType === 1 ? node : node?.parentElement;
    while (cur && cur !== pagesStack && !cur.classList?.contains('doc-a4-page')) {
      const explicitId = cur.getAttribute?.('data-font-id');
      if (explicitId && validIds.has(explicitId)) return explicitId;
      const styled = matchFontOptionFromStyle(cur.style?.fontFamily);
      if (styled && validIds.has(styled)) return styled;
      if (cur.tagName === 'CODE' || cur.tagName === 'PRE') return 'sys-mono';
      cur = cur.parentElement;
    }
    return validIds.has(currentFontId) ? currentFontId : 'sys-sans';
  };

  const detectSelectionFontId = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && pagesStack.contains(sel.anchorNode)) {
      return detectFontIdForNode(sel.anchorNode);
    }
    if (savedRange && pagesStack.contains(savedRange.startContainer)) {
      return detectFontIdForNode(savedRange.startContainer);
    }
    return currentFontId;
  };

  const getResolvedFontFamily = (fontId = currentFontId) => {
    const opts = fontOptions();
    const found = opts.find((o) => o.id === fontId) || opts[0];
    return found.family;
  };

  const applyFontToPages = () => {
    const fam = getResolvedFontFamily(currentFontId);
    getPages().forEach((pg) => {
      pg.style.fontFamily = fam;
    });
  };

  const updatePageMetaLabels = () => {
    const pages = getPages();
    pages.forEach((pg, i) => {
      const meta = pg.parentElement?.querySelector('.doc-a4-page-meta');
      if (meta) meta.textContent = `Folha A4 · Página ${i + 1} de ${pages.length}`;
    });
  };

  const createA4Page = () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'doc-a4-wrapper';

    const page = document.createElement('div');
    page.className = 'doc-a4-page';
    page.contentEditable = 'true';
    page.spellcheck = true;
    page.style.fontFamily = getResolvedFontFamily();

    const meta = document.createElement('div');
    meta.className = 'doc-a4-page-meta';
    meta.textContent = 'Folha A4';

    page.addEventListener('focus', () => {
      activePage = page;
    });
    page.addEventListener('mouseup', () => {
      activePage = page;
      saveSelection();
    });
    page.addEventListener('keyup', () => {
      activePage = page;
      saveSelection();
    });
    page.addEventListener('input', () => {
      if (isPaginating) return;
      activePage = page;
      debouncedPaginateAndSave();
    });
    page.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace') {
        const sel = window.getSelection();
        const pages = getPages();
        const pIdx = pages.indexOf(page);
        if (
          pIdx > 0 &&
          sel &&
          sel.isCollapsed &&
          sel.anchorOffset === 0 &&
          (sel.anchorNode === page || sel.anchorNode === page.firstChild || (sel.anchorNode?.parentNode === page.firstChild && sel.anchorNode === page.firstChild?.firstChild))
        ) {
          const prev = pages[pIdx - 1];
          if (page.textContent.trim() === '' && !page.querySelector('img, svg, table, .embedded-ref-block')) {
            e.preventDefault();
            const range = document.createRange();
            range.selectNodeContents(prev);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
            prev.focus();
            page.parentElement.remove();
            updatePageMetaLabels();
            debouncedSave();
          }
        }
      }
    });

    wrapper.append(page, meta);
    pagesStack.appendChild(wrapper);
    return page;
  };

  // Paginação automática A4: move qualquer bloco que ultrapasse a margem inferior para a próxima folha
  const paginateA4 = () => {
    if (isPaginating) return;
    isPaginating = true;
    try {
      // Preserva referência do nó onde o cursor está
      const sel = window.getSelection();
      let anchorEl = null;
      let anchorOffset = 0;
      if (sel && sel.rangeCount > 0 && pagesStack.contains(sel.anchorNode)) {
        anchorEl = sel.anchorNode;
        anchorOffset = sel.anchorOffset;
      }

      const ensureNextPage = (idx) => {
        const all = getPages();
        if (idx < all.length) return all[idx];
        return createA4Page();
      };

      const isOverflowing = (pg) => {
        const style = getComputedStyle(pg);
        const padBottom = parseFloat(style.paddingBottom) || 56;
        const limitY = pg.getBoundingClientRect().top + pg.clientHeight - padBottom;
        const kids = Array.from(pg.children);
        if (kids.length <= 1) return false;
        const last = kids[kids.length - 1];
        const lastBottom = last.getBoundingClientRect().bottom;
        return lastBottom > limitY + 1 || pg.scrollHeight > pg.clientHeight + 2;
      };

      // Passo 1: empurra blocos excedentes para a página seguinte
      let i = 0;
      let safety = 0;
      while (i < getPages().length && safety < 200) {
        safety++;
        const pg = getPages()[i];
        // Garante que nós de texto soltos virem parágrafos para poderem ser paginados
        Array.from(pg.childNodes).forEach((n) => {
          if (n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0) {
            const p = document.createElement('p');
            pg.insertBefore(p, n);
            p.appendChild(n);
          }
        });

        while (isOverflowing(pg) && pg.children.length > 1) {
          const nextPg = ensureNextPage(i + 1);
          const moveNode = pg.lastElementChild;
          if (!moveNode) break;
          nextPg.insertBefore(moveNode, nextPg.firstChild);
        }
        i++;
      }

      // Passo 2: puxa blocos da próxima página se couberem na atual
      const pagesNow = getPages();
      for (let j = 0; j < pagesNow.length - 1; j++) {
        const cur = pagesNow[j];
        const next = pagesNow[j + 1];
        while (next.firstElementChild) {
          const candidate = next.firstElementChild;
          cur.appendChild(candidate);
          if (isOverflowing(cur)) {
            next.insertBefore(candidate, next.firstChild);
            break;
          }
        }
      }

      // Remove páginas finais totalmente vazias (sempre mantém ao menos 1)
      while (getPages().length > 1) {
        const all = getPages();
        const last = all[all.length - 1];
        const hasMedia = last.querySelector('img, svg, table, .embedded-ref-block, .doc-math-block');
        if (!hasMedia && last.textContent.trim() === '') {
          last.parentElement.remove();
        } else {
          break;
        }
      }

      updatePageMetaLabels();

      // Restaura cursor caso o elemento tenha migrado de folha
      if (anchorEl && pagesStack.contains(anchorEl)) {
        try {
          const range = document.createRange();
          const maxOff = anchorEl.nodeType === Node.TEXT_NODE ? anchorEl.length : anchorEl.childNodes.length;
          range.setStart(anchorEl, Math.min(anchorOffset, maxOff));
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        } catch {
          // ignora se o nó foi mesclado
        }
      }
    } finally {
      isPaginating = false;
    }
  };

  const getCleanHtml = () => {
    const parts = [];
    getPages().forEach((pg) => {
      const clone = pg.cloneNode(true);
      clone.querySelectorAll('.embedded-ref-block').forEach((el) => {
        el.innerHTML = '';
      });
      clone.querySelectorAll('span[data-font-id]').forEach((sp) => {
        const raw = sp.textContent || '';
        if (raw === '\u200B' && !sp.querySelector('img, svg, br')) {
          sp.remove();
        } else if (raw.includes('\u200B')) {
          const walker = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT);
          let tNode;
          while ((tNode = walker.nextNode())) {
            if (tNode.nodeValue.includes('\u200B')) {
              tNode.nodeValue = tNode.nodeValue.replace(/\u200B/g, '');
            }
          }
        }
      });
      parts.push(clone.innerHTML);
    });
    return parts.join('\n');
  };

  const getFullRenderedHtml = () => {
    return getPages().map((pg) => pg.innerHTML).join('\n').replace(/\u200B/g, '');
  };

  const saveNow = (silent = false) => {
    try {
      updateItem(file.id, {
        content: {
          fontFamily: currentFontId,
          html: getCleanHtml(),
        },
      });
      if (!silent) showToast('Documento salvo.', { type: 'success', duration: 1500 });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const debouncedSave = debounce(() => {
    saveNow(true);
    renderOutline();
  }, 450);

  const debouncedPaginateAndSave = debounce(() => {
    paginateA4();
    saveNow(true);
    renderOutline();
  }, 220);

  let fontSelect;
  const syncFontSelectDisplay = () => {
    if (fontSelect && typeof fontSelect.setValue === 'function') {
      fontSelect.setValue(detectSelectionFontId());
    }
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && pagesStack.contains(sel.anchorNode)) {
      const candidatePage = sel.anchorNode.nodeType === 1
        ? sel.anchorNode.closest('.doc-a4-page')
        : sel.anchorNode.parentElement?.closest('.doc-a4-page');
      if (candidatePage && !candidatePage.querySelector('.embedded-ref-block')?.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
        activePage = candidatePage;
      }
      syncFontSelectDisplay();
    }
  };

  const restoreSelection = () => {
    let target = activePage && pagesStack.contains(activePage) ? activePage : getPages()[0];
    if (savedRange && pagesStack.contains(savedRange.startContainer)) {
      const containerPage =
        savedRange.startContainer.nodeType === 1
          ? savedRange.startContainer.closest('.doc-a4-page')
          : savedRange.startContainer.parentElement?.closest('.doc-a4-page');
      if (containerPage) target = containerPage;
    }
    if (target) target.focus();
    if (savedRange && pagesStack.contains(savedRange.startContainer)) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  };

  const hydratePagesRefs = () => {
    getPages().forEach((pg) => {
      hydrateAllEmbeddedRefs(pg, {
        onOpenSource: (id) => onOpenFile(id),
        onChange: () => {
          paginateA4();
          saveNow(true);
          renderOutline();
        },
      });
    });
  };

  const insertHtmlAtCursor = (html) => {
    restoreSelection();
    document.execCommand('insertHTML', false, html);
    hydratePagesRefs();
    setTimeout(() => {
      paginateA4();
      saveNow(true);
      renderOutline();
    }, 30);
  };

  const exec = (cmd, val = null) => {
    restoreSelection();
    document.execCommand(cmd, false, val);
    debouncedPaginateAndSave();
  };

  const exportPdf = async () => {
    try {
      paginateA4();
      showToast('Gerando PDF A4...', { duration: 1500 });
      await exportDocumentToPdf(file.name, getPages(), { fontFamily: currentFontId });
      showToast('PDF exportado com sucesso!', { type: 'success' });
    } catch (err) {
      showToast(err?.message || 'Erro ao exportar PDF.', { type: 'error' });
    }
  };

  // Cabeçalho padrão
  const header = buildFileHeader(file, {
    onBack: () => { saveNow(true); onBack(); },
    onTrash: () => onTrash(file),
    onToggleTheme,
    onShowShortcuts: () => openShortcutsModal('doc'),
    onSave: () => saveNow(false),
    extraActions: [
      { label: 'Exportar PDF', icon: 'pdf', title: 'Exportar PDF (Ctrl+P)', primary: true, onClick: exportPdf },
    ],
  });

  // Barra de ferramentas com ícones SVG
  const toolbar = document.createElement('div');
  toolbar.className = 'editor-toolbar';

  const makeBtn = (ico, title, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-icon btn-sm';
    b.title = title;
    b.innerHTML = icon(ico, 'icon-sm');
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', onClick);
    return b;
  };
  const sep = () => {
    const s = document.createElement('div');
    s.className = 'tb-sep';
    return s;
  };

  const blockSelect = createCustomSelect({
    value: 'P',
    width: '116px',
    title: 'Estilo do bloco',
    options: [
      { value: 'P', label: 'Parágrafo' },
      { value: 'H1', label: 'Título 1' },
      { value: 'H2', label: 'Título 2' },
      { value: 'H3', label: 'Título 3' },
      { value: 'BLOCKQUOTE', label: 'Citação' },
      { value: 'PRE', label: 'Código' },
    ],
    onChange: (tag) => exec('formatBlock', tag),
  });
  blockSelect.addEventListener('mousedown', (e) => e.preventDefault());

  const applyFontSelection = (fontId) => {
    const opts = fontOptions();
    const opt = opts.find((o) => o.id === fontId) || opts[0];
    if (!opt) return;

    // Se o usuário ainda não clicou/selecionou nenhum trecho no editor, aplica como fonte base do documento
    if (!savedRange || !pagesStack.contains(savedRange.startContainer)) {
      currentFontId = opt.id;
      applyFontToPages();
      paginateA4();
      saveNow(true);
      syncFontSelectDisplay();
      return;
    }

    restoreSelection();
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

    if (!range || !pagesStack.contains(range.startContainer)) {
      currentFontId = opt.id;
      applyFontToPages();
      paginateA4();
      saveNow(true);
      syncFontSelectDisplay();
      return;
    }

    if (range.collapsed) {
      const anchorEl = range.startContainer.nodeType === 1
        ? range.startContainer
        : range.startContainer.parentElement;
      const blockEl = anchorEl?.closest('p, h1, h2, h3, blockquote, pre, li, td, th');
      const blockText = (blockEl?.textContent || '').replace(/\u200B/g, '').trim();

      // Bloco vazio: define diretamente no bloco para evitar span descartável antes de digitar
      if (blockEl && pagesStack.contains(blockEl) && !blockEl.classList.contains('doc-a4-page') && blockText === '' && !blockEl.querySelector('img, svg, table, .embedded-ref-block')) {
        blockEl.style.fontFamily = opt.family;
        blockEl.setAttribute('data-font-id', opt.id);
        const nextRange = document.createRange();
        nextRange.selectNodeContents(blockEl);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRange = nextRange.cloneRange();
      } else {
        // Cursor no meio de texto existente: cria trecho inline com o marcador zero-width
        const span = document.createElement('span');
        span.setAttribute('data-font-id', opt.id);
        span.style.fontFamily = opt.family;
        const zw = document.createTextNode('\u200B');
        span.appendChild(zw);
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStart(zw, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRange = nextRange.cloneRange();
      }
      paginateA4();
      saveNow(true);
      syncFontSelectDisplay();
      return;
    }

    // Há seleção explícita: aplica apenas ao trecho selecionado via sentinel execCommand
    const marker = `__escr_font_${Date.now().toString(36)}__`;
    try {
      document.execCommand('styleWithCSS', false, true);
    } catch {
      // ignora em navegadores sem suporte a styleWithCSS
    }
    document.execCommand('fontName', false, marker);

    const touched = [];
    getPages().forEach((pg) => {
      // Converte <font face="marker"> para <span data-font-id="..." style="font-family:...">
      pg.querySelectorAll('font[face]').forEach((fontEl) => {
        if ((fontEl.getAttribute('face') || '').includes(marker)) {
          const span = document.createElement('span');
          span.setAttribute('data-font-id', opt.id);
          span.style.fontFamily = opt.family;
          while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
          fontEl.replaceWith(span);
          touched.push(span);
        }
      });
      // Normaliza spans gerados com styleWithCSS
      pg.querySelectorAll('[style]').forEach((el) => {
        if ((el.style?.fontFamily || '').includes(marker)) {
          el.setAttribute('data-font-id', opt.id);
          el.style.fontFamily = opt.family;
          touched.push(el);
        }
      });
    });

    // Garante que nós internos dentro dos novos spans não mantenham outra fonte conflitante
    touched.forEach((el) => {
      el.querySelectorAll('[data-font-id], [style*="font-family"], font[face]').forEach((inner) => {
        inner.removeAttribute('data-font-id');
        if (inner.tagName === 'FONT') inner.removeAttribute('face');
        if (inner.style) inner.style.fontFamily = '';
      });
    });

    // Restaura a seleção abrangendo os trechos alterados para permitir novas edições imediatas
    if (touched.length > 0) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(touched[0]);
      nextRange.setEndAfter(touched[touched.length - 1]);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRange = nextRange.cloneRange();
    }

    paginateA4();
    saveNow(true);
    renderOutline();
    syncFontSelectDisplay();
  };

  const rebuildFontSelect = () => {
    const opts = fontOptions().map((f) => ({
      value: f.id,
      label: f.name,
      previewFont: f.family,
    }));
    const nextSel = createCustomSelect({
      value: detectSelectionFontId(),
      width: '164px',
      title: 'Fonte do trecho selecionado (ou cursor)',
      options: opts,
      onChange: (val) => applyFontSelection(val),
    });
    nextSel.addEventListener('mousedown', (e) => e.preventDefault());
    if (fontSelect && fontSelect.parentElement) {
      fontSelect.replaceWith(nextSel);
    }
    fontSelect = nextSel;
  };
  rebuildFontSelect();

  const sizeSelect = createCustomSelect({
    value: '3',
    width: '76px',
    title: 'Tamanho do texto',
    options: [
      { value: '1', label: '10 pt' },
      { value: '2', label: '12 pt' },
      { value: '3', label: '14 pt' },
      { value: '4', label: '16 pt' },
      { value: '5', label: '20 pt' },
      { value: '6', label: '26 pt' },
      { value: '7', label: '34 pt' },
    ],
    onChange: (v) => exec('fontSize', v),
  });

  const textColorPicker = createColorPicker({
    value: '#221f22',
    label: 'A',
    title: 'Cor do texto',
    allowTransparent: false,
    onChange: (col) => exec('foreColor', col),
  });

  const bgColorPicker = createColorPicker({
    value: '#ffd866',
    label: 'Marca',
    title: 'Cor de destaque',
    allowTransparent: true,
    onChange: (col) => exec('hiliteColor', col === 'transparent' ? 'transparent' : col),
  });

  const manageFontsBtn = makeBtn('font', 'Importar/Gerenciar fontes TTF/OTF/WOFF2', () =>
    openFontsModal({ onChange: rebuildFontSelect })
  );

  const openMath = () => {
    saveSelection();
    openMathModal({
      onInsertSymbol: (s) => insertHtmlAtCursor(`<span class="doc-math-inline" data-latex="${escapeHtml(s.tex)}">${escapeHtml(s.glyph)}</span>`),
      onInsertEquation: (eq) => insertHtmlAtCursor(`<div class="doc-math-block" data-latex="${escapeHtml(eq.tex)}">${escapeHtml(eq.unicode)}</div><p><br></p>`),
    });
  };

  const openInsertRef = () => {
    saveSelection();
    openReferenceModal({
      allowDocExcerpt: false,
      onInsert: (ref) => {
        if (ref.type === 'sheet-table') {
          insertHtmlAtCursor(`<div class="embedded-ref-block" contenteditable="false" data-ref-type="sheet-table" data-ref-id="${ref.refId}" data-ref-sheet="${ref.sheetId}" data-ref-range="${escapeHtml(ref.range)}"></div><p><br></p>`);
        } else if (ref.type === 'sheet-chart') {
          insertHtmlAtCursor(`<div class="embedded-ref-block" contenteditable="false" data-ref-type="sheet-chart" data-ref-id="${ref.refId}" data-ref-chart="${ref.chartId}"></div><p><br></p>`);
        }
        showToast('Referência vinculada inserida.', { type: 'success' });
      },
    });
  };

  const openInsertMedia = () => {
    saveSelection();
    openAssetPickerModal({
      onPick: (asset) => {
        if (asset.type === 'image') {
          insertHtmlAtCursor(`<p><img src="${asset.content?.dataUrl || ''}" data-asset-id="${asset.id}" alt="${escapeHtml(asset.name)}" style="max-width:100%;border-radius:3px;"/></p>`);
        } else {
          insertHtmlAtCursor(`<div class="doc-svg-wrap" data-asset-id="${asset.id}" style="display:flex;justify-content:center;">${sanitizeSvg(asset.content?.svg || '')}</div><p><br></p>`);
        }
      },
    });
  };

  const uploadLocalMedia = async () => {
    saveSelection();
    const f = await pickFile('image/*,.svg');
    if (!f) return;
    try {
      const isSvg = f.type === 'image/svg+xml' || f.name.toLowerCase().endsWith('.svg');
      if (isSvg) {
        const clean = sanitizeSvg(await readFileAsText(f));
        if (!clean) throw new Error('SVG inválido.');
        const saved = createItem({ name: f.name, type: 'svg', parentId: file.parentId, content: { svg: clean, mime: 'image/svg+xml' } });
        insertHtmlAtCursor(`<div class="doc-svg-wrap" data-asset-id="${saved.id}" style="display:flex;justify-content:center;">${clean}</div><p><br></p>`);
      } else {
        const dataUrl = await readFileAsDataUrl(f);
        const saved = createItem({ name: f.name, type: 'image', parentId: file.parentId, content: { dataUrl, mime: f.type || 'image/png' } });
        insertHtmlAtCursor(`<p><img src="${dataUrl}" data-asset-id="${saved.id}" alt="${escapeHtml(f.name)}" style="max-width:100%;"/></p>`);
      }
      showToast('Mídia inserida e salva na biblioteca.', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const insertTable = () => {
    saveSelection();
    const html = `<table><thead><tr><th>Coluna 1</th><th>Coluna 2</th><th>Coluna 3</th></tr></thead><tbody><tr><td>Dado 1</td><td>Dado 2</td><td>Dado 3</td></tr><tr><td>Dado 4</td><td>Dado 5</td><td>Dado 6</td></tr></tbody></table><p><br></p>`;
    insertHtmlAtCursor(html);
  };

  const insertLink = () => {
    saveSelection();
    openPromptModal({
      title: 'Inserir Link',
      label: 'Endereço URL',
      placeholder: 'https://exemplo.com',
      confirmLabel: 'Inserir',
      onSubmit: (url) => {
        if (!/^https?:\/\//i.test(url) && !url.startsWith('#')) {
          url = 'https://' + url;
        }
        exec('createLink', url);
      },
    });
  };

  const addManualPageBtn = makeBtn('plus', 'Adicionar nova folha A4', () => {
    const pg = createA4Page();
    pg.innerHTML = '<p><br></p>';
    updatePageMetaLabels();
    pg.focus();
    pg.scrollIntoView({ behavior: 'smooth', block: 'start' });
    saveNow(true);
    renderOutline();
  });

  toolbar.append(
    makeBtn('undo', 'Desfazer (Ctrl+Z)', () => exec('undo')),
    makeBtn('redo', 'Refazer (Ctrl+Y)', () => exec('redo')),
    sep(),
    blockSelect,
    fontSelect,
    manageFontsBtn,
    sizeSelect,
    sep(),
    makeBtn('bold', 'Negrito (Ctrl+B)', () => exec('bold')),
    makeBtn('italic', 'Itálico (Ctrl+I)', () => exec('italic')),
    makeBtn('underline', 'Sublinhado (Ctrl+U)', () => exec('underline')),
    makeBtn('strike', 'Tachado', () => exec('strikeThrough')),
    textColorPicker,
    bgColorPicker,
    sep(),
    makeBtn('alignLeft', 'Alinhar à esquerda', () => exec('justifyLeft')),
    makeBtn('alignCenter', 'Centralizar', () => exec('justifyCenter')),
    makeBtn('alignRight', 'Alinhar à direita', () => exec('justifyRight')),
    makeBtn('alignJustify', 'Justificar', () => exec('justifyFull')),
    sep(),
    makeBtn('ul', 'Lista com marcadores', () => exec('insertUnorderedList')),
    makeBtn('ol', 'Lista numerada', () => exec('insertOrderedList')),
    makeBtn('table', 'Inserir tabela simples', insertTable),
    makeBtn('link', 'Inserir link', insertLink),
    sep(),
    makeBtn('sigma', 'Símbolos matemáticos e equações LaTeX (Ctrl+M)', openMath),
    makeBtn('image', 'Inserir imagem ou SVG da biblioteca', openInsertMedia),
    makeBtn('upload', 'Importar imagem/SVG do computador', uploadLocalMedia),
    makeBtn('chart', 'Referenciar tabela ou gráfico de planilha (Ctrl+Shift+R)', openInsertRef),
    addManualPageBtn
  );

  // Sumário lateral e referências
  const renderOutline = () => {
    outlinePanel.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'field-label';
    head.textContent = 'Sumário';
    outlinePanel.appendChild(head);

    const headings = Array.from(pagesStack.querySelectorAll('h1, h2, h3'));
    if (!headings.length) {
      const p = document.createElement('div');
      p.style.fontSize = '11.5px';
      p.style.color = 'var(--text-muted)';
      p.textContent = 'Use Título 1, 2 ou 3 para montar o sumário.';
      outlinePanel.appendChild(p);
    } else {
      headings.forEach((h) => {
        const lvl = parseInt(h.tagName.slice(1), 10);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-item truncate';
        btn.style.height = '26px';
        btn.style.paddingLeft = `${(lvl - 1) * 12 + 8}px`;
        btn.style.fontSize = '12px';
        btn.textContent = h.textContent.trim() || '(sem título)';
        btn.addEventListener('click', () => h.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        outlinePanel.appendChild(btn);
      });
    }

    const refBlocks = Array.from(pagesStack.querySelectorAll('.embedded-ref-block'));
    if (refBlocks.length) {
      const rTitle = document.createElement('div');
      rTitle.className = 'field-label';
      rTitle.style.marginTop = '12px';
      rTitle.textContent = `Referências Ativas (${refBlocks.length})`;
      outlinePanel.appendChild(rTitle);

      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'btn btn-sm';
      refBtn.innerHTML = `${icon('refresh', 'icon-sm')}<span>Atualizar todas</span>`;
      refBtn.addEventListener('click', () => {
        hydratePagesRefs();
        paginateA4();
        showToast('Referências atualizadas.', { type: 'success', duration: 1800 });
      });
      outlinePanel.appendChild(refBtn);
    }

    const pagesCount = getPages().length;
    const text = getPages().map((pg) => (pg.innerText || '').replace(/\u200B/g, '').trim()).join(' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    const wc = document.createElement('div');
    wc.style.marginTop = 'auto';
    wc.style.fontSize = '11px';
    wc.style.color = 'var(--text-muted)';
    wc.textContent = `${pagesCount} ${pagesCount === 1 ? 'folha A4' : 'folhas A4'} · ${words} ${words === 1 ? 'palavra' : 'palavras'}`;
    outlinePanel.appendChild(wc);
  };

  // Inicialização do conteúdo dentro da primeira folha e paginação automática
  const firstPage = createA4Page();
  firstPage.innerHTML = file.content?.html || '<p><br></p>';
  activePage = firstPage;
  hydratePagesRefs();

  const canvasScroll = document.createElement('div');
  canvasScroll.className = 'doc-canvas-scroll';
  canvasScroll.appendChild(pagesStack);

  const workspace = document.createElement('div');
  workspace.className = 'doc-workspace';
  workspace.append(canvasScroll, outlinePanel);

  shell.append(header, toolbar, workspace);

  // Pagina assim que montado no DOM (com medidas reais de layout!)
  requestAnimationFrame(() => {
    paginateA4();
    renderOutline();
    setTimeout(() => {
      paginateA4();
      renderOutline();
    }, 150);
  });

  const onSelectionChange = () => {
    if (!shell.isConnected) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && pagesStack.contains(sel.anchorNode)) {
      saveSelection();
    }
  };
  document.addEventListener('selectionchange', onSelectionChange);

  const handleKeyDown = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveNow(false);
    } else if (mod && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      openMath();
    } else if (mod && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      exportPdf();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      openInsertRef();
    } else if (mod && e.key.toLowerCase() === 'h') {
      e.preventDefault();
      saveNow(true);
      onBack();
    }
  };

  return {
    el: shell,
    handleKeyDown,
    destroy() {
      document.removeEventListener('selectionchange', onSelectionChange);
      saveNow(true);
    },
  };
}
