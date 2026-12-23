import { el } from './dom.js';
import { showToast } from './utils.js';
import { state, ui, saveState, isDescendantFolder, getOrderedNotesForFolder } from './state.js';
import { renderFolderTree } from './sidebar.js';
import { renderEditor } from './editor.js';
import { moveFolderToTrash, moveNoteToTrash, requestDeleteFolder } from './modals.js';

/* =========================================================
   DRAG-AND-DROP (REORDENAR, MOVER E LIXEIRA)
   ========================================================= */
export function clearDropIndicators() {
  el.folderTree
    .querySelectorAll('.drop-before, .drop-after, .drop-inside')
    .forEach((node) => node.classList.remove('drop-before', 'drop-after', 'drop-inside'));
  el.rootDropZone.classList.remove('is-drop-active');
  el.openTrashBtn.classList.remove('is-drop-active');
}

export function endDragCleanup() {
  ui.dragState = null;
  ui.dropTarget = null;
  clearDropIndicators();
  el.rootDropZone.classList.add('hidden');
  el.folderTree.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
  if (ui.touchDragGhost) {
    ui.touchDragGhost.remove();
    ui.touchDragGhost = null;
  }
}

export function evaluateDropAtPoint(clientX, clientY, targetEl) {
  if (!ui.dragState || !targetEl) return null;

  const trashBtn = targetEl.closest('#openTrashBtn');
  if (trashBtn) {
    return { type: 'trash', id: null, position: 'inside', element: trashBtn };
  }

  const rootZone = targetEl.closest('#rootDropZone');
  if (rootZone && ui.dragState.type === 'folder') {
    return { type: 'root', id: null, position: 'inside', element: rootZone };
  }

  const folderRow = targetEl.closest('.folder-row');
  if (folderRow) {
    const targetId = folderRow.dataset.folderRow;
    if (ui.dragState.type === 'folder') {
      if (targetId === ui.dragState.id || isDescendantFolder(targetId, ui.dragState.id)) {
        return null;
      }
      const rect = folderRow.getBoundingClientRect();
      const ratio = (clientY - rect.top) / Math.max(rect.height, 1);
      const position = ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
      return { type: 'folder', id: targetId, position, element: folderRow };
    } else {
      return { type: 'folder', id: targetId, position: 'inside', element: folderRow };
    }
  }

  const noteItem = targetEl.closest('.note-item');
  if (noteItem && ui.dragState.type === 'note') {
    const targetId = noteItem.dataset.noteId;
    if (targetId === ui.dragState.id) return null;
    const rect = noteItem.getBoundingClientRect();
    const ratio = (clientY - rect.top) / Math.max(rect.height, 1);
    const position = ratio < 0.5 ? 'before' : 'after';
    return { type: 'note', id: targetId, position, element: noteItem };
  }

  return null;
}

export function applyDropVisual(candidate) {
  clearDropIndicators();
  ui.dropTarget = candidate;
  if (!candidate || !candidate.element) return;

  if (candidate.type === 'root' || candidate.type === 'trash') {
    candidate.element.classList.add('is-drop-active');
  } else {
    candidate.element.classList.add(`drop-${candidate.position}`);
  }
}

export function performDrop(drag, target) {
  if (!drag || !target) return;

  if (target.type === 'trash') {
    if (drag.type === 'folder') {
      requestDeleteFolder(drag.id);
    } else if (drag.type === 'note') {
      moveNoteToTrash(drag.id);
    }
    return;
  }

  if (drag.type === 'folder') {
    const dragIdx = state.folders.findIndex((f) => f.id === drag.id);
    if (dragIdx === -1) return;
    const [dragFolder] = state.folders.splice(dragIdx, 1);

    if (target.type === 'root') {
      dragFolder.parentId = null;
      state.folders.unshift(dragFolder);
    } else if (target.type === 'folder') {
      const targetIdx = state.folders.findIndex((f) => f.id === target.id);
      if (targetIdx === -1) {
        state.folders.push(dragFolder);
        return;
      }
      const targetFolder = state.folders[targetIdx];

      if (target.position === 'inside') {
        dragFolder.parentId = targetFolder.id;
        targetFolder.expanded = true;
        state.folders.splice(targetIdx + 1, 0, dragFolder);
      } else if (target.position === 'before') {
        dragFolder.parentId = targetFolder.parentId || null;
        state.folders.splice(targetIdx, 0, dragFolder);
      } else {
        dragFolder.parentId = targetFolder.parentId || null;
        state.folders.splice(targetIdx + 1, 0, dragFolder);
      }
    }
    showToast('Pasta reorganizada!');
  } else if (drag.type === 'note') {
    const dragIdx = state.notes.findIndex((n) => n.id === drag.id);
    if (dragIdx === -1) return;
    const [dragNote] = state.notes.splice(dragIdx, 1);

    if (target.type === 'folder') {
      dragNote.folderId = target.id;
      const targetFolder = state.folders.find((f) => f.id === target.id);
      if (targetFolder) targetFolder.expanded = true;
      state.notes.unshift(dragNote);
      showToast('Anotação movida!');
    } else if (target.type === 'note') {
      const targetIdx = state.notes.findIndex((n) => n.id === target.id);
      if (targetIdx === -1) {
        state.notes.push(dragNote);
        return;
      }
      const targetNote = state.notes[targetIdx];
      dragNote.folderId = targetNote.folderId;
      dragNote.pinned = Boolean(targetNote.pinned);
      const insertIdx = target.position === 'before' ? targetIdx : targetIdx + 1;
      state.notes.splice(insertIdx, 0, dragNote);
      showToast('Anotação reordenada!');
    }
  }

  saveState();
  renderFolderTree();
  renderEditor();
}

