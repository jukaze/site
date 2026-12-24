import {
  addDays,
  addMonths,
  formatBackupFilenameTimestamp,
  formatDateLabel,
  formatShortDate,
  getRecurrenceLabel,
  isCustomRecurrence,
  RECURRENCE_LABELS,
  todayStr,
} from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, iconEl, isMobileViewport, uid } from '../core/utils.js';
import { createDatePicker } from './DatePicker.js';
import { showToast } from './Toast.js';

let activeBackdrop = null;
let keyListener = null;

export function closeActiveModal() {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
  if (keyListener) {
    document.removeEventListener('keydown', keyListener);
    keyListener = null;
  }
}

export function mountModal({ title, body, footer = null, onClose = null, maxWidth = null }) {
  closeActiveModal();

  const close = () => {
    closeActiveModal();
    if (onClose) onClose();
  };

  const dialog = el(
    'div',
    {
      className: 'modal-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
      onClick: (e) => e.stopPropagation(),
    },
    [
      el('div', { className: 'modal-header' }, [
        el('h2', { className: 'modal-title', text: title }),
        el(
          'button',
          {
            type: 'button',
            className: 'modal-close-btn',
            'aria-label': 'Fechar',
            onClick: close,
          },
          [iconEl(ICONS.x)]
        ),
      ]),
      el('div', { className: 'modal-body' }, Array.isArray(body) ? body : [body]),
      footer ? el('div', { className: 'modal-footer' }, Array.isArray(footer) ? footer : [footer]) : null,
    ]
  );

  if (maxWidth) {
    dialog.style.maxWidth = maxWidth;
  }

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      onClick: close,
    },
    [dialog]
  );

  activeBackdrop = backdrop;
  keyListener = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', keyListener);
  document.body.appendChild(backdrop);

  return { close, dialog };
}

export function openPriorityModal({ current = 'low', onSelect }) {
  const order = ['low', 'medium', 'high'];

  const cards = el(
    'div',
    { className: 'priority-cards' },
    order.map((pid) => {
      const meta = PRIORITIES[pid];
      const isSelected = current === pid;
      return el(
        'button',
        {
          type: 'button',
          className: `priority-card${isSelected ? ' selected' : ''}`,
          dataset: { priority: pid },
          onClick: () => {
            onSelect(pid);
            closeActiveModal();
          },
        },
        [
          el('div', { className: 'priority-card-head' }, [
            el('span', { className: 'priority-card-title' }, [
              iconEl(ICONS.flag),
              document.createTextNode(meta.label),
            ]),
            isSelected ? iconEl(ICONS.check, 'priority-card-check') : null,
          ]),
          el('p', { className: 'priority-card-desc', text: meta.description }),
        ]
      );
    })
  );

  mountModal({
    title: 'Prioridade da tarefa',
    body: [
      el('p', {
        style: 'font-size: 0.875rem; color: var(--text-muted);',
        text: 'Escolha o nível de prioridade para destacar e organizar esta tarefa automaticamente.',
      }),
      cards,
    ],
  });
}

