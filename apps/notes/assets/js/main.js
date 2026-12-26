import { el } from './dom.js';
import { showToast, openMobileEditorView, openMobileListView } from './utils.js';
import { state, ui, loadState, saveState, getActiveNote, resetToSeedData } from './state.js';
import { applyTheme, cycleTheme, setupSystemThemeListener } from './theme.js';
import { addTagsToActiveNote, removeTagFromActiveNote } from './tags.js';
import { renderFolderTree } from './sidebar.js';
import { setupDragAndDrop } from './dnd.js';
import { renderEditor, applyMarkdownAction } from './editor.js';
import { openConfirmModal, closeConfirmModal, openFolderModal, closeFolderModal, saveFolderFromModal, createNewNote, requestDeleteFolder, moveNoteToTrash, openTrashModal, closeTrashModal, restoreTrashItem, requestPurgeTrashItem, requestEmptyTrash } from './modals.js';
import { exportActiveNoteMarkdown, downloadJsonBackup, copyJsonBackup, handleImportFile } from './backup.js';
import { updateOnlineStatus, setupPwaInstall, registerServiceWorker } from './pwa.js';

function updateSettingsSummary() {
  if (!el.settingsStorageSummary) return;
  const f = state.folders.length;
  const n = state.notes.length;
  const t = state.trash.length;
  el.settingsStorageSummary.textContent = `${f} ${f === 1 ? 'pasta' : 'pastas'} · ${n} ${n === 1 ? 'nota' : 'notas'} · ${t} na lixeira`;
}

/* =========================================================
   EVENTOS & INICIALIZAÇÃO
   ========================================================= */
