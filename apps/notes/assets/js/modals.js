import { el } from './dom.js';
import { uid, escapeHtml, formatRelativeTime, showToast, openMobileEditorView, openMobileListView } from './utils.js';
import {
  state,
  ui,
  saveState,
  getActiveNote,
  isDescendantFolder,
  getDescendantFolderIds,
  getHierarchicalFolderOptions,
  getOrderedNotesForFolder
} from './state.js';
import { renderFolderTree } from './sidebar.js';
import { renderEditor } from './editor.js';

/* =========================================================
   MODAIS DE CONFIRMAÇÃO, PASTAS E LIXEIRA
   ========================================================= */
export function openConfirmModal({ title, message, warning = '', confirmText = 'Confirmar', onConfirm }) {
  el.confirmTitle.textContent = title;
  el.confirmMessage.textContent = message;
  el.confirmActionBtn.textContent = confirmText;

  if (warning) {
    el.confirmWarningText.textContent = warning;
    el.confirmWarning.classList.remove('hidden');
  } else {
    el.confirmWarningText.textContent = '';
    el.confirmWarning.classList.add('hidden');
  }

  ui.pendingConfirmAction = onConfirm;
  el.confirmModal.classList.remove('hidden');
}

export function closeConfirmModal() {
  ui.pendingConfirmAction = null;
  el.confirmModal.classList.add('hidden');
}

/* =========================================================
   CRUD: PASTAS, SUBPASTAS, ANOTAÇÕES E LIXEIRA
   ========================================================= */
