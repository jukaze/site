import { loadAppState, saveAppState } from './db.js';
import { el } from './dom.js';
import { uid, formatRelativeTime, showToast } from './utils.js';
import { normalizeTagList } from './tags.js';

/* =========================================================
   ESTADO DA APLICAÇÃO
   ========================================================= */
export const state = {
  folders: [],
  notes: [],
  trash: [],          // [{ id, kind: 'note' | 'folder', deletedAt, ... }]
  activeNoteId: null,
  viewMode: 'inline', // 'inline' | 'split' | 'preview' | 'raw'
  theme: 'auto',      // 'auto' | 'light' | 'dark'
  searchQuery: '',
  activeTagFilter: ''
};

export const ui = {
  editingBlockIndex: null,
  folderModalMode: { type: 'create', folderId: null, parentId: null, color: '#FFD866' },
  pendingConfirmAction: null,
  deferredInstallPrompt: null,
  // Estado de Drag-and-Drop (Desktop HTML5 + Touch Pointer)
  dragState: null,
  dropTarget: null,
  touchDragGhost: null
};

/* =========================================================
   DADOS INICIAIS & PERSISTÊNCIA
   ========================================================= */
export function createSeedData() {
  const now = Date.now();
  const f1 = { id: uid('fld'), parentId: null, name: 'Boas-vindas', color: '#FFD866', expanded: true, createdAt: now };
  const f2 = { id: uid('fld'), parentId: null, name: 'Projetos', color: '#78DCE8', expanded: true, createdAt: now };
  const f3 = { id: uid('fld'), parentId: f2.id, name: 'Documentação', color: '#A9DC76', expanded: true, createdAt: now };

  const n1 = {
    id: uid('nte'),
    folderId: f1.id,
    title: 'Guia Rápido de Markdown',
    pinned: true,
    tags: ['guia', 'markdown'],
    createdAt: now,
    updatedAt: now,
    content: [
      '# Bem-vindo ao Anotações',
      '',
      'Este PWA usa o tema **Monokai Pro** (claro e escuro) e possui **pré-visualização inline ao vivo**.',
      'Clique em qualquer linha para editá-la em Markdown — as demais permanecem formatadas!',
      '',
      '## Recursos principais',
      '- [x] Pastas e **subpastas** organizadas com cores',
      '- [x] Reordenação por **drag-and-drop** (arraste pastas ou notas)',
      '- [x] **Lixeira** com restauração de notas e pastas',
      '- [x] Pré-visualização simultânea `Inline` ou modo `Dividido`',
      '- [ ] Experimente marcar esta caixa clicando nela',
      '- [ ] Exporte seus dados em **JSON** no menu de **Configurações**',
      '',
      '> Dica: Use `==destaque==` para marcar ==trechos importantes== rapidamente.',
      '',
      '```javascript',
      'const app = "Anotações";',
      'console.log(`${app} pronto para uso offline!`);',
      '```'
    ].join('\n')
  };

  const n2 = {
    id: uid('nte'),
    folderId: f2.id,
    title: 'Checklist de Ideias',
    pinned: false,
    tags: ['ideias', 'checklist'],
    createdAt: now - 3600000,
    updatedAt: now - 3600000,
    content: [
      '## Próximos passos',
      '1. Arrastar uma pasta sobre outra para criar subpastas',
      '2. Usar o modo **Dividido** para textos longos',
      '3. Salvar um backup periódico em `.json`',
      '',
      '| Recurso | Atalho / Sintaxe |',
      '| --- | --- |',
      '| Negrito | `**texto**` |',
      '| Código | `` `código` `` |',
      '| Tarefa | `- [ ] item` |'
    ].join('\n')
  };

  const n3 = {
    id: uid('nte'),
    folderId: f3.id,
    title: 'Notas de Arquitetura',
    pinned: false,
    tags: ['arquitetura'],
    createdAt: now - 7200000,
    updatedAt: now - 7200000,
    content: 'Exemplo de anotação dentro de uma **subpasta** (`Projetos / Documentação`).'
  };

  return {
    folders: [f1, f2, f3],
    notes: [n1, n2, n3],
    trash: [],
    activeNoteId: n1.id,
    viewMode: 'inline',
    theme: 'auto'
  };
}