export function openTagsModal({ selectedIds = [], onConfirm }) {
  const draft = new Set(selectedIds);
  const listContainer = el('div', {
    style: 'display: flex; flex-direction: column; gap: 8px;',
  });

  const input = el('input', {
    type: 'text',
    className: 'form-input',
    placeholder: 'Nova tag (ex: trabalho, compras)...',
    maxlength: 28,
    'aria-label': 'Criar nova tag',
  });

  const renderTags = () => {
    listContainer.innerHTML = '';
    const tags = store.tags;
    if (!tags.length) {
      listContainer.appendChild(
        el('p', {
          style: 'font-size: 0.875rem; color: var(--text-muted); padding: 8px 0;',
          text: 'Nenhuma tag criada ainda. Use o campo acima para criar sua primeira tag.',
        })
      );
      return;
    }

    for (const tag of tags) {
      const selected = draft.has(tag.id);
      const row = el('div', { className: `tag-row${selected ? ' selected' : ''}` }, [
        el(
          'button',
          {
            type: 'button',
            className: 'tag-row-toggle',
            'aria-pressed': selected ? 'true' : 'false',
            onClick: () => {
              if (draft.has(tag.id)) draft.delete(tag.id);
              else draft.add(tag.id);
              renderTags();
            },
          },
          [
            iconEl(selected ? ICONS.check : ICONS.tag),
            el('span', { text: `#${tag.name}` }),
          ]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'tag-delete-btn',
            title: `Excluir tag #${tag.name}`,
            'aria-label': `Excluir tag #${tag.name}`,
            onClick: () => {
              draft.delete(tag.id);
              store.deleteTag(tag.id);
              renderTags();
            },
          },
          [iconEl(ICONS.trash)]
        ),
      ]);
      listContainer.appendChild(row);
    }
  };

  const handleCreate = () => {
    const val = input.value.trim();
    if (!val) return;
    const tag = store.createTag(val);
    if (tag) {
      draft.add(tag.id);
      input.value = '';
      renderTags();
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreate();
    }
  });

  renderTags();

  const createRow = el('div', { className: 'tag-create-row' }, [
    input,
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: handleCreate,
      },
      [iconEl(ICONS.plus), document.createTextNode('Criar')]
    ),
  ]);

  const footer = [
    el('button', {
      type: 'button',
      className: 'btn btn-ghost',
      text: 'Cancelar',
      onClick: closeActiveModal,
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-primary',
      text: 'Aplicar',
      onClick: () => {
        onConfirm([...draft]);
        closeActiveModal();
      },
    }),
  ];

  mountModal({
    title: 'Tags',
    body: [createRow, listContainer],
    footer,
  });

  if (!isMobileViewport()) {
    setTimeout(() => input.focus(), 40);
  }
}

export function openStepsModal({ steps = [], priority = 'low', onConfirm }) {
  const draft = Array.isArray(steps)
    ? steps
        .map((s) => ({
          id: typeof s?.id === 'string' && s.id ? s.id : uid('step'),
          title: String(s?.title || '').trim(),
          completed: Boolean(s?.completed),
        }))
        .filter((s) => s.title)
    : [];

  const listContainer = el('div', {
    className: 'step-modal-list',
    dataset: { priority },
  });

  const input = el('input', {
    type: 'text',
    className: 'form-input',
    placeholder: 'Novo passo...',
    maxlength: 140,
    'aria-label': 'Criar novo passo',
  });

  const renderSteps = () => {
    listContainer.innerHTML = '';
    if (!draft.length) {
      listContainer.appendChild(
        el('p', {
          style: 'font-size: 0.875rem; color: var(--text-muted); padding: 8px 0;',
          text: 'Nenhum passo adicionado ainda. Use o campo acima para criar o primeiro passo.',
        })
      );
      return;
    }

    draft.forEach((step, idx) => {
      const completed = Boolean(step.completed);
      const row = el(
        'div',
        { className: `tag-row step-modal-row${completed ? ' selected is-completed' : ''}` },
        [
          el(
            'button',
            {
              type: 'button',
              className: `tag-row-toggle step-modal-toggle${completed ? ' checked' : ''}`,
              'aria-pressed': completed ? 'true' : 'false',
              onClick: () => {
                draft[idx].completed = !draft[idx].completed;
                renderSteps();
              },
            },
            [
              el('span', { className: 'task-step-circle' }, [iconEl(ICONS.check)]),
              el('span', { className: 'step-modal-title', text: step.title }),
            ]
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'tag-delete-btn',
              title: `Excluir passo "${step.title}"`,
              'aria-label': `Excluir passo "${step.title}"`,
              onClick: () => {
                draft.splice(idx, 1);
                renderSteps();
              },
            },
            [iconEl(ICONS.trash)]
          ),
        ]
      );
      listContainer.appendChild(row);
    });
  };

  const handleCreate = () => {
    const val = input.value.trim();
    if (!val) return;
    draft.push({
      id: uid('step'),
      title: val,
      completed: false,
    });
    input.value = '';
    renderSteps();
    if (!isMobileViewport()) {
      input.focus();
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreate();
    }
  });

  renderSteps();

  const createRow = el('div', { className: 'tag-create-row' }, [
    input,
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: handleCreate,
      },
      [iconEl(ICONS.plus), document.createTextNode('Criar')]
    ),
  ]);

  const footer = [
    el('button', {
      type: 'button',
      className: 'btn btn-ghost',
      text: 'Cancelar',
      onClick: closeActiveModal,
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-primary',
      text: 'Aplicar',
      onClick: () => {
        const pendingTitle = input.value.trim();
        if (pendingTitle) {
          draft.push({
            id: uid('step'),
            title: pendingTitle,
            completed: false,
          });
        }
        onConfirm(draft.map((s) => ({ ...s })));
        closeActiveModal();
      },
    }),
  ];

  mountModal({
    title: 'Passos',
    body: [createRow, listContainer],
    footer,
  });

  if (!isMobileViewport()) {
    setTimeout(() => input.focus(), 40);
  }
}

