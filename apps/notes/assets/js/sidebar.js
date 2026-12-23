import { el } from './dom.js';
import { escapeHtml, formatRelativeTime } from './utils.js';
import { state, getOrderedNotesForFolder } from './state.js';
import { noteMatchesTag, noteMatchesQuery, renderTagFilterBar } from './tags.js';
import { updateTrashBadge } from './modals.js';

/* =========================================================
   RENDERIZAÇÃO DA ÁRVORE DE PASTAS E NOTAS
   ========================================================= */
export function getNoteSnippet(content) {
  const lines = (content || '')
    .split('\n')
    .map((l) => l.replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '').trim())
    .filter(Boolean);
  return lines[0] || 'Sem conteúdo...';
}

const DRAG_GRIP_SVG = `
  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="3" r="1.3"/><circle cx="11" cy="3" r="1.3"/>
    <circle cx="5" cy="8" r="1.3"/><circle cx="11" cy="8" r="1.3"/>
    <circle cx="5" cy="13" r="1.3"/><circle cx="11" cy="13" r="1.3"/>
  </svg>`;

export function folderMatchesTree(folderId, query, tagFilter) {
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return false;
  if (!tagFilter && query && folder.name.toLowerCase().includes(query)) return true;

  const hasMatchingNote = state.notes.some(
    (n) =>
      n.folderId === folderId &&
      noteMatchesTag(n, tagFilter) &&
      noteMatchesQuery(n, query)
  );
  if (hasMatchingNote) return true;

  return state.folders
    .filter((f) => (f.parentId || null) === folderId)
    .some((child) => folderMatchesTree(child.id, query, tagFilter));
}

export function renderFolderNode(folder, query, ancestorMatched, tagFilter) {
  const folderNameMatches =
    !tagFilter && (!query || ancestorMatched || folder.name.toLowerCase().includes(query));
  if ((query || tagFilter) && !folderNameMatches && !folderMatchesTree(folder.id, query, tagFilter)) {
    return '';
  }

  const childFolders = state.folders.filter((f) => (f.parentId || null) === folder.id);
  const folderNotes = getOrderedNotesForFolder(folder.id).filter((n) => {
    if (!noteMatchesTag(n, tagFilter)) return false;
    if (!query || folderNameMatches) return true;
    return noteMatchesQuery(n, query);
  });

  const totalItemsCount = folderNotes.length + childFolders.length;
  const isOpen = query || tagFilter ? true : folder.expanded !== false;

  const childFoldersHtml = childFolders
    .map((cf) => renderFolderNode(cf, query, folderNameMatches && !tagFilter, tagFilter))
    .join('');

  const notesHtml = folderNotes
    .map((note) => {
      const isSelected = note.id === state.activeNoteId;
      const title = escapeHtml(note.title || 'Sem título');
      const snippet = escapeHtml(getNoteSnippet(note.content));
      const tags = note.tags || [];
      const visibleTags = tags.slice(0, 3);
      const extraTags = tags.length - visibleTags.length;
      const tagsHtml = visibleTags.length
        ? `<div class="note-item-tags">${visibleTags
            .map((t) => `<span class="note-item-tag">#${escapeHtml(t)}</span>`)
            .join('')}${
            extraTags > 0 ? `<span class="note-item-tag is-more">+${extraTags}</span>` : ''
          }</div>`
        : '';
      return `
        <div class="note-item ${isSelected ? 'is-selected' : ''}" data-note-id="${note.id}" draggable="true" role="button" tabindex="0">
          <span class="drag-handle" data-drag-type="note" data-drag-id="${note.id}" title="Arrastar anotação">${DRAG_GRIP_SVG}</span>
          <div class="note-item-body">
            <div class="note-item-top">
              <span class="note-item-title">${title}</span>
              ${note.pinned ? '<span class="note-pin-badge" title="Fixada">★</span>' : ''}
            </div>
            <div class="note-item-snippet">${snippet}</div>
            ${tagsHtml}
            <div class="note-item-meta">${formatRelativeTime(note.updatedAt)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const emptyHint =
    !childFoldersHtml && !notesHtml
      ? `<div class="folder-empty-hint">Pasta vazia</div>`
      : '';

  return `
    <div class="folder-group ${isOpen ? 'is-open' : ''}" data-folder-id="${folder.id}">
      <div class="folder-row" data-toggle-folder="${folder.id}" data-folder-row="${folder.id}" draggable="true" style="--folder-color:${escapeHtml(folder.color || '#FFD866')}">
        <span class="drag-handle" data-drag-type="folder" data-drag-id="${folder.id}" title="Arrastar pasta">${DRAG_GRIP_SVG}</span>
        <span class="folder-chevron" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </span>
        <span class="folder-glyph" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/>
          </svg>
        </span>
        <span class="folder-name">${escapeHtml(folder.name)}</span>
        <span class="folder-count">${totalItemsCount}</span>
        <span class="folder-row-actions">
          <button class="mini-icon-btn" type="button" data-add-note-in="${folder.id}" title="Nova anotação nesta pasta" aria-label="Nova anotação nesta pasta">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          <button class="mini-icon-btn" type="button" data-add-subfolder="${folder.id}" title="Nova subpasta" aria-label="Nova subpasta">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              <line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>
            </svg>
          </button>
          <button class="mini-icon-btn" type="button" data-rename-folder="${folder.id}" title="Editar pasta" aria-label="Editar pasta">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button class="mini-icon-btn danger" type="button" data-delete-folder="${folder.id}" title="Excluir pasta" aria-label="Excluir pasta">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </span>
      </div>
      <div class="folder-children">
        ${childFoldersHtml}
        ${notesHtml}
        ${emptyHint}
      </div>
    </div>
  `;
}

export function renderFolderTree() {
  const query = state.searchQuery.trim().toLowerCase();
  el.clearSearchBtn.classList.toggle('hidden', !query);
  updateTrashBadge();
  renderTagFilterBar();
  const tagFilter = state.activeTagFilter;

  if (state.folders.length === 0) {
    el.folderTree.innerHTML = `
      <div class="folder-empty-hint" style="text-align:center; padding: 24px 12px;">
        Nenhuma pasta criada.<br/>Clique no ícone de pasta acima para começar.
      </div>
    `;
    return;
  }

  const rootFolders = state.folders.filter((f) => !f.parentId);
  const html = rootFolders.map((f) => renderFolderNode(f, query, false, tagFilter)).join('');
  el.folderTree.innerHTML =
    html || `<div class="folder-empty-hint" style="text-align:center; padding: 20px;">Nenhum resultado encontrado.</div>`;
}
