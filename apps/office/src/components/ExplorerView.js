// Página Inicial — Explorador de Arquivos estilo desktop com árvore lateral,
// tabela/ícones ordenáveis, menu de botão direito e prévia reduzida ao passar o mouse.

import { icon, fileTypeIconName, fileTypeLabel } from '../core/icons.js';
import {
  escapeHtml,
  formatBytes,
  formatDateTime,
  formatShortDate,
  sanitizeSvg,
  pickFile,
  readFileAsDataUrl,
  readFileAsText,
} from '../core/utils.js';
import { getTheme } from '../core/theme.js';
import { getInstallState, onInstallChange, promptInstall, isOnline, onOnlineChange } from '../core/pwa.js';
import { getCustomFonts } from '../core/fonts.js';
import { evaluateWorkbook, cellKey } from '../core/formulas.js';
import { renderChartSvg } from '../core/chartSvg.js';
import {
  getActiveItems,
  getTrashedItems,
  getFolders,
  getFolderPath,
  getItemById,
  createItem,
  renameItem,
  moveItem,
  duplicateItem,
  toggleFavorite,
  trashItem,
  restoreItems,
  deletePermanently,
  emptyTrash,
  getStorageStats,
  getDetailedStorageStats,
} from '../core/store.js';
import { idbPutMeta } from '../core/idb.js';
import { createCustomSelect } from './UIControls.js';
import { openContextMenu } from './ContextMenu.js';
import {
  openConfirmModal,
  openPromptModal,
  openBackupModal,
  openFontsModal,
  openShortcutsModal,
  openAssetViewerModal,
} from './Modals.js';
import { showToast } from './Toast.js';

let explorerPrefs = { viewMode: 'table', sortBy: 'name', sortDir: 'asc' };

export function initExplorerPrefs(metaMap = null) {
  const saved = metaMap instanceof Map ? metaMap.get('explorer_prefs') : null;
  if (saved && typeof saved === 'object') {
    explorerPrefs = { viewMode: 'table', sortBy: 'name', sortDir: 'asc', ...saved };
  }
}

function loadPrefs() {
  return { ...explorerPrefs };
}

function savePrefs(p) {
  explorerPrefs = { ...explorerPrefs, ...p };
  idbPutMeta('explorer_prefs', explorerPrefs);
}

