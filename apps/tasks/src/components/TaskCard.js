import {
  daysRemainingInTrash,
  formatDateLabel,
  getRecurrenceLabel,
  getTaskOverdueCount,
  isTaskOverdue,
  todayStr,
} from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, iconEl } from '../core/utils.js';
import { openConfirmModal, openPriorityModal, openScheduleModal } from './Modals.js';
import { showToast } from './Toast.js';

let activeMenuEl = null;
let menuCleanup = null;

export function closeTaskMenu() {
  if (activeMenuEl) {
    activeMenuEl.remove();
    activeMenuEl = null;
  }
  if (menuCleanup) {
    menuCleanup();
    menuCleanup = null;
  }
}

function openTaskMenu(anchorOrPoint, task, mode) {
  closeTaskMenu();

  const items = [];
  if (mode === 'trash') {
    items.push(
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item',
          onClick: () => {
            closeTaskMenu();
            const res = store.restoreTask(task.id);
            if (res?.becameOverdue) {
              showToast('Tarefa restaurada e marcada como atrasada.', { variant: 'warning' });
            } else {
              showToast('Tarefa restaurada.', { variant: 'success' });
            }
          },
        },
        [iconEl(ICONS.rotateCcw), document.createTextNode('Restaurar')]
      ),
      el('div', { className: 'context-menu-sep' }),
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item context-menu-item--danger',
          onClick: () => {
            closeTaskMenu();
            openConfirmModal({
              title: 'Excluir permanentemente',
              message: `Deseja excluir "${task.title}" de forma definitiva? Esta ação não pode ser desfeita.`,
              confirmLabel: 'Excluir',
              danger: true,
              onConfirm: () => {
                store.permanentlyDeleteTask(task.id);
                showToast('Tarefa excluída permanentemente.');
              },
            });
          },
        },
        [iconEl(ICONS.trash), document.createTextNode('Excluir permanentemente')]
      )
    );
  } else {
    items.push(
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item',
          onClick: () => {
            closeTaskMenu();
            openScheduleModal({
              title: 'Reagendar tarefa',
              date: task.originalDueDate || task.dueDate,
              time: task.dueTime,
              recurrence: task.recurrence,
              onConfirm: ({ dueDate, dueTime, recurrence }) => {
                store.updateTask(task.id, { dueDate, dueTime, recurrence });
                showToast('Agendamento atualizado.', { variant: 'success' });
              },
            });
          },
        },
        [iconEl(ICONS.calendar), document.createTextNode('Reagendar')]
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item',
          onClick: () => {
            closeTaskMenu();
            openPriorityModal({
              current: task.priority,
              onSelect: (priority) => {
                store.updateTask(task.id, { priority });
                showToast(`Prioridade alterada para ${PRIORITIES[priority].label}.`);
              },
            });
          },
        },
        [iconEl(ICONS.flag), document.createTextNode('Alterar prioridade')]
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item',
          onClick: () => {
            closeTaskMenu();
            store.openDetail(task.id);
          },
        },
        [iconEl(ICONS.edit), document.createTextNode('Editar tarefa')]
      ),
      task.isDraft
        ? el(
            'button',
            {
              type: 'button',
              className: 'context-menu-item',
              onClick: () => {
                closeTaskMenu();
                store.publishDraft(task.id);
                showToast('Rascunho ativado como tarefa.', { variant: 'success' });
              },
            },
            [iconEl(ICONS.check), document.createTextNode('Ativar tarefa')]
          )
        : !task.completed
        ? el(
            'button',
            {
              type: 'button',
              className: 'context-menu-item',
              onClick: () => {
                closeTaskMenu();
                store.sendToDrafts(task.id);
                showToast('Enviada aos rascunhos.', {
                  actionLabel: 'Desfazer',
                  onAction: () => store.publishDraft(task.id),
                });
              },
            },
            [iconEl(ICONS.fileText), document.createTextNode('Enviar aos rascunhos')]
          )
        : null,
      el('div', { className: 'context-menu-sep' }),
      el(
        'button',
        {
          type: 'button',
          className: 'context-menu-item context-menu-item--danger',
          onClick: () => {
            closeTaskMenu();
            handleDeleteWithUndo(task);
          },
        },
        [iconEl(ICONS.trash), document.createTextNode('Excluir')]
      )
    );
  }

  const menu = el('div', { className: 'context-menu', role: 'menu' }, items);
  document.body.appendChild(menu);

  // Position cleanly inside viewport (either near anchor button or near mouse pointer)
  const menuW = 216;
  const menuH = menu.offsetHeight || 190;
  const isPoint =
    anchorOrPoint &&
    typeof anchorOrPoint.x === 'number' &&
    typeof anchorOrPoint.y === 'number';

  let left;
  let top;
  if (isPoint) {
    left = anchorOrPoint.x;
    top = anchorOrPoint.y;
    if (left + menuW > window.innerWidth - 12) {
      left = Math.max(12, anchorOrPoint.x - menuW);
    }
    if (top + menuH > window.innerHeight - 12) {
      top = Math.max(12, anchorOrPoint.y - menuH);
    }
  } else {
    const rect = anchorOrPoint.getBoundingClientRect();
    left = rect.right - menuW;
    top = rect.bottom + 6;
    if (left + menuW > window.innerWidth - 12) left = window.innerWidth - menuW - 12;
    if (top + menuH > window.innerHeight - 12) {
      top = Math.max(12, rect.top - menuH - 6);
    }
  }
  if (left < 12) left = 12;
  if (top < 12) top = 12;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  activeMenuEl = menu;

  const anchorEl = isPoint ? null : anchorOrPoint;
  const onOutside = (e) => {
    if (!menu.contains(e.target) && (!anchorEl || !anchorEl.contains(e.target))) {
      closeTaskMenu();
    }
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') closeTaskMenu();
  };
  const onScroll = () => closeTaskMenu();

  setTimeout(() => {
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onScroll);
  }, 0);

  menuCleanup = () => {
    document.removeEventListener('pointerdown', onOutside);
    document.removeEventListener('keydown', onEsc);
    window.removeEventListener('resize', onScroll);
  };
}

