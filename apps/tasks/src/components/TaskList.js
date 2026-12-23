import { formatDateFull, getTaskOverdueCount, isTaskOverdue, todayStr } from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { notifications } from '../core/notifications.js';
import { searchTasks } from '../core/search.js';
import { store } from '../core/store.js';
import { el, iconEl } from '../core/utils.js';
import { openConfirmModal } from './Modals.js';
import { createTaskCard } from './TaskCard.js';
import { showToast } from './Toast.js';

const VIEW_META = {
  today: {
    title: 'Hoje',
    emptyIcon: ICONS.sun,
    emptyTitle: 'Tudo livre por hoje',
    emptyDesc: 'Adicione uma nova tarefa no campo abaixo ou agende em linguagem natural, como "Reunião amanhã às 15h".',
  },
  scheduled: {
    title: 'Agendadas',
    emptyIcon: ICONS.calendar,
    emptyTitle: 'Nenhuma tarefa agendada',
    emptyDesc: 'Use o botão de agendamento ou escreva "semana que vem" / "daqui a um mês" para planejar os próximos dias.',
  },
  drafts: {
    title: 'Rascunhos',
    emptyIcon: ICONS.fileText,
    emptyTitle: 'Nenhum rascunho salvo',
    emptyDesc: 'Comece uma tarefa com "!" (ex: "!Aguar as plantas às 16h") ou escolha "Enviar aos rascunhos" no menu da tarefa.',
  },
  archived: {
    title: 'Arquivadas',
    emptyIcon: ICONS.archive,
    emptyTitle: 'Nenhuma tarefa arquivada',
    emptyDesc: 'Conclua uma tarefa ou deslize-a para a direita para guardá-la aqui.',
  },
  recurring: {
    title: 'Recorrentes',
    emptyIcon: ICONS.repeat,
    emptyTitle: 'Nenhuma tarefa recorrente',
    emptyDesc: 'Configure uma recorrência no agendamento ou escreva "todo dia", "toda semana" ou "todo mês".',
  },
  trash: {
    title: 'Lixeira',
    emptyIcon: ICONS.trash,
    emptyTitle: 'A lixeira está vazia',
    emptyDesc: 'Tarefas excluídas ficam aqui por 30 dias antes da exclusão definitiva.',
  },
};