export function openFolderModal(mode, folder = null, defaultParentId = null) {
  const parentId =
    mode === 'edit' && folder
      ? folder.parentId || null
      : defaultParentId || null;

  ui.folderModalMode = {
    type: mode,
    folderId: folder ? folder.id : null,
    parentId,
    color: folder ? folder.color || '#FFD866' : '#FFD866'
  };

  el.folderModalTitle.textContent =
    mode === 'edit'
      ? 'Editar Pasta'
      : parentId
      ? 'Nova Subpasta'
      : 'Nova Pasta';

  el.folderNameInput.value = folder ? folder.name : '';

  const parentOptions = getHierarchicalFolderOptions(mode === 'edit' && folder ? folder.id : null);
  el.folderParentSelect.innerHTML =
    `<option value="">Raiz (nível principal)</option>` +
    parentOptions
      .map(
        (opt) =>
          `<option value="${opt.id}" ${opt.id === parentId ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
      )
      .join('');

  el.folderColorPicker.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.classList.toggle('is-selected', sw.dataset.color === ui.folderModalMode.color);
  });

  el.folderModal.classList.remove('hidden');
  requestAnimationFrame(() => el.folderNameInput.focus());
}

export function closeFolderModal() {
  el.folderModal.classList.add('hidden');
}

export function saveFolderFromModal() {
  const name = el.folderNameInput.value.trim();
  if (!name) {
    showToast('Digite um nome para a pasta.', true);
    el.folderNameInput.focus();
    return;
  }

  const parentId = el.folderParentSelect.value || null;

  if (ui.folderModalMode.type === 'edit') {
    const folder = state.folders.find((f) => f.id === ui.folderModalMode.folderId);
    if (folder) {
      if (parentId === folder.id || (parentId && isDescendantFolder(parentId, folder.id))) {
        showToast('Não é possível mover uma pasta para dentro dela mesma.', true);
        return;
      }
      folder.name = name;
      folder.parentId = parentId;
      folder.color = ui.folderModalMode.color;
      if (parentId) {
        const p = state.folders.find((f) => f.id === parentId);
        if (p) p.expanded = true;
      }
    }
    showToast('Pasta atualizada!');
  } else {
    const newFolder = {
      id: uid('fld'),
      parentId,
      name,
      color: ui.folderModalMode.color,
      expanded: true,
      createdAt: Date.now()
    };
    state.folders.push(newFolder);
    if (parentId) {
      const p = state.folders.find((f) => f.id === parentId);
      if (p) p.expanded = true;
    }
    showToast(parentId ? 'Subpasta criada!' : 'Pasta criada!');
  }

  saveState();
  closeFolderModal();
  renderFolderTree();
  renderEditor();
}

export function createNewNote(folderId = null) {
  if (state.folders.length === 0) {
    const defaultFolder = {
      id: uid('fld'),
      parentId: null,
      name: 'Geral',
      color: '#FFD866',
      expanded: true,
      createdAt: Date.now()
    };
    state.folders.push(defaultFolder);
    folderId = defaultFolder.id;
  }

  const active = getActiveNote();
  const targetFolderId = folderId || (active ? active.folderId : state.folders[0].id);
  const targetFolder = state.folders.find((f) => f.id === targetFolderId) || state.folders[0];
  targetFolder.expanded = true;

  const now = Date.now();
  const newNote = {
    id: uid('nte'),
    folderId: targetFolder.id,
    title: '',
    content: '',
    tags: state.activeTagFilter ? [state.activeTagFilter] : [],
    pinned: false,
    createdAt: now,
    updatedAt: now
  };

  state.notes.unshift(newNote);
  state.activeNoteId = newNote.id;
  ui.editingBlockIndex = 0;
  saveState();

  renderFolderTree();
  renderEditor();
  openMobileEditorView();
  requestAnimationFrame(() => el.noteTitleInput.focus());
}

export function moveFolderToTrash(folderId) {
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return;

  const idsToTrash = new Set(getDescendantFolderIds(folderId));
  const subfolders = state.folders.filter((f) => f.id !== folderId && idsToTrash.has(f.id));
  const notesInside = state.notes.filter((n) => idsToTrash.has(n.folderId));
  const parentFolder = folder.parentId
    ? state.folders.find((f) => f.id === folder.parentId)
    : null;

  state.trash.unshift({
    id: uid('tr'),
    kind: 'folder',
    deletedAt: Date.now(),
    originalParentName: parentFolder ? parentFolder.name : null,
    folder: { ...folder },
    subfolders: subfolders.map((sf) => ({ ...sf })),
    notes: notesInside.map((n) => ({ ...n }))
  });

  state.folders = state.folders.filter((f) => !idsToTrash.has(f.id));
  state.notes = state.notes.filter((n) => !idsToTrash.has(n.folderId));

  if (!getActiveNote()) {
    state.activeNoteId = state.notes[0] ? state.notes[0].id : null;
    ui.editingBlockIndex = null;
  }

  saveState();
  renderFolderTree();
  renderEditor();
  if (!state.activeNoteId) {
    openMobileListView();
  }
  showToast(`Pasta "${folder.name}" movida para a lixeira.`);
}

export function requestDeleteFolder(folderId) {
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return;

  const idsToDelete = new Set(getDescendantFolderIds(folderId));
  const pinnedCount = state.notes.filter(
    (n) => idsToDelete.has(n.folderId) && Boolean(n.pinned)
  ).length;

  if (pinnedCount > 0) {
    const subCount = idsToDelete.size - 1;
    const notesCount = state.notes.filter((n) => idsToDelete.has(n.folderId)).length;
    const extras = [];
    if (subCount > 0) extras.push(`${subCount} subpasta(s)`);
    if (notesCount > 0) extras.push(`${notesCount} anotação(ões)`);

    openConfirmModal({
      title: 'Pasta com anotação fixada',
      warning: `Esta pasta contém ${pinnedCount} ${
        pinnedCount === 1 ? 'anotação fixada (★)' : 'anotações fixadas (★)'
      }.`,
      message: `Tem certeza de que deseja prosseguir e mover "${folder.name}"${
        extras.length ? ` (com ${extras.join(' e ')})` : ''
      } para a lixeira?`,
      confirmText: 'Sim, mover para lixeira',
      onConfirm: () => moveFolderToTrash(folderId)
    });
    return;
  }

  moveFolderToTrash(folderId);
}

export function moveNoteToTrash(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;

  const folder = state.folders.find((f) => f.id === note.folderId);
  state.trash.unshift({
    id: uid('tr'),
    kind: 'note',
    deletedAt: Date.now(),
    originalFolderName: folder ? folder.name : 'Restauradas',
    note: { ...note }
  });

  state.notes = state.notes.filter((n) => n.id !== noteId);
  if (state.activeNoteId === noteId) {
    state.activeNoteId = state.notes[0] ? state.notes[0].id : null;
    ui.editingBlockIndex = null;
  }

  saveState();
  renderFolderTree();
  renderEditor();
  if (!state.activeNoteId) {
    openMobileListView();
  }
  showToast('Anotação movida para a lixeira.');
}

/* =========================================================
   LIXEIRA: CONTADOR, RENDERIZAÇÃO, RESTAURAÇÃO E LIMPEZA
   ========================================================= */
export function updateTrashBadge() {
  const count = state.trash.length;
  el.trashCountBadge.textContent = String(count);
  el.openTrashBtn.classList.toggle('has-items', count > 0);
}

export function renderTrashModal() {
  const count = state.trash.length;
  el.trashModalSubtitle.textContent = `${count} ${count === 1 ? 'item' : 'itens'}`;
  el.emptyTrashBtn.disabled = count === 0;
  updateTrashBadge();

  if (count === 0) {
    el.trashList.innerHTML = `<div class="trash-empty">A lixeira está vazia.</div>`;
    return;
  }

  el.trashList.innerHTML = state.trash
    .map((entry) => {
      if (entry.kind === 'folder') {
        const subCount = (entry.subfolders || []).length;
        const notesCount = (entry.notes || []).length;
        const pinnedCount = (entry.notes || []).filter((n) => n.pinned).length;
        const details = [];
        if (subCount > 0) details.push(`${subCount} subpasta(s)`);
        if (notesCount > 0) details.push(`${notesCount} nota(s)`);
        if (pinnedCount > 0) details.push(`${pinnedCount} fixada(s) ★`);

        return `
          <div class="trash-item" data-trash-id="${entry.id}">
            <div class="trash-item-info">
              <div class="trash-item-title-row">
                <span class="folder-dot" style="background:${escapeHtml(entry.folder.color || '#FFD866')}"></span>
                <span class="trash-item-title">${escapeHtml(entry.folder.name)}</span>
                <span class="trash-item-badge is-folder">Pasta</span>
              </div>
              <div class="trash-item-meta">
                Excluída ${formatRelativeTime(entry.deletedAt)}${details.length ? ` · ${details.join(' · ')}` : ''}
              </div>
            </div>
            <div class="trash-item-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-restore-trash="${entry.id}">Restaurar</button>
              <button class="btn btn-danger btn-sm" type="button" data-purge-trash="${entry.id}">Excluir</button>
            </div>
          </div>
        `;
      }

      const note = entry.note;
      const title = escapeHtml(note.title || 'Sem título');
      const folderLabel = escapeHtml(entry.originalFolderName || 'Restauradas');
      return `
        <div class="trash-item" data-trash-id="${entry.id}">
          <div class="trash-item-info">
            <div class="trash-item-title-row">
              ${note.pinned ? '<span class="note-pin-badge" title="Fixada">★</span>' : ''}
              <span class="trash-item-title">${title}</span>
              <span class="trash-item-badge">Nota</span>
            </div>
            <div class="trash-item-meta">
              Pasta: ${folderLabel} · Excluída ${formatRelativeTime(entry.deletedAt)}
            </div>
          </div>
          <div class="trash-item-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-restore-trash="${entry.id}">Restaurar</button>
            <button class="btn btn-danger btn-sm" type="button" data-purge-trash="${entry.id}">Excluir</button>
          </div>
        </div>
      `;
    })
    .join('');
}

export function openTrashModal() {
  renderTrashModal();
  el.trashModal.classList.remove('hidden');
}

export function closeTrashModal() {
  el.trashModal.classList.add('hidden');
}

export function restoreTrashItem(trashId) {
  const idx = state.trash.findIndex((t) => t.id === trashId);
  if (idx === -1) return;
  const [entry] = state.trash.splice(idx, 1);

  if (entry.kind === 'folder') {
    const existingFolderIds = new Set(state.folders.map((f) => f.id));
    const existingNoteIds = new Set(state.notes.map((n) => n.id));
    const idMap = new Map();

    const allRestoredFolders = [entry.folder, ...(entry.subfolders || [])];
    allRestoredFolders.forEach((f) => {
      const newId = existingFolderIds.has(f.id) ? uid('fld') : f.id;
      idMap.set(f.id, newId);
      existingFolderIds.add(newId);
    });

    const rootParentExists =
      entry.folder.parentId && state.folders.some((f) => f.id === entry.folder.parentId);

    allRestoredFolders.forEach((f, i) => {
      const mappedId = idMap.get(f.id);
      let mappedParentId = null;
      if (i === 0) {
        mappedParentId = rootParentExists ? entry.folder.parentId : null;
      } else {
        mappedParentId = idMap.get(f.parentId) || idMap.get(entry.folder.id);
      }
      state.folders.push({
        ...f,
        id: mappedId,
        parentId: mappedParentId,
        expanded: true
      });
    });

    (entry.notes || []).forEach((n) => {
      const mappedNoteId = existingNoteIds.has(n.id) ? uid('nte') : n.id;
      existingNoteIds.add(mappedNoteId);
      state.notes.unshift({
        ...n,
        id: mappedNoteId,
        folderId: idMap.get(n.folderId) || idMap.get(entry.folder.id)
      });
    });

    if (!state.activeNoteId && state.notes[0]) {
      state.activeNoteId = state.notes[0].id;
    }
    showToast(`Pasta "${entry.folder.name}" restaurada!`);
  } else if (entry.kind === 'note') {
    const note = entry.note;
    let targetFolder = state.folders.find((f) => f.id === note.folderId);

    if (!targetFolder) {
      targetFolder = {
        id: note.folderId && !state.folders.some((f) => f.id === note.folderId)
          ? note.folderId
          : uid('fld'),
        parentId: null,
        name: entry.originalFolderName || 'Restauradas',
        color: '#FFD866',
        expanded: true,
        createdAt: Date.now()
      };
      state.folders.push(targetFolder);
    } else {
      targetFolder.expanded = true;
    }

    const newId = state.notes.some((n) => n.id === note.id) ? uid('nte') : note.id;
    const restoredNote = { ...note, id: newId, folderId: targetFolder.id };
    state.notes.unshift(restoredNote);
    state.activeNoteId = restoredNote.id;
    showToast('Anotação restaurada!');
  }

  saveState();
  renderFolderTree();
  renderEditor();
  renderTrashModal();
}

export function requestPurgeTrashItem(trashId) {
  const entry = state.trash.find((t) => t.id === trashId);
  if (!entry) return;

  const label =
    entry.kind === 'folder'
      ? `a pasta "${entry.folder.name}"`
      : `a anotação "${entry.note.title || 'Sem título'}"`;

  openConfirmModal({
    title: 'Excluir definitivamente',
    message: `Remover ${label} permanentemente? Essa ação não pode ser desfeita.`,
    confirmText: 'Excluir',
    onConfirm: () => {
      state.trash = state.trash.filter((t) => t.id !== trashId);
      saveState();
      renderTrashModal();
      showToast('Item excluído definitivamente.');
    }
  });
}

export function requestEmptyTrash() {
  if (state.trash.length === 0) return;

  openConfirmModal({
    title: 'Esvaziar lixeira',
    message: `Remover permanentemente todos os ${state.trash.length} item(ns) da lixeira? Essa ação não pode ser desfeita.`,
    confirmText: 'Esvaziar',
    onConfirm: () => {
      state.trash = [];
      saveState();
      renderTrashModal();
      showToast('Lixeira esvaziada.');
    }
  });
}