function getStepProgress(task) {
  if (!Array.isArray(task?.steps) || task.steps.length === 0) return null;
  const total = task.steps.length;
  const completed = task.steps.filter((s) => Boolean(s?.completed)).length;
  const remaining = total - completed;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, remaining, percent };
}

function executeCompleteAction(task) {
  const res = store.completeTask(task.id);
  if (!res) return;
  if (res.recurringAdvanced) {
    showToast(`Concluída! Próxima ocorrência em ${formatDateLabel(res.task.dueDate)}.`, {
      variant: 'success',
    });
  } else if (res.task.completed) {
    showToast('Tarefa concluída e arquivada.', {
      variant: 'success',
      actionLabel: 'Desfazer',
      onAction: () => store.completeTask(task.id),
    });
  } else {
    showToast('Tarefa reaberta.');
  }
}

function executeArchiveAction(task, reset) {
  const res = store.archiveTask(task.id);
  if (res?.alreadyArchived) {
    if (reset) reset();
    showToast('Esta tarefa já está arquivada.');
  } else if (res?.recurringAdvanced) {
    showToast(`Arquivada! Próxima em ${formatDateLabel(res.task.dueDate)}.`, {
      variant: 'success',
    });
  } else {
    showToast('Tarefa arquivada.', {
      variant: 'success',
      actionLabel: 'Desfazer',
      onAction: () => store.completeTask(task.id),
    });
  }
}

function confirmIncompleteSteps(task, onConfirm) {
  const currentTask = store.getTaskById(task.id) || task;
  const progress = getStepProgress(currentTask);
  if (!currentTask.completed && progress && progress.remaining > 0) {
    const count = progress.remaining;
    const message =
      count === 1
        ? 'Há 1 passo não concluído nesta tarefa. Tem certeza que deseja marcá-la como concluída mesmo assim?'
        : `Há ${count} passos não concluídos nesta tarefa. Tem certeza que deseja marcá-la como concluída mesmo assim?`;
    openConfirmModal({
      title: 'Passos não concluídos',
      message,
      confirmLabel: 'Concluir mesmo assim',
      onConfirm: () => onConfirm(currentTask),
    });
    return;
  }
  onConfirm(currentTask);
}

function handleCompleteAction(task) {
  if (task.isProjectedOccurrence) {
    const currentTask = store.getTaskById(task.id) || task;
    openConfirmModal({
      title: 'Ocorrência futura prevista',
      message: `Esta é uma previsão para ${formatDateLabel(task.dueDate, task.dueTime)}. Deseja concluir a ocorrência atual (${formatDateLabel(currentTask.dueDate, currentTask.dueTime)}) e avançar a recorrência?`,
      confirmLabel: 'Concluir atual',
      onConfirm: () => confirmIncompleteSteps(currentTask, (confirmed) => executeCompleteAction(confirmed)),
    });
    return;
  }
  confirmIncompleteSteps(task, (currentTask) => executeCompleteAction(currentTask));
}

