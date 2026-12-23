(() => {
  'use strict';

  const STORAGE_KEY = 'anotacoes_monokai_pwa_v1';

  /* =========================================================
     ESTADO DA APLICAÇÃO
     ========================================================= */
  let state = {
    folders: [],
    notes: [],
    trash: [],          // [{ id, kind: 'note' | 'folder', deletedAt, ... }]
    activeNoteId: null,
    viewMode: 'inline', // 'inline' | 'split' | 'raw'
    theme: 'dark',      // 'dark' | 'light'
    searchQuery: ''
  };

  let editingBlockIndex = null;
  let folderModalMode = { type: 'create', folderId: null, parentId: null, color: '#FFD866' };
  let pendingConfirmAction = null;
  let deferredInstallPrompt = null;

  // Estado de Drag-and-Drop (Desktop HTML5 + Touch Pointer)
  let dragState = null;  // { type: 'folder' | 'note', id: string }
  let dropTarget = null; // { type: 'folder' | 'note' | 'root' | 'trash', id: string | null, position: 'before' | 'inside' | 'after' }
  let touchDragGhost = null;

  /* =========================================================
     ELEMENTOS DO DOM
     ========================================================= */
  const el = {
    app: document.getElementById('app'),
    folderTree: document.getElementById('folderTree'),
    rootDropZone: document.getElementById('rootDropZone'),
    searchInput: document.getElementById('searchInput'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    newFolderBtn: document.getElementById('newFolderBtn'),
    newNoteQuickBtn: document.getElementById('newNoteQuickBtn'),
    openTrashBtn: document.getElementById('openTrashBtn'),
    trashCountBadge: document.getElementById('trashCountBadge'),
    emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),
    emptyNewFolderBtn: document.getElementById('emptyNewFolderBtn'),
    openDataModalBtn: document.getElementById('openDataModalBtn'),
    installPwaBtn: document.getElementById('installPwaBtn'),

    emptyState: document.getElementById('emptyState'),
    activeEditorShell: document.getElementById('activeEditorShell'),
    mobileBackBtn: document.getElementById('mobileBackBtn'),
    toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
    activeFolderDot: document.getElementById('activeFolderDot'),
    noteFolderSelect: document.getElementById('noteFolderSelect'),
    noteTitleInput: document.getElementById('noteTitleInput'),
    pinNoteBtn: document.getElementById('pinNoteBtn'),
    deleteNoteBtn: document.getElementById('deleteNoteBtn'),
    markdownToolbar: document.getElementById('markdownToolbar'),
    editorContainer: document.getElementById('editorContainer'),
    statusWordCount: document.getElementById('statusWordCount'),
    statusSaveTime: document.getElementById('statusSaveTime'),

    folderModal: document.getElementById('folderModal'),
    folderModalTitle: document.getElementById('folderModalTitle'),
    folderNameInput: document.getElementById('folderNameInput'),
    folderParentSelect: document.getElementById('folderParentSelect'),
    folderColorPicker: document.getElementById('folderColorPicker'),
    saveFolderBtn: document.getElementById('saveFolderBtn'),
    cancelFolderBtn: document.getElementById('cancelFolderBtn'),

    trashModal: document.getElementById('trashModal'),
    trashModalSubtitle: document.getElementById('trashModalSubtitle'),
    emptyTrashBtn: document.getElementById('emptyTrashBtn'),
    trashList: document.getElementById('trashList'),
    closeTrashModalBtn: document.getElementById('closeTrashModalBtn'),

    dataModal: document.getElementById('dataModal'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    copyJsonBtn: document.getElementById('copyJsonBtn'),
    importFileInput: document.getElementById('importFileInput'),
    importModeSelect: document.getElementById('importModeSelect'),
    importFeedback: document.getElementById('importFeedback'),
    closeDataModalBtn: document.getElementById('closeDataModalBtn'),

    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmWarning: document.getElementById('confirmWarning'),
    confirmWarningText: document.getElementById('confirmWarningText'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmActionBtn: document.getElementById('confirmActionBtn'),
    cancelConfirmBtn: document.getElementById('cancelConfirmBtn'),

    toastContainer: document.getElementById('toastContainer')
  };

  /* =========================================================
     UTILITÁRIOS
     ========================================================= */
  function uid(prefix = 'id') {
    if (window.crypto && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url) {
    const trimmed = url.trim();
    if (/^(https?:|mailto:|\/|#)/i.test(trimmed)) {
      return trimmed;
    }
    return '#';
  }

  function formatRelativeTime(ts) {
    if (!ts) return '';
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 10) return 'agora';
    if (diff < 60) return `há ${diff}s`;
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `há ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `há ${hours}h`;
    return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' is-error' : ''}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  /* =========================================================
     TEMA CLARO / ESCURO
     ========================================================= */
  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.theme === 'light' ? '#F1EDE6' : '#221F22');
    }

    const sunIcon = `
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="5"/>
        <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
        <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
      </svg>`;
    const moonIcon = `
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
      </svg>`;

    document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
      btn.innerHTML = state.theme === 'dark' ? sunIcon : moonIcon;
      btn.title = state.theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro';
    });
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    saveState();
  }

  /* =========================================================
     PERSISTÊNCIA E DADOS INICIAIS
     ========================================================= */
  function createSeedData() {
    const now = Date.now();
    const f1 = { id: uid('fld'), parentId: null, name: 'Boas-vindas', color: '#FFD866', expanded: true, createdAt: now };
    const f2 = { id: uid('fld'), parentId: null, name: 'Projetos', color: '#78DCE8', expanded: true, createdAt: now };
    const f3 = { id: uid('fld'), parentId: f2.id, name: 'Documentação', color: '#A9DC76', expanded: true, createdAt: now };

    const n1 = {
      id: uid('nte'),
      folderId: f1.id,
      title: 'Guia Rápido de Markdown',
      pinned: true,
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
        '- [ ] Exporte seus dados em **JSON** no rodapé lateral',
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
      theme: 'dark'
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.folders) && Array.isArray(parsed.notes)) {
          state.folders = parsed.folders.map((f) => ({ ...f, parentId: f.parentId || null }));
          state.notes = parsed.notes;
          state.trash = Array.isArray(parsed.trash) ? parsed.trash : [];
          state.activeNoteId = parsed.activeNoteId || (state.notes[0] ? state.notes[0].id : null);
          state.viewMode = parsed.viewMode || 'inline';
          state.theme = parsed.theme === 'light' ? 'light' : 'dark';
          return;
        }
      }
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    }
    const seed = createSeedData();
    state.folders = seed.folders;
    state.notes = seed.notes;
    state.trash = seed.trash;
    state.activeNoteId = seed.activeNoteId;
    state.viewMode = seed.viewMode;
    state.theme = seed.theme;
    saveState();
  }

  function saveState(updateStatusLabel = false) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          folders: state.folders,
          notes: state.notes,
          trash: state.trash,
          activeNoteId: state.activeNoteId,
          viewMode: state.viewMode,
          theme: state.theme
        })
      );
      if (updateStatusLabel) {
        el.statusSaveTime.textContent = 'Salvo agora';
      }
    } catch {
      showToast('Espaço de armazenamento local cheio!', true);
    }
  }

  function getActiveNote() {
    return state.notes.find((n) => n.id === state.activeNoteId) || null;
  }

  /* =========================================================
     AUXILIARES DE HIERARQUIA (SUBPASTAS)
     ========================================================= */
  function isDescendantFolder(potentialChildId, ancestorId) {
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

  function getDescendantFolderIds(rootFolderId) {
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

  function getHierarchicalFolderOptions(excludeFolderId = null) {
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

  function getOrderedNotesForFolder(folderId) {
    const notesInFolder = state.notes.filter((n) => n.folderId === folderId);
    const pinned = notesInFolder.filter((n) => n.pinned);
    const regular = notesInFolder.filter((n) => !n.pinned);
    return [...pinned, ...regular];
  }

  /* =========================================================
     PARSER MARKDOWN (SEGURO & COM FIX DE INLINE-CODE)
     ========================================================= */
  function extractInlineCodeTokens(rawText, tokens) {
    let out = '';
    let i = 0;

    while (i < rawText.length) {
      if (rawText[i] === '`') {
        let tickCount = 0;
        while (i + tickCount < rawText.length && rawText[i + tickCount] === '`') {
          tickCount++;
        }

        let searchPos = i + tickCount;
        let closePos = -1;

        while (searchPos < rawText.length) {
          if (rawText[searchPos] === '`') {
            let closeCount = 0;
            while (
              searchPos + closeCount < rawText.length &&
              rawText[searchPos + closeCount] === '`'
            ) {
              closeCount++;
            }
            if (closeCount === tickCount) {
              closePos = searchPos;
              break;
            }
            searchPos += closeCount;
          } else {
            searchPos++;
          }
        }

        if (closePos !== -1) {
          let code = rawText.slice(i + tickCount, closePos);
          if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
            code = code.slice(1, -1);
          }
          const idx = tokens.length;
          tokens.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
          out += `\uE000TK${idx}\uE001`;
          i = closePos + tickCount;
          continue;
        }

        out += rawText.slice(i, i + tickCount);
        i += tickCount;
        continue;
      }

      out += rawText[i];
      i++;
    }

    return out;
  }

  function applyInlineEmphasis(str) {
    return str
      .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      .replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
  }

  function parseInlineMarkdown(rawText) {
    const tokens = [];
    let text = extractInlineCodeTokens(rawText, tokens);
    text = escapeHtml(text);

    text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
      const idx = tokens.length;
      tokens.push(`<img src="${escapeHtml(sanitizeUrl(url))}" alt="${alt}" loading="lazy" />`);
      return `\uE000TK${idx}\uE001`;
    });

    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
      const idx = tokens.length;
      const safe = sanitizeUrl(url);
      tokens.push(
        `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${applyInlineEmphasis(label)}</a>`
      );
      return `\uE000TK${idx}\uE001`;
    });

    text = applyInlineEmphasis(text);

    const restore = (str) => str.replace(/\uE000TK(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');
    return restore(restore(text));
  }

  function parseMarkdownBlocks(markdown) {
    const lines = (markdown || '').split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      const fenceMatch = line.match(/^```(.*)$/);
      if (fenceMatch) {
        const start = i;
        const lang = fenceMatch[1].trim();
        i++;
        const codeLines = [];
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        const end = i < lines.length ? i : lines.length - 1;
        if (i < lines.length) i++;
        blocks.push({
          type: 'code',
          startLine: start,
          endLine: end,
          lang,
          raw: lines.slice(start, end + 1).join('\n'),
          code: codeLines.join('\n')
        });
        continue;
      }

      if (
        /^\|.+\|\s*$/.test(line) &&
        i + 1 < lines.length &&
        /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])
      ) {
        const start = i;
        while (i < lines.length && /^\|.+\|\s*$/.test(lines[i])) {
          i++;
        }
        const end = i - 1;
        blocks.push({
          type: 'table',
          startLine: start,
          endLine: end,
          raw: lines.slice(start, end + 1).join('\n')
        });
        continue;
      }

      blocks.push({
        type: 'line',
        startLine: i,
        endLine: i,
        raw: line
      });
      i++;
    }

    return blocks;
  }

  function renderSingleBlockHtml(block) {
    if (block.type === 'code') {
      const langLabel = escapeHtml(block.lang || 'código');
      const escapedCode = escapeHtml(block.code);
      return `
        <div class="md-code-block">
          <div class="md-code-header">
            <span>${langLabel}</span>
            <button type="button" class="md-code-copy" data-copy-code="${escapeHtml(block.code)}">Copiar</button>
          </div>
          <pre><code>${escapedCode || ' '}</code></pre>
        </div>
      `;
    }

    if (block.type === 'table') {
      const rows = block.raw.split('\n').map((r) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      );
      const header = rows[0] || [];
      const bodyRows = rows.slice(2);
      const thead = `<thead><tr>${header.map((h) => `<th>${parseInlineMarkdown(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((row) => `<tr>${row.map((cell) => `<td>${parseInlineMarkdown(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      return `<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`;
    }

    const line = block.raw;
    if (!line.trim()) {
      return '<div class="is-empty-line"></div>';
    }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      return '<hr />';
    }

    const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      return `<h${level}>${parseInlineMarkdown(hMatch[2])}</h${level}>`;
    }

    const qMatch = line.match(/^>\s?(.*)$/);
    if (qMatch) {
      return `<blockquote>${parseInlineMarkdown(qMatch[1])}</blockquote>`;
    }

    const taskMatch = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+(.*)$/);
    if (taskMatch) {
      const indent = Math.min(taskMatch[1].length * 10, 40);
      const checked = taskMatch[2].toLowerCase() === 'x';
      return `
        <div class="md-list-line" style="padding-left:${indent}px">
          <input type="checkbox" class="md-task-checkbox" data-line-index="${block.startLine}" ${checked ? 'checked' : ''} />
          <span class="${checked ? 'md-task-done' : ''}">${parseInlineMarkdown(taskMatch[3])}</span>
        </div>
      `;
    }

    const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
    if (ulMatch) {
      const indent = Math.min(ulMatch[1].length * 10, 40);
      return `
        <div class="md-list-line" style="padding-left:${indent}px">
          <span class="md-list-bullet">•</span>
          <span>${parseInlineMarkdown(ulMatch[2])}</span>
        </div>
      `;
    }

    const olMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
    if (olMatch) {
      const indent = Math.min(olMatch[1].length * 10, 40);
      return `
        <div class="md-list-line" style="padding-left:${indent}px">
          <span class="md-list-num">${escapeHtml(olMatch[2])}</span>
          <span>${parseInlineMarkdown(olMatch[3])}</span>
        </div>
      `;
    }

    return `<p>${parseInlineMarkdown(line)}</p>`;
  }

  function renderFullMarkdownHtml(markdown) {
    return parseMarkdownBlocks(markdown)
      .map((b) => renderSingleBlockHtml(b))
      .join('');
  }

  /* =========================================================
     RENDERIZAÇÃO DA ÁRVORE RECURSIVA (PASTAS + SUBPASTAS + NOTAS)
     ========================================================= */
  function getNoteSnippet(content) {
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

  function folderMatchesTree(folderId, query) {
    const folder = state.folders.find((f) => f.id === folderId);
    if (!folder) return false;
    if (folder.name.toLowerCase().includes(query)) return true;

    const hasMatchingNote = state.notes.some(
      (n) =>
        n.folderId === folderId &&
        ((n.title || '').toLowerCase().includes(query) ||
          (n.content || '').toLowerCase().includes(query))
    );
    if (hasMatchingNote) return true;

    return state.folders
      .filter((f) => (f.parentId || null) === folderId)
      .some((child) => folderMatchesTree(child.id, query));
  }

  function renderFolderNode(folder, query, ancestorMatched) {
    const selfMatches = !query || ancestorMatched || folder.name.toLowerCase().includes(query);
    if (query && !ancestorMatched && !folderMatchesTree(folder.id, query)) {
      return '';
    }

    const childFolders = state.folders.filter((f) => (f.parentId || null) === folder.id);
    const folderNotes = getOrderedNotesForFolder(folder.id).filter((n) => {
      if (!query || selfMatches) return true;
      return (
        (n.title || '').toLowerCase().includes(query) ||
        (n.content || '').toLowerCase().includes(query)
      );
    });

    const totalItemsCount = folderNotes.length + childFolders.length;
    const isOpen = query ? true : folder.expanded !== false;

    const childFoldersHtml = childFolders
      .map((cf) => renderFolderNode(cf, query, selfMatches))
      .join('');

    const notesHtml = folderNotes
      .map((note) => {
        const isSelected = note.id === state.activeNoteId;
        const title = escapeHtml(note.title || 'Sem título');
        const snippet = escapeHtml(getNoteSnippet(note.content));
        return `
          <div class="note-item ${isSelected ? 'is-selected' : ''}" data-note-id="${note.id}" draggable="true" role="button" tabindex="0">
            <span class="drag-handle" data-drag-type="note" data-drag-id="${note.id}" title="Arrastar anotação">${DRAG_GRIP_SVG}</span>
            <div class="note-item-body">
              <div class="note-item-top">
                <span class="note-item-title">${title}</span>
                ${note.pinned ? '<span class="note-pin-badge" title="Fixada">★</span>' : ''}
              </div>
              <div class="note-item-snippet">${snippet}</div>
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

  function renderFolderTree() {
    const query = state.searchQuery.trim().toLowerCase();
    el.clearSearchBtn.classList.toggle('hidden', !query);
    updateTrashBadge();

    if (state.folders.length === 0) {
      el.folderTree.innerHTML = `
        <div class="folder-empty-hint" style="text-align:center; padding: 24px 12px;">
          Nenhuma pasta criada.<br/>Clique no ícone de pasta acima para começar.
        </div>
      `;
      return;
    }

    const rootFolders = state.folders.filter((f) => !f.parentId);
    const html = rootFolders.map((f) => renderFolderNode(f, query, false)).join('');
    el.folderTree.innerHTML =
      html || `<div class="folder-empty-hint" style="text-align:center; padding: 20px;">Nenhum resultado encontrado.</div>`;
  }

  /* =========================================================
     DRAG-AND-DROP (PASTAS, SUBPASTAS, ANOTAÇÕES E LIXEIRA)
     ========================================================= */
  function clearDropIndicators() {
    el.folderTree
      .querySelectorAll('.drop-before, .drop-after, .drop-inside')
      .forEach((node) => node.classList.remove('drop-before', 'drop-after', 'drop-inside'));
    el.rootDropZone.classList.remove('is-drop-active');
    el.openTrashBtn.classList.remove('is-drop-active');
  }

  function endDragCleanup() {
    dragState = null;
    dropTarget = null;
    clearDropIndicators();
    el.rootDropZone.classList.add('hidden');
    el.folderTree.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    if (touchDragGhost) {
      touchDragGhost.remove();
      touchDragGhost = null;
    }
  }

  function evaluateDropAtPoint(clientX, clientY, targetEl) {
    if (!dragState || !targetEl) return null;

    const trashBtn = targetEl.closest('#openTrashBtn');
    if (trashBtn) {
      return { type: 'trash', id: null, position: 'inside', element: trashBtn };
    }

    const rootZone = targetEl.closest('#rootDropZone');
    if (rootZone && dragState.type === 'folder') {
      return { type: 'root', id: null, position: 'inside', element: rootZone };
    }

    const folderRow = targetEl.closest('.folder-row');
    if (folderRow) {
      const targetId = folderRow.dataset.folderRow;
      if (dragState.type === 'folder') {
        if (targetId === dragState.id || isDescendantFolder(targetId, dragState.id)) {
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
    if (noteItem && dragState.type === 'note') {
      const targetId = noteItem.dataset.noteId;
      if (targetId === dragState.id) return null;
      const rect = noteItem.getBoundingClientRect();
      const ratio = (clientY - rect.top) / Math.max(rect.height, 1);
      const position = ratio < 0.5 ? 'before' : 'after';
      return { type: 'note', id: targetId, position, element: noteItem };
    }

    return null;
  }

  function applyDropVisual(candidate) {
    clearDropIndicators();
    dropTarget = candidate;
    if (!candidate || !candidate.element) return;

    if (candidate.type === 'root' || candidate.type === 'trash') {
      candidate.element.classList.add('is-drop-active');
    } else {
      candidate.element.classList.add(`drop-${candidate.position}`);
    }
  }

  function performDrop(drag, target) {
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

  function setupDragAndDrop() {
    el.folderTree.addEventListener('dragstart', (e) => {
      if (e.target.closest('button')) {
        e.preventDefault();
        return;
      }
      const noteEl = e.target.closest('.note-item');
      const folderEl = e.target.closest('.folder-row');

      if (noteEl) {
        dragState = { type: 'note', id: noteEl.dataset.noteId };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragState.id);
        requestAnimationFrame(() => noteEl.classList.add('is-dragging'));
      } else if (folderEl) {
        dragState = { type: 'folder', id: folderEl.dataset.folderRow };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragState.id);
        el.rootDropZone.classList.remove('hidden');
        requestAnimationFrame(() => folderEl.classList.add('is-dragging'));
      }
    });

    const handleDragOver = (e) => {
      if (!dragState) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const candidate = evaluateDropAtPoint(e.clientX, e.clientY, e.target);
      applyDropVisual(candidate);
    };

    const handleDrop = (e) => {
      if (!dragState) return;
      e.preventDefault();
      const candidate = evaluateDropAtPoint(e.clientX, e.clientY, e.target) || dropTarget;
      const currentDrag = dragState;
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
      dragState = { type, id };

      const sourceRow = handle.closest(type === 'folder' ? '.folder-row' : '.note-item');
      const label =
        type === 'folder'
          ? state.folders.find((f) => f.id === id)?.name || 'Pasta'
          : state.notes.find((n) => n.id === id)?.title || 'Sem título';

      if (sourceRow) sourceRow.classList.add('is-dragging');
      if (type === 'folder') el.rootDropZone.classList.remove('hidden');

      touchDragGhost = document.createElement('div');
      touchDragGhost.className = 'drag-ghost';
      touchDragGhost.textContent = label;
      touchDragGhost.style.left = `${e.clientX + 12}px`;
      touchDragGhost.style.top = `${e.clientY - 18}px`;
      document.body.appendChild(touchDragGhost);

      const onPointerMove = (moveEvent) => {
        if (!dragState) return;
        if (touchDragGhost) {
          touchDragGhost.style.left = `${moveEvent.clientX + 12}px`;
          touchDragGhost.style.top = `${moveEvent.clientY - 18}px`;
        }
        const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
        const candidate = evaluateDropAtPoint(moveEvent.clientX, moveEvent.clientY, under);
        applyDropVisual(candidate);
      };

      const onPointerUp = () => {
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        document.removeEventListener('pointercancel', onPointerUp);

        const currentDrag = dragState;
        const currentTarget = dropTarget;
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

  /* =========================================================
     RENDERIZAÇÃO DO EDITOR (INLINE / DIVIDIDO / FONTE)
     ========================================================= */
  function updateNoteStats(note) {
    const text = note ? note.content || '' : '';
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.length;
    el.statusWordCount.textContent = `${words} ${words === 1 ? 'palavra' : 'palavras'} · ${chars} caracteres`;
  }

  function autoResizeTextarea(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(ta.scrollHeight, 26)}px`;
  }

  function toggleTaskAtLine(lineIndex) {
    const note = getActiveNote();
    if (!note) return;
    const lines = (note.content || '').split('\n');
    const line = lines[lineIndex];
    if (line === undefined) return;

    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+\[)( |x|X)(\]\s+)/, (_, p1, stateChar, p3) => {
      return `${p1}${stateChar.toLowerCase() === 'x' ? ' ' : 'x'}${p3}`;
    });

    note.content = lines.join('\n');
    note.updatedAt = Date.now();
    saveState(true);
    updateNoteStats(note);
    renderEditorBody();
    renderFolderTree();
  }

  function renderInlineEditor(note) {
    const blocks = parseMarkdownBlocks(note.content);
    const wrap = document.createElement('div');
    wrap.className = 'inline-editor md-body';

    blocks.forEach((block, idx) => {
      const blockEl = document.createElement('div');
      blockEl.className = 'inline-block';
      blockEl.dataset.blockIndex = String(idx);

      if (editingBlockIndex === idx) {
        blockEl.classList.add('is-editing');
        const ta = document.createElement('textarea');
        ta.className = 'inline-block-textarea';
        ta.value = block.raw;
        ta.rows = Math.max(1, block.raw.split('\n').length);

        ta.addEventListener('input', () => {
          autoResizeTextarea(ta);
          updateBlockContent(blocks, idx, ta.value);
        });

        ta.addEventListener('keydown', (e) => handleInlineBlockKeydown(e, blocks, idx, ta));

        ta.addEventListener('blur', () => {
          setTimeout(() => {
            if (editingBlockIndex === idx && document.activeElement !== ta) {
              editingBlockIndex = null;
              renderEditorBody();
            }
          }, 80);
        });

        blockEl.appendChild(ta);
        wrap.appendChild(blockEl);
        requestAnimationFrame(() => {
          autoResizeTextarea(ta);
          ta.focus();
        });
      } else {
        const rendered = document.createElement('div');
        rendered.className = 'inline-block-rendered';
        rendered.innerHTML = renderSingleBlockHtml(block);

        rendered.addEventListener('click', (e) => {
          if (e.target.closest('a')) return;
          if (e.target.matches('.md-task-checkbox')) {
            e.stopPropagation();
            toggleTaskAtLine(Number(e.target.dataset.lineIndex));
            return;
          }
          const copyBtn = e.target.closest('.md-code-copy');
          if (copyBtn) {
            e.stopPropagation();
            navigator.clipboard?.writeText(copyBtn.dataset.copyCode || '');
            showToast('Código copiado!');
            return;
          }
          editingBlockIndex = idx;
          renderEditorBody();
        });

        blockEl.appendChild(rendered);
        wrap.appendChild(blockEl);
      }
    });

    const spacer = document.createElement('div');
    spacer.className = 'inline-bottom-spacer';
    spacer.addEventListener('click', () => {
      const currentBlocks = parseMarkdownBlocks(note.content);
      const last = currentBlocks[currentBlocks.length - 1];
      if (last && last.type === 'line' && last.raw === '') {
        editingBlockIndex = currentBlocks.length - 1;
      } else {
        note.content = note.content ? `${note.content}\n` : '';
        note.updatedAt = Date.now();
        saveState(true);
        editingBlockIndex = parseMarkdownBlocks(note.content).length - 1;
      }
      renderEditorBody();
    });
    wrap.appendChild(spacer);

    el.editorContainer.innerHTML = '';
    el.editorContainer.appendChild(wrap);
  }

  function updateBlockContent(blocks, blockIdx, newValue) {
    const note = getActiveNote();
    if (!note) return;

    const lines = (note.content || '').split('\n');
    const target = blocks[blockIdx];
    const replacementLines = newValue.split('\n');

    lines.splice(target.startLine, target.endLine - target.startLine + 1, ...replacementLines);
    note.content = lines.join('\n');
    note.updatedAt = Date.now();

    if (target.type === 'line' && replacementLines.length > 1) {
      editingBlockIndex = blockIdx + replacementLines.length - 1;
      saveState(true);
      updateNoteStats(note);
      renderFolderTree();
      renderEditorBody();
      return;
    }

    target.endLine = target.startLine + replacementLines.length - 1;
    target.raw = newValue;
    saveState(true);
    updateNoteStats(note);
    renderFolderTree();
  }

  function handleInlineBlockKeydown(e, blocks, idx, ta) {
    const note = getActiveNote();
    if (!note) return;
    const block = blocks[idx];

    if (e.key === 'Enter' && !e.shiftKey && block.type === 'line') {
      e.preventDefault();
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos);
      const after = ta.value.slice(ta.selectionEnd);

      let prefix = '';
      const taskMatch = before.match(/^(\s*[-*+]\s+\[)[ xX](\]\s+)/);
      const ulMatch = before.match(/^(\s*[-*+]\s+)/);
      const olMatch = before.match(/^(\s*)(\d+)\.\s+/);
      const quoteMatch = before.match(/^(\s*>\s?)/);

      if (
        (taskMatch && before.trim() === '- [ ]') ||
        (ulMatch && before.trim().length <= 1) ||
        (olMatch && before.trim() === `${olMatch[2]}.`)
      ) {
        updateBlockContent(blocks, idx, '');
        renderEditorBody();
        return;
      }

      if (taskMatch) prefix = `${taskMatch[1]} ${taskMatch[2]}`;
      else if (ulMatch) prefix = ulMatch[1];
      else if (olMatch) prefix = `${olMatch[1]}${Number(olMatch[2]) + 1}. `;
      else if (quoteMatch) prefix = quoteMatch[1];

      const lines = (note.content || '').split('\n');
      lines.splice(block.startLine, 1, before, prefix + after);
      note.content = lines.join('\n');
      note.updatedAt = Date.now();
      editingBlockIndex = idx + 1;
      saveState(true);
      updateNoteStats(note);
      renderFolderTree();
      renderEditorBody();
      return;
    }

    if (e.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0 && idx > 0) {
      const prev = blocks[idx - 1];
      if (block.type === 'line' && prev.type === 'line') {
        e.preventDefault();
        const lines = (note.content || '').split('\n');
        const merged = prev.raw + ta.value;
        lines.splice(prev.startLine, 2, merged);
        note.content = lines.join('\n');
        note.updatedAt = Date.now();
        editingBlockIndex = idx - 1;
        saveState(true);
        updateNoteStats(note);
        renderFolderTree();
        renderEditorBody();
        return;
      }
    }

    if (e.key === 'ArrowUp' && ta.selectionStart === 0 && ta.selectionEnd === 0 && idx > 0) {
      e.preventDefault();
      editingBlockIndex = idx - 1;
      renderEditorBody();
      return;
    }

    if (
      e.key === 'ArrowDown' &&
      ta.selectionStart === ta.value.length &&
      ta.selectionEnd === ta.value.length &&
      idx < blocks.length - 1
    ) {
      e.preventDefault();
      editingBlockIndex = idx + 1;
      renderEditorBody();
      return;
    }

    if (e.key === 'Escape') {
      editingBlockIndex = null;
      renderEditorBody();
    }
  }

  function renderSplitEditor(note) {
    el.editorContainer.innerHTML = `
      <div class="split-editor">
        <div class="split-pane-source">
          <textarea id="splitSourceTextarea" class="raw-textarea" placeholder="Escreva em Markdown..."></textarea>
        </div>
        <div id="splitPreviewPane" class="split-pane-preview md-body"></div>
      </div>
    `;
    const ta = document.getElementById('splitSourceTextarea');
    const preview = document.getElementById('splitPreviewPane');
    ta.value = note.content || '';
    preview.innerHTML = renderFullMarkdownHtml(note.content || '');

    ta.addEventListener('input', () => {
      note.content = ta.value;
      note.updatedAt = Date.now();
      preview.innerHTML = renderFullMarkdownHtml(note.content);
      saveState(true);
      updateNoteStats(note);
      renderFolderTree();
    });

    preview.addEventListener('click', (e) => {
      if (e.target.matches('.md-task-checkbox')) {
        toggleTaskAtLine(Number(e.target.dataset.lineIndex));
      } else if (e.target.closest('.md-code-copy')) {
        const btn = e.target.closest('.md-code-copy');
        navigator.clipboard?.writeText(btn.dataset.copyCode || '');
        showToast('Código copiado!');
      }
    });
  }

  function renderRawEditor(note) {
    el.editorContainer.innerHTML = `
      <div class="raw-editor-wrap">
        <textarea id="rawSourceTextarea" class="raw-textarea" placeholder="Escreva em Markdown..."></textarea>
      </div>
    `;
    const ta = document.getElementById('rawSourceTextarea');
    ta.value = note.content || '';
    ta.addEventListener('input', () => {
      note.content = ta.value;
      note.updatedAt = Date.now();
      saveState(true);
      updateNoteStats(note);
      renderFolderTree();
    });
  }

  function renderEditorBody() {
    const note = getActiveNote();
    if (!note) return;

    if (state.viewMode === 'inline') {
      renderInlineEditor(note);
    } else if (state.viewMode === 'split') {
      renderSplitEditor(note);
    } else {
      renderRawEditor(note);
    }
  }

  function renderEditor() {
    const note = getActiveNote();
    if (!note) {
      el.emptyState.classList.remove('hidden');
      el.activeEditorShell.classList.add('hidden');
      return;
    }

    el.emptyState.classList.add('hidden');
    el.activeEditorShell.classList.remove('hidden');

    const hierarchicalOptions = getHierarchicalFolderOptions();
    el.noteFolderSelect.innerHTML = hierarchicalOptions
      .map(
        (opt) =>
          `<option value="${opt.id}" ${opt.id === note.folderId ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
      )
      .join('');

    const currentFolder = state.folders.find((f) => f.id === note.folderId);
    el.activeFolderDot.style.background = currentFolder ? currentFolder.color || '#FFD866' : '#FFD866';

    el.noteTitleInput.value = note.title || '';
    el.pinNoteBtn.classList.toggle('is-active', Boolean(note.pinned));
    el.statusSaveTime.textContent = `Atualizado ${formatRelativeTime(note.updatedAt)}`;

    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const isCurrent = btn.dataset.mode === state.viewMode;
      btn.classList.toggle('active', isCurrent);
      btn.setAttribute('aria-selected', String(isCurrent));
    });

    updateNoteStats(note);
    renderEditorBody();
  }

  /* =========================================================
     AÇÕES DA BARRA MARKDOWN
     ========================================================= */
  function applyMarkdownAction(action) {
    const note = getActiveNote();
    if (!note) return;

    const activeEl = document.activeElement;
    const isEditorTa =
      activeEl &&
      activeEl.tagName === 'TEXTAREA' &&
      el.editorContainer.contains(activeEl);

    if (isEditorTa) {
      const start = activeEl.selectionStart;
      const end = activeEl.selectionEnd;
      const selected = activeEl.value.slice(start, end);
      let insert = '';

      switch (action) {
        case 'h1': insert = `# ${selected || 'Título'}`; break;
        case 'h2': insert = `## ${selected || 'Subtítulo'}`; break;
        case 'bold': insert = `**${selected || 'negrito'}**`; break;
        case 'italic': insert = `*${selected || 'itálico'}*`; break;
        case 'strike': insert = `~~${selected || 'tachado'}~~`; break;
        case 'highlight': insert = `==${selected || 'destaque'}==`; break;
        case 'code': insert = `\`${selected || 'código'}\``; break;
        case 'codeblock': insert = `\n\`\`\`\n${selected || 'código aqui'}\n\`\`\`\n`; break;
        case 'ul': insert = `- ${selected || 'Item'}`; break;
        case 'task': insert = `- [ ] ${selected || 'Nova tarefa'}`; break;
        case 'quote': insert = `> ${selected || 'Citação'}`; break;
        case 'link': insert = `[${selected || 'Texto'}](https://exemplo.com)`; break;
      }

      activeEl.setRangeText(insert, start, end, 'select');
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
      activeEl.focus();
      return;
    }

    const snippets = {
      h1: '# Novo Título',
      h2: '## Novo Subtítulo',
      bold: '**texto em negrito**',
      italic: '*texto em itálico*',
      strike: '~~texto tachado~~',
      highlight: '==texto destacado==',
      code: '`código`',
      codeblock: '```\n// código\n```',
      ul: '- Novo item',
      task: '- [ ] Nova tarefa',
      quote: '> Nova citação',
      link: '[Link](https://exemplo.com)'
    };

    const addition = snippets[action] || '';
    note.content = note.content ? `${note.content}\n${addition}` : addition;
    note.updatedAt = Date.now();
    editingBlockIndex = parseMarkdownBlocks(note.content).length - 1;
    saveState(true);
    renderFolderTree();
    renderEditor();
  }

  /* =========================================================
     MODAL DE CONFIRMAÇÃO (COM SUPORTE A ALERTA DE NOTA FIXADA)
     ========================================================= */
  function openConfirmModal({ title, message, warning = '', confirmText = 'Confirmar', onConfirm }) {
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

    pendingConfirmAction = onConfirm;
    el.confirmModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    pendingConfirmAction = null;
    el.confirmModal.classList.add('hidden');
  }

  /* =========================================================
     CRUD: PASTAS, SUBPASTAS, ANOTAÇÕES E LIXEIRA
     ========================================================= */
  function openFolderModal(mode, folder = null, defaultParentId = null) {
    const parentId =
      mode === 'edit' && folder
        ? folder.parentId || null
        : defaultParentId || null;

    folderModalMode = {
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
      sw.classList.toggle('is-selected', sw.dataset.color === folderModalMode.color);
    });

    el.folderModal.classList.remove('hidden');
    requestAnimationFrame(() => el.folderNameInput.focus());
  }

  function closeFolderModal() {
    el.folderModal.classList.add('hidden');
  }

  function saveFolderFromModal() {
    const name = el.folderNameInput.value.trim();
    if (!name) {
      showToast('Digite um nome para a pasta.', true);
      el.folderNameInput.focus();
      return;
    }

    const parentId = el.folderParentSelect.value || null;

    if (folderModalMode.type === 'edit') {
      const folder = state.folders.find((f) => f.id === folderModalMode.folderId);
      if (folder) {
        if (parentId === folder.id || (parentId && isDescendantFolder(parentId, folder.id))) {
          showToast('Não é possível mover uma pasta para dentro dela mesma.', true);
          return;
        }
        folder.name = name;
        folder.parentId = parentId;
        folder.color = folderModalMode.color;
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
        color: folderModalMode.color,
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

  function createNewNote(folderId = null) {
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
      pinned: false,
      createdAt: now,
      updatedAt: now
    };

    state.notes.unshift(newNote);
    state.activeNoteId = newNote.id;
    editingBlockIndex = 0;
    saveState();

    renderFolderTree();
    renderEditor();
    openMobileEditorView();
    requestAnimationFrame(() => el.noteTitleInput.focus());
  }

  function moveFolderToTrash(folderId) {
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
      editingBlockIndex = null;
    }

    saveState();
    renderFolderTree();
    renderEditor();
    if (!state.activeNoteId) {
      openMobileListView();
    }
    showToast(`Pasta "${folder.name}" movida para a lixeira.`);
  }

  function requestDeleteFolder(folderId) {
    const folder = state.folders.find((f) => f.id === folderId);
    if (!folder) return;

    const idsToDelete = new Set(getDescendantFolderIds(folderId));
    const pinnedCount = state.notes.filter(
      (n) => idsToDelete.has(n.folderId) && Boolean(n.pinned)
    ).length;

    // Caso a pasta (ou alguma subpasta dela) contenha nota(s) fixada(s), exige confirmação explícita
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

  function moveNoteToTrash(noteId) {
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
      editingBlockIndex = null;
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
  function updateTrashBadge() {
    const count = state.trash.length;
    el.trashCountBadge.textContent = String(count);
    el.openTrashBtn.classList.toggle('has-items', count > 0);
  }

  function renderTrashModal() {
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

  function openTrashModal() {
    renderTrashModal();
    el.trashModal.classList.remove('hidden');
  }

  function closeTrashModal() {
    el.trashModal.classList.add('hidden');
  }

  function restoreTrashItem(trashId) {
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

  function requestPurgeTrashItem(trashId) {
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

  function requestEmptyTrash() {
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

  /* =========================================================
     NAVEGAÇÃO MOBILE / DESKTOP
     ========================================================= */
  function openMobileEditorView() {
    el.app.classList.remove('mobile-view-list');
    el.app.classList.add('mobile-view-editor');
  }

  function openMobileListView() {
    el.app.classList.remove('mobile-view-editor');
    el.app.classList.add('mobile-view-list');
  }

  /* =========================================================
     PORTABILIDADE JSON (EXPORTAR / IMPORTAR)
     ========================================================= */
  function buildExportPayload() {
    return {
      app: 'Anotações',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      theme: state.theme,
      folders: state.folders,
      notes: state.notes,
      trash: state.trash
    };
  }

  function downloadJsonBackup() {
    const payload = buildExportPayload();
    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateSlug = new Date().toISOString().slice(0, 10);

    const a = document.createElement('a');
    a.href = url;
    a.download = `anotacoes-backup-${dateSlug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado!');
  }

  async function copyJsonBackup() {
    try {
      const jsonString = JSON.stringify(buildExportPayload(), null, 2);
      await navigator.clipboard.writeText(jsonString);
      showToast('JSON copiado para a área de transferência!');
    } catch {
      showToast('Não foi possível copiar automaticamente.', true);
    }
  }

  function handleImportFile(file) {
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
          pinned: Boolean(n.pinned),
          createdAt: Number(n.createdAt) || Date.now(),
          updatedAt: Number(n.updatedAt) || Date.now()
        }));

        const cleanTrash = Array.isArray(parsed.trash)
          ? parsed.trash.filter((t) => t && (t.kind === 'note' || t.kind === 'folder'))
          : [];

        if (mode === 'replace') {
          state.folders = cleanFolders;
          state.notes = cleanNotes;
          state.trash = cleanTrash;
          state.activeNoteId = cleanNotes[0] ? cleanNotes[0].id : null;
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

        editingBlockIndex = null;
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

  /* =========================================================
     EVENTOS & PWA
     ========================================================= */
  function bindEvents() {
    document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
      btn.addEventListener('click', toggleTheme);
    });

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
        editingBlockIndex = null;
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
        editingBlockIndex = null;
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
      folderModalMode.color = sw.dataset.color;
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

    // Modal JSON
    el.openDataModalBtn.addEventListener('click', () => {
      el.importFeedback.classList.add('hidden');
      el.dataModal.classList.remove('hidden');
    });
    el.closeDataModalBtn.addEventListener('click', () => el.dataModal.classList.add('hidden'));
    el.exportJsonBtn.addEventListener('click', downloadJsonBackup);
    el.copyJsonBtn.addEventListener('click', copyJsonBackup);
    el.importFileInput.addEventListener('change', (e) => {
      handleImportFile(e.target.files[0]);
    });

    // Modal Confirmação
    el.cancelConfirmBtn.addEventListener('click', closeConfirmModal);
    el.confirmActionBtn.addEventListener('click', () => {
      const action = pendingConfirmAction;
      closeConfirmModal();
      if (action) action();
    });

    // Fechar modais clicando fora
    [el.folderModal, el.trashModal, el.dataModal, el.confirmModal].forEach((backdrop) => {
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
        if (!el.trashModal.classList.contains('hidden')) {
          closeTrashModal();
          return;
        }
        if (!el.dataModal.classList.contains('hidden')) {
          el.dataModal.classList.add('hidden');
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

    // Instalação PWA
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      el.installPwaBtn.classList.remove('hidden');
    });

    el.installPwaBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        el.installPwaBtn.classList.add('hidden');
      }
      deferredInstallPrompt = null;
    });

    setupDragAndDrop();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Falha ao registrar Service Worker:', err);
        });
      });
    }
  }

  /* =========================================================
     INICIALIZAÇÃO
     ========================================================= */
  loadState();
  applyTheme(state.theme);
  bindEvents();
  renderFolderTree();
  renderEditor();
  registerServiceWorker();
})();
