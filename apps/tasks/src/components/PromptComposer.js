import { findTaskConflicts } from '../core/conflicts.js';
import { formatDateLabel, getRecurrenceLabel, todayStr } from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { extractDraftPrefix, extractInlineTags, parseNaturalSchedule } from '../core/nlp.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, escapeHtml, iconEl } from '../core/utils.js';
import { openConflictModal, openPriorityModal, openScheduleModal, openTagsModal } from './Modals.js';
import { showToast } from './Toast.js';

export class PromptComposer {
  constructor() {
    this.text = '';
    this.manualDate = null;
    this.manualTime = null;
    this.manualRecurrence = null;
    this.isAutoCalendarSchedule = false;
    this.ignoreNlp = false;
    this.ignoreDraftPrefix = false;
    this.manualDraft = false;
    this.ignoredInlineTags = new Set();
    this.priority = 'low';
    this.selectedTagIds = [];
    this.root = null;
    this.textarea = null;
    this.highlightLayer = null;
    this.previewEl = null;
    this.submitBtn = null;
    this.scheduleBtn = null;
    this.tagsBtn = null;
    this.priorityBtn = null;
    this.draftBtn = null;
  }

  _getEffectiveSchedule() {
    const draftInfo = extractDraftPrefix(this.text);
    const isDraft = this.manualDraft || (draftInfo.isDraft && !this.ignoreDraftPrefix);
    const inlineTags = extractInlineTags(this.text);
    const activeInlineTags = inlineTags.tagNames.filter((n) => !this.ignoredInlineTags.has(n));
    const baseText = isDraft ? draftInfo.strippedText : this.text;
    const nlp = this.ignoreNlp
      ? {
          hasDetection: false,
          tagNames: inlineTags.tagNames,
          cleanTitle: this._stripInlineTags(baseText, extractInlineTags(baseText).ranges),
        }
      : parseNaturalSchedule(this.text);
    const dueDate = this.manualDate || nlp.dueDate || null;
    const dueTime = this.manualTime || nlp.dueTime || null;
    const recurrence = this.manualRecurrence || nlp.recurrence || null;
    return { nlp, dueDate, dueTime, recurrence, activeInlineTags, isDraft, draftInfo };
  }

  _stripInlineTags(text, ranges) {
    if (!ranges.length) return text.trim();
    const sorted = [...ranges].sort((a, b) => b[0] - a[0]);
    let res = text;
    for (const [s, e] of sorted) {
      res = res.slice(0, s) + ' ' + res.slice(e);
    }
    return res.replace(/\s+/g, ' ').trim();
  }

  _renderHighlights() {
    if (!this.highlightLayer) return;
    if (!this.text) {
      this.highlightLayer.innerHTML = '';
      return;
    }
    const spans = [];
    const draftInfo = extractDraftPrefix(this.text);
    if (draftInfo.isDraft && !this.ignoreDraftPrefix && draftInfo.bangRange) {
      spans.push({ start: draftInfo.bangRange[0], end: draftInfo.bangRange[1], kind: 'draft' });
    }
    const { ranges } = extractInlineTags(this.text);
    for (const [s, e] of ranges) {
      const name = this.text.slice(s + 1, e).toLowerCase();
      if (!this.ignoredInlineTags.has(name)) {
        spans.push({ start: s, end: e, kind: 'tag' });
      }
    }
    spans.sort((a, b) => a.start - b.start);

    let html = '';
    let cursor = 0;
    for (const span of spans) {
      if (span.start < cursor) continue;
      html += escapeHtml(this.text.slice(cursor, span.start));
      const token = this.text.slice(span.start, span.end);
      const cls = span.kind === 'draft' ? 'prompt-draft-highlight' : 'prompt-tag-highlight';
      html += `<mark class="${cls}">${escapeHtml(token)}</mark>`;
      cursor = span.end;
    }
    html += escapeHtml(this.text.slice(cursor));
    // Trailing newline keeps mirror height synced with textarea caret line
    if (this.text.endsWith('\n')) html += '\n';
    this.highlightLayer.innerHTML = html;
    this.highlightLayer.scrollTop = this.textarea ? this.textarea.scrollTop : 0;
  }

  _autoGrow() {
    if (!this.textarea) return;
    this.textarea.style.height = 'auto';
    const nextHeight = `${Math.min(120, Math.max(26, this.textarea.scrollHeight))}px`;
    this.textarea.style.height = nextHeight;
    if (this.highlightLayer) {
      this.highlightLayer.style.height = nextHeight;
    }
  }