function bindEvents() {
  el.cycleThemeBtn.addEventListener('click', cycleTheme);

  el.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderFolderTree();
  });
  el.clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    el.searchInput.value = '';
    renderFolderTree();
    el.searchInput.focus();
  });

  el.tagFilterBar.addEventListener('click', (e) => {
    const clearBtn = e.target.closest('[data-clear-tag-filter]');
    if (clearBtn) {
      state.activeTagFilter = '';
      renderFolderTree();
      return;
    }
    const chip = e.target.closest('[data-filter-tag]');
    if (chip) {
      const tag = chip.dataset.filterTag;
      state.activeTagFilter =
        state.activeTagFilter && state.activeTagFilter.toLowerCase() === tag.toLowerCase()
          ? ''
          : tag;
      renderFolderTree();
    }
  });

  el.folderTree.addEventListener('click', (e) => {
    if (e.target.closest('.drag-handle')) return;

    const addNoteBtn = e.target.closest('[data-add-note-in]');
    if (addNoteBtn) {
      e.stopPropagation();
      createNewNote(addNoteBtn.dataset.addNoteIn);
      return;
    }

    const addSubBtn = e.target.closest('[data-add-subfolder]');
    if (addSubBtn) {
      e.stopPropagation();
      openFolderModal('create', null, addSubBtn.dataset.addSubfolder);
      return;
    }

    const renameBtn = e.target.closest('[data-rename-folder]');
    if (renameBtn) {
      e.stopPropagation();
      const folder = state.folders.find((f) => f.id === renameBtn.dataset.renameFolder);
      if (folder) openFolderModal('edit', folder);
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-folder]');
    if (deleteBtn) {
      e.stopPropagation();
      requestDeleteFolder(deleteBtn.dataset.deleteFolder);
      return;
    }

    const noteItem = e.target.closest('[data-note-id]');
    if (noteItem) {
      state.activeNoteId = noteItem.dataset.noteId;
      ui.editingBlockIndex = null;
      saveState();
      renderFolderTree();
      renderEditor();
      openMobileEditorView();
      return;
    }

    const folderToggle = e.target.closest('[data-toggle-folder]');
    if (folderToggle) {
      const folder = state.folders.find((f) => f.id === folderToggle.dataset.toggleFolder);
      if (folder) {
        folder.expanded = folder.expanded === false;
        saveState();
        renderFolderTree();
      }
    }
  });

  el.newFolderBtn.addEventListener('click', () => openFolderModal('create'));
  el.emptyNewFolderBtn.addEventListener('click', () => openFolderModal('create'));
  el.newNoteQuickBtn.addEventListener('click', () => createNewNote());
  el.emptyNewNoteBtn.addEventListener('click', () => createNewNote());

  el.mobileBackBtn.addEventListener('click', openMobileListView);
  el.toggleSidebarBtn.addEventListener('click', () => {
    el.app.classList.toggle('sidebar-collapsed');
  });

  el.noteTitleInput.addEventListener('input', (e) => {
    const note = getActiveNote();
    if (!note) return;
    note.title = e.target.value;
    note.updatedAt = Date.now();
    saveState(true);
    renderFolderTree();
  });

  el.noteTagsList.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('[data-remove-tag]');
    if (removeBtn) {
      removeTagFromActiveNote(removeBtn.dataset.removeTag);
      return;
    }
    const filterBtn = e.target.closest('[data-filter-from-note]');
    if (filterBtn) {
      const tag = filterBtn.dataset.filterFromNote;
      state.activeTagFilter =
        state.activeTagFilter && state.activeTagFilter.toLowerCase() === tag.toLowerCase()
          ? ''
          : tag;
      renderFolderTree();
      openMobileListView();
      el.app.classList.remove('sidebar-collapsed');
    }
  });

  el.addTagBtn.addEventListener('mousedown', (e) => e.preventDefault());
  el.addTagBtn.addEventListener('click', () => {
    if (el.noteTagInput.value.trim()) {
      addTagsToActiveNote(el.noteTagInput.value);
      el.noteTagInput.value = '';
    }
    el.noteTagInput.focus();
  });

  el.noteTagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagsToActiveNote(el.noteTagInput.value);
      el.noteTagInput.value = '';
    } else if (e.key === 'Backspace' && el.noteTagInput.value === '') {
      const note = getActiveNote();
      if (note && note.tags && note.tags.length > 0) {
        removeTagFromActiveNote(note.tags[note.tags.length - 1]);
      }
    }
  });

  el.noteTagInput.addEventListener('change', () => {
    if (el.noteTagInput.value.trim()) {
      addTagsToActiveNote(el.noteTagInput.value);
      el.noteTagInput.value = '';
    }
  });

  el.noteTagInput.addEventListener('blur', () => {
    if (el.noteTagInput.value.trim()) {
      addTagsToActiveNote(el.noteTagInput.value);
      el.noteTagInput.value = '';
    }
  });

  el.noteFolderSelect.addEventListener('change', (e) => {
    const note = getActiveNote();
    if (!note) return;
    note.folderId = e.target.value;
    note.updatedAt = Date.now();
    const targetFolder = state.folders.find((f) => f.id === note.folderId);
    if (targetFolder) targetFolder.expanded = true;
    saveState(true);
    renderFolderTree();
    renderEditor();
    showToast('Anotação movida!');
  });

  el.exportNoteMdBtn.addEventListener('click', exportActiveNoteMarkdown);

  el.pinNoteBtn.addEventListener('click', () => {
    const note = getActiveNote();
    if (!note) return;
    note.pinned = !note.pinned;
    saveState();
    renderFolderTree();
    renderEditor();
  });

  el.deleteNoteBtn.addEventListener('click', () => {
    const note = getActiveNote();
    if (note) moveNoteToTrash(note.id);
  });

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.dataset.mode;
      ui.editingBlockIndex = null;
      saveState();
      renderEditor();
    });
  });

  el.markdownToolbar.addEventListener('mousedown', (e) => {
    if (e.target.closest('.tb-btn')) e.preventDefault();
  });
  el.markdownToolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-md]');
    if (btn) applyMarkdownAction(btn.dataset.md);
  });

  // Modal Pasta
  el.folderColorPicker.addEventListener('click', (e) => {
    const sw = e.target.closest('.color-swatch');
    if (!sw) return;
    ui.folderModalMode.color = sw.dataset.color;
    el.folderColorPicker.querySelectorAll('.color-swatch').forEach((s) => {
      s.classList.toggle('is-selected', s === sw);
    });
  });
  el.saveFolderBtn.addEventListener('click', saveFolderFromModal);
  el.cancelFolderBtn.addEventListener('click', closeFolderModal);
  el.folderNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveFolderFromModal();
    if (e.key === 'Escape') closeFolderModal();
  });

  // Modal Lixeira
  el.openTrashBtn.addEventListener('click', openTrashModal);
  el.closeTrashModalBtn.addEventListener('click', closeTrashModal);
  el.emptyTrashBtn.addEventListener('click', requestEmptyTrash);
  el.trashList.addEventListener('click', (e) => {
    const restoreBtn = e.target.closest('[data-restore-trash]');
    if (restoreBtn) {
      restoreTrashItem(restoreBtn.dataset.restoreTrash);
      return;
    }
    const purgeBtn = e.target.closest('[data-purge-trash]');
    if (purgeBtn) {
      requestPurgeTrashItem(purgeBtn.dataset.purgeTrash);
    }
  });

  // Modal Configurações
  el.openSettingsBtn.addEventListener('click', () => {
    el.importFeedback.classList.add('hidden');
    updateSettingsSummary();
    applyTheme(state.theme);
    el.settingsModal.classList.remove('hidden');
  });
  el.closeSettingsModalBtn.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
  el.exportJsonBtn.addEventListener('click', downloadJsonBackup);
  el.copyJsonBtn.addEventListener('click', copyJsonBackup);
  el.importFileInput.addEventListener('change', (e) => {
    handleImportFile(e.target.files[0]);
    setTimeout(updateSettingsSummary, 50);
  });
  el.resetDataBtn.addEventListener('click', () => {
    openConfirmModal({
      title: 'Restaurar dados iniciais',
      message: 'Isso apagará todas as pastas, notas e itens da lixeira atuais e restaurará as notas de exemplo. Deseja continuar?',
      confirmText: 'Restaurar',
      onConfirm: () => {
        resetToSeedData();
        applyTheme(state.theme);
        renderFolderTree();
        renderEditor();
        updateSettingsSummary();
        el.searchInput.value = '';
        showToast('Dados iniciais restaurados!');
      }
    });
  });

  // Modal Confirmação
  el.cancelConfirmBtn.addEventListener('click', closeConfirmModal);
  el.confirmActionBtn.addEventListener('click', () => {
    const action = ui.pendingConfirmAction;
    closeConfirmModal();
    if (action) action();
  });

  // Fechar modais clicando fora
  [el.folderModal, el.trashModal, el.settingsModal, el.confirmModal, el.iosInstallModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Atalhos globais de teclado
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!el.confirmModal.classList.contains('hidden')) {
        closeConfirmModal();
        return;
      }
      if (!el.iosInstallModal.classList.contains('hidden')) {
        el.iosInstallModal.classList.add('hidden');
        return;
      }
      if (!el.trashModal.classList.contains('hidden')) {
        closeTrashModal();
        return;
      }
      if (!el.settingsModal.classList.contains('hidden')) {
        el.settingsModal.classList.add('hidden');
        return;
      }
      if (!el.folderModal.classList.contains('hidden')) {
        closeFolderModal();
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveState(true);
      showToast('Anotações salvas localmente!');
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openMobileListView();
      el.app.classList.remove('sidebar-collapsed');
      el.searchInput.focus();
    }
  });

  // Conectividade offline/online
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);
  updateOnlineStatus();

  setupPwaInstall();
  setupSystemThemeListener();
  setupDragAndDrop();
}

async function initApp() {
  await loadState();
  applyTheme(state.theme);
  bindEvents();
  renderFolderTree();
  renderEditor();
  registerServiceWorker();
}

initApp();
