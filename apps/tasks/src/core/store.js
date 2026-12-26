import {
  addDays,
  countOverdueOccurrences,
  doesRecurrenceOccurOnDate,
  formatLocalDateTimeSeconds,
  getRecurrenceOccurrencesInRange,
  getTaskOverdueCount,
  isTaskDueToday,
  isTaskOverdue,
  isTaskScheduledFuture,
  isTrashExpired,
  nextRecurrenceDate,
  sanitizeRecurrence,
  todayStr,
} from './dates.js';
import { loadAppState, migrateLegacyLocalStorage, saveAppState } from './db.js';
import { uid } from './utils.js';

const LEGACY_STATE_KEY = 'monotask_pwa_state_v1';
const LEGACY_NOTIFICATIONS_KEY = 'monotask_notifications_v1';
const LEGACY_THEME_KEY = 'tarefas_theme_v1';
const LEGACY_WELCOMED_KEY = 'monotask_welcomed_v1';

export const PRIORITIES = {
  low: {
    id: 'low',
    label: 'Baixa',
    color: '#a9dc76',
    description: 'Tarefas flexíveis, ideias ou melhorias que podem ser feitas sem urgência.',
  },
  medium: {
    id: 'medium',
    label: 'Média',
    color: '#fc9867',
    description: 'Importantes para avançar seus projetos e manter o ritmo da semana.',
  },
  high: {
    id: 'high',
    label: 'Alta',
    color: '#ff6188',
    description: 'Críticas ou com prazo apertado. Merecem sua atenção primeiro hoje.',
  },
};

export const CATEGORIES = [
  { id: 'today', label: 'Hoje' },
  { id: 'scheduled', label: 'Agendadas' },
  { id: 'calendar', label: 'Calendário' },
  { id: 'drafts', label: 'Rascunhos' },
  { id: 'recurring', label: 'Recorrentes' },
  { id: 'archived', label: 'Arquivadas' },
];

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