export function openScheduleModal({
  title = 'Agendamento',
  date = null,
  time = null,
  recurrence = null,
  allowRecurrence = true,
  onConfirm,
}) {
  const today = todayStr();
  const datePicker = createDatePicker({
    value: date || today,
    alwaysExpanded: true,
    ariaLabel: 'Data de agendamento',
  });

  const timeInput = el('input', {
    type: 'time',
    className: 'form-input mono',
    value: time || '',
  });

  const hasCustomRec = isCustomRecurrence(recurrence);
  const customRecValue = '__custom__';
  const recSelect = allowRecurrence
    ? el(
        'select',
        { className: 'form-select' },
        [
          el('option', { value: '', text: 'Não repetir' }),
          hasCustomRec
            ? el('option', {
                value: customRecValue,
                text: getRecurrenceLabel(recurrence),
                selected: true,
              })
            : null,
          ...Object.entries(RECURRENCE_LABELS).map(([key, label]) =>
            el('option', {
              value: key,
              text: label,
              selected: !hasCustomRec && recurrence?.type === key ? true : false,
            })
          ),
        ]
      )
    : null;

  const presets = [
    { label: 'Hoje', date: today },
    { label: 'Amanhã', date: addDays(today, 1) },
    { label: 'Semana que vem', date: addDays(today, 7) },
    { label: 'Daqui a 1 mês', date: addMonths(today, 1) },
  ];

  const presetGrid = el(
    'div',
    { className: 'preset-grid' },
    presets.map((p) =>
      el(
        'button',
        {
          type: 'button',
          className: 'preset-btn',
          onClick: () => {
            datePicker.setValue(p.date);
          },
        },
        [
          el('span', { text: p.label }),
          el('span', { className: 'preset-btn-date', text: formatShortDate(p.date) }),
        ]
      )
    )
  );

  const timeRow = el('div', { style: 'display: flex; gap: 6px; align-items: center;' }, [
    timeInput,
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-ghost',
        style: 'padding: 8px 10px;',
        title: 'Remover horário',
        onClick: () => {
          timeInput.value = '';
        },
      },
      [iconEl(ICONS.x)]
    ),
  ]);

  const body = [
    presetGrid,
    el('div', {}, [el('label', { className: 'form-label', text: 'Data' }), datePicker.el]),
    el('div', {}, [el('label', { className: 'form-label', text: 'Horário (opcional)' }), timeRow]),
  ];

  if (recSelect) {
    body.push(
      el('div', {}, [el('label', { className: 'form-label', text: 'Recorrência' }), recSelect])
    );
  }

  const footer = [
    el('button', {
      type: 'button',
      className: 'btn btn-ghost',
      text: 'Cancelar',
      onClick: closeActiveModal,
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-primary',
      text: 'Salvar',
      onClick: () => {
        let nextRec = null;
        if (recSelect && recSelect.value) {
          nextRec = recSelect.value === customRecValue ? recurrence : { type: recSelect.value };
        }
        onConfirm({
          dueDate: datePicker.getValue() || today,
          dueTime: timeInput.value || null,
          recurrence: nextRec,
        });
        closeActiveModal();
      },
    }),
  ];

  mountModal({ title, body, footer });
}