function handleDeleteWithUndo(task) {
  store.deleteTask(task.id);
  showToast('Movida para a lixeira (30 dias).', {
    actionLabel: 'Desfazer',
    onAction: () => {
      const res = store.restoreTask(task.id);
      if (res?.becameOverdue) {
        showToast('Tarefa restaurada e marcada como atrasada.', { variant: 'warning' });
      }
    },
  });
}

function attachSwipeGestures(shell, card, bg, task) {
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let dragging = false;
  let lockedHorizontal = false;
  let pointerId = null;

  const THRESHOLD = 88;
  const MAX_DRAG = 132;

  const reset = () => {
    dragging = false;
    lockedHorizontal = false;
    pointerId = null;
    currentX = 0;
    card.classList.remove('swiping');
    card.style.transform = '';
    bg.classList.remove('show-archive', 'show-delete');
  };

  card.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button')) return;
    startX = e.clientX;
    startY = e.clientY;
    currentX = 0;
    dragging = true;
    lockedHorizontal = false;
    pointerId = e.pointerId;
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!lockedHorizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        reset();
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        lockedHorizontal = true;
        card.classList.add('swiping');
        try {
          card.setPointerCapture(pointerId);
        } catch {
          // ignore
        }
      } else {
        return;
      }
    }

    currentX = Math.max(-MAX_DRAG, Math.min(MAX_DRAG, dx));
    card.style.transform = `translateX(${currentX}px)`;

    if (currentX > 24) {
      bg.classList.add('show-archive');
      bg.classList.remove('show-delete');
    } else if (currentX < -24) {
      bg.classList.add('show-delete');
      bg.classList.remove('show-archive');
    } else {
      bg.classList.remove('show-archive', 'show-delete');
    }
  });

  const finish = () => {
    if (!dragging) return;
    const finalX = currentX;
    if (lockedHorizontal && Math.abs(finalX) >= THRESHOLD) {
      if (finalX > 0) {
        // Right swipe -> archive/complete
        const currentTask = store.getTaskById(task.id) || task;
        if (task.isProjectedOccurrence) {
          reset();
          openConfirmModal({
            title: 'Ocorrência futura prevista',
            message: `Esta é uma previsão para ${formatDateLabel(task.dueDate, task.dueTime)}. Deseja arquivar a ocorrência atual (${formatDateLabel(currentTask.dueDate, currentTask.dueTime)}) e avançar a recorrência?`,
            confirmLabel: 'Arquivar atual',
            onConfirm: () =>
              confirmIncompleteSteps(currentTask, (confirmedTask) =>
                executeArchiveAction(confirmedTask, reset)
              ),
          });
          return;
        }
        const progress = getStepProgress(currentTask);
        if (!currentTask.completed && progress && progress.remaining > 0) {
          reset();
          confirmIncompleteSteps(currentTask, (confirmedTask) =>
            executeArchiveAction(confirmedTask, reset)
          );
          return;
        }
        card.classList.remove('swiping');
        card.style.transform = 'translateX(110%)';
        card.style.opacity = '0';
        setTimeout(() => {
          executeArchiveAction(currentTask, reset);
        }, 180);
      } else {
        // Left swipe -> delete
        card.classList.remove('swiping');
        card.style.transform = 'translateX(-110%)';
        card.style.opacity = '0';
        setTimeout(() => handleDeleteWithUndo(task), 180);
      }
    } else {
      reset();
    }
  };

  card.addEventListener('pointerup', finish);
  card.addEventListener('pointercancel', reset);
}

