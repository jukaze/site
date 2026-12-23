import { formatDateLabel, formatShortDate, getRecurrenceLabel, isTaskOverdue } from './dates.js';
import { normalizeText } from './utils.js';

const PRIORITY_SEARCH = {
  low: 'baixa low verde',
  medium: 'media média medium laranja',
  high: 'alta high urgente vermelho',
};

export function searchTasks(tasks, tagsById, rawQuery) {
  const query = normalizeText(rawQuery);
  if (!query) return [];

  const tokens = query.split(/\s+/).filter(Boolean);

  return tasks
    .filter((task) => !task.deletedAt)
    .filter((task) => {
      const tagNames = (task.tags || [])
        .map((id) => tagsById.get(id)?.name || id)
        .join(' ');
      const dateText = [
        task.dueDate || '',
        task.dueDate ? formatShortDate(task.dueDate) : '',
        task.dueDate ? formatDateLabel(task.dueDate, task.dueTime) : '',
        task.dueTime || '',
      ].join(' ');
      const statusText = [
        task.isDraft ? 'rascunho rascunhos draft' : '',
        task.completed ? 'concluida arquivada feita' : 'pendente ativa',
        isTaskOverdue(task) ? 'atrasada vencida' : '',
        task.recurrence ? `recorrente ${getRecurrenceLabel(task.recurrence)}` : '',
        PRIORITY_SEARCH[task.priority] || '',
      ].join(' ');

      const stepTitles = Array.isArray(task.steps)
        ? task.steps.map((s) => s?.title || '').join(' ')
        : '';

      const haystack = normalizeText(
        `${task.title} ${task.details || ''} ${stepTitles} ${tagNames} ${dateText} ${statusText}`
      );

      return tokens.every((tok) => haystack.includes(tok));
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const ao = isTaskOverdue(a) ? 0 : 1;
      const bo = isTaskOverdue(b) ? 0 : 1;
      if (ao !== bo) return ao - bo;
      const pOrder = { high: 0, medium: 1, low: 2 };
      const pd = (pOrder[a.priority] ?? 2) - (pOrder[b.priority] ?? 2);
      if (pd !== 0) return pd;
      return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
    });
}