export function setupDragAndDrop() {
  el.folderTree.addEventListener('dragstart', (e) => {
    if (e.target.closest('button')) {
      e.preventDefault();
      return;
    }
    const noteEl = e.target.closest('.note-item');
    const folderEl = e.target.closest('.folder-row');

    if (noteEl) {
      ui.dragState = { type: 'note', id: noteEl.dataset.noteId };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', ui.dragState.id);
      requestAnimationFrame(() => noteEl.classList.add('is-dragging'));
    } else if (folderEl) {
      ui.dragState = { type: 'folder', id: folderEl.dataset.folderRow };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', ui.dragState.id);
      el.rootDropZone.classList.remove('hidden');
      requestAnimationFrame(() => folderEl.classList.add('is-dragging'));
    }
  });

  const handleDragOver = (e) => {
    if (!ui.dragState) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const candidate = evaluateDropAtPoint(e.clientX, e.clientY, e.target);
    applyDropVisual(candidate);
  };

  const handleDrop = (e) => {
    if (!ui.dragState) return;
    e.preventDefault();
    const candidate = evaluateDropAtPoint(e.clientX, e.clientY, e.target) || ui.dropTarget;
    const currentDrag = ui.dragState;
    endDragCleanup();
    if (candidate) {
      performDrop(currentDrag, candidate);
    }
  };

  el.folderTree.addEventListener('dragover', handleDragOver);
  el.rootDropZone.addEventListener('dragover', handleDragOver);
  el.openTrashBtn.addEventListener('dragover', handleDragOver);
  el.folderTree.addEventListener('drop', handleDrop);
  el.rootDropZone.addEventListener('drop', handleDrop);
  el.openTrashBtn.addEventListener('drop', handleDrop);
  document.addEventListener('dragend', endDragCleanup);

  // --- MOBILE / TOUCH: Pointer Drag via alça .drag-handle ---
  el.folderTree.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const handle = e.target.closest('.drag-handle');
    if (!handle) return;

    e.preventDefault();
    const type = handle.dataset.dragType;
    const id = handle.dataset.dragId;
    ui.dragState = { type, id };

    const sourceRow = handle.closest(type === 'folder' ? '.folder-row' : '.note-item');
    const label =
      type === 'folder'
        ? state.folders.find((f) => f.id === id)?.name || 'Pasta'
        : state.notes.find((n) => n.id === id)?.title || 'Sem título';

    if (sourceRow) sourceRow.classList.add('is-dragging');
    if (type === 'folder') el.rootDropZone.classList.remove('hidden');

    ui.touchDragGhost = document.createElement('div');
    ui.touchDragGhost.className = 'drag-ghost';
    ui.touchDragGhost.textContent = label;
    ui.touchDragGhost.style.left = `${e.clientX + 12}px`;
    ui.touchDragGhost.style.top = `${e.clientY - 18}px`;
    document.body.appendChild(ui.touchDragGhost);

    const onPointerMove = (moveEvent) => {
      if (!ui.dragState) return;
      if (ui.touchDragGhost) {
        ui.touchDragGhost.style.left = `${moveEvent.clientX + 12}px`;
        ui.touchDragGhost.style.top = `${moveEvent.clientY - 18}px`;
      }
      const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
      const candidate = evaluateDropAtPoint(moveEvent.clientX, moveEvent.clientY, under);
      applyDropVisual(candidate);
    };

    const onPointerUp = () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);

      const currentDrag = ui.dragState;
      const currentTarget = ui.dropTarget;
      endDragCleanup();
      if (currentDrag && currentTarget) {
        performDrop(currentDrag, currentTarget);
      }
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
  });
}
