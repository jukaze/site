import { el } from './dom.js';
import { uid, showToast } from './utils.js';
import { state, ui, saveState, getActiveNote } from './state.js';
import { applyTheme } from './theme.js';
import { normalizeTagList } from './tags.js';
import { renderFolderTree } from './sidebar.js';
import { renderEditor } from './editor.js';

/* =========================================================
   EXPORTAÇÃO (MARKDOWN & JSON) & IMPORTAÇÃO JSON
   ========================================================= */
function pad2(num) {
  return String(num).padStart(2, '0');
}

function formatLocalIsoWithSeconds(date) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMin);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMinutes = pad2(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMinutes}`;
}

function formatFileTimestamp(date) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
}

function sanitizeFilename(title) {
  const cleaned = String(title || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned || 'nota';
}

export function exportActiveNoteMarkdown() {
  const note = getActiveNote();
  if (!note) return;

  const title = (note.title || '').trim();
  const body = note.content || '';
  const hasTopHeading = /^\s*#\s+/.test(body);
  const markdown =
    title && !hasTopHeading
      ? body
        ? `# ${title}\n\n${body}`
        : `# ${title}\n`
      : body;

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(title)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Nota exportada em Markdown!');
}

export function buildExportPayload(now = new Date()) {
  return {
    app: 'Anotações',
    schemaVersion: 4,
    exportedAt: formatLocalIsoWithSeconds(now),
    theme: state.theme,
    folders: state.folders,
    notes: state.notes,
    trash: state.trash
  };
}

export function downloadJsonBackup() {
  const now = new Date();
  const payload = buildExportPayload(now);
  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `anotacoes-backup-${formatFileTimestamp(now)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Backup JSON exportado!');
}

export async function copyJsonBackup() {
  try {
    const jsonString = JSON.stringify(buildExportPayload(), null, 2);
    await navigator.clipboard.writeText(jsonString);
    showToast('JSON copiado para a área de transferência!');
  } catch {
    showToast('Não foi possível copiar automaticamente.', true);
  }
}

export function handleImportFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!Array.isArray(parsed.folders) || !Array.isArray(parsed.notes)) {
        throw new Error('Estrutura JSON inválida.');
      }

      const mode = el.importModeSelect.value;
      const cleanFolders = parsed.folders.map((f) => ({
        id: String(f.id || uid('fld')),
        parentId: f.parentId ? String(f.parentId) : null,
        name: String(f.name || 'Sem nome'),
        color: String(f.color || '#FFD866'),
        expanded: f.expanded !== false,
        createdAt: Number(f.createdAt) || Date.now()
      }));

      const cleanNotes = parsed.notes.map((n) => ({
        id: String(n.id || uid('nte')),
        folderId: String(n.folderId || (cleanFolders[0] ? cleanFolders[0].id : '')),
        title: String(n.title || ''),
        content: String(n.content || ''),
        tags: normalizeTagList(n.tags),
        pinned: Boolean(n.pinned),
        createdAt: Number(n.createdAt) || Date.now(),
        updatedAt: Number(n.updatedAt) || Date.now()
      }));

      const cleanTrash = Array.isArray(parsed.trash)
        ? parsed.trash
            .filter((t) => t && (t.kind === 'note' || t.kind === 'folder'))
            .map((t) => ({ ...t, id: String(t.id || uid('tr')) }))
        : [];

      if (mode === 'replace') {
        state.folders = cleanFolders;
        state.notes = cleanNotes;
        state.trash = cleanTrash;
        state.activeNoteId = cleanNotes[0] ? cleanNotes[0].id : null;
        if (['auto', 'light', 'dark'].includes(parsed.theme)) {
          applyTheme(parsed.theme);
        }
      } else {
        const existingFolderIds = new Set(state.folders.map((f) => f.id));
        const existingNoteIds = new Set(state.notes.map((n) => n.id));
        const folderIdMap = new Map();

        cleanFolders.forEach((f) => {
          let newId = f.id;
          if (existingFolderIds.has(newId)) {
            newId = uid('fld');
          }
          folderIdMap.set(f.id, newId);
          existingFolderIds.add(newId);
        });

        cleanFolders.forEach((f) => {
          state.folders.push({
            ...f,
            id: folderIdMap.get(f.id),
            parentId: f.parentId ? folderIdMap.get(f.parentId) || null : null
          });
        });

        cleanNotes.forEach((n) => {
          const newId = existingNoteIds.has(n.id) ? uid('nte') : n.id;
          existingNoteIds.add(newId);
          const mappedFolderId = folderIdMap.get(n.folderId) || (state.folders[0] ? state.folders[0].id : '');
          state.notes.push({ ...n, id: newId, folderId: mappedFolderId });
        });

        const existingTrashIds = new Set(state.trash.map((t) => t.id));
        cleanTrash.forEach((t) => {
          const newTrashId = existingTrashIds.has(t.id) ? uid('tr') : t.id;
          existingTrashIds.add(newTrashId);
          state.trash.push({ ...t, id: newTrashId });
        });

        if (!state.activeNoteId && state.notes[0]) {
          state.activeNoteId = state.notes[0].id;
        }
      }

      ui.editingBlockIndex = null;
      saveState();
      renderFolderTree();
      renderEditor();

      el.importFeedback.textContent = `Importação concluída: ${cleanFolders.length} pasta(s) e ${cleanNotes.length} anotação(ões).`;
      el.importFeedback.classList.remove('hidden', 'is-error');
      showToast('Dados importados com sucesso!');
    } catch {
      el.importFeedback.textContent = 'Erro: arquivo JSON inválido ou incompatível.';
      el.importFeedback.classList.remove('hidden');
      el.importFeedback.classList.add('is-error');
    } finally {
      el.importFileInput.value = '';
    }
  };
  reader.readAsText(file);
}