  _syncUI() {
    if (!this.root) return;
    const { nlp, dueDate, dueTime, recurrence, activeInlineTags, isDraft } = this._getEffectiveSchedule();
    const hasText = this.text.trim().length > 0;
    this.submitBtn.disabled = !hasText;
    this._renderHighlights();

    // Schedule button state
    const hasManualOrNlpSchedule = Boolean(dueDate || dueTime || recurrence);
    this.scheduleBtn.classList.toggle('is-set', hasManualOrNlpSchedule);
    const schedLabel = this.scheduleBtn.querySelector('.js-sched-label');
    if (schedLabel) {
      schedLabel.textContent = dueDate
        ? formatDateLabel(dueDate, dueTime)
        : recurrence
        ? getRecurrenceLabel(recurrence)
        : 'Hoje';
    }

    // Tags button state
    const tagsById = store.getTagsMap();
    this.selectedTagIds = this.selectedTagIds.filter((id) => tagsById.has(id));
    const selectedTagNames = new Set(
      this.selectedTagIds.map((id) => tagsById.get(id)?.name?.toLowerCase()).filter(Boolean)
    );
    const extraInlineTags = activeInlineTags.filter((n) => !selectedTagNames.has(n));
    const totalTagCount = this.selectedTagIds.length + extraInlineTags.length;

    this.tagsBtn.classList.toggle('is-set', totalTagCount > 0);
    const tagsLabel = this.tagsBtn.querySelector('.js-tags-label');
    if (tagsLabel) {
      tagsLabel.textContent = totalTagCount > 0 ? `Tags (${totalTagCount})` : 'Tags';
    }

    // Priority button state
    this.priorityBtn.dataset.priority = this.priority;
    const prioLabel = this.priorityBtn.querySelector('.js-prio-label');
    if (prioLabel) {
      prioLabel.textContent = PRIORITIES[this.priority].label;
    }

    // Draft button state
    if (this.draftBtn) {
      this.draftBtn.classList.toggle('is-set', isDraft);
      this.draftBtn.setAttribute('aria-pressed', isDraft ? 'true' : 'false');
    }

    // Preview row above toolbar (shows NLP detection & chosen tags)
    this.previewEl.innerHTML = '';
    const items = [];

    if (isDraft) {
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--draft' }, [
          iconEl(ICONS.fileText),
          document.createTextNode('Rascunho'),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              title: 'Criar como tarefa normal',
              'aria-label': 'Remover marcação de rascunho',
              onClick: () => {
                this.manualDraft = false;
                this.ignoreDraftPrefix = true;
                this._syncUI();
              },
            },
            [iconEl(ICONS.x)]
          ),
        ])
      );
    }

    if (!this.manualDate && nlp.dueDate) {
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--nlp' }, [
          iconEl(ICONS.calendar),
          document.createTextNode(
            `Detectado: ${formatDateLabel(nlp.dueDate, this.manualTime || nlp.dueTime)}`
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              title: 'Ignorar detecção automática',
              'aria-label': 'Ignorar data detectada',
              onClick: () => {
                this.ignoreNlp = true;
                this._syncUI();
              },
            },
            [iconEl(ICONS.x)]
          ),
        ])
      );
    } else if (!this.manualTime && nlp.dueTime && !nlp.dueDate) {
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--nlp' }, [
          iconEl(ICONS.clock),
          document.createTextNode(`Horário detectado: ${nlp.dueTime}`),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              'aria-label': 'Ignorar horário detectado',
              onClick: () => {
                this.ignoreNlp = true;
                this._syncUI();
              },
            },
            [iconEl(ICONS.x)]
          ),
        ])
      );
    }

    if (!this.manualRecurrence && nlp.recurrence) {
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--nlp' }, [
          iconEl(ICONS.repeat),
          document.createTextNode(`Repete: ${getRecurrenceLabel(nlp.recurrence)}`),
        ])
      );
    } else if (this.manualRecurrence) {
      items.push(
        el('span', { className: 'prompt-detected-item' }, [
          iconEl(ICONS.repeat),
          document.createTextNode(getRecurrenceLabel(this.manualRecurrence)),
        ])
      );
    }

    for (const tid of this.selectedTagIds) {
      const tag = tagsById.get(tid);
      if (!tag) continue;
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--tag' }, [
          document.createTextNode(`#${tag.name}`),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              'aria-label': `Remover tag #${tag.name}`,
              onClick: () => {
                this.selectedTagIds = this.selectedTagIds.filter((id) => id !== tid);
                this._syncUI();
              },
            },
            [iconEl(ICONS.x)]
          ),
        ])
      );
    }

    for (const tagName of extraInlineTags) {
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--tag' }, [
          document.createTextNode(`#${tagName}`),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              title: `Ignorar tag #${tagName}`,
              'aria-label': `Ignorar tag #${tagName}`,
              onClick: () => {
                this.ignoredInlineTags.add(tagName);
                this._syncUI();
              },
            },
            [iconEl(ICONS.x)]
          ),
        ])
      );
    }

    if (items.length > 0) {
      this.previewEl.style.display = 'flex';
      for (const item of items) this.previewEl.appendChild(item);
    } else {
      this.previewEl.style.display = 'none';
    }
  }

  _resetComposer() {
    this.text = '';
    this.manualDate = null;
    this.manualTime = null;
    this.manualRecurrence = null;
    this.isAutoCalendarSchedule = false;
    this.ignoreNlp = false;
    this.ignoreDraftPrefix = false;
    this.manualDraft = false;
    this.ignoredInlineTags.clear();
    this.priority = 'low';
    this.selectedTagIds = [];
    if (this.textarea) {
      this.textarea.value = '';
      this._autoGrow();
    }
    this._syncUI();
  }

  _submit() {
    const raw = this.text.trim();
    if (!raw) return;

    const { nlp, dueDate, dueTime, recurrence, activeInlineTags, isDraft, draftInfo } =
      this._getEffectiveSchedule();
    const finalTagIds = new Set(this.selectedTagIds);

    for (const name of activeInlineTags) {
      const tag = store.createTag(name);
      if (tag) finalTagIds.add(tag.id);
    }

    // Remove inline #tags, leading !, and NLP schedule tokens from saved task title
    let title = nlp.cleanTitle || (isDraft ? draftInfo.strippedText.trim() : raw);
    if (!title.trim()) title = isDraft ? draftInfo.strippedText.trim() || raw : raw;
    if (!title.trim()) return;

    const resolvedDate = dueDate || todayStr();
    const candidate = {
      title,
      dueDate: resolvedDate,
      dueTime: dueTime || null,
      priority: this.priority,
      tags: [...finalTagIds],
      recurrence,
    };

    // Direct draft via leading '!' prefix skips conflict popup
    if (isDraft) {
      const created = store.addTask({ ...candidate, isDraft: true });
      if (created) {
        this._resetComposer();
        showToast('Salva em Rascunhos.', { variant: 'success' });
      }
      return;
    }

    // Check for scheduling or title conflicts against active non-draft tasks
    const conflicts = findTaskConflicts(candidate, store.tasks);
    if (conflicts.length > 0) {
      const draftTask = store.addTask({ ...candidate, isDraft: true });
      if (!draftTask) return;
      this._resetComposer();

      let resolved = false;
      openConflictModal({
        draftTask,
        conflicts,
        onKeepDraft: () => {
          if (resolved) return;
          resolved = true;
          showToast('Tarefa mantida em Rascunhos.');
        },
        onCreateAnyway: () => {
          if (resolved) return;
          resolved = true;
          store.publishDraft(draftTask.id);
          const msg =
            draftTask.dueDate === todayStr()
              ? 'Tarefa adicionada para hoje.'
              : `Agendada para ${formatDateLabel(draftTask.dueDate, draftTask.dueTime)}.`;
          showToast(msg, { variant: 'success' });
        },
        onOpenTask: (conflictTask) => {
          if (resolved) return;
          resolved = true;
          showToast('Sua tarefa foi salva em Rascunhos.');
          store.openDetail(conflictTask.id);
        },
      });
      return;
    }

    const created = store.addTask(candidate);
    if (created) {
      this._resetComposer();
      const msg =
        created.dueDate === todayStr()
          ? 'Tarefa adicionada para hoje.'
          : `Agendada para ${formatDateLabel(created.dueDate, created.dueTime)}.`;
      showToast(msg, { variant: 'success' });
    }
  }

  mount() {
    if (this.root) {
      this._syncUI();
      return this.root;
    }

    this.previewEl = el('div', { className: 'prompt-meta-preview', style: 'display: none;' });

    this.highlightLayer = el('div', {
      className: 'prompt-highlight-layer',
      'aria-hidden': 'true',
    });

    this.textarea = el('textarea', {
      className: 'prompt-textarea',
      rows: 1,
      placeholder: 'Adicionar tarefa... ex: "Relatório todo dia 5 #trabalho" ou "!rascunho"',
      'aria-label': 'Nova tarefa',
      onInput: (e) => {
        this.text = e.target.value;
        if (!this.text.trim()) {
          this.ignoreNlp = false;
          this.ignoreDraftPrefix = false;
          this.ignoredInlineTags.clear();
        }
        this._autoGrow();
        this._syncUI();
      },
      onScroll: () => {
        if (this.highlightLayer) {
          this.highlightLayer.scrollTop = this.textarea.scrollTop;
        }
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          this._submit();
        }
      },
    });

    this.scheduleBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'schedule' },
        title: 'Agendar data e horário',
        'aria-label': 'Agendar tarefa',
        onClick: () => {
          const { dueDate, dueTime, recurrence } = this._getEffectiveSchedule();
          openScheduleModal({
            title: 'Agendar tarefa',
            date: dueDate || todayStr(),
            time: dueTime,
            recurrence,
            onConfirm: ({ dueDate: d, dueTime: t, recurrence: r }) => {
              this.manualDate = d;
              this.manualTime = t;
              this.manualRecurrence = r;
              this.isAutoCalendarSchedule = false;
              this._syncUI();
            },
          });
        },
      },
      [iconEl(ICONS.calendar), el('span', { className: 'js-sched-label prompt-tool-label-hide-sm', text: 'Hoje' })]
    );

    this.tagsBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'tags' },
        title: 'Adicionar tags',
        'aria-label': 'Adicionar tags',
        onClick: () => {
          openTagsModal({
            selectedIds: this.selectedTagIds,
            onConfirm: (ids) => {
              this.selectedTagIds = ids;
              this._syncUI();
            },
          });
        },
      },
      [iconEl(ICONS.tag), el('span', { className: 'js-tags-label prompt-tool-label-hide-sm', text: 'Tags' })]
    );

    this.priorityBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'priority', priority: this.priority },
        title: 'Definir prioridade',
        'aria-label': 'Definir prioridade',
        onClick: () => {
          openPriorityModal({
            current: this.priority,
            onSelect: (priority) => {
              this.priority = priority;
              this._syncUI();
            },
          });
        },
      },
      [iconEl(ICONS.flag), el('span', { className: 'js-prio-label prompt-tool-label-hide-sm', text: 'Baixa' })]
    );

    this.draftBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'draft' },
        title: 'Enviar tarefa aos rascunhos',
        'aria-label': 'Enviar aos rascunhos',
        'aria-pressed': 'false',
        onClick: () => {
          const draftInfo = extractDraftPrefix(this.text);
          const hasPrefix = draftInfo.isDraft && !this.ignoreDraftPrefix;
          if (this.manualDraft || hasPrefix) {
            this.manualDraft = false;
            if (draftInfo.isDraft) this.ignoreDraftPrefix = true;
          } else {
            this.manualDraft = true;
            this.ignoreDraftPrefix = false;
          }
          this._syncUI();
        },
      },
      [iconEl(ICONS.fileText), el('span', { className: 'prompt-tool-label-hide-sm', text: 'Rascunho' })]
    );

    this.submitBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-submit-btn',
        title: 'Criar tarefa',
        'aria-label': 'Criar tarefa',
        disabled: true,
        onClick: () => this._submit(),
      },
      [iconEl(ICONS.arrowUp)]
    );

    this.root = el('div', { className: 'prompt-composer' }, [
      this.previewEl,
      el('div', { className: 'prompt-input-row' }, [
        el('div', { className: 'prompt-input-wrap' }, [this.highlightLayer, this.textarea]),
      ]),
      el('div', { className: 'prompt-toolbar' }, [
        el('div', { className: 'prompt-tools-left' }, [
          this.scheduleBtn,
          this.tagsBtn,
          this.draftBtn,
          this.priorityBtn,
        ]),
        this.submitBtn,
      ]),
    ]);

    this._syncUI();
    return this.root;
  }

  refresh() {
    this._syncUI();
  }

  setCalendarSchedule(dateStr, focus = false) {
    if (!dateStr) return;
    this.manualDate = dateStr;
    this.isAutoCalendarSchedule = true;
    this._syncUI();
    if (focus && this.textarea) {
      this.textarea.focus();
    }
  }

  clearCalendarSchedule() {
    if (this.isAutoCalendarSchedule) {
      this.manualDate = null;
      this.isAutoCalendarSchedule = false;
      this._syncUI();
    }
  }
}
