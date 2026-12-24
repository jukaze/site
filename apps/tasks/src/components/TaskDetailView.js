import {
  formatDateTimeIso,
  getRecurrenceLabel,
  getTaskOverdueCount,
  isCustomRecurrence,
  isTaskOverdue,
  RECURRENCE_LABELS,
  todayStr,
} from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, iconEl, isMobileViewport } from '../core/utils.js';
import { createDatePicker } from './DatePicker.js';
import { openConfirmModal, openStepsModal, openTagsModal } from './Modals.js';
import { showToast } from './Toast.js';

export function createTaskDetailView(taskId) {
  const task = store.getTaskById(taskId);
  if (!task) return null;

  let draftPriority = task.priority || 'low';
  let draftTags = [...(task.tags || [])];
  const overdue = isTaskOverdue(task);
  const recurringOverdueCount =
    overdue && task.recurrence?.type ? getTaskOverdueCount(task) : 0;

  const titleInput = el('textarea', {
    className: 'detail-title-input',
    rows: 1,
    value: task.title,
    placeholder: 'Título da tarefa',
    'aria-label': 'Título da tarefa',
  });
  titleInput.value = task.title;

  const autoResizeTitle = () => {
    titleInput.style.height = 'auto';
    titleInput.style.height = `${titleInput.scrollHeight}px`;
  };
  titleInput.addEventListener('input', autoResizeTitle);

  const datePicker = createDatePicker({
    value: task.dueDate || todayStr(),
    expanded: false,
    ariaLabel: 'Data de agendamento',
  });

  const timeInput = el('input', {
    type: 'time',
    className: 'form-input mono',
    value: task.dueTime || '',
    'aria-label': 'Horário opcional',
  });

  const hasCustomRec = isCustomRecurrence(task.recurrence);
  const customRecValue = '__custom__';
  const recSelect = el('select', { className: 'form-select', 'aria-label': 'Recorrência' }, [
    el('option', { value: '', text: 'Não repetir' }),
    hasCustomRec
      ? el('option', {
          value: customRecValue,
          text: getRecurrenceLabel(task.recurrence),
          selected: true,
        })
      : null,
    ...Object.entries(RECURRENCE_LABELS).map(([key, label]) =>
      el('option', {
        value: key,
        text: label,
        selected: !hasCustomRec && task.recurrence?.type === key ? true : false,
      })
    ),
  ]);

  const detailsInput = el('textarea', {
    className: 'form-textarea',
    placeholder: 'Adicione anotações, contexto, links ou passos importantes...',
    'aria-label': 'Detalhes da tarefa',
  });
  detailsInput.value = task.details || '';

  // Priority selector cards
  const prioContainer = el('div', { className: 'priority-cards priority-cards--horizontal' });
  const renderPriorities = () => {
    prioContainer.innerHTML = '';
    for (const pid of ['low', 'medium', 'high']) {
      const meta = PRIORITIES[pid];
      const selected = draftPriority === pid;
      prioContainer.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: `priority-card${selected ? ' selected' : ''}`,
            dataset: { priority: pid },
            onClick: () => {
              draftPriority = pid;
              renderPriorities();
              if (stepsContainer) stepsContainer.dataset.priority = pid;
            },
          },
          [
            el('div', { className: 'priority-card-head' }, [
              el('span', { className: 'priority-card-title' }, [
                iconEl(ICONS.flag),
                document.createTextNode(meta.label),
              ]),
              selected ? iconEl(ICONS.check, 'priority-card-check') : null,
            ]),
            el('p', { className: 'priority-card-desc', text: meta.description }),
          ]
        )
      );
    }
  };
  renderPriorities();

  // Tags selector
  const tagsRow = el('div', { className: 'tags-grid' });
  const renderTags = () => {
    tagsRow.innerHTML = '';
    const map = store.getTagsMap();
    draftTags = draftTags.filter((id) => map.has(id));
    for (const tid of draftTags) {
      const tag = map.get(tid);
      if (!tag) continue;
      tagsRow.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'tag-select-btn selected',
            onClick: () => {
              draftTags = draftTags.filter((id) => id !== tid);
              renderTags();
            },
          },
          [document.createTextNode(`#${tag.name}`), iconEl(ICONS.x)]
        )
      );
    }
    tagsRow.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'tag-select-btn',
          onClick: () => {
            openTagsModal({
              selectedIds: draftTags,
              onConfirm: (ids) => {
                draftTags = ids;
                renderTags();
              },
            });
          },
        },
        [iconEl(ICONS.plus), document.createTextNode('Gerenciar tags')]
      )
    );
  };
  renderTags();

  // Steps / Passos section
  let draftSteps = Array.isArray(task.steps) ? task.steps.map((s) => ({ ...s })) : [];
  const stepsContainer = el('div', {
    className: 'detail-section detail-steps-section',
    dataset: { priority: draftPriority },
  });

  const renderSteps = () => {
    stepsContainer.dataset.priority = draftPriority;
    stepsContainer.innerHTML = '';
    stepsContainer.appendChild(el('label', { className: 'form-label', text: 'Passos' }));

    const addStepBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary detail-add-step-btn',
        onClick: () => {
          if (window.innerWidth < 768) {
            openStepsModal({
              steps: draftSteps,
              priority: draftPriority,
              onConfirm: (nextSteps) => {
                draftSteps = nextSteps.map((s) => ({ ...s }));
                renderSteps();
              },
            });
            return;
          }
          draftSteps.push({
            id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: '',
            completed: false,
          });
          renderSteps();
          if (!isMobileViewport()) {
            setTimeout(() => {
              const inputs = stepsContainer.querySelectorAll('.detail-step-input');
              if (inputs.length > 0) {
                inputs[inputs.length - 1].focus();
              }
            }, 0);
          }
        },
      },
      [iconEl(ICONS.plus), document.createTextNode('Adicionar passos')]
    );

    const listEl = el('div', { className: 'detail-steps-list' });
    draftSteps.forEach((step, idx) => {
      const stepRow = el('div', { className: `detail-step-row${step.completed ? ' is-completed' : ''}` }, [
        el(
          'button',
          {
            type: 'button',
            role: 'checkbox',
            'aria-checked': step.completed ? 'true' : 'false',
            'aria-label': step.completed
              ? `Desmarcar passo ${step.title || idx + 1}`
              : `Concluir passo ${step.title || idx + 1}`,
            className: `task-step-check-btn${step.completed ? ' checked' : ''}`,
            onClick: () => {
              draftSteps[idx].completed = !draftSteps[idx].completed;
              renderSteps();
            },
          },
          [el('span', { className: 'task-step-circle' }, [iconEl(ICONS.check)])]
        ),
        el('input', {
          type: 'text',
          className: 'form-input detail-step-input',
          value: step.title,
          placeholder: 'Descreva o passo...',
          'aria-label': `Passo ${idx + 1}`,
          onInput: (e) => {
            draftSteps[idx].title = e.target.value;
          },
        }),
        el(
          'button',
          {
            type: 'button',
            className: 'tag-delete-btn',
            title: 'Remover passo',
            'aria-label': 'Remover passo',
            onClick: () => {
              draftSteps.splice(idx, 1);
              renderSteps();
            },
          },
          [iconEl(ICONS.x)]
        ),
      ]);
      listEl.appendChild(stepRow);
    });

    stepsContainer.appendChild(addStepBtn);
    if (draftSteps.length > 0) {
      stepsContainer.appendChild(listEl);
    }
  };
  renderSteps();

  const handleSave = () => {
    const newTitle = titleInput.value.trim();
    if (!newTitle) {
      showToast('Informe um título para a tarefa.', { variant: 'warning' });
      if (!isMobileViewport()) titleInput.focus();
      return;
    }
    const nextRec = recSelect.value
      ? recSelect.value === customRecValue
        ? task.recurrence
        : { type: recSelect.value }
      : null;
    store.updateTask(task.id, {
      title: newTitle,
      dueDate: datePicker.getValue() || null,
      dueTime: timeInput.value || null,
      recurrence: nextRec,
      priority: draftPriority,
      tags: draftTags,
      steps: draftSteps
        .map((s) => ({ ...s, title: String(s.title || '').trim() }))
        .filter((s) => s.title),
      details: detailsInput.value.trim(),
    });
    store.closeDetail();
    showToast('Tarefa atualizada.', { variant: 'success' });
  };

  const handleDelete = () => {
    openConfirmModal({
      title: 'Mover para a lixeira',
      message: `Deseja mover "${task.title}" para a lixeira? Ela ficará armazenada por 30 dias.`,
      confirmLabel: 'Excluir',
      danger: true,
      onConfirm: () => {
        store.deleteTask(task.id);
        showToast('Movida para a lixeira.', {
          actionLabel: 'Desfazer',
          onAction: () => store.restoreTask(task.id),
        });
      },
    });
  };

  const onKeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) {
      store.closeDetail();
    }
  };
  document.addEventListener('keydown', onKeydown);

  const overlay = el('div', {
    className: 'detail-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Editar tarefa',
  });

  const cleanupAndClose = () => {
    document.removeEventListener('keydown', onKeydown);
    store.closeDetail();
  };

  // Override save cleanup
  const saveBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-primary',
      onClick: () => {
        document.removeEventListener('keydown', onKeydown);
        handleSave();
      },
    },
    [iconEl(ICONS.check), document.createTextNode('Salvar')]
  );

  overlay.appendChild(
    el('div', { className: 'detail-topbar' }, [
      el('div', { className: 'detail-topbar-left' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost',
            style: 'padding: 8px 10px;',
            onClick: cleanupAndClose,
          },
          [iconEl(ICONS.arrowLeft), document.createTextNode('Voltar')]
        ),
      ]),
      el('div', { className: 'detail-topbar-right' }, [
        task.isDraft
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary',
                onClick: () => {
                  const newTitle = titleInput.value.trim() || task.title;
                  const nextRec = recSelect.value
                    ? recSelect.value === customRecValue
                      ? task.recurrence
                      : { type: recSelect.value }
                    : null;
                  document.removeEventListener('keydown', onKeydown);
                  store.updateTask(task.id, {
                    title: newTitle,
                    dueDate: datePicker.getValue() || null,
                    dueTime: timeInput.value || null,
                    recurrence: nextRec,
                    priority: draftPriority,
                    tags: draftTags,
                    steps: draftSteps
                      .map((s) => ({ ...s, title: String(s.title || '').trim() }))
                      .filter((s) => s.title),
                    details: detailsInput.value.trim(),
                    isDraft: false,
                  });
                  store.closeDetail();
                  showToast('Rascunho ativado como tarefa.', { variant: 'success' });
                },
              },
              [iconEl(ICONS.check), document.createTextNode('Ativar')]
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost',
            title: 'Excluir tarefa',
            'aria-label': 'Excluir tarefa',
            style: 'color: var(--mono-red); padding: 8px 10px;',
            onClick: handleDelete,
          },
          [iconEl(ICONS.trash)]
        ),
        saveBtn,
      ]),
    ])
  );

  overlay.appendChild(
    el('div', { className: 'detail-scroll' }, [
      el('div', { className: 'detail-container' }, [
        task.isDraft
          ? el('div', { className: 'detail-draft-callout' }, [
              iconEl(ICONS.fileText),
              document.createTextNode('Esta tarefa está em Rascunhos. Clique em "Ativar" quando quiser adicioná-la à sua lista.'),
            ])
          : overdue
          ? el('div', { className: 'detail-overdue-callout' }, [
              iconEl(ICONS.alert),
              document.createTextNode(
                recurringOverdueCount > 0
                  ? `Esta tarefa recorrente está com ${recurringOverdueCount} ${
                      recurringOverdueCount === 1 ? 'ocorrência atrasada' : 'ocorrências atrasadas'
                    }. Reagende ou conclua quando possível.`
                  : 'Esta tarefa está atrasada. Reagende ou conclua quando possível.'
              ),
            ])
          : null,
        el('div', { className: 'detail-section' }, [
          el('label', { className: 'form-label', text: 'Título' }),
          titleInput,
        ]),
        el('div', { className: 'detail-section' }, [
          el('div', {}, [el('label', { className: 'form-label', text: 'Data' }), datePicker.el]),
          el('div', { className: 'form-grid-2' }, [
            el('div', {}, [
              el('label', { className: 'form-label', text: 'Horário (opcional)' }),
              el('div', { style: 'display: flex; gap: 6px; align-items: center;' }, [
                timeInput,
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-ghost',
                    style: 'padding: 8px 10px;',
                    title: 'Limpar horário',
                    onClick: () => {
                      timeInput.value = '';
                    },
                  },
                  [iconEl(ICONS.x)]
                ),
              ]),
            ]),
            el('div', {}, [el('label', { className: 'form-label', text: 'Recorrência' }), recSelect]),
          ]),
        ]),
        el('div', { className: 'detail-section' }, [
          el('label', { className: 'form-label', text: 'Prioridade' }),
          prioContainer,
        ]),
        el('div', { className: 'detail-section' }, [
          el('label', { className: 'form-label', text: 'Tags' }),
          tagsRow,
        ]),
        stepsContainer,
        el('div', { className: 'detail-section' }, [
          el('label', { className: 'form-label', text: 'Detalhes' }),
          detailsInput,
        ]),
        el('div', { className: 'detail-meta-footer' }, [
          el('span', { text: `Criada: ${formatDateTimeIso(task.createdAt)}` }),
          task.updatedAt ? el('span', { text: `Atualizada: ${formatDateTimeIso(task.updatedAt)}` }) : null,
          task.completed && task.completedAt
            ? el('span', { text: `Concluída: ${formatDateTimeIso(task.completedAt)}` })
            : null,
        ]),
      ]),
    ])
  );

  overlay._cleanup = () => document.removeEventListener('keydown', onKeydown);
  setTimeout(autoResizeTitle, 0);
  return overlay;
}