export function openConfirmModal({ title, message, confirmLabel = 'Confirmar', danger = false, onConfirm }) {
  mountModal({
    title,
    maxWidth: '420px',
    body: el('p', {
      style: 'font-size: 0.9375rem; color: var(--text-secondary); line-height: 1.55;',
      text: message,
    }),
    footer: [
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        text: 'Cancelar',
        onClick: closeActiveModal,
      }),
      el('button', {
        type: 'button',
        className: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
        text: confirmLabel,
        onClick: () => {
          onConfirm();
          closeActiveModal();
        },
      }),
    ],
  });
}

export function openIOSInstallModal() {
  mountModal({
    title: 'Instalar no iPhone / iPad',
    maxWidth: '400px',
    body: el('div', { style: 'display: flex; flex-direction: column; gap: 12px; font-size: 0.9375rem; color: var(--text-secondary); line-height: 1.55;' }, [
      el('p', { text: '1. Toque no botão Compartilhar na barra do Safari.' }),
      el('p', { text: '2. Role para baixo e toque em Adicionar à Tela de Início.' }),
      el('p', { text: '3. Confirme tocando em Adicionar para abrir o Tarefas como aplicativo.' }),
    ]),
    footer: [
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        text: 'Entendi',
        onClick: closeActiveModal,
      }),
    ],
  });
}

export function openDataTransferModal() {
  const fileInput = el('input', {
    type: 'file',
    accept: 'application/json,.json',
    style: 'display: none;',
    'aria-label': 'Selecionar arquivo JSON',
  });

  let pendingImportMode = 'merge';

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const countLabel = (n) => `${n} ${n === 1 ? 'tarefa' : 'tarefas'}`;

      if (pendingImportMode === 'replace') {
        const previewCount = Array.isArray(parsed)
          ? parsed.length
          : Array.isArray(parsed?.tasks)
          ? parsed.tasks.length
          : 0;
        openConfirmModal({
          title: 'Substituir dados atuais',
          message: `Isso substituirá todas as tarefas e tags atuais por ${countLabel(previewCount)} do arquivo "${file.name}". Deseja continuar?`,
          confirmLabel: 'Substituir',
          danger: true,
          onConfirm: () => {
            try {
              const res = store.importData(parsed, 'replace');
              showToast(`Importado: ${countLabel(res.tasksImported)}.`, { variant: 'success' });
            } catch (err) {
              showToast(err.message || 'Erro ao importar JSON.', { variant: 'warning' });
            }
          },
        });
      } else {
        const res = store.importData(parsed, 'merge');
        closeActiveModal();
        showToast(
          res.tasksImported > 0
            ? `Mesclado: ${countLabel(res.tasksImported)} adicionada${res.tasksImported === 1 ? '' : 's'}.`
            : 'Nenhuma tarefa nova encontrada no arquivo.',
          { variant: res.tasksImported > 0 ? 'success' : 'default' }
        );
      }
    } catch {
      showToast('Arquivo JSON inválido ou corrompido.', { variant: 'warning' });
    } finally {
      fileInput.value = '';
    }
  });

  const handleExport = () => {
    try {
      const now = new Date();
      const data = store.exportData();
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tarefas-backup-${formatBackupFilenameTimestamp(now)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(`Backup JSON exportado (${data.exportedAtLocal}).`, { variant: 'success' });
    } catch {
      showToast('Não foi possível exportar os dados.', { variant: 'warning' });
    }
  };

  const taskCount = store.tasks.length;
  const tagCount = store.tags.length;

  mountModal({
    title: 'Exportar / Importar JSON',
    maxWidth: '440px',
    body: [
      fileInput,
      el('div', { className: 'data-transfer-section' }, [
        el('h3', { className: 'data-transfer-title', text: 'Exportar backup' }),
        el('p', {
          className: 'data-transfer-desc',
          text: `Salve suas ${taskCount} ${taskCount === 1 ? 'tarefa' : 'tarefas'} e ${tagCount} ${tagCount === 1 ? 'tag' : 'tags'} (incluindo arquivadas e lixeira) em um arquivo JSON.`,
        }),
        el('div', { className: 'data-transfer-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: handleExport,
            },
            [iconEl(ICONS.download), document.createTextNode('Exportar JSON')]
          ),
        ]),
      ]),
      el('div', { className: 'data-transfer-section' }, [
        el('h3', { className: 'data-transfer-title', text: 'Importar backup' }),
        el('p', {
          className: 'data-transfer-desc',
          text: 'Escolha se deseja mesclar com as tarefas atuais ou substituir tudo pelo arquivo JSON.',
        }),
        el('div', { className: 'data-transfer-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary',
              onClick: () => {
                pendingImportMode = 'merge';
                fileInput.click();
              },
            },
            [iconEl(ICONS.upload), document.createTextNode('Mesclar JSON')]
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-danger',
              onClick: () => {
                pendingImportMode = 'replace';
                fileInput.click();
              },
            },
            [iconEl(ICONS.upload), document.createTextNode('Substituir tudo')]
          ),
        ]),
      ]),
    ],
    footer: [
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        text: 'Fechar',
        onClick: closeActiveModal,
      }),
    ],
  });
}