export function createTaskListView() {
  const container = el('div', { className: 'workspace-inner' });
  const tagsById = store.getTagsMap();
  const query = store.ui.searchQuery.trim();
  const activeTagFilter = store.ui.activeTagFilter;

  // Desktop real-time search mode
  if (query && window.innerWidth >= 768) {
    const matches = searchTasks(store.tasks, tagsById, query);
    container.appendChild(
      el('div', { className: 'view-header' }, [
        el('div', { className: 'view-header-main' }, [
          el('h1', { className: 'view-title', text: 'Busca' }),
          el('div', { className: 'view-subtitle' }, [
            document.createTextNode(
              `${matches.length} ${matches.length === 1 ? 'resultado' : 'resultados'} para "${query}"`
            ),
          ]),
        ]),
        el('div', { className: 'view-header-actions' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-ghost',
            text: 'Limpar busca',
            onClick: () => store.setSearchQuery(''),
          }),
        ]),
      ])
    );

    if (!matches.length) {
      container.appendChild(
        el('div', { className: 'empty-state' }, [
          el('div', { className: 'empty-state-icon' }, [iconEl(ICONS.search)]),
          el('h2', { className: 'empty-state-title', text: 'Nenhuma tarefa encontrada' }),
          el('p', {
            className: 'empty-state-desc',
            text: 'Tente buscar por título, tag, data, prioridade (baixa, média, alta) ou status.',
          }),
        ])
      );
      return container;
    }

    const listEl = el('div', { className: 'task-list' });
    for (const task of matches) {
      listEl.appendChild(createTaskCard(task, { mode: 'search', tagsById }));
    }
    container.appendChild(listEl);
    return container;
  }

  const category = store.ui.activeCategory;
  const meta = VIEW_META[category] || VIEW_META.today;
  let tasks = store.getTasksByCategory(category);

  if (activeTagFilter && tagsById.has(activeTagFilter)) {
    tasks = tasks.filter((t) => (t.tags || []).includes(activeTagFilter));
  }

  const overdueCount =
    category === 'today' ? tasks.filter((t) => isTaskOverdue(t)).length : 0;

  const subtitleParts = [];
  if (category === 'today') {
    subtitleParts.push(el('span', { text: formatDateFull(todayStr()) }));
    if (tasks.length > 0) {
      subtitleParts.push(el('span', { 'aria-hidden': 'true', text: '·' }));
      subtitleParts.push(
        el('span', {
          className: 'tabular',
          text: `${tasks.length} ${tasks.length === 1 ? 'pendente' : 'pendentes'}`,
        })
      );
    }
    if (overdueCount > 0) {
      subtitleParts.push(el('span', { 'aria-hidden': 'true', text: '·' }));
      subtitleParts.push(
        el('span', {
          className: 'view-subtitle-overdue tabular',
          text: `${overdueCount} ${overdueCount === 1 ? 'atrasada' : 'atrasadas'}`,
        })
      );
    }
  } else {
    subtitleParts.push(
      el('span', {
        className: 'tabular',
        text: `${tasks.length} ${tasks.length === 1 ? 'tarefa' : 'tarefas'}`,
      })
    );
  }

  const headerActions = [];
  if (category === 'trash' && tasks.length > 0) {
    headerActions.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-danger',
          onClick: () => {
            openConfirmModal({
              title: 'Esvaziar lixeira',
              message: `Deseja excluir permanentemente todas as ${tasks.length} tarefas da lixeira? Esta ação não pode ser desfeita.`,
              confirmLabel: 'Esvaziar',
              danger: true,
              onConfirm: () => {
                store.emptyTrash();
                showToast('Lixeira esvaziada.');
              },
            });
          },
        },
        [iconEl(ICONS.trash), document.createTextNode('Esvaziar lixeira')]
      )
    );
  }

  container.appendChild(
    el('div', { className: 'view-header' }, [
      el('div', { className: 'view-header-main' }, [
        el('h1', { className: 'view-title', text: meta.title }),
        el('div', { className: 'view-subtitle' }, subtitleParts),
      ]),
      headerActions.length ? el('div', { className: 'view-header-actions' }, headerActions) : null,
    ])
  );

  if (activeTagFilter && tagsById.has(activeTagFilter)) {
    const tag = tagsById.get(activeTagFilter);
    container.appendChild(
      el('div', { className: 'active-tag-filter' }, [
        el('span', {}, [
          document.createTextNode('Filtrando pela tag '),
          el('strong', { text: `#${tag.name}` }),
        ]),
        el('button', {
          type: 'button',
          className: 'btn btn-ghost',
          style: 'min-height: 32px; padding: 4px 10px;',
          text: 'Limpar',
          onClick: () => store.setTagFilter(tag.id),
        }),
      ])
    );
  }

  if (category === 'drafts') {
    container.appendChild(
      el('div', { className: 'trash-banner drafts-banner' }, [
        el('div', { className: 'trash-banner-text' }, [
          iconEl(ICONS.fileText),
          el('span', {
            text: 'Rascunhos ficam guardados aqui até você ativá-los. Use "!" no início ao digitar ou o menu de 3 pontos para mover tarefas para cá.',
          }),
        ]),
      ])
    );
  }

  if (category === 'trash') {
    container.appendChild(
      el('div', { className: 'trash-banner' }, [
        el('div', { className: 'trash-banner-text' }, [
          iconEl(ICONS.clock),
          el('span', {
            text: 'Itens na lixeira são mantidos por 30 dias e depois excluídos automaticamente. Ao restaurar uma tarefa com data vencida, ela será marcada como atrasada.',
          }),
        ]),
      ])
    );
  }

  if (!tasks.length) {
    container.appendChild(
      el('div', { className: 'empty-state' }, [
        el('div', { className: 'empty-state-icon' }, [iconEl(meta.emptyIcon)]),
        el('h2', { className: 'empty-state-title', text: meta.emptyTitle }),
        el('p', { className: 'empty-state-desc', text: meta.emptyDesc }),
      ])
    );
    return container;
  }

  const listEl = el('div', { className: 'task-list' });
  const mode = category === 'trash' ? 'trash' : category === 'drafts' ? 'drafts' : 'default';

  if (category === 'today') {
    const overdueTasks = tasks.filter((t) => isTaskOverdue(t));
    const regularTasks = tasks.filter((t) => !isTaskOverdue(t));

    if (overdueTasks.length > 0) {
      const overdueRecurring = overdueTasks.filter((t) => Boolean(t.recurrence?.type));
      const recurringTotal = overdueRecurring.reduce((sum, t) => sum + getTaskOverdueCount(t), 0);

      listEl.appendChild(
        el('div', { className: 'task-section-header task-section-header--overdue' }, [
          el('span', { text: `Atrasadas · ${overdueTasks.length}` }),
          overdueRecurring.length > 0
            ? el('span', {
                className: 'task-section-header-meta tabular',
                text: `${overdueRecurring.length} ${
                  overdueRecurring.length === 1 ? 'recorrente' : 'recorrentes'
                } · ${recurringTotal} ${recurringTotal === 1 ? 'atraso' : 'atrasos'}`,
              })
            : null,
        ])
      );

      if (overdueRecurring.length > 0) {
        listEl.appendChild(
          el('div', { className: 'overdue-recurring-summary', role: 'region', 'aria-label': 'Contagem de recorrentes atrasadas' }, [
            el('div', { className: 'overdue-recurring-summary-head' }, [
              iconEl(ICONS.repeat),
              el('span', { text: 'Contagem de recorrentes atrasadas:' }),
            ]),
            el(
              'div',
              { className: 'overdue-recurring-items' },
              overdueRecurring.map((t) => {
                const count = getTaskOverdueCount(t);
                return el(
                  'button',
                  {
                    type: 'button',
                    className: 'overdue-recurring-item',
                    title: `Abrir "${t.title}" (${count} ${count === 1 ? 'ocorrência atrasada' : 'ocorrências atrasadas'})`,
                    onClick: () => store.openDetail(t.id),
                  },
                  [
                    el('span', { className: 'overdue-recurring-item-title', text: t.title }),
                    el('span', {
                      className: 'overdue-recurring-item-count tabular',
                      text: `${count}x`,
                    }),
                  ]
                );
              })
            ),
          ])
        );
      }

      if (notifications.isSupported && notifications.permission === 'default') {
        listEl.appendChild(
          el('div', { className: 'overdue-notify-prompt' }, [
            el('div', { className: 'overdue-notify-prompt-text' }, [
              iconEl(ICONS.bell),
              el('span', {
                text: 'Ative as notificações do navegador para ser avisado no horário das tarefas e a cada 1 hora sobre as atrasadas.',
              }),
            ]),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary overdue-notify-prompt-btn',
                onClick: async () => {
                  const res = await notifications.requestPermissionAndEnable();
                  if (res.status === 'granted') {
                    showToast('Notificações ativadas!', { variant: 'success' });
                  } else if (res.status === 'denied') {
                    showToast('Permissão negada pelo navegador.', { variant: 'warning' });
                  }
                },
              },
              [document.createTextNode('Ativar')]
            ),
          ])
        );
      }

      for (const t of overdueTasks) {
        listEl.appendChild(createTaskCard(t, { mode, tagsById }));
      }
      if (regularTasks.length > 0) {
        listEl.appendChild(
          el('div', { className: 'task-section-header' }, [
            el('span', { text: `Hoje · ${regularTasks.length}` }),
          ])
        );
      }
    }

    for (const t of regularTasks) {
      listEl.appendChild(createTaskCard(t, { mode, tagsById }));
    }
  } else {
    for (const t of tasks) {
      listEl.appendChild(createTaskCard(t, { mode, tagsById }));
    }
  }

  container.appendChild(listEl);
  return container;
}