export function createExplorerView({ onOpenFile, onToggleTheme }) {
  const prefs = loadPrefs();
  const state = {
    section: 'folder', // 'folder' | 'favorites' | 'trash'
    currentFolderId: null,
    selectedId: null,
    search: '',
    expandedFolders: new Set(),
    clipboard: null, // { mode: 'copy'|'cut', id }
    viewMode: prefs.viewMode,
    sortBy: prefs.sortBy,
    sortDir: prefs.sortDir,
  };

  // Prévia flutuante ao passar o mouse
  const hoverCard = document.createElement('div');
  hoverCard.className = 'hover-preview-card';
  hoverCard.style.display = 'none';
  let hoverTimer = null;

  const hideHoverPreview = () => {
    clearTimeout(hoverTimer);
    hoverCard.style.display = 'none';
  };

  const buildPreviewHtml = (item, { compact = false } = {}) => {
    if (item.type === 'doc') {
      const html = item.content?.html || '';
      const clean = html.replace(
        /<div class="embedded-ref-block"[\s\S]*?<\/div>/g,
        '<div class="preview-ref-chip">[Referência vinculada]</div>'
      );
      const inner = clean.trim()
        ? clean
        : '<div style="color:#766d77;font-style:italic;">Documento em branco</div>';
      return compact
        ? `<div class="tile-doc-frame"><div class="hover-preview-doc is-compact">${inner}</div></div>`
        : `<div class="hover-preview-doc">${inner}</div>`;
    }
    if (item.type === 'sheet') {
      const sheet = item.content?.sheets?.[0];
      if (!sheet) return '<div style="color:var(--text-muted);font-size:11px;">Planilha vazia</div>';
      const ev = evaluateWorkbook(item.content);
      const cols = compact ? 3 : 4;
      const rows = compact ? 5 : 6;
      let colHdrs = '<tr><th></th>';
      for (let c = 0; c < cols; c++) colHdrs += `<th>${String.fromCharCode(65 + c)}</th>`;
      colHdrs += '</tr>';
      let tbl = `<table class="hover-preview-sheet"><thead>${colHdrs}</thead><tbody>`;
      for (let r = 0; r < rows; r++) {
        tbl += `<tr><th>${r + 1}</th>`;
        for (let c = 0; c < cols; c++) {
          const k = cellKey(r, c);
          const st = sheet.styles?.[k] || {};
          const val = ev.getDisplay(sheet, k);
          let bgStyle = '';
          if (st.bg && st.bg !== 'transparent') bgStyle = `background:${escapeHtml(st.bg)};`;
          else if (st.zebra === 'alt') bgStyle = `background:${escapeHtml(st.zebraColor || 'var(--bg-sidebar)')};`;
          const fgStyle = st.color ? `color:${escapeHtml(st.color)};` : '';
          tbl += `<td style="${bgStyle}${fgStyle}">${escapeHtml(val)}</td>`;
        }
        tbl += '</tr>';
      }
      tbl += '</tbody></table>';
      return tbl;
    }
    if (item.type === 'slide') {
      const slide = item.content?.slides?.[0];
      if (!slide) return '<div style="color:var(--text-muted);font-size:11px;">Slide vazio</div>';
      const fontScale = compact ? 0.19 : 0.28;
      const els = (slide.elements || [])
        .map((el) => {
          const left = (el.x / 960) * 100;
          const top = (el.y / 540) * 100;
          const w = (el.w / 960) * 100;
          const h = (el.h / 540) * 100;
          if (el.type === 'text') {
            return `<div style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;color:${escapeHtml(el.color || '#000')};font-size:${Math.max(4, Math.round((el.fontSize || 20) * fontScale))}px;font-weight:${escapeHtml(el.fontWeight || '400')};text-align:${escapeHtml(el.align || 'left')};overflow:hidden;line-height:1.15;white-space:pre-line;">${escapeHtml(el.text || '')}</div>`;
          }
          if (el.type === 'shape') {
            const br = el.shape === 'circle' ? '50%' : `${el.radius || 0}px`;
            return `<div style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;background:${escapeHtml(el.bg || '#ffd866')};border-radius:${br};"></div>`;
          }
          if (el.type === 'svg') {
            const asset = getItemById(el.refId);
            if (asset?.content?.svg) {
              return `<div style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;overflow:hidden;">${sanitizeSvg(asset.content.svg)}</div>`;
            }
          }
          if (el.type === 'image') {
            const asset = getItemById(el.refId);
            if (asset?.content?.dataUrl) {
              return `<img src="${asset.content.dataUrl}" style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;object-fit:contain;"/>`;
            }
          }
          if (el.type === 'sheet-chart') {
            const sheetFile = getItemById(el.refId);
            const chart = (sheetFile?.content?.charts || []).find((c) => c.id === el.chartId);
            if (sheetFile && chart) {
              return `<div style="position:absolute;left:${left}%;top:${top}%;width:${w}%;height:${h}%;overflow:hidden;">${renderChartSvg(sheetFile.content, chart, { width: compact ? 160 : 260, height: compact ? 92 : 150, lightBg: true })}</div>`;
            }
          }
          return '';
        })
        .join('');
      if (compact) {
        return `<div class="tile-slide-frame"><div class="tile-slide-canvas" style="background:${escapeHtml(slide.background || '#ffffff')};">${els}</div></div>`;
      }
      return `<div style="width:264px;height:148px;position:relative;background:${escapeHtml(slide.background || '#ffffff')};overflow:hidden;border:1px solid var(--border);">${els}</div>`;
    }
    if (item.type === 'image') {
      return `<img src="${item.content?.dataUrl || ''}" alt="${escapeHtml(item.name)}" style="width:100%;height:100%;object-fit:contain;"/>`;
    }
    if (item.type === 'svg') {
      return `<div class="svg-preview-box">${sanitizeSvg(item.content?.svg || '')}</div>`;
    }
    if (item.type === 'folder') {
      const count = getActiveItems().filter((x) => x.parentId === item.id).length;
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--text-muted);">${icon('folderOpen', 'icon-xl')}<span style="font-size:11.5px;">${count} ${count === 1 ? 'item' : 'itens'}</span></div>`;
    }
    return '';
  };

  const showHoverPreview = (item, clientX, clientY) => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverCard.innerHTML = `
        <div class="hover-preview-stage">${buildPreviewHtml(item)}</div>
        <div class="hover-preview-footer">
          <div class="hover-preview-title truncate">${escapeHtml(item.name)}</div>
          <div class="hover-preview-info">${fileTypeLabel(item.type)} · ${formatBytes(item.size)} · ${formatShortDate(item.updatedAt)}</div>
        </div>
      `;
      hoverCard.querySelectorAll('svg').forEach((s) => {
        s.style.maxWidth = '100%';
        s.style.maxHeight = '100%';
      });
      hoverCard.style.display = 'block';
      if (!hoverCard.parentElement) {
        (document.getElementById('overlay-root') || document.body).appendChild(hoverCard);
      }
      const w = 280;
      const h = 224;
      let left = clientX + 18;
      let top = clientY + 14;
      if (left + w > window.innerWidth - 10) left = Math.max(10, clientX - w - 18);
      if (top + h > window.innerHeight - 10) top = Math.max(10, window.innerHeight - h - 10);
      hoverCard.style.left = `${left}px`;
      hoverCard.style.top = `${top}px`;
    }, 320);
  };

  // DOM Principal
  const shell = document.createElement('div');
  shell.className = 'explorer-shell';

  // Sidebar
  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';

  const brand = document.createElement('div');
  brand.className = 'sidebar-brand';
  brand.innerHTML = `<div class="brand-mark"><img src="./icon.svg" alt="" width="22" height="22" style="border-radius:4px;"/><span>Escritório</span></div>`;
  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'btn-icon btn-sm';
  themeBtn.title = 'Alternar tema claro/escuro (Ctrl+Shift+L)';
  themeBtn.innerHTML = icon(getTheme() === 'dark' ? 'sun' : 'moon', 'icon-sm');
  themeBtn.addEventListener('click', () => {
    const next = onToggleTheme();
    themeBtn.innerHTML = icon(next === 'dark' ? 'sun' : 'moon', 'icon-sm');
  });
  brand.appendChild(themeBtn);

  const sideScroll = document.createElement('div');
  sideScroll.className = 'sidebar-scroll';

  const sideFooter = document.createElement('div');
  sideFooter.className = 'sidebar-footer';

  sidebar.append(brand, sideScroll, sideFooter);

  // Área Principal
  const main = document.createElement('main');
  main.className = 'explorer-main';

  const topbar = document.createElement('header');
  topbar.className = 'explorer-topbar';

  const toolbar = document.createElement('div');
  toolbar.className = 'explorer-toolbar';

  const content = document.createElement('div');
  content.className = 'explorer-content';

  main.append(topbar, toolbar, content);
  shell.append(sidebar, main);

  // Ações utilitárias
  const setSort = (by, dir) => {
    const sameField = state.sortBy === by;
    state.sortBy = by;
    state.sortDir = dir || (sameField && state.sortDir === 'asc' ? 'desc' : 'asc');
    savePrefs({ viewMode: state.viewMode, sortBy: state.sortBy, sortDir: state.sortDir });
    renderToolbar();
    renderList();
  };

  const setViewMode = (mode) => {
    state.viewMode = mode;
    savePrefs({ viewMode: state.viewMode, sortBy: state.sortBy, sortDir: state.sortDir });
    renderToolbar();
    renderList();
  };

  const createNewFolder = (parentId = state.currentFolderId) => {
    openPromptModal({
      title: 'Nova Pasta',
      label: 'Nome da pasta',
      initialValue: 'Nova Pasta',
      confirmLabel: 'Criar',
      onSubmit: (name) => {
        const f = createItem({ name, type: 'folder', parentId });
        if (parentId) state.expandedFolders.add(parentId);
        state.selectedId = f.id;
        renderAll();
        showToast(`Pasta "${name}" criada.`, { type: 'success' });
      },
    });
  };

  const createNewFile = (type, parentId = state.currentFolderId) => {
    const defaults = { doc: 'Novo Documento', sheet: 'Nova Planilha', slide: 'Nova Apresentação', svg: 'Novo Desenho.svg' };
    openPromptModal({
      title: `Criar ${fileTypeLabel(type)}`,
      label: 'Nome do arquivo',
      initialValue: defaults[type] || 'Novo Arquivo',
      confirmLabel: 'Criar e Abrir',
      onSubmit: (name) => {
        try {
          const item = createItem({ name, type, parentId });
          renderAll();
          onOpenFile(item.id);
        } catch (err) {
          showToast(err.message, { type: 'error' });
        }
      },
    });
  };

  const handleImportMedia = async (parentId = state.currentFolderId) => {
    const files = await pickFile('image/*,.svg', true);
    if (!files || !files.length) return;
    let ok = 0;
    for (const file of files) {
      try {
        const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
        if (isSvg) {
          const text = await readFileAsText(file);
          const clean = sanitizeSvg(text);
          if (!clean) throw new Error(`SVG inválido: ${file.name}`);
          createItem({ name: file.name, type: 'svg', parentId, content: { svg: clean, mime: 'image/svg+xml' } });
        } else {
          const dataUrl = await readFileAsDataUrl(file);
          createItem({ name: file.name, type: 'image', parentId, content: { dataUrl, mime: file.type || 'image/png' } });
        }
        ok++;
      } catch (err) {
        showToast(err.message || `Falha ao importar ${file.name}`, { type: 'error' });
      }
    }
    if (ok) {
      renderAll();
      showToast(`${ok} ${ok === 1 ? 'arquivo importado' : 'arquivos importados'} em base64/SVG.`, { type: 'success' });
    }
  };

  const handleRename = (item) => {
    if (!item) return;
    openPromptModal({
      title: 'Renomear',
      label: 'Novo nome',
      initialValue: item.name,
      confirmLabel: 'Renomear',
      onSubmit: (val) => {
        renameItem(item.id, val);
        renderAll();
      },
    });
  };

  const handleTrash = (item) => {
    if (!item) return;
    hideHoverPreview();
    const affected = trashItem(item.id);
    if (state.selectedId === item.id) state.selectedId = null;
    renderAll();
    showToast(`"${item.name}" movido para a lixeira.`, {
      actionLabel: 'Desfazer',
      onAction: () => {
        restoreItems(affected);
        renderAll();
      },
    });
  };

  const handlePaste = (targetFolderId = state.currentFolderId) => {
    if (!state.clipboard) return;
    const src = getItemById(state.clipboard.id);
    if (!src) {
      state.clipboard = null;
      return;
    }
    try {
      if (state.clipboard.mode === 'cut') {
        const moved = moveItem(src.id, targetFolderId);
        if (!moved) {
          showToast('Não é possível mover uma pasta para dentro dela mesma.', { type: 'warning' });
          return;
        }
        state.clipboard = null;
        showToast(`"${src.name}" movido.`, { type: 'success' });
      } else {
        if (src.type === 'folder') {
          showToast('Use Recortar para mover pastas ou copie arquivos individuais.', { type: 'warning' });
          return;
        }
        duplicateItem(src.id, targetFolderId);
        showToast(`Cópia de "${src.name}" colada.`, { type: 'success' });
      }
      renderAll();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const openExplorerMenu = (e, item = null) => {
    e.preventDefault();
    e.stopPropagation();
    hideHoverPreview();
    if (item) state.selectedId = item.id;

    if (state.section === 'trash' && item) {
      openContextMenu(e.clientX, e.clientY, [
        { label: 'Restaurar', icon: 'restore', action: () => { restoreItems(item.id); renderAll(); showToast('Item restaurado.', { type: 'success' }); } },
        { separator: true },
        {
          label: 'Excluir permanentemente',
          icon: 'trash',
          danger: true,
          action: () =>
            openConfirmModal({
              title: 'Excluir permanentemente',
              message: `Remover "${item.name}" definitivamente? Esta ação não pode ser desfeita.`,
              confirmLabel: 'Excluir',
              danger: true,
              onConfirm: () => { deletePermanently(item.id); renderAll(); },
            }),
        },
      ]);
      return;
    }

    const entries = [];
    if (item) {
      entries.push(
        {
          label: item.type === 'folder' ? 'Abrir pasta' : item.type === 'svg' ? 'Editar no Editor SVG' : 'Abrir',
          icon: item.type === 'folder' ? 'folderOpen' : fileTypeIconName(item.type),
          action: () => activateItem(item),
        },
        ...(item.type === 'svg'
          ? [{ label: 'Visualizar ampliado', icon: 'eye', action: () => openAssetViewerModal(item) }]
          : []),
        { separator: true },
        { label: 'Copiar', icon: 'copy', shortcut: 'Ctrl+C', action: () => { state.clipboard = { mode: 'copy', id: item.id }; showToast(`"${item.name}" copiado.`); } },
        { label: 'Recortar', icon: 'cut', shortcut: 'Ctrl+X', action: () => { state.clipboard = { mode: 'cut', id: item.id }; showToast(`"${item.name}" pronto para mover.`); } },
        { label: 'Renomear', icon: 'edit', shortcut: 'F2', action: () => handleRename(item) },
        {
          label: item.favorite ? 'Remover dos favoritos' : 'Favoritar',
          icon: item.favorite ? 'starFill' : 'star',
          action: () => { toggleFavorite(item.id); renderAll(); },
        },
        { separator: true }
      );
    } else {
      entries.push(
        { labelOnly: 'Novo' },
        { label: 'Nova Pasta', icon: 'folderPlus', action: () => createNewFolder() },
        { label: 'Documento', icon: 'doc', action: () => createNewFile('doc') },
        { label: 'Planilha', icon: 'sheet', action: () => createNewFile('sheet') },
        { label: 'Slides', icon: 'slide', action: () => createNewFile('slide') },
        { label: 'Desenho SVG', icon: 'svgFile', action: () => createNewFile('svg') },
        { label: 'Importar Imagem / SVG', icon: 'upload', action: () => handleImportMedia() },
        { separator: true }
      );
    }

    entries.push({
      label: 'Colar aqui',
      icon: 'paste',
      shortcut: 'Ctrl+V',
      disabled: !state.clipboard,
      action: () => handlePaste(item?.type === 'folder' ? item.id : state.currentFolderId),
    });

    entries.push(
      { separator: true },
      {
        label: 'Visualização',
        icon: state.viewMode === 'table' ? 'list' : 'grid',
        submenu: [
          { label: 'Tabela', icon: 'list', selected: state.viewMode === 'table', action: () => setViewMode('table') },
          { label: 'Ícones', icon: 'grid', selected: state.viewMode === 'icons', action: () => setViewMode('icons') },
        ],
      },
      {
        label: 'Ordenar por',
        icon: state.sortDir === 'asc' ? 'up' : 'down',
        submenu: [
          { label: 'Nome', selected: state.sortBy === 'name', action: () => setSort('name', state.sortDir) },
          { label: 'Modificação', selected: state.sortBy === 'updatedAt', action: () => setSort('updatedAt', state.sortDir) },
          { label: 'Criação', selected: state.sortBy === 'createdAt', action: () => setSort('createdAt', state.sortDir) },
          { label: 'Tamanho', selected: state.sortBy === 'size', action: () => setSort('size', state.sortDir) },
          { label: 'Tipo', selected: state.sortBy === 'type', action: () => setSort('type', state.sortDir) },
          { separator: true },
          { label: 'Crescente', icon: 'up', selected: state.sortDir === 'asc', action: () => setSort(state.sortBy, 'asc') },
          { label: 'Decrescente', icon: 'down', selected: state.sortDir === 'desc', action: () => setSort(state.sortBy, 'desc') },
        ],
      }
    );

    if (item) {
      entries.push(
        { separator: true },
        { label: 'Mover para Lixeira', icon: 'trash', shortcut: 'Del', danger: true, action: () => handleTrash(item) }
      );
    }

    openContextMenu(e.clientX, e.clientY, entries);
  };

  const activateItem = (item) => {
    hideHoverPreview();
    if (!item) return;
    if (state.section === 'trash') return;
    if (item.type === 'folder') {
      state.section = 'folder';
      state.currentFolderId = item.id;
      state.expandedFolders.add(item.id);
      state.selectedId = null;
      renderAll();
    } else if (item.type === 'image') {
      openAssetViewerModal(item);
    } else {
      onOpenFile(item.id);
    }
  };

  // Filtragem e ordenação
  const getVisibleItems = () => {
    const q = state.search.trim().toLowerCase();
    let list;
    if (state.section === 'trash') {
      list = getTrashedItems();
    } else if (state.section === 'favorites') {
      list = getActiveItems().filter((it) => it.favorite);
    } else if (q) {
      list = getActiveItems();
    } else {
      list = getActiveItems().filter((it) => (it.parentId || null) === (state.currentFolderId || null));
    }

    if (q) {
      list = list.filter((it) => it.name.toLowerCase().includes(q) || fileTypeLabel(it.type).toLowerCase().includes(q));
    }

    const dir = state.sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      // Pastas sempre primeiro
      if (a.type === 'folder' && b.type !== 'folder') return -1;
      if (b.type === 'folder' && a.type !== 'folder') return 1;
      switch (state.sortBy) {
        case 'createdAt': return (a.createdAt - b.createdAt) * dir;
        case 'updatedAt': return (a.updatedAt - b.updatedAt) * dir;
        case 'size': return (a.size - b.size) * dir;
        case 'type': return fileTypeLabel(a.type).localeCompare(fileTypeLabel(b.type), 'pt-BR') * dir;
        case 'name':
        default:
          return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) * dir;
      }
    });
  };

  // Render Sidebar (navegação + árvore recursiva de pastas + rodapé PWA/storage)
  const renderSidebar = () => {
    sideScroll.innerHTML = '';

    // Seções rápidas
    const quick = document.createElement('div');
    const favCount = getActiveItems().filter((x) => x.favorite).length;
    const trashCount = getTrashedItems().length;
    const fontCount = getCustomFonts().length;

    const addNav = (label, ico, active, count, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nav-item${active ? ' is-active' : ''}`;
      btn.innerHTML = `${icon(ico, 'icon-sm')}<span>${label}</span>${count !== null ? `<span class="nav-item-count">${count}</span>` : ''}`;
      btn.addEventListener('click', onClick);
      quick.appendChild(btn);
    };

    addNav('Início', 'home', state.section === 'folder' && !state.currentFolderId, null, () => {
      state.section = 'folder';
      state.currentFolderId = null;
      state.selectedId = null;
      renderAll();
    });
    addNav('Favoritos', 'star', state.section === 'favorites', favCount || null, () => {
      state.section = 'favorites';
      state.selectedId = null;
      renderAll();
    });
    addNav('Fontes', 'font', false, fontCount || null, () => openFontsModal({ onChange: renderSidebar }));
    addNav('Lixeira', 'trash', state.section === 'trash', trashCount || null, () => {
      state.section = 'trash';
      state.selectedId = null;
      renderAll();
    });
    sideScroll.appendChild(quick);

    // Árvore de pastas
    const treeWrap = document.createElement('div');
    const hdr = document.createElement('div');
    hdr.className = 'sidebar-section-title';
    hdr.innerHTML = '<span>Diretórios</span>';
    const addDirBtn = document.createElement('button');
    addDirBtn.type = 'button';
    addDirBtn.className = 'btn-icon btn-sm';
    addDirBtn.title = 'Nova pasta';
    addDirBtn.innerHTML = icon('plus', 'icon-sm');
    addDirBtn.addEventListener('click', () => createNewFolder(null));
    hdr.appendChild(addDirBtn);
    treeWrap.appendChild(hdr);

    const folders = getFolders();
    const buildBranch = (parentId, depth) => {
      const children = folders
        .filter((f) => (f.parentId || null) === parentId)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      children.forEach((folder) => {
        const hasKids = folders.some((f) => f.parentId === folder.id);
        const expanded = state.expandedFolders.has(folder.id);
        const row = document.createElement('div');
        row.className = `tree-row${state.section === 'folder' && state.currentFolderId === folder.id ? ' is-active' : ''}`;
        row.style.paddingLeft = `${8 + depth * 14}px`;

        const twist = document.createElement('span');
        twist.className = 'tree-twist';
        twist.innerHTML = hasKids ? icon(expanded ? 'chevronDown' : 'chevronRight', 'icon-sm') : '';
        twist.addEventListener('click', (e) => {
          e.stopPropagation();
          if (expanded) state.expandedFolders.delete(folder.id);
          else state.expandedFolders.add(folder.id);
          renderSidebar();
        });

        const lbl = document.createElement('span');
        lbl.className = 'truncate';
        lbl.style.flex = '1';
        lbl.textContent = folder.name;

        row.innerHTML = '';
        row.appendChild(twist);
        const fIcon = document.createElement('span');
        fIcon.innerHTML = icon(expanded ? 'folderOpen' : 'folder', 'icon-sm');
        fIcon.style.display = 'inline-flex';
        fIcon.style.color = 'var(--accent-yellow)';
        row.append(fIcon, lbl);

        row.addEventListener('click', () => {
          state.section = 'folder';
          state.currentFolderId = folder.id;
          state.selectedId = null;
          renderAll();
        });
        row.addEventListener('contextmenu', (e) => openExplorerMenu(e, folder));

        // Drop target para mover arquivos/pastas via drag-and-drop
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          row.classList.add('is-drop-target');
        });
        row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('is-drop-target');
          const id = e.dataTransfer.getData('text/escritorio-item');
          if (id && id !== folder.id) {
            if (moveItem(id, folder.id)) {
              state.expandedFolders.add(folder.id);
              renderAll();
              showToast(`Movido para "${folder.name}".`, { type: 'success' });
            }
          }
        });

        treeWrap.appendChild(row);
        if (hasKids && expanded) buildBranch(folder.id, depth + 1);
      });
    };
    buildBranch(null, 0);
    if (!folders.length) {
      const emp = document.createElement('div');
      emp.style.padding = '4px 10px';
      emp.style.fontSize = '11.5px';
      emp.style.color = 'var(--text-muted)';
      emp.textContent = 'Nenhuma pasta ainda';
      treeWrap.appendChild(emp);
    }
    sideScroll.appendChild(treeWrap);

    // Rodapé: Backup JSON + Instalar PWA + uso do IndexedDB
    sideFooter.innerHTML = '';
    const backupBtn = document.createElement('button');
    backupBtn.type = 'button';
    backupBtn.className = 'btn btn-sm';
    backupBtn.style.width = '100%';
    backupBtn.innerHTML = `${icon('database', 'icon-sm')}<span>Backup JSON</span>`;
    backupBtn.addEventListener('click', () => openBackupModal({ onImported: renderAll }));
    sideFooter.appendChild(backupBtn);

    const { canInstall } = getInstallState();
    if (canInstall) {
      const instBtn = document.createElement('button');
      instBtn.type = 'button';
      instBtn.className = 'btn btn-sm btn-primary';
      instBtn.style.width = '100%';
      instBtn.innerHTML = `${icon('install', 'icon-sm')}<span>Instalar Aplicativo</span>`;
      instBtn.addEventListener('click', () => promptInstall());
      sideFooter.appendChild(instBtn);
    }

    if (!isOnline()) {
      const off = document.createElement('div');
      off.style.display = 'flex';
      off.style.alignItems = 'center';
      off.style.gap = '6px';
      off.style.fontSize = '11px';
      off.style.color = 'var(--warning)';
      off.innerHTML = `${icon('wifiOff', 'icon-sm')}<span>Modo offline ativo</span>`;
      sideFooter.appendChild(off);
    }

    const stats = getStorageStats();
    const stText = document.createElement('div');
    stText.style.fontSize = '11px';
    stText.style.color = 'var(--text-muted)';
    stText.style.textAlign = 'center';
    stText.textContent = `${formatBytes(stats.bytes)}`;
    getDetailedStorageStats().then((det) => {
      if (det?.quota && stText.isConnected) {
        stText.title = `Limite estimado do navegador: ${formatBytes(det.quota)}`;
      }
    });
    sideFooter.appendChild(stText);
  };

  // Render Topbar (Breadcrumbs + Busca + Atalhos)
  const renderTopbar = () => {
    topbar.innerHTML = '';
    const crumbs = document.createElement('div');
    crumbs.className = 'breadcrumbs';

    const addCrumb = (label, isCurrent, onClick, dropFolderId = undefined) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `crumb-btn truncate${isCurrent ? ' is-current' : ''}`;
      b.textContent = label;
      b.addEventListener('click', onClick);
      if (dropFolderId !== undefined) {
        b.addEventListener('dragover', (e) => e.preventDefault());
        b.addEventListener('drop', (e) => {
          e.preventDefault();
          const id = e.dataTransfer.getData('text/escritorio-item');
          if (id) {
            moveItem(id, dropFolderId);
            renderAll();
          }
        });
      }
      crumbs.appendChild(b);
    };

    if (state.section === 'favorites') {
      addCrumb('Favoritos', true, () => {});
    } else if (state.section === 'trash') {
      addCrumb('Lixeira (30 dias)', true, () => {});
    } else {
      const path = getFolderPath(state.currentFolderId);
      addCrumb('Início', path.length === 0, () => {
        state.currentFolderId = null;
        renderAll();
      }, null);
      path.forEach((f, idx) => {
        const sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.textContent = '/';
        crumbs.appendChild(sep);
        addCrumb(f.name, idx === path.length - 1, () => {
          state.currentFolderId = f.id;
          renderAll();
        }, f.id);
      });
    }

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '8px';

    const searchBox = document.createElement('div');
    searchBox.className = 'search-box';
    searchBox.innerHTML = icon('search', 'icon-sm');
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'input';
    searchInput.placeholder = 'Buscar arquivos...';
    searchInput.value = state.search;
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      renderList();
    });
    searchBox.appendChild(searchInput);

    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'btn-icon';
    helpBtn.title = 'Atalhos de teclado (Ctrl+?)';
    helpBtn.innerHTML = icon('keyboard');
    helpBtn.addEventListener('click', () => openShortcutsModal('explorer'));

    right.append(searchBox, helpBtn);
    topbar.append(crumbs, right);
  };

  // Render Toolbar (Novo, Importar, Ordenação, Alternar Tabela/Ícones)
  const renderToolbar = () => {
    toolbar.innerHTML = '';
    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '6px';

    if (state.section === 'trash') {
      const emptyBtn = document.createElement('button');
      emptyBtn.type = 'button';
      emptyBtn.className = 'btn btn-sm btn-danger';
      emptyBtn.disabled = getTrashedItems().length === 0;
      emptyBtn.innerHTML = `${icon('trash', 'icon-sm')}<span>Esvaziar lixeira</span>`;
      emptyBtn.addEventListener('click', () =>
        openConfirmModal({
          title: 'Esvaziar lixeira',
          message: 'Todos os arquivos e pastas na lixeira serão excluídos permanentemente.',
          confirmLabel: 'Esvaziar',
          danger: true,
          onConfirm: () => { emptyTrash(); renderAll(); showToast('Lixeira esvaziada.'); },
        })
      );
      left.appendChild(emptyBtn);
    } else {
      const mk = (label, ico, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn btn-sm ${cls || ''}`;
        b.innerHTML = `${icon(ico, 'icon-sm')}<span>${label}</span>`;
        b.addEventListener('click', fn);
        left.appendChild(b);
      };
      mk('Documento', 'doc', '', () => createNewFile('doc'));
      mk('Planilha', 'sheet', '', () => createNewFile('sheet'));
      mk('Slides', 'slide', '', () => createNewFile('slide'));
      mk('Desenho SVG', 'svgFile', '', () => createNewFile('svg'));
      mk('Pasta', 'folderPlus', '', () => createNewFolder());
      mk('Importar Imagem/SVG', 'upload', 'btn-ghost', () => handleImportMedia());
    }

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '8px';

    const sortSel = createCustomSelect({
      value: state.sortBy,
      width: '154px',
      title: 'Ordenar arquivos',
      options: [
        { value: 'name', label: 'Nome' },
        { value: 'updatedAt', label: 'Modificação' },
        { value: 'createdAt', label: 'Criação' },
        { value: 'size', label: 'Tamanho' },
        { value: 'type', label: 'Tipo' },
      ],
      onChange: (v) => setSort(v, state.sortDir),
    });

    const dirBtn = document.createElement('button');
    dirBtn.type = 'button';
    dirBtn.className = 'btn-icon btn-sm';
    dirBtn.title = state.sortDir === 'asc' ? 'Ordem crescente' : 'Ordem decrescente';
    dirBtn.innerHTML = icon(state.sortDir === 'asc' ? 'up' : 'down', 'icon-sm');
    dirBtn.addEventListener('click', () => setSort(state.sortBy, state.sortDir === 'asc' ? 'desc' : 'asc'));

    const seg = document.createElement('div');
    seg.className = 'segmented';
    const bTable = document.createElement('button');
    bTable.type = 'button';
    bTable.className = `segmented-btn${state.viewMode === 'table' ? ' is-active' : ''}`;
    bTable.title = 'Visualizar em tabela';
    bTable.innerHTML = icon('list', 'icon-sm');
    bTable.addEventListener('click', () => setViewMode('table'));

    const bIcons = document.createElement('button');
    bIcons.type = 'button';
    bIcons.className = `segmented-btn${state.viewMode === 'icons' ? ' is-active' : ''}`;
    bIcons.title = 'Visualizar como ícones';
    bIcons.innerHTML = icon('grid', 'icon-sm');
    bIcons.addEventListener('click', () => setViewMode('icons'));
    seg.append(bTable, bIcons);

    right.append(sortSel, dirBtn, seg);
    toolbar.append(left, right);
  };

  // Render Lista (Tabela ou Ícones)
  const renderList = () => {
    hideHoverPreview();
    content.innerHTML = '';
    const list = getVisibleItems();

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = state.section === 'trash'
        ? 'A lixeira está vazia'
        : state.search
          ? 'Nenhum arquivo encontrado'
          : state.section === 'favorites'
            ? 'Nenhum favorito ainda'
            : 'Esta pasta está vazia';
      empty.innerHTML = `${icon(state.section === 'trash' ? 'trash' : 'folderOpen', 'icon-xl')}<h3 class="empty-state-title">${title}</h3><div style="font-size:12.5px;">${
        state.section === 'trash'
          ? 'Itens excluídos permanecem aqui por 30 dias.'
          : 'Crie um documento, planilha, slide, desenho SVG ou importe imagens para começar.'
      }</div>`;
      content.appendChild(empty);
      return;
    }

    const bindRowInteractions = (el, item) => {
      el.draggable = state.section !== 'trash';
      el.addEventListener('dragstart', (e) => {
        hideHoverPreview();
        e.dataTransfer.setData('text/escritorio-item', item.id);
      });
      if (item.type === 'folder' && state.section !== 'trash') {
        el.addEventListener('dragover', (e) => {
          e.preventDefault();
          el.classList.add('is-drop-target');
        });
        el.addEventListener('dragleave', () => el.classList.remove('is-drop-target'));
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          el.classList.remove('is-drop-target');
          const id = e.dataTransfer.getData('text/escritorio-item');
          if (id && id !== item.id && moveItem(id, item.id)) {
            renderAll();
            showToast(`Movido para "${item.name}".`, { type: 'success' });
          }
        });
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        state.selectedId = item.id;
        content.querySelectorAll('.is-selected').forEach((n) => n.classList.remove('is-selected'));
        el.classList.add('is-selected');
      });
      el.addEventListener('dblclick', () => activateItem(item));
      el.addEventListener('contextmenu', (e) => openExplorerMenu(e, item));
      if (state.viewMode === 'table') {
        el.addEventListener('mouseenter', (e) => showHoverPreview(item, e.clientX, e.clientY));
        el.addEventListener('mousemove', (e) => {
          if (hoverCard.style.display === 'block') {
            let left = e.clientX + 18;
            let top = e.clientY + 14;
            if (left + 280 > window.innerWidth - 10) left = Math.max(10, e.clientX - 298);
            if (top + 224 > window.innerHeight - 10) top = Math.max(10, window.innerHeight - 234);
            hoverCard.style.left = `${left}px`;
            hoverCard.style.top = `${top}px`;
          }
        });
        el.addEventListener('mouseleave', hideHoverPreview);
      }
    };

    if (state.viewMode === 'table') {
      const table = document.createElement('table');
      table.className = 'file-table';
      const thead = document.createElement('thead');
      const cols = [
        { key: 'name', label: 'Nome' },
        { key: 'type', label: 'Tipo' },
        { key: 'updatedAt', label: 'Modificação' },
        { key: 'createdAt', label: 'Criação' },
        { key: 'size', label: 'Tamanho' },
      ];
      const trH = document.createElement('tr');
      cols.forEach((c) => {
        const th = document.createElement('th');
        const active = state.sortBy === c.key;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sort-btn${active ? ' is-active' : ''}`;
        btn.innerHTML = `<span>${c.label}</span>${active ? icon(state.sortDir === 'asc' ? 'chevronUp' : 'chevronDown', 'icon-sm') : ''}`;
        btn.addEventListener('click', () => setSort(c.key, active && state.sortDir === 'asc' ? 'desc' : 'asc'));
        th.appendChild(btn);
        trH.appendChild(th);
      });
      thead.appendChild(trH);

      const tbody = document.createElement('tbody');
      list.forEach((item) => {
        const tr = document.createElement('tr');
        tr.className = `file-row${state.selectedId === item.id ? ' is-selected' : ''}`;
        const star = item.favorite ? `<span style="color:var(--accent-yellow);display:inline-flex;">${icon('starFill', 'icon-sm')}</span>` : '';
        tr.innerHTML = `
          <td>
            <div class="file-name-cell">
              <span class="type-badge-icon type-${item.type}">${icon(fileTypeIconName(item.type), 'icon-sm')}</span>
              <span class="truncate">${escapeHtml(item.name)}</span>
              ${star}
            </div>
          </td>
          <td style="color:var(--text-secondary);">${fileTypeLabel(item.type)}</td>
          <td class="tabular" style="color:var(--text-secondary);">${formatDateTime(item.updatedAt)}</td>
          <td class="tabular" style="color:var(--text-muted);">${formatShortDate(item.createdAt)}</td>
          <td class="tabular" style="color:var(--text-secondary);">${item.type === 'folder' ? '—' : formatBytes(item.size)}</td>
        `;
        bindRowInteractions(tr, item);
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      content.appendChild(table);
    } else {
      const grid = document.createElement('div');
      grid.className = 'file-grid';
      list.forEach((item) => {
        const tile = document.createElement('div');
        tile.className = `file-tile${state.selectedId === item.id ? ' is-selected' : ''}`;
        const prev = buildPreviewHtml(item, { compact: true });

        tile.innerHTML = `
          <div class="file-tile-preview">${prev}</div>
          <div class="file-tile-meta">
            <div class="file-tile-title">
              <span class="type-badge-icon type-${item.type}" style="width:18px;height:18px;">${icon(fileTypeIconName(item.type), 'icon-sm')}</span>
              <span class="truncate" style="flex:1;">${escapeHtml(item.name)}</span>
              ${item.favorite ? `<span style="color:var(--accent-yellow);display:inline-flex;">${icon('starFill', 'icon-sm')}</span>` : ''}
            </div>
            <div class="file-tile-sub">${fileTypeLabel(item.type)} · ${item.type === 'folder' ? formatShortDate(item.updatedAt) : formatBytes(item.size)}</div>
          </div>
        `;
        tile.querySelectorAll('.file-tile-preview svg').forEach((s) => {
          s.style.maxWidth = '100%';
          s.style.maxHeight = '100%';
        });
        bindRowInteractions(tile, item);
        grid.appendChild(tile);
      });
      content.appendChild(grid);
    }
  };

  // Menu de contexto em espaço vazio
  content.addEventListener('contextmenu', (e) => {
    if (e.target === content || e.target.classList.contains('file-grid') || e.target.classList.contains('empty-state')) {
      openExplorerMenu(e, null);
    }
  });
  content.addEventListener('click', (e) => {
    if (e.target === content) {
      state.selectedId = null;
      content.querySelectorAll('.is-selected').forEach((n) => n.classList.remove('is-selected'));
    }
  });

  const renderAll = () => {
    renderSidebar();
    renderTopbar();
    renderToolbar();
    renderList();
  };

  const offInstall = onInstallChange(() => renderSidebar());
  const offOnline = onOnlineChange(() => renderSidebar());

  const handleKeyDown = (e) => {
    if (e.target.closest('input, textarea, [contenteditable="true"]')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      topbar.querySelector('input[type="search"]')?.focus();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      createNewFolder();
    } else if (mod && e.key.toLowerCase() === 'c' && state.selectedId) {
      e.preventDefault();
      state.clipboard = { mode: 'copy', id: state.selectedId };
      showToast('Item copiado.');
    } else if (mod && e.key.toLowerCase() === 'x' && state.selectedId) {
      e.preventDefault();
      state.clipboard = { mode: 'cut', id: state.selectedId };
      showToast('Item pronto para mover.');
    } else if (mod && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      handlePaste();
    } else if (e.key === 'F2' && state.selectedId) {
      e.preventDefault();
      handleRename(getItemById(state.selectedId));
    } else if (e.key === 'Delete' && state.selectedId && state.section !== 'trash') {
      e.preventDefault();
      handleTrash(getItemById(state.selectedId));
    } else if (e.key === 'Enter' && state.selectedId) {
      e.preventDefault();
      activateItem(getItemById(state.selectedId));
    } else if (e.key === 'Backspace' && state.section === 'folder' && state.currentFolderId) {
      e.preventDefault();
      const cur = getItemById(state.currentFolderId);
      state.currentFolderId = cur?.parentId || null;
      renderAll();
    }
  };

  renderAll();

  return {
    el: shell,
    refresh: renderAll,
    handleKeyDown,
    destroy() {
      hideHoverPreview();
      hoverCard.remove();
      offInstall();
      offOnline();
    },
  };
}