export function openConflictModal({
  draftTask,
  conflicts,
  onKeepDraft,
  onCreateAnyway,
  onOpenTask,
}) {
  const hasTime = conflicts.some((c) => c.reasons.some((r) => r.kind === 'same_time' || r.kind === 'close_time'));
  const hasTitle = conflicts.some((c) => c.reasons.some((r) => r.kind === 'duplicate' || r.kind === 'similar'));

  let explanation;
  if (hasTime && hasTitle) {
    explanation =
      'Encontramos tarefa(s) com horário conflitante e título muito parecido. O que você digitou foi salvo em Rascunhos para não se perder.';
  } else if (hasTime) {
    explanation =
      'Já existe tarefa agendada no mesmo horário ou muito próxima. O que você digitou foi salvo em Rascunhos para não se perder.';
  } else {
    explanation =
      'Já existe uma tarefa repetida ou muito similar. O que você digitou foi salvo em Rascunhos para não se perder.';
  }

  const listEl = el(
    'div',
    { className: 'conflict-list' },
    conflicts.map(({ task, reasons }) => {
      const priorityMeta = PRIORITIES[task.priority] || PRIORITIES.low;
      const metaParts = [];
      if (task.dueDate) metaParts.push(formatDateLabel(task.dueDate, task.dueTime));
      metaParts.push(priorityMeta.label);

      return el(
        'button',
        {
          type: 'button',
          className: 'conflict-task-btn',
          dataset: { priority: task.priority || 'low' },
          onClick: () => {
            closeActiveModal();
            if (onOpenTask) onOpenTask(task);
          },
        },
        [
          el('div', { className: 'conflict-task-head' }, [
            el('span', { className: 'conflict-task-title', text: task.title }),
            iconEl(ICONS.arrowLeft, 'conflict-task-arrow'),
          ]),
          el('div', { className: 'conflict-task-meta' }, [
            document.createTextNode(metaParts.join(' · ')),
          ]),
          el(
            'div',
            { className: 'conflict-task-reasons' },
            reasons.map((r) => el('span', { className: 'conflict-reason', text: r.message }))
          ),
        ]
      );
    })
  );

  mountModal({
    title: 'Tem certeza que deseja criar esta tarefa?',
    maxWidth: '500px',
    onClose: () => {
      if (onKeepDraft) onKeepDraft(draftTask);
    },
    body: [
      el('div', { className: 'conflict-intro' }, [
        iconEl(ICONS.alert),
        el('p', { text: explanation }),
      ]),
      el('div', { className: 'conflict-draft-note' }, [
        el('span', { className: 'conflict-draft-label', text: 'Salva em Rascunhos:' }),
        el('strong', { text: draftTask.title }),
      ]),
      el('div', { className: 'conflict-list-label', text: conflicts.length === 1 ? 'Tarefa conflitante (clique para abrir):' : 'Tarefas conflitantes (clique para abrir):' }),
      listEl,
    ],
    footer: [
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        text: 'Manter em Rascunhos',
        onClick: () => {
          closeActiveModal();
          if (onKeepDraft) onKeepDraft(draftTask);
        },
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        text: 'Criar mesmo assim',
        onClick: () => {
          closeActiveModal();
          if (onCreateAnyway) onCreateAnyway(draftTask);
        },
      }),
    ],
  });
}