export function createTaskCard(task, { mode = 'default', tagsById = store.getTagsMap() } = {}) {
  const isDraft = Boolean(task.isDraft);
  const overdue = mode !== 'trash' && !isDraft && isTaskOverdue(task);
  const priorityMeta = PRIORITIES[task.priority] || PRIORITIES.low;
  const isToday = task.dueDate === todayStr();
  const hasDetails = Boolean(task.details && task.details.trim().length > 0);
  const recurrenceLabel = getRecurrenceLabel(task.recurrence);

  const metaNodes = [];
  const pushMeta = (node) => {
    if (metaNodes.length > 0) {
      metaNodes.push(el('span', { className: 'task-meta-sep', 'aria-hidden': 'true', text: '·' }));
    }
    metaNodes.push(node);
  };

  if (mode === 'trash') {
    const daysLeft = daysRemainingInTrash(task.deletedAt);
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--trash' }, [
        iconEl(ICONS.clock),
        document.createTextNode(
          daysLeft === 0 ? 'Expira hoje' : `Expira em ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`
        ),
      ])
    );
  }

  if (isDraft && mode !== 'drafts' && mode !== 'trash') {
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--draft' }, [
        iconEl(ICONS.fileText),
        document.createTextNode('Rascunho'),
      ])
    );
  }

  if (overdue) {
    const isRecurring = Boolean(task.recurrence?.type);
    const overdueCount = isRecurring ? getTaskOverdueCount(task) : 0;
    const overdueLabel = isRecurring && overdueCount > 0 ? `Atrasada (${overdueCount}x)` : 'Atrasada';
    const overdueTitle =
      isRecurring && overdueCount > 0
        ? `${overdueCount} ${overdueCount === 1 ? 'ocorrência atrasada' : 'ocorrências atrasadas'}`
        : undefined;
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--overdue', title: overdueTitle }, [
        iconEl(ICONS.alert),
        document.createTextNode(overdueLabel),
      ])
    );
  }

  if (task.dueDate) {
    const dateCls = overdue ? 'overdue' : isToday ? 'today' : '';
    pushMeta(
      el('span', { className: `task-meta-item task-meta-item--date ${dateCls}` }, [
        iconEl(task.dueTime ? ICONS.clock : ICONS.calendar),
        document.createTextNode(formatDateLabel(task.dueDate, task.dueTime)),
      ])
    );
  }

  const stepProgress = getStepProgress(task);
  if (stepProgress) {
    pushMeta(
      el('span', {
        className: `task-meta-item task-meta-item--progress${
          stepProgress.percent === 100 ? ' is-complete' : ''
        }`,
        title: `Progresso dos passos: ${stepProgress.percent}% (${stepProgress.completed}/${stepProgress.total})`,
        'aria-label': `Progresso dos passos: ${stepProgress.percent} por cento`,
        text: `${stepProgress.percent}%`,
      })
    );
  }

  pushMeta(
    el('span', { className: 'task-meta-item task-meta-item--priority' }, [
      document.createTextNode(priorityMeta.label),
    ])
  );

  if (recurrenceLabel) {
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--recurrence' }, [
        iconEl(ICONS.repeat),
        document.createTextNode(recurrenceLabel),
      ])
    );
  }

  if (task.isProjectedOccurrence) {
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--details', text: 'Prevista' })
    );
  }

  if (hasDetails) {
    pushMeta(
      el('span', { className: 'task-meta-item task-meta-item--details', title: 'Esta tarefa possui detalhes adicionais' }, [
        iconEl(ICONS.fileText),
        document.createTextNode('Detalhes'),
      ])
    );
  }

  for (const tagId of task.tags || []) {
    const tag = tagsById.get(tagId);
    if (!tag) continue;
    pushMeta(
      el('button', {
        type: 'button',
        className: 'task-meta-item task-meta-item--tag',
        text: `#${tag.name}`,
        onClick: (e) => {
          e.stopPropagation();
          store.setTagFilter(tag.id);
        },
      })
    );
  }

  // Left radio button (for non-trash items)
  const leftControl =
    mode === 'trash'
      ? el('div', { style: 'width: 12px; flex-shrink: 0;' })
      : el(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': task.completed ? 'true' : 'false',
            'aria-label': task.completed ? `Reabrir "${task.title}"` : `Concluir "${task.title}"`,
            className: `task-radio-btn${task.completed ? ' checked' : ''}`,
            onClick: (e) => {
              e.stopPropagation();
              handleCompleteAction(task);
            },
          },
          [el('span', { className: 'task-radio-circle' }, [iconEl(ICONS.check)])]
        );

  const titleBtn = el('button', {
    type: 'button',
    className: 'task-title-btn',
    text: task.title,
    onClick: () => {
      if (mode === 'trash') {
        openConfirmModal({
          title: 'Restaurar tarefa',
          message: `"${task.title}" está na lixeira. Deseja restaurá-la para editar?`,
          confirmLabel: 'Restaurar',
          onConfirm: () => {
            const res = store.restoreTask(task.id);
            if (res?.becameOverdue) {
              showToast('Tarefa restaurada e marcada como atrasada.', { variant: 'warning' });
            }
            store.openDetail(task.id);
          },
        });
        return;
      }
      store.openDetail(task.id);
    },
  });

  const stepsList =
    Array.isArray(task.steps) && task.steps.length > 0
      ? el(
          'div',
          { className: 'task-steps-list' },
          task.steps.map((step) =>
            el('div', { className: `task-step-row${step.completed ? ' is-completed' : ''}` }, [
              el(
                'button',
                {
                  type: 'button',
                  role: 'checkbox',
                  'aria-checked': step.completed ? 'true' : 'false',
                  'aria-label': step.completed
                    ? `Desmarcar passo "${step.title}"`
                    : `Concluir passo "${step.title}"`,
                  className: `task-step-check-btn${step.completed ? ' checked' : ''}`,
                  disabled: mode === 'trash',
                  onClick: (e) => {
                    e.stopPropagation();
                    if (mode === 'trash') return;
                    if (task.isProjectedOccurrence) {
                      showToast('Abra a tarefa recorrente para alterar os passos da série.');
                      return;
                    }
                    store.toggleTaskStep(task.id, step.id);
                  },
                },
                [el('span', { className: 'task-step-circle' }, [iconEl(ICONS.check)])]
              ),
              el('span', { className: 'task-step-title', text: step.title }),
            ])
          )
        )
      : null;

  const body = el('div', { className: 'task-body' }, [
    titleBtn,
    metaNodes.length ? el('div', { className: 'task-meta' }, metaNodes) : null,
    stepsList,
  ]);

  let rightControl;
  if (mode === 'trash') {
    rightControl = el('div', { className: 'trash-actions-inline' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'icon-action-btn icon-action-btn--restore',
          title: 'Restaurar',
          'aria-label': `Restaurar "${task.title}"`,
          onClick: () => {
            const res = store.restoreTask(task.id);
            if (res?.becameOverdue) {
              showToast('Tarefa restaurada e marcada como atrasada.', { variant: 'warning' });
            } else {
              showToast('Tarefa restaurada.', { variant: 'success' });
            }
          },
        },
        [iconEl(ICONS.rotateCcw)]
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'icon-action-btn icon-action-btn--delete',
          title: 'Excluir permanentemente',
          'aria-label': `Excluir permanentemente "${task.title}"`,
          onClick: () => {
            openConfirmModal({
              title: 'Excluir permanentemente',
              message: `Deseja excluir "${task.title}" de forma definitiva?`,
              confirmLabel: 'Excluir',
              danger: true,
              onConfirm: () => {
                store.permanentlyDeleteTask(task.id);
                showToast('Tarefa excluída permanentemente.');
              },
            });
          },
        },
        [iconEl(ICONS.trash)]
      ),
    ]);
  } else {
    const menuBtn = el(
      'button',
      {
        type: 'button',
        className: 'task-menu-btn',
        'aria-label': `Opções para "${task.title}"`,
        'aria-haspopup': 'menu',
        onClick: (e) => {
          e.stopPropagation();
          openTaskMenu(menuBtn, task, mode);
        },
      },
      [iconEl(ICONS.moreVertical)]
    );
    rightControl = el('div', { className: 'task-menu-wrap' }, [menuBtn]);
  }

  const card = el(
    'article',
    {
      className: `task-card${overdue ? ' is-overdue' : ''}${task.completed ? ' is-completed' : ''}`,
      dataset: { priority: task.priority, taskId: task.id },
    },
    [leftControl, body, rightControl]
  );

  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openTaskMenu({ x: e.clientX, y: e.clientY }, task, mode);
  });

  if (mode === 'trash') {
    return card;
  }

  const bg = el('div', { className: 'task-swipe-bg', 'aria-hidden': 'true' }, [
    el('span', { className: 'swipe-action-label swipe-action-label--archive' }, [
      iconEl(ICONS.archive),
      document.createTextNode('Arquivar'),
    ]),
    el('span', { className: 'swipe-action-label swipe-action-label--delete' }, [
      document.createTextNode('Excluir'),
      iconEl(ICONS.trash),
    ]),
  ]);

  const shell = el('div', { className: 'task-swipe-shell' }, [bg, card]);
  attachSwipeGestures(shell, card, bg, task);
  return shell;
}
