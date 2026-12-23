import { el } from './dom.js';
import { formatRelativeTime, showToast, escapeHtml } from './utils.js';
import { state, ui, saveState, getActiveNote, getHierarchicalFolderOptions } from './state.js';
import { parseMarkdownBlocks, renderSingleBlockHtml, renderFullMarkdownHtml } from './markdown.js';
import { renderNoteTags } from './tags.js';
import { renderFolderTree } from './sidebar.js';

/* =========================================================
   EDITORES (INLINE, DIVIDIDO, VISUALIZAR E MARKDOWN PURO)
   ========================================================= */
export function updateNoteStats(note) {
  const text = note ? note.content || '' : '';
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = text.length;
  el.statusWordCount.textContent = `${words} ${words === 1 ? 'palavra' : 'palavras'} · ${chars} caracteres`;
}

export function autoResizeTextarea(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(ta.scrollHeight, 26)}px`;
}

export function toggleTaskAtLine(lineIndex) {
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

export function renderInlineEditor(note) {
  const blocks = parseMarkdownBlocks(note.content);
  const wrap = document.createElement('div');
  wrap.className = 'inline-editor md-body';

  blocks.forEach((block, idx) => {
    const blockEl = document.createElement('div');
    blockEl.className = 'inline-block';
    blockEl.dataset.blockIndex = String(idx);

    if (ui.editingBlockIndex === idx) {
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
          if (ui.editingBlockIndex === idx && document.activeElement !== ta) {
            ui.editingBlockIndex = null;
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
        ui.editingBlockIndex = idx;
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
      ui.editingBlockIndex = currentBlocks.length - 1;
    } else {
      note.content = note.content ? `${note.content}\n` : '';
      note.updatedAt = Date.now();
      saveState(true);
      ui.editingBlockIndex = parseMarkdownBlocks(note.content).length - 1;
    }
    renderEditorBody();
  });
  wrap.appendChild(spacer);

  el.editorContainer.innerHTML = '';
  el.editorContainer.appendChild(wrap);
}

export function updateBlockContent(blocks, blockIdx, newValue) {
  const note = getActiveNote();
  if (!note) return;

  const lines = (note.content || '').split('\n');
  const target = blocks[blockIdx];
  const replacementLines = newValue.split('\n');

  lines.splice(target.startLine, target.endLine - target.startLine + 1, ...replacementLines);
  note.content = lines.join('\n');
  note.updatedAt = Date.now();

  if (target.type === 'line' && replacementLines.length > 1) {
    ui.editingBlockIndex = blockIdx + replacementLines.length - 1;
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

export function handleInlineBlockKeydown(e, blocks, idx, ta) {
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
    ui.editingBlockIndex = idx + 1;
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
      ui.editingBlockIndex = idx - 1;
      saveState(true);
      updateNoteStats(note);
      renderFolderTree();
      renderEditorBody();
      return;
    }
  }

  if (e.key === 'ArrowUp' && ta.selectionStart === 0 && ta.selectionEnd === 0 && idx > 0) {
    e.preventDefault();
    ui.editingBlockIndex = idx - 1;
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
    ui.editingBlockIndex = idx + 1;
    renderEditorBody();
    return;
  }

  if (e.key === 'Escape') {
    ui.editingBlockIndex = null;
    renderEditorBody();
  }
}

export function renderSplitEditor(note) {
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

export function renderRawEditor(note) {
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

export function renderPreviewEditor(note) {
  el.editorContainer.innerHTML = `
    <div class="preview-only-pane md-body"></div>
  `;
  const preview = el.editorContainer.querySelector('.preview-only-pane');
  preview.innerHTML = renderFullMarkdownHtml(note.content || '');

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

export function renderEditorBody() {
  const note = getActiveNote();
  if (!note) return;

  if (state.viewMode === 'inline') {
    renderInlineEditor(note);
  } else if (state.viewMode === 'split') {
    renderSplitEditor(note);
  } else if (state.viewMode === 'preview') {
    renderPreviewEditor(note);
  } else {
    renderRawEditor(note);
  }
}

export function renderEditor() {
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
  renderNoteTags(note);
  el.pinNoteBtn.classList.toggle('is-active', Boolean(note.pinned));
  el.statusSaveTime.textContent = `Atualizado ${formatRelativeTime(note.updatedAt)}`;

  const isPreview = state.viewMode === 'preview';
  el.activeEditorShell.classList.toggle('is-preview-mode', isPreview);
  el.markdownToolbar.classList.toggle('hidden', isPreview);
  el.noteTitleInput.readOnly = isPreview;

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
export function applyMarkdownAction(action) {
  if (state.viewMode === 'preview') return;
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
  ui.editingBlockIndex = parseMarkdownBlocks(note.content).length - 1;
  saveState(true);
  renderFolderTree();
  renderEditor();
}
