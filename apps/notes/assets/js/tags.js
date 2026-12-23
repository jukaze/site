import { el } from './dom.js';
import { escapeHtml } from './utils.js';
import { state, saveState, getActiveNote } from './state.js';
import { renderFolderTree } from './sidebar.js';

/* =========================================================
   GERENCIAMENTO DE TAGS
   ========================================================= */
export function normalizeTag(raw) {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .slice(0, 32);
}

export function normalizeTagList(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  tags.forEach((raw) => {
    const cleaned = normalizeTag(raw);
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  });
  return out;
}

export function getAllTags() {
  const map = new Map();
  state.notes.forEach((note) => {
    (note.tags || []).forEach((tag) => {
      const key = tag.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { label: tag, count: 0 });
      }
      map.get(key).count += 1;
    });
  });
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

export function noteMatchesTag(note, tagFilter) {
  if (!tagFilter) return true;
  const needle = tagFilter.toLowerCase();
  return (note.tags || []).some((t) => t.toLowerCase() === needle);
}

export function noteMatchesQuery(note, query) {
  if (!query) return true;
  const cleanQ = query.replace(/^#+/, '');
  return (
    (note.title || '').toLowerCase().includes(query) ||
    (note.content || '').toLowerCase().includes(query) ||
    (cleanQ && (note.tags || []).some((t) => t.toLowerCase().includes(cleanQ)))
  );
}

export function renderTagFilterBar() {
  const allTags = getAllTags();
  if (
    state.activeTagFilter &&
    !allTags.some((t) => t.label.toLowerCase() === state.activeTagFilter.toLowerCase())
  ) {
    state.activeTagFilter = '';
  }

  if (allTags.length === 0) {
    el.tagFilterBar.innerHTML = '';
    el.tagFilterBar.classList.add('hidden');
    return;
  }

  el.tagFilterBar.classList.remove('hidden');
  const chipsHtml = allTags
    .map((t) => {
      const isActive =
        state.activeTagFilter &&
        t.label.toLowerCase() === state.activeTagFilter.toLowerCase();
      return `<button type="button" class="tag-filter-chip${isActive ? ' is-active' : ''}" data-filter-tag="${escapeHtml(t.label)}">#${escapeHtml(t.label)} (${t.count})</button>`;
    })
    .join('');

  const clearBtnHtml = state.activeTagFilter
    ? `<button type="button" class="tag-filter-clear" data-clear-tag-filter="1" title="Limpar filtro">× limpar</button>`
    : '';

  el.tagFilterBar.innerHTML = chipsHtml + clearBtnHtml;

  el.allTagsDatalist.innerHTML = allTags
    .map((t) => `<option value="${escapeHtml(t.label)}"></option>`)
    .join('');
}

export function renderNoteTags(note) {
  const tags = note ? note.tags || [] : [];
  el.noteTagsList.innerHTML = tags
    .map(
      (tag) => `
        <span class="tag-chip">
          <button type="button" class="tag-chip-label" data-filter-from-note="${escapeHtml(tag)}" title="Filtrar por #${escapeHtml(tag)}">#${escapeHtml(tag)}</button>
          <button type="button" class="tag-chip-remove" data-remove-tag="${escapeHtml(tag)}" aria-label="Remover tag ${escapeHtml(tag)}" title="Remover tag">×</button>
        </span>
      `
    )
    .join('');
}

export function addTagsToActiveNote(rawInput) {
  const note = getActiveNote();
  if (!note) return;

  const parts = String(rawInput || '')
    .split(',')
    .map((p) => normalizeTag(p))
    .filter(Boolean);

  if (parts.length === 0) return;

  note.tags = normalizeTagList(note.tags);
  const existingKeys = new Set(note.tags.map((t) => t.toLowerCase()));
  let added = 0;

  parts.forEach((tag) => {
    const key = tag.toLowerCase();
    if (!existingKeys.has(key)) {
      note.tags.push(tag);
      existingKeys.add(key);
      added += 1;
    }
  });

  if (added > 0) {
    note.updatedAt = Date.now();
    saveState(true);
    renderNoteTags(note);
    renderFolderTree();
  }
}

export function removeTagFromActiveNote(tagToRemove) {
  const note = getActiveNote();
  if (!note) return;

  const targetKey = String(tagToRemove || '').toLowerCase();
  const before = (note.tags || []).length;
  note.tags = (note.tags || []).filter((t) => t.toLowerCase() !== targetKey);
  if (note.tags.length !== before) {
    note.updatedAt = Date.now();
    saveState(true);
    renderNoteTags(note);
    renderFolderTree();
  }
}