function createSeedState() {
  const today = todayStr();
  const yesterday = addDays(today, -1);
  const inTwoDays = addDays(today, 2);
  const nextWeek = addDays(today, 7);
  const nowIso = new Date().toISOString();

  const tags = [
    { id: 'tag_work', name: 'trabalho' },
    { id: 'tag_personal', name: 'pessoal' },
    { id: 'tag_health', name: 'saúde' },
    { id: 'tag_study', name: 'estudo' },
  ];

  const tasks = [
    {
      id: 'task_seed_1',
      title: 'Enviar proposta atualizada do projeto',
      details: 'Revisar escopo de entregas, ajustar cronograma final e confirmar valores antes de encaminhar por e-mail.',
      dueDate: yesterday,
      dueTime: '18:00',
      priority: 'high',
      tags: ['tag_work'],
      recurrence: null,
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: true,
      overdueCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_2',
      title: 'Revisar metas prioritárias da semana',
      details: 'Listar os 3 principais entregáveis e bloquear tempo focado na agenda.',
      dueDate: today,
      dueTime: '14:00',
      priority: 'high',
      tags: ['tag_work'],
      recurrence: null,
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_3',
      title: 'Treino de corrida leve no parque',
      details: '',
      dueDate: today,
      dueTime: '18:30',
      priority: 'medium',
      tags: ['tag_health', 'tag_personal'],
      recurrence: { type: 'weekdays' },
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_4',
      title: 'Organizar anotações de leitura',
      details: 'Separar destaques do capítulo 4 e criar resumo curto.',
      dueDate: today,
      dueTime: null,
      priority: 'low',
      tags: ['tag_study'],
      recurrence: null,
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_5',
      title: 'Agendar consulta de rotina',
      details: 'Ligar para a clínica no período da manhã para confirmar disponibilidade.',
      dueDate: inTwoDays,
      dueTime: '10:00',
      priority: 'medium',
      tags: ['tag_health'],
      recurrence: null,
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_6',
      title: 'Backup semanal dos arquivos importantes',
      details: '',
      dueDate: nextWeek,
      dueTime: null,
      priority: 'low',
      tags: ['tag_personal'],
      recurrence: { type: 'weekly' },
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task_seed_7',
      title: 'Planejar lista de compras da manhã',
      details: '',
      dueDate: today,
      dueTime: '08:30',
      priority: 'low',
      tags: ['tag_personal'],
      recurrence: null,
      completed: true,
      completedAt: nowIso,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return { tasks, tags };
}

class TaskStore {
  constructor() {
    this.listeners = new Set();
    this.ready = false;
    this.data = { tasks: [], tags: [] };
    this.ui = {
      activeCategory: 'today',
      searchQuery: '',
      activeTagFilter: null,
      editingTaskId: null,
      mobileOverlay: null, // null | 'search' | 'menu'
    };
  }

  async init() {
    if (this.ready) return this;
    await migrateLegacyLocalStorage({
      stateKey: LEGACY_STATE_KEY,
      notificationsKey: LEGACY_NOTIFICATIONS_KEY,
      themeKey: LEGACY_THEME_KEY,
      welcomedKey: LEGACY_WELCOMED_KEY,
    });

    const persisted = await loadAppState();
    if (persisted && persisted.initialized) {
      this.data = {
        tasks: Array.isArray(persisted.tasks) ? persisted.tasks : [],
        tags: Array.isArray(persisted.tags) ? persisted.tags : [],
      };
    } else {
      const seed = createSeedState();
      this.data = seed;
      await this._save(seed);
    }

    this.ready = true;
    this.purgeExpiredTrash(false);
    this.syncOverdueCounts(false);
    return this;
  }

  _save(data = this.data) {
    return saveAppState(data);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    if (this.ready) {
      this._save();
    }
    for (const fn of this.listeners) fn(this);
  }

  get tasks() {
    return this.data.tasks;
  }

  get tags() {
    return this.data.tags;
  }

  getTagsMap() {
    return new Map(this.data.tags.map((t) => [t.id, t]));
  }

  getTaskById(id) {
    return this.data.tasks.find((t) => t.id === id) || null;
  }

  // UI state mutations
  setCategory(category) {
    const prevCategory = this.ui.activeCategory;
    this.ui.activeCategory = category;
    this.ui.searchQuery = '';
    this.ui.activeTagFilter = null;
    this.ui.mobileOverlay = null;
    this.ui.editingTaskId = null;
    if (this._categoryListeners) {
      for (const fn of this._categoryListeners) fn(category, prevCategory);
    }
    this.emit();
  }

  onCategoryChange(fn) {
    if (!this._categoryListeners) this._categoryListeners = new Set();
    this._categoryListeners.add(fn);
    return () => this._categoryListeners.delete(fn);
  }

  setSearchQuery(query) {
    this.ui.searchQuery = query;
    this.emit();
  }

  setTagFilter(tagId) {
    this.ui.activeTagFilter = this.ui.activeTagFilter === tagId ? null : tagId;
    this.ui.mobileOverlay = null;
    this.emit();
  }

  openDetail(taskId) {
    this.ui.editingTaskId = taskId;
    this.emit();
  }

  closeDetail() {
    this.ui.editingTaskId = null;
    this.emit();
  }

  setMobileOverlay(overlay) {
    this.ui.mobileOverlay = overlay;
    this.emit();
  }

  // Automatic 30-day trash purge
  purgeExpiredTrash(notify = true) {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter(
      (t) => !(t.deletedAt && isTrashExpired(t.deletedAt))
    );
    const removed = before - this.data.tasks.length;
    if (removed > 0 && notify) this.emit();
    return removed;
  }

  syncOverdueCounts(notify = false, now = new Date()) {
    let changed = false;
    for (const task of this.data.tasks) {
      let nextCount = 0;
      let nextFlag = false;
      if (!task.completed && !task.deletedAt && !task.isDraft && task.dueDate) {
        const computed = countOverdueOccurrences(task, now);
        nextFlag = computed > 0;
        if (nextFlag) {
          const stored =
            Number.isInteger(task.overdueCount) && task.overdueCount > 0 ? task.overdueCount : 0;
          nextCount = task.recurrence?.type ? Math.max(computed, stored) : 1;
        }
      }
      if (task.overdueFlag !== nextFlag || task.overdueCount !== nextCount) {
        task.overdueFlag = nextFlag;
        task.overdueCount = nextCount;
        changed = true;
      }
    }
    if (changed) {
      if (notify) {
        this.emit();
      } else {
        this._save();
      }
    }
    return changed;
  }

  // Task CRUD
  addTask({
    title,
    dueDate = null,
    dueTime = null,
    priority = 'low',
    tags = [],
    recurrence = null,
    details = '',
    steps = [],
    isDraft = false,
  }) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return null;

    const nowIso = new Date().toISOString();
    const resolvedDate = dueDate || todayStr();
    const draftFlag = Boolean(isDraft);

    const task = {
      id: uid('task'),
      title: cleanTitle,
      details: String(details || '').trim(),
      dueDate: resolvedDate,
      dueTime: dueTime || null,
      priority: PRIORITIES[priority] ? priority : 'low',
      tags: Array.isArray(tags) ? [...new Set(tags)] : [],
      recurrence: sanitizeRecurrence(recurrence),
      steps: Array.isArray(steps)
        ? steps
            .map((s) => ({
              id: s.id || uid('step'),
              title: String(s.title || '').trim(),
              completed: Boolean(s.completed),
            }))
            .filter((s) => s.title)
        : [],
      isDraft: draftFlag,
      completed: false,
      completedAt: null,
      deletedAt: null,
      overdueFlag: false,
      overdueCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    task.overdueCount = countOverdueOccurrences(task);
    task.overdueFlag = task.overdueCount > 0;

    this.data.tasks.unshift(task);
    this.emit();
    return task;
  }

  updateTask(id, patch) {
    const task = this.getTaskById(id);
    if (!task) return null;
    const nextPatch = { ...patch };
    if ('recurrence' in nextPatch) {
      nextPatch.recurrence = sanitizeRecurrence(nextPatch.recurrence);
    }
    if ('isDraft' in nextPatch) {
      nextPatch.isDraft = Boolean(nextPatch.isDraft);
    }
    if ('steps' in nextPatch) {
      nextPatch.steps = Array.isArray(nextPatch.steps)
        ? nextPatch.steps
            .map((s) => ({
              id: typeof s?.id === 'string' && s.id ? s.id : uid('step'),
              title: String(s?.title || '').trim(),
              completed: Boolean(s?.completed),
            }))
            .filter((s) => s.title)
        : [];
    }
    const prevOverdueCount =
      Number.isInteger(task.overdueCount) && task.overdueCount > 0 ? task.overdueCount : 0;
    const scheduleChanged =
      ('dueDate' in nextPatch && nextPatch.dueDate !== task.dueDate) ||
      ('dueTime' in nextPatch && nextPatch.dueTime !== task.dueTime) ||
      ('recurrence' in nextPatch &&
        JSON.stringify(nextPatch.recurrence || null) !== JSON.stringify(task.recurrence || null)) ||
      ('isDraft' in nextPatch && nextPatch.isDraft !== Boolean(task.isDraft)) ||
      ('completed' in nextPatch && Boolean(nextPatch.completed) !== Boolean(task.completed));
    Object.assign(task, nextPatch, { updatedAt: new Date().toISOString() });
    const computed = countOverdueOccurrences(task);
    task.overdueCount =
      computed > 0 && task.recurrence?.type && !scheduleChanged
        ? Math.max(computed, prevOverdueCount)
        : computed;
    task.overdueFlag = task.overdueCount > 0;
    this.emit();
    return task;
  }

  sendToDrafts(id) {
    const task = this.getTaskById(id);
    if (!task || task.deletedAt) return null;
    task.isDraft = true;
    task.completed = false;
    task.completedAt = null;
    task.overdueFlag = false;
    task.overdueCount = 0;
    task.updatedAt = new Date().toISOString();
    this.emit();
    return task;
  }

  publishDraft(id) {
    const task = this.getTaskById(id);
    if (!task || task.deletedAt) return null;
    task.isDraft = false;
    const nextCount = countOverdueOccurrences(task);
    task.overdueCount = nextCount;
    task.overdueFlag = nextCount > 0;
    task.updatedAt = new Date().toISOString();
    this.emit();
    return task;
  }

  completeTask(id) {
    const task = this.getTaskById(id);
    if (!task || task.deletedAt) return null;

    const nowIso = new Date().toISOString();

    // Recurring active task: archive a completed snapshot and advance original to next date
    if (!task.completed && !task.isDraft && task.recurrence && task.recurrence.type) {
      const archivedCopy = {
        ...task,
        id: uid('task'),
        recurrence: null,
        steps: Array.isArray(task.steps) ? task.steps.map((s) => ({ ...s })) : [],
        isDraft: false,
        completed: true,
        completedAt: nowIso,
        overdueFlag: false,
        overdueCount: 0,
        updatedAt: nowIso,
      };
      this.data.tasks.unshift(archivedCopy);

      const nextDate = nextRecurrenceDate(task.dueDate, task.recurrence);
      task.dueDate = nextDate;
      if (Array.isArray(task.steps)) {
        task.steps = task.steps.map((s) => ({ ...s, completed: false }));
      }
      task.overdueFlag = false;
      task.overdueCount = 0;
      task.updatedAt = nowIso;
      this.emit();
      return { task, archivedCopy, recurringAdvanced: true };
    }

    task.completed = !task.completed;
    if (task.completed) task.isDraft = false;
    task.completedAt = task.completed ? nowIso : null;
    task.overdueCount = task.completed || task.isDraft ? 0 : countOverdueOccurrences(task);
    task.overdueFlag = task.overdueCount > 0;
    task.updatedAt = nowIso;
    this.emit();
    return { task, recurringAdvanced: false };
  }

  archiveTask(id) {
    const task = this.getTaskById(id);
    if (!task || task.deletedAt) return null;
    if (task.completed) return { task, alreadyArchived: true };
    return this.completeTask(id);
  }

  toggleTaskStep(taskId, stepId) {
    const task = this.getTaskById(taskId);
    if (!task || task.deletedAt || !Array.isArray(task.steps)) return null;
    const step = task.steps.find((s) => s.id === stepId);
    if (!step) return null;
    step.completed = !step.completed;
    task.updatedAt = new Date().toISOString();
    this.emit();
    return step;
  }

  deleteTask(id) {
    const task = this.getTaskById(id);
    if (!task) return null;
    task.deletedAt = new Date().toISOString();
    task.updatedAt = task.deletedAt;
    if (this.ui.editingTaskId === id) this.ui.editingTaskId = null;
    this.emit();
    return task;
  }

  restoreTask(id) {
    const task = this.getTaskById(id);
    if (!task || !task.deletedAt) return null;
    task.deletedAt = null;
    task.completed = false;
    task.completedAt = null;
    task.updatedAt = new Date().toISOString();

    const nextCount = task.isDraft ? 0 : countOverdueOccurrences(task);
    const becameOverdue = nextCount > 0;
    task.overdueCount = nextCount;
    task.overdueFlag = becameOverdue;
    this.emit();
    return { task, becameOverdue };
  }

  permanentlyDeleteTask(id) {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.data.tasks.splice(idx, 1);
    if (this.ui.editingTaskId === id) this.ui.editingTaskId = null;
    this.emit();
    return true;
  }

  emptyTrash() {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => !t.deletedAt);
    const count = before - this.data.tasks.length;
    if (count > 0) this.emit();
    return count;
  }

  // Tags CRUD
  createTag(rawName) {
    const name = String(rawName || '')
      .trim()
      .replace(/^#+/, '')
      .toLowerCase();
    if (!name) return null;
    const existing = this.data.tags.find((t) => t.name.toLowerCase() === name);
    if (existing) return existing;
    const tag = { id: uid('tag'), name };
    this.data.tags.push(tag);
    this.emit();
    return tag;
  }

  deleteTag(tagId) {
    this.data.tags = this.data.tags.filter((t) => t.id !== tagId);
    for (const task of this.data.tasks) {
      if (Array.isArray(task.tags)) {
        task.tags = task.tags.filter((id) => id !== tagId);
      }
    }
    if (this.ui.activeTagFilter === tagId) this.ui.activeTagFilter = null;
    this.emit();
  }

  // Selectors & Sorting
  sortTasks(list) {
    return [...list].sort((a, b) => {
      // Priority first (High -> Medium -> Low)
      const pd = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
      if (pd !== 0) return pd;
      // Overdue before non-overdue within same priority
      const ao = isTaskOverdue(a) ? 0 : 1;
      const bo = isTaskOverdue(b) ? 0 : 1;
      if (ao !== bo) return ao - bo;
      // Earlier date/time first
      const ad = `${a.dueDate || '9999-99-99'} ${a.dueTime || '99:99'}`;
      const bd = `${b.dueDate || '9999-99-99'} ${b.dueTime || '99:99'}`;
      if (ad !== bd) return ad.localeCompare(bd);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }

  getTasksByCategory(category) {
    const active = this.data.tasks.filter((t) => !t.deletedAt);
    const nonDrafts = active.filter((t) => !t.isDraft);
    const now = new Date();
    const today = todayStr();

    switch (category) {
      case 'today':
        return this.sortTasks(
          nonDrafts.filter((t) => !t.completed && (isTaskDueToday(t, now) || isTaskOverdue(t, now)))
        );
      case 'scheduled':
        return this.sortTasks(nonDrafts.filter((t) => !t.completed && isTaskScheduledFuture(t, now)));
      case 'drafts':
        return active
          .filter((t) => !t.completed && Boolean(t.isDraft))
          .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      case 'archived':
        return nonDrafts
          .filter((t) => t.completed)
          .sort((a, b) => (b.completedAt || b.updatedAt || '').localeCompare(a.completedAt || a.updatedAt || ''));
      case 'recurring':
        return this.sortTasks(nonDrafts.filter((t) => !t.completed && Boolean(t.recurrence?.type)));
      case 'trash':
        return this.data.tasks
          .filter((t) => Boolean(t.deletedAt))
          .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
      default:
        return this.sortTasks(
          nonDrafts.filter((t) => !t.completed && (t.dueDate === today || isTaskOverdue(t, now)))
        );
    }
  }

  getTasksForDate(dateStr) {
    if (!dateStr) return [];
    const results = [];
    for (const t of this.data.tasks) {
      if (t.deletedAt || t.isDraft) continue;
      if (t.dueDate === dateStr) {
        results.push(t);
        continue;
      }
      if (!t.completed && t.recurrence?.type && t.dueDate && dateStr > t.dueDate) {
        if (doesRecurrenceOccurOnDate(t.dueDate, t.recurrence, dateStr)) {
          results.push({
            ...t,
            dueDate: dateStr,
            isProjectedOccurrence: true,
            originalDueDate: t.dueDate,
            overdueFlag: false,
            overdueCount: 0,
            steps: Array.isArray(t.steps)
              ? t.steps.map((s) => ({ ...s, completed: false }))
              : [],
          });
        }
      }
    }
    return this.sortTasks(results);
  }

  getTasksDateMap(rangeStartStr = null, rangeEndStr = null) {
    const map = new Map();
    const push = (dateStr, task) => {
      if (!map.has(dateStr)) map.set(dateStr, []);
      map.get(dateStr).push(task);
    };

    for (const t of this.data.tasks) {
      if (t.deletedAt || t.isDraft || !t.dueDate) continue;
      if (!rangeStartStr || !rangeEndStr || (t.dueDate >= rangeStartStr && t.dueDate <= rangeEndStr)) {
        push(t.dueDate, t);
      }
      if (rangeStartStr && rangeEndStr && !t.completed && t.recurrence?.type) {
        const occDates = getRecurrenceOccurrencesInRange(
          t.dueDate,
          t.recurrence,
          rangeStartStr,
          rangeEndStr
        );
        for (const occDate of occDates) {
          if (occDate === t.dueDate) continue;
          push(occDate, {
            ...t,
            dueDate: occDate,
            isProjectedOccurrence: true,
            originalDueDate: t.dueDate,
            overdueFlag: false,
            overdueCount: 0,
          });
        }
      }
    }
    return map;
  }

  getOverdueRecurringStats(now = new Date()) {
    const overdueRecurring = this.sortTasks(
      this.data.tasks.filter(
        (t) =>
          !t.deletedAt &&
          !t.completed &&
          !t.isDraft &&
          Boolean(t.recurrence?.type) &&
          isTaskOverdue(t, now)
      )
    );
    return overdueRecurring.map((t) => ({
      taskId: t.id,
      title: t.title,
      dueDate: t.dueDate,
      dueTime: t.dueTime || null,
      recurrence: t.recurrence,
      overdueCount: getTaskOverdueCount(t, now),
    }));
  }

  getCounts(now = new Date()) {
    const overdueTasks = this.data.tasks.filter(
      (t) => !t.deletedAt && !t.completed && !t.isDraft && isTaskOverdue(t, now)
    );
    const overdueRecurringList = overdueTasks.filter((t) => Boolean(t.recurrence?.type));
    const overdueRecurringTotal = overdueRecurringList.reduce(
      (sum, t) => sum + getTaskOverdueCount(t, now),
      0
    );
    return {
      today: this.getTasksByCategory('today').length,
      overdue: overdueTasks.length,
      overdueRecurring: overdueRecurringList.length,
      overdueRecurringTotal,
      scheduled: this.getTasksByCategory('scheduled').length,
      calendar: this.data.tasks.filter((t) => !t.deletedAt && !t.completed && !t.isDraft && Boolean(t.dueDate)).length,
      drafts: this.getTasksByCategory('drafts').length,
      archived: this.getTasksByCategory('archived').length,
      recurring: this.getTasksByCategory('recurring').length,
      trash: this.getTasksByCategory('trash').length,
      settings: 0,
    };
  }

  getDailyProgress() {
    const now = new Date();
    const today = todayStr();
    const active = this.data.tasks.filter((t) => !t.deletedAt && !t.isDraft);

    // Completed today: archived tasks completed today OR due today and completed
    const completedToday = active.filter((t) => {
      if (!t.completed) return false;
      if (t.completedAt && t.completedAt.slice(0, 10) === today) return true;
      return t.dueDate === today;
    }).length;

    const pendingToday = active.filter(
      (t) => !t.completed && (isTaskDueToday(t, now) || isTaskOverdue(t, now))
    ).length;

    const total = completedToday + pendingToday;
    const percent = total === 0 ? 0 : Math.round((completedToday / total) * 100);
    return { completed: completedToday, pending: pendingToday, total, percent };
  }

  exportData() {
    this.syncOverdueCounts(false);
    const now = new Date();
    return {
      app: 'Tarefas',
      version: 1,
      exportedAt: now.toISOString(),
      exportedAtLocal: formatLocalDateTimeSeconds(now),
      tasks: this.data.tasks,
      tags: this.data.tags,
      overdueRecurring: this.getOverdueRecurringStats(),
    };
  }

  importData(payload, mode = 'merge') {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Arquivo JSON inválido.');
    }
    const rawTasks = Array.isArray(payload) ? payload : payload.tasks;
    const rawTags = Array.isArray(payload.tags) ? payload.tags : [];
    const summaryCountsById = new Map();
    if (Array.isArray(payload.overdueRecurring)) {
      for (const entry of payload.overdueRecurring) {
        if (
          entry &&
          typeof entry.taskId === 'string' &&
          Number.isInteger(entry.overdueCount) &&
          entry.overdueCount >= 0
        ) {
          summaryCountsById.set(entry.taskId, entry.overdueCount);
        }
      }
    }
    if (!Array.isArray(rawTasks)) {
      throw new Error('O arquivo precisa conter uma lista de tarefas ("tasks").');
    }

    const nowIso = new Date().toISOString();

    const sanitizedTags = [];
    for (const t of rawTags) {
      if (!t || typeof t !== 'object') continue;
      const name = String(t.name || '').trim().replace(/^#+/, '').toLowerCase();
      if (!name) continue;
      sanitizedTags.push({
        id: typeof t.id === 'string' && t.id ? t.id : uid('tag'),
        name,
      });
    }

    const sanitizedTasks = [];
    for (const t of rawTasks) {
      if (!t || typeof t !== 'object') continue;
      const title = String(t.title || '').trim();
      if (!title) continue;
      const id = typeof t.id === 'string' && t.id ? t.id : uid('task');
      const priority = PRIORITIES[t.priority] ? t.priority : 'low';
      const dueDate =
        typeof t.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)
          ? t.dueDate
          : null;
      const dueTime =
        typeof t.dueTime === 'string' && /^\d{2}:\d{2}$/.test(t.dueTime) ? t.dueTime : null;
      const recurrence = sanitizeRecurrence(t.recurrence);
      const isDraft = Boolean(t.isDraft);
      const completed = Boolean(t.completed) && !isDraft;
      const deletedAt = typeof t.deletedAt === 'string' ? t.deletedAt : null;

      const computedOverdue =
        !completed && !deletedAt && !isDraft && dueDate
          ? countOverdueOccurrences({ dueDate, dueTime, recurrence, completed, deletedAt, isDraft })
          : 0;
      const storedOverdue =
        Number.isInteger(t.overdueCount) && t.overdueCount >= 0
          ? t.overdueCount
          : summaryCountsById.get(id) ?? 0;
      const overdueFlag = computedOverdue > 0;
      const overdueCount = overdueFlag
        ? recurrence?.type
          ? Math.max(computedOverdue, storedOverdue)
          : 1
        : 0;

      const steps = Array.isArray(t.steps)
        ? t.steps
            .map((s) => ({
              id: typeof s.id === 'string' && s.id ? s.id : uid('step'),
              title: String(s.title || '').trim(),
              completed: Boolean(s.completed),
            }))
            .filter((s) => s.title)
        : [];

      sanitizedTasks.push({
        id,
        title,
        details: typeof t.details === 'string' ? t.details : '',
        dueDate,
        dueTime,
        priority,
        tags: Array.isArray(t.tags) ? [...new Set(t.tags.filter((x) => typeof x === 'string'))] : [],
        recurrence,
        steps,
        isDraft,
        completed,
        completedAt: completed && typeof t.completedAt === 'string' ? t.completedAt : completed ? nowIso : null,
        deletedAt,
        overdueFlag,
        overdueCount,
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : nowIso,
        updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : nowIso,
      });
    }

    if (mode === 'replace') {
      const seenTagIds = new Set();
      const dedupTags = [];
      for (const tg of sanitizedTags) {
        if (!seenTagIds.has(tg.id)) {
          seenTagIds.add(tg.id);
          dedupTags.push(tg);
        }
      }
      this.data.tags = dedupTags;
      this.data.tasks = sanitizedTasks;
      this.ui.activeTagFilter = null;
      this.ui.editingTaskId = null;
      this.purgeExpiredTrash(false);
      this.syncOverdueCounts(false);
      this.emit();
      return { tasksImported: sanitizedTasks.length, tagsImported: dedupTags.length };
    }

    // Merge mode: map imported tag IDs by name if name already exists
    const tagIdRemap = new Map();
    let tagsAdded = 0;
    for (const tg of sanitizedTags) {
      const existing = this.data.tags.find((x) => x.name.toLowerCase() === tg.name);
      if (existing) {
        tagIdRemap.set(tg.id, existing.id);
      } else {
        const finalId = this.data.tags.some((x) => x.id === tg.id) ? uid('tag') : tg.id;
        this.data.tags.push({ id: finalId, name: tg.name });
        tagIdRemap.set(tg.id, finalId);
        tagsAdded += 1;
      }
    }

    const existingTaskIds = new Set(this.data.tasks.map((t) => t.id));
    let tasksAdded = 0;
    for (const task of sanitizedTasks) {
      if (existingTaskIds.has(task.id)) continue;
      task.tags = task.tags.map((tid) => tagIdRemap.get(tid) || tid);
      this.data.tasks.push(task);
      existingTaskIds.add(task.id);
      tasksAdded += 1;
    }

    this.purgeExpiredTrash(false);
    this.syncOverdueCounts(false);
    this.emit();
    return { tasksImported: tasksAdded, tagsImported: tagsAdded };
  }
}

export const store = new TaskStore();
