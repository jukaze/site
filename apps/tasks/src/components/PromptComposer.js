import { findTaskConflicts } from '../core/conflicts.js';
import { formatDateLabel, getRecurrenceLabel, todayStr } from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import {
  extractDraftPrefix,
  extractInlinePriority,
  extractInlineSteps,
  extractInlineTags,
  parseNaturalSchedule,
} from '../core/nlp.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, escapeHtml, iconEl, isMobileViewport } from '../core/utils.js';
import {
  openConflictModal,
  openPriorityModal,
  openScheduleModal,
  openStepsModal,
  openTagsModal,
} from './Modals.js';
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
    this.ignoreInlinePriority = false;
    this.ignoreInlineSteps = false;
    this.manualDraft = false;
    this.ignoredInlineTags = new Set();
    this.manualPriority = null;
    this.selectedTagIds = [];
    this.steps = [];
    this.hasManualSteps = false;
    this.root = null;
    this.textarea = null;
    this.highlightLayer = null;
    this.previewEl = null;
    this.submitBtn = null;
    this.scheduleBtn = null;
    this.tagsBtn = null;
    this.stepsBtn = null;
    this.priorityBtn = null;
    this.draftBtn = null;
    this._slideRaf = null;
    this._slideIdleTimer = null;
    this._slideDir = 1;
    this._slidePauseUntil = 0;
    this._slideLastTs = 0;
    this._slidePos = 0;
  }

  _getEffectiveSchedule() {
    const draftInfo = extractDraftPrefix(this.text);
    const isDraft = this.manualDraft || (draftInfo.isDraft && !this.ignoreDraftPrefix);
    const inlineTags = extractInlineTags(this.text);
    const activeInlineTags = inlineTags.tagNames.filter((n) => !this.ignoredInlineTags.has(n));
    const inlinePriority = extractInlinePriority(this.text);
    const hasActiveInlinePriority = Boolean(inlinePriority.priority && !this.ignoreInlinePriority);
    const priority = this.manualPriority || (hasActiveInlinePriority ? inlinePriority.priority : 'low');

    const preMaskedRanges = [
      ...(isDraft && draftInfo.range ? [draftInfo.range] : []),
      ...inlinePriority.ranges,
      ...inlineTags.ranges,
    ];
    const inlineSteps = extractInlineSteps(this.text, preMaskedRanges);
    const hasActiveInlineSteps = inlineSteps.steps.length > 0 && !this.ignoreInlineSteps;
    const effectiveSteps = this.hasManualSteps
      ? this.steps
      : hasActiveInlineSteps
      ? inlineSteps.steps
      : [];

    const nlp = this.ignoreNlp
      ? {
          hasDetection: false,
          priority: inlinePriority.priority,
          tagNames: inlineTags.tagNames,
          steps: inlineSteps.steps,
          cleanTitle: this._stripInlineTokens(this.text, [
            ...preMaskedRanges,
            ...(hasActiveInlineSteps && inlineSteps.range ? [inlineSteps.range] : []),
          ]),
        }
      : parseNaturalSchedule(this.text, new Date(), {
          ignoreSteps: this.ignoreInlineSteps && !this.hasManualSteps,
        });

    const dueDate = this.manualDate || nlp.dueDate || null;
    const dueTime = this.manualTime || nlp.dueTime || null;
    const recurrence = this.manualRecurrence || nlp.recurrence || null;
    return {
      nlp,
      dueDate,
      dueTime,
      recurrence,
      priority,
      inlinePriority,
      hasActiveInlinePriority,
      inlineSteps,
      hasActiveInlineSteps,
      effectiveSteps,
      activeInlineTags,
      isDraft,
      draftInfo,
    };
  }

  _stripInlineTokens(text, ranges) {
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
    if (!this.ignoreInlinePriority) {
      const { tokens } = extractInlinePriority(this.text);
      for (const tok of tokens) {
        spans.push({
          start: tok.start,
          end: tok.end,
          kind: `priority-${tok.priority}`,
        });
      }
    }
    if (!this.ignoreInlineSteps) {
      const reservedSpans = [...spans];
      const subtractReserved = (start, end) => {
        let segments = [[start, end]];
        for (const r of reservedSpans) {
          const nextSegs = [];
          for (const [s, e] of segments) {
            if (r.end <= s || r.start >= e) {
              nextSegs.push([s, e]);
            } else {
              if (r.start > s) nextSegs.push([s, r.start]);
              if (r.end < e) nextSegs.push([r.end, e]);
            }
          }
          segments = nextSegs;
          if (!segments.length) break;
        }
        return segments;
      };

      const { markerRanges } = extractInlineSteps(
        this.text,
        reservedSpans.map((r) => [r.start, r.end])
      );
      for (const [s, e] of markerRanges) {
        for (const [segStart, segEnd] of subtractReserved(s, e)) {
          spans.push({ start: segStart, end: segEnd, kind: 'step' });
        }
      }
    }
    spans.sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));

    // Filter to strictly non-overlapping spans
    const merged = [];
    let endCursor = 0;
    for (const span of spans) {
      if (span.end <= endCursor) continue;
      const start = Math.max(span.start, endCursor);
      if (start >= span.end) continue;
      merged.push({ ...span, start });
      endCursor = span.end;
    }

    let html = '';
    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      const span = merged[i];
      const prev = merged[i - 1];
      const next = merged[i + 1];
      html += escapeHtml(this.text.slice(cursor, span.start));
      const token = this.text.slice(span.start, span.end);
      const clsParts = [
        span.kind === 'draft'
          ? 'prompt-draft-highlight'
          : span.kind === 'tag'
          ? 'prompt-tag-highlight'
          : span.kind === 'step'
          ? 'prompt-step-highlight'
          : `prompt-priority-highlight prompt-${span.kind.replace('priority-', 'priority-highlight--')}`,
      ];
      if (prev && prev.end === span.start) clsParts.push('is-adj-left');
      if (next && next.start === span.end) clsParts.push('is-adj-right');
      html += `<mark class="${clsParts.join(' ')}">${escapeHtml(token)}</mark>`;
      cursor = span.end;
    }
    html += escapeHtml(this.text.slice(cursor));
    this.highlightLayer.innerHTML = html;
    if (this.textarea) {
      this.highlightLayer.scrollLeft = this.textarea.scrollLeft;
    }
  }

  _syncScrollLeft() {
    if (this.highlightLayer && this.textarea) {
      this.highlightLayer.scrollLeft = this.textarea.scrollLeft;
    }
  }

  _stopAutoSlide() {
    if (this._slideIdleTimer) {
      clearTimeout(this._slideIdleTimer);
      this._slideIdleTimer = null;
    }
    if (this._slideRaf != null) {
      cancelAnimationFrame(this._slideRaf);
      this._slideRaf = null;
    }
    this._slideLastTs = 0;
  }

  _startAutoSlide() {
    if (!this.textarea) return;
    const maxScroll = this.textarea.scrollWidth - this.textarea.clientWidth;
    if (maxScroll <= 2 || !this.text) return;
    if (this._slideRaf != null) return;

    this._slidePos = this.textarea.scrollLeft;
    this._slideDir = this._slidePos >= maxScroll - 2 ? -1 : 1;
    this._slidePauseUntil = performance.now() + 900;
    this._slideLastTs = 0;

    const step = (ts) => {
      if (!this.textarea || !this.text) {
        this._stopAutoSlide();
        return;
      }
      const curMax = this.textarea.scrollWidth - this.textarea.clientWidth;
      if (curMax <= 2) {
        this._stopAutoSlide();
        return;
      }
      if (ts < this._slidePauseUntil) {
        this._slideLastTs = ts;
        this._slideRaf = requestAnimationFrame(step);
        return;
      }
      if (!this._slideLastTs) this._slideLastTs = ts;
      const dt = Math.min(64, ts - this._slideLastTs);
      this._slideLastTs = ts;
      // Smooth continuous horizontal glide (~42 px/s)
      this._slidePos += this._slideDir * (dt * 0.042);

      if (this._slidePos >= curMax) {
        this._slidePos = curMax;
        this._slideDir = -1;
        this._slidePauseUntil = ts + 1100;
      } else if (this._slidePos <= 0) {
        this._slidePos = 0;
        this._slideDir = 1;
        this._slidePauseUntil = ts + 1100;
      }

      this.textarea.scrollLeft = this._slidePos;
      this._syncScrollLeft();
      this._slideRaf = requestAnimationFrame(step);
    };

    this._slideRaf = requestAnimationFrame(step);
  }

  _scheduleAutoSlide(delayMs = 2400) {
    this._stopAutoSlide();
    if (!this.textarea || !this.text) return;
    const maxScroll = this.textarea.scrollWidth - this.textarea.clientWidth;
    if (maxScroll <= 2) return;
    this._slideIdleTimer = setTimeout(() => {
      this._slideIdleTimer = null;
      this._startAutoSlide();
    }, delayMs);
  }

  _autoGrow() {
    if (!this.textarea) return;
    this.textarea.style.height = '26px';
    if (this.highlightLayer) {
      this.highlightLayer.style.height = '26px';
    }
    this._syncScrollLeft();
  }

  _syncUI() {
    if (!this.root) return;
    const {
      nlp,
      dueDate,
      dueTime,
      recurrence,
      priority,
      inlinePriority,
      hasActiveInlinePriority,
      hasActiveInlineSteps,
      effectiveSteps,
      activeInlineTags,
      isDraft,
    } = this._getEffectiveSchedule();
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

    // Steps button state
    if (this.stepsBtn) {
      this.stepsBtn.classList.toggle('is-set', effectiveSteps.length > 0);
      const stepsLabel = this.stepsBtn.querySelector('.js-steps-label');
      if (stepsLabel) {
        stepsLabel.textContent =
          effectiveSteps.length > 0 ? `Passos (${effectiveSteps.length})` : 'Passos';
      }
    }

    // Priority button state
    this.priorityBtn.dataset.priority = priority;
    const prioLabel = this.priorityBtn.querySelector('.js-prio-label');
    if (prioLabel) {
      prioLabel.textContent = PRIORITIES[priority].label;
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

    if (!this.manualPriority && hasActiveInlinePriority && inlinePriority.priority) {
      items.push(
        el(
          'span',
          {
            className: `prompt-detected-item prompt-detected-item--priority-${inlinePriority.priority}`,
          },
          [
            iconEl(ICONS.flag),
            document.createTextNode(`Prioridade: ${PRIORITIES[inlinePriority.priority].label}`),
            el(
              'button',
              {
                type: 'button',
                className: 'prompt-detected-remove',
                title: 'Ignorar prioridade detectada',
                'aria-label': 'Ignorar prioridade detectada',
                onClick: () => {
                  this.ignoreInlinePriority = true;
                  this._syncUI();
                },
              },
              [iconEl(ICONS.x)]
            ),
          ]
        )
      );
    }

    if (effectiveSteps.length > 0) {
      const isInline = !this.hasManualSteps && hasActiveInlineSteps;
      items.push(
        el('span', { className: 'prompt-detected-item prompt-detected-item--steps' }, [
          iconEl(ICONS.listChecks),
          document.createTextNode(
            isInline
              ? effectiveSteps.length === 1
                ? '1 passo detectado'
                : `${effectiveSteps.length} passos detectados`
              : effectiveSteps.length === 1
              ? '1 passo'
              : `${effectiveSteps.length} passos`
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'prompt-detected-remove',
              title: isInline ? 'Ignorar passos detectados' : 'Remover passos',
              'aria-label': isInline ? 'Ignorar passos detectados' : 'Remover passos',
              onClick: () => {
                if (this.hasManualSteps) {
                  this.steps = [];
                  this.hasManualSteps = false;
                } else {
                  this.ignoreInlineSteps = true;
                }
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
    this.ignoreInlinePriority = false;
    this.ignoreInlineSteps = false;
    this.manualDraft = false;
    this.ignoredInlineTags.clear();
    this.manualPriority = null;
    this.selectedTagIds = [];
    this.steps = [];
    this.hasManualSteps = false;
    if (this.textarea) {
      this._stopAutoSlide();
      this.textarea.value = '';
      this.textarea.scrollLeft = 0;
      this._autoGrow();
    }
    this._syncUI();
  }

  _submit() {
    const raw = this.text.trim();
    if (!raw) return;

    const {
      nlp,
      dueDate,
      dueTime,
      recurrence,
      priority,
      effectiveSteps,
      activeInlineTags,
      isDraft,
      draftInfo,
    } = this._getEffectiveSchedule();
    const finalTagIds = new Set(this.selectedTagIds);

    for (const name of activeInlineTags) {
      const tag = store.createTag(name);
      if (tag) finalTagIds.add(tag.id);
    }

    // Remove inline #tags, :1/:2/:3 priority, numbered steps, draft !, and NLP schedule tokens from saved task title
    let title = nlp.cleanTitle || (isDraft ? draftInfo.strippedText.trim() : raw);
    if (!title.trim()) title = isDraft ? draftInfo.strippedText.trim() || raw : raw;
    if (!title.trim()) return;

    const resolvedDate = dueDate || todayStr();
    const candidate = {
      title,
      dueDate: resolvedDate,
      dueTime: dueTime || null,
      priority,
      tags: [...finalTagIds],
      recurrence,
      steps: effectiveSteps.map((s) => ({ ...s })),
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
      wrap: 'off',
      placeholder: 'Adicionar tarefa... ex: "!#trabalho:2 Relatório dia 5"',
      'aria-label': 'Nova tarefa',
      onInput: (e) => {
        const sanitized = e.target.value.replace(/\r?\n/g, ' ');
        if (sanitized !== e.target.value) {
          const pos = e.target.selectionStart || sanitized.length;
          e.target.value = sanitized;
          try {
            e.target.setSelectionRange(pos, pos);
          } catch {
            // ignore
          }
        }
        this.text = sanitized;
        if (!this.text.trim()) {
          this.ignoreNlp = false;
          this.ignoreDraftPrefix = false;
          this.ignoreInlinePriority = false;
          this.ignoreInlineSteps = false;
          this.ignoredInlineTags.clear();
        }
        this._autoGrow();
        this._syncUI();
        this._syncScrollLeft();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => this._syncScrollLeft());
        }
        this._scheduleAutoSlide(2600);
      },
      onFocus: () => {
        this._stopAutoSlide();
        this._syncScrollLeft();
        this._scheduleAutoSlide(2800);
      },
      onBlur: () => {
        this._scheduleAutoSlide(600);
      },
      onPointerdown: () => {
        this._stopAutoSlide();
      },
      onTouchstart: () => {
        this._stopAutoSlide();
      },
      onClick: () => {
        this._syncScrollLeft();
      },
      onKeyup: () => {
        this._syncScrollLeft();
      },
      onScroll: () => {
        this._syncScrollLeft();
      },
      onKeydown: (e) => {
        this._stopAutoSlide();
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          this._submit();
          return;
        }
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => this._syncScrollLeft());
        }
        this._scheduleAutoSlide(2800);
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

    this.stepsBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'steps' },
        title: 'Adicionar passos',
        'aria-label': 'Adicionar passos',
        onClick: () => {
          const { priority, effectiveSteps } = this._getEffectiveSchedule();
          openStepsModal({
            steps: effectiveSteps,
            priority,
            onConfirm: (nextSteps) => {
              this.steps = nextSteps;
              this.hasManualSteps = true;
              this._syncUI();
            },
          });
        },
      },
      [
        iconEl(ICONS.listChecks),
        el('span', { className: 'js-steps-label prompt-tool-label-hide-sm', text: 'Passos' }),
      ]
    );

    this.priorityBtn = el(
      'button',
      {
        type: 'button',
        className: 'prompt-tool-btn',
        dataset: { tool: 'priority', priority: 'low' },
        title: 'Definir prioridade (:1 baixa, :2 média, :3 alta)',
        'aria-label': 'Definir prioridade',
        onClick: () => {
          const { priority } = this._getEffectiveSchedule();
          openPriorityModal({
            current: priority,
            onSelect: (nextPriority) => {
              this.manualPriority = nextPriority;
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
          this.stepsBtn,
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
    if (focus && !isMobileViewport() && this.textarea) {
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