export function resetToSeedData() {
  const seed = createSeedData();
  state.folders = seed.folders;
  state.notes = seed.notes;
  state.trash = seed.trash;
  state.activeNoteId = seed.activeNoteId;
  state.viewMode = seed.viewMode;
  state.theme = seed.theme;
  state.searchQuery = '';
  state.activeTagFilter = '';
  ui.editingBlockIndex = null;
  return saveState();
}

export async function loadState() {
  try {
    const parsed = await loadAppState();
    if (parsed && Array.isArray(parsed.folders) && Array.isArray(parsed.notes)) {
      state.folders = parsed.folders.map((f) => ({ ...f, parentId: f.parentId || null }));
      state.notes = parsed.notes.map((n) => ({ ...n, tags: normalizeTagList(n.tags) }));
      state.trash = Array.isArray(parsed.trash) ? parsed.trash : [];
      state.activeNoteId = parsed.activeNoteId || (state.notes[0] ? state.notes[0].id : null);
      state.viewMode = ['inline', 'split', 'preview', 'raw'].includes(parsed.viewMode) ? parsed.viewMode : 'inline';
      state.theme = ['auto', 'light', 'dark'].includes(parsed.theme) ? parsed.theme : 'auto';
      return;
    }
  } catch (err) {
    console.error('Erro ao carregar dados do IndexedDB:', err);
    showToast('Erro ao abrir o armazenamento local (IndexedDB).', true);
  }
  await resetToSeedData();
}

export function saveState(updateStatusLabel = false) {
  const snapshot = {
    folders: state.folders,
    notes: state.notes,
    trash: state.trash,
    activeNoteId: state.activeNoteId,
    viewMode: state.viewMode,
    theme: state.theme
  };

  return saveAppState(snapshot)
    .then(() => {
      if (updateStatusLabel) {
        el.statusSaveTime.textContent = 'Salvo agora';
      }
    })
    .catch((err) => {
      console.error('Erro ao salvar no IndexedDB:', err);
      const isQuota = err && err.name === 'QuotaExceededError';
      showToast(
        isQuota ? 'Espaço de armazenamento local cheio!' : 'Erro ao salvar dados localmente!',
        true
      );
    });
}

export function getActiveNote() {
  return state.notes.find((n) => n.id === state.activeNoteId) || null;
}

/* =========================================================
   AUXILIARES DE HIERARQUIA (SUBPASTAS)
   ========================================================= */
export function isDescendantFolder(potentialChildId, ancestorId) {
  let cur = state.folders.find((f) => f.id === potentialChildId);
  const seen = new Set();
  while (cur && cur.parentId) {
    if (seen.has(cur.id)) break;
    seen.add(cur.id);
    if (cur.parentId === ancestorId) return true;
    cur = state.folders.find((f) => f.id === cur.parentId);
  }
  return false;
}

export function getDescendantFolderIds(rootFolderId) {
  const result = [rootFolderId];
  for (let i = 0; i < result.length; i++) {
    const pid = result[i];
    state.folders.forEach((f) => {
      if ((f.parentId || null) === pid && !result.includes(f.id)) {
        result.push(f.id);
      }
    });
  }
  return result;
}

export function getHierarchicalFolderOptions(excludeFolderId = null) {
  const options = [];
  function walk(parentId, depth) {
    state.folders
      .filter((f) => (f.parentId || null) === parentId)
      .forEach((f) => {
        if (excludeFolderId && (f.id === excludeFolderId || isDescendantFolder(f.id, excludeFolderId))) {
          return;
        }
        const prefix = depth > 0 ? `${'  '.repeat(depth)}↳ ` : '';
        options.push({ id: f.id, label: `${prefix}${f.name}`, depth });
        walk(f.id, depth + 1);
      });
  }
  walk(null, 0);
  return options;
}

export function getOrderedNotesForFolder(folderId) {
  const notesInFolder = state.notes.filter((n) => n.folderId === folderId);
  const pinned = notesInFolder.filter((n) => n.pinned);
  const regular = notesInFolder.filter((n) => !n.pinned);
  return [...pinned, ...regular];
}
