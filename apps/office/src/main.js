// Ponto de entrada principal — orquestração das views, atalhos globais, tema, fontes e PWA

import { initIndexedDB, setStorageErrorHandler, flushStorageWrites } from './core/idb.js';
import { initTheme, toggleTheme } from './core/theme.js';
import { initPWA, isMobileDevice } from './core/pwa.js';
import { initFonts } from './core/fonts.js';
import { initStore, getItemById, trashItem, restoreItems } from './core/store.js';
import { isHelpShortcut } from './core/shortcuts.js';
import { createExplorerView, initExplorerPrefs } from './components/ExplorerView.js';
import { createDocEditor } from './components/DocEditor.js';
import { createSheetEditor } from './components/SheetEditor.js';
import { createSlideEditor } from './components/SlideEditor.js';
import { createSvgEditor } from './components/SvgEditor.js';
import { openShortcutsModal, renderMobileWarning, closeModal } from './components/Modals.js';
import { closeActiveFloating } from './components/UIControls.js';
import { closeContextMenu } from './components/ContextMenu.js';
import { showToast } from './components/Toast.js';

const appRoot = document.getElementById('app');

let currentView = null;
let currentScope = 'explorer';
let mobileOverlay = null;

function updateMobileGate() {
  const mobile = isMobileDevice();
  if (mobile && !mobileOverlay) {
    mobileOverlay = renderMobileWarning();
    document.body.appendChild(mobileOverlay);
  } else if (!mobile && mobileOverlay) {
    mobileOverlay.remove();
    mobileOverlay = null;
  }
}

function unmountCurrentView() {
  closeActiveFloating();
  closeContextMenu();
  closeModal();
  if (currentView) {
    currentView.destroy?.();
    currentView = null;
  }
  appRoot.innerHTML = '';
}

function handleTrashFromEditor(file) {
  const affected = trashItem(file.id);
  showExplorer();
  showToast(`"${file.name}" movido para a lixeira.`, {
    actionLabel: 'Desfazer',
    onAction: () => {
      restoreItems(affected);
      if (currentView?.refresh) currentView.refresh();
    },
  });
}

function showExplorer() {
  unmountCurrentView();
  currentScope = 'explorer';
  currentView = createExplorerView({
    onOpenFile: (id) => openFile(id),
    onToggleTheme: () => toggleTheme(),
  });
  appRoot.appendChild(currentView.el);
}

function openFile(fileId) {
  const file = getItemById(fileId);
  if (!file || file.trashedAt) {
    showToast('Arquivo não encontrado ou está na lixeira.', { type: 'warning' });
    showExplorer();
    return;
  }

  unmountCurrentView();
  currentScope = file.type;

  const common = {
    onBack: () => showExplorer(),
    onTrash: (f) => handleTrashFromEditor(f),
    onToggleTheme: () => toggleTheme(),
    onOpenFile: (id) => openFile(id),
  };

  if (file.type === 'doc') {
    currentView = createDocEditor(file, common);
  } else if (file.type === 'sheet') {
    currentView = createSheetEditor(file, common);
  } else if (file.type === 'slide') {
    currentView = createSlideEditor(file, common);
  } else if (file.type === 'svg') {
    currentView = createSvgEditor(file, common);
  } else {
    showExplorer();
    return;
  }

  appRoot.appendChild(currentView.el);
}

function bindGlobalShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (isHelpShortcut(e)) {
      e.preventDefault();
      openShortcutsModal(currentScope);
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.shiftKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      const next = toggleTheme();
      showToast(`Tema alterado para ${next === 'dark' ? 'Monokai Pro Dark' : 'Monokai Pro Light'}.`, { duration: 1800 });
      return;
    }

    currentView?.handleKeyDown?.(e);
  });
}

async function boot() {
  setStorageErrorHandler((err) => {
    showToast(err?.message || 'Erro ao salvar dados no IndexedDB.', { type: 'error' });
  });

  let dbData = { items: [], fonts: [], meta: new Map() };
  try {
    dbData = await initIndexedDB();
  } catch (err) {
    console.warn('Falha ao inicializar IndexedDB:', err);
  }

  initTheme(dbData.meta);
  initExplorerPrefs(dbData.meta);
  initPWA();
  await initStore(dbData.items, dbData.meta);
  await initFonts(dbData.fonts);

  bindGlobalShortcuts();
  showExplorer();
  updateMobileGate();
  window.addEventListener('resize', updateMobileGate);
  window.addEventListener('pagehide', () => { flushStorageWrites(); });
}

boot();
