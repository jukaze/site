import { isTaskOverdue, parseDateStr } from './dates.js';
import { getMeta, META_NOTIFICATIONS, setMeta } from './db.js';
import { PRIORITIES, store } from './store.js';

export const OVERDUE_REMINDER_INTERVAL_MS = 60 * 60 * 1000; // 1 hora
export const SCHEDULED_GRACE_WINDOW_MS = 15 * 60 * 1000; // 15 min de tolerância
const NOTIFIED_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

function parseDueTimestamp(dateStr, timeStr) {
  if (!dateStr || !timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const d = parseDateStr(dateStr);
  if (!d) return null;
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm, 0, 0).getTime();
}

export function getTaskOccurrenceKey(task) {
  if (!task || !task.id || !task.dueDate || !task.dueTime) return null;
  return `${task.id}@${task.dueDate}T${task.dueTime}`;
}

class NotificationManager {
  constructor() {
    this.listeners = new Set();
    this.prefs = { enabled: true, lastNotifiedAt: 0, notifiedTasks: {} };
    this.timerId = null;
    this.nextDueTimerId = null;
    this._inFlight = false;
    this._dueInFlight = false;
  }

  get isSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  get permission() {
    if (!this.isSupported) return 'unsupported';
    return window.Notification.permission;
  }

  get enabled() {
    return this.permission === 'granted' && this.prefs.enabled !== false;
  }

  get lastNotifiedAt() {
    return Number.isFinite(this.prefs.lastNotifiedAt) ? this.prefs.lastNotifiedAt : 0;
  }

  async _loadPrefs() {
    try {
      const parsed = await getMeta(META_NOTIFICATIONS, null);
      if (parsed && typeof parsed === 'object') {
        const rawMap =
          parsed.notifiedTasks && typeof parsed.notifiedTasks === 'object'
            ? parsed.notifiedTasks
            : {};
        const notifiedTasks = {};
        const cutoff = Date.now() - NOTIFIED_HISTORY_TTL_MS;
        for (const [k, ts] of Object.entries(rawMap)) {
          if (typeof ts === 'number' && ts >= cutoff) {
            notifiedTasks[k] = ts;
          }
        }
        return {
          enabled: parsed.enabled !== false,
          lastNotifiedAt:
            typeof parsed.lastNotifiedAt === 'number' && parsed.lastNotifiedAt >= 0
              ? parsed.lastNotifiedAt
              : 0,
          notifiedTasks,
        };
      }
    } catch {
      // Ignore malformed storage
    }
    return { enabled: true, lastNotifiedAt: 0, notifiedTasks: {} };
  }

  _savePrefs(nowMs = Date.now()) {
    try {
      const cutoff = nowMs - NOTIFIED_HISTORY_TTL_MS;
      const pruned = {};
      for (const [k, ts] of Object.entries(this.prefs.notifiedTasks || {})) {
        if (typeof ts === 'number' && ts >= cutoff) {
          pruned[k] = ts;
        }
      }
      this.prefs.notifiedTasks = pruned;
      return setMeta(META_NOTIFICATIONS, this.prefs);
    } catch {
      return Promise.resolve(false);
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  buildOverduePayload(now = new Date()) {
    const counts = store.getCounts(now);
    const overdueCount = counts.overdue;
    if (overdueCount <= 0) return null;

    const overdueTasks = store.sortTasks(
      store.tasks.filter(
        (t) => !t.deletedAt && !t.completed && !t.isDraft && isTaskOverdue(t, now)
      )
    );

    const title =
      overdueCount === 1
        ? '1 tarefa atrasada'
        : `${overdueCount} tarefas atrasadas`;

    const parts = [];
    if (counts.overdueRecurring > 0) {
      parts.push(
        `Inclui ${counts.overdueRecurring} ${
          counts.overdueRecurring === 1 ? 'recorrente' : 'recorrentes'
        } (${counts.overdueRecurringTotal} ${
          counts.overdueRecurringTotal === 1 ? 'atraso acumulado' : 'atrasos acumulados'
        }).`
      );
    }

    const previewTitles = overdueTasks
      .slice(0, 2)
      .map((t) => t.title)
      .join(' · ');
    if (previewTitles) {
      parts.push(overdueTasks.length > 2 ? `${previewTitles}…` : previewTitles);
    } else {
      parts.push('Toque para visualizar suas tarefas atrasadas.');
    }

    return {
      title,
      body: parts.join(' '),
      overdueCount,
      overdueTasks,
    };
  }

  buildScheduledTaskPayload(task) {
    const priorityMeta = PRIORITIES[task.priority] || PRIORITIES.low;
    const parts = [`Agendada para ${task.dueTime}`, `Prioridade ${priorityMeta.label}`];
    const details = String(task.details || '').trim();
    if (details) {
      parts.push(details.length > 90 ? `${details.slice(0, 87)}…` : details);
    }
    return {
      title: `Hora da tarefa: ${task.title}`,
      body: parts.join(' · '),
    };
  }

  async _dispatchNotification(title, options = {}) {
    if (!this.isSupported || this.permission !== 'granted') return false;

    const { taskId = null, ...restOptions } = options;
    const payload = {
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      data: { url: './', taskId },
      ...restOptions,
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('./');
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, payload);
          return true;
        }
      }
    } catch {
      // Fallback to direct Notification constructor below
    }

    try {
      const n = new window.Notification(title, payload);
      n.onclick = () => {
        try {
          window.focus();
          if (taskId && store.getTaskById(taskId)) {
            store.openDetail(taskId);
          } else {
            store.setCategory('today');
          }
          n.close();
        } catch {
          // Ignore focus restrictions
        }
      };
      return true;
    } catch {
      return false;
    }
  }

  async checkDueTasks({ nowMs = Date.now() } = {}) {
    if (this._dueInFlight) return [];
    if (!this.isSupported || this.permission !== 'granted' || !this.enabled) {
      return [];
    }

    this._dueInFlight = true;
    const notifiedIds = [];
    try {
      const candidates = store.sortTasks(
        store.tasks.filter(
          (t) =>
            !t.deletedAt &&
            !t.completed &&
            !t.isDraft &&
            Boolean(t.dueDate) &&
            Boolean(t.dueTime)
        )
      );

      for (const task of candidates) {
        const dueMs = parseDueTimestamp(task.dueDate, task.dueTime);
        if (dueMs == null) continue;
        if (dueMs > nowMs) continue;
        if (nowMs - dueMs > SCHEDULED_GRACE_WINDOW_MS) continue;

        const key = getTaskOccurrenceKey(task);
        if (!key || this.prefs.notifiedTasks[key]) continue;

        const { title, body } = this.buildScheduledTaskPayload(task);
        const sent = await this._dispatchNotification(title, {
          body,
          tag: `tarefas-due-${key}`,
          renotify: true,
          taskId: task.id,
        });

        if (sent) {
          this.prefs.notifiedTasks[key] = nowMs;
          notifiedIds.push(task.id);
        }
      }

      if (notifiedIds.length > 0) {
        this._savePrefs(nowMs);
        this.emit();
      }
      return notifiedIds;
    } finally {
      this._dueInFlight = false;
    }
  }

  async checkAndNotifyOverdue({ force = false, nowMs = Date.now() } = {}) {
    if (this._inFlight) return false;
    if (!this.isSupported || this.permission !== 'granted' || !this.enabled) {
      return false;
    }

    store.syncOverdueCounts(false, new Date(nowMs));
    const payload = this.buildOverduePayload(new Date(nowMs));
    if (!payload) return false;

    const elapsed = nowMs - this.lastNotifiedAt;
    if (!force && this.lastNotifiedAt > 0 && elapsed < OVERDUE_REMINDER_INTERVAL_MS) {
      return false;
    }

    // Avoid firing an immediate duplicate "1 tarefa atrasada" in the same window
    // when every overdue task just had its scheduled-time alert fired within the last hour.
    if (!force) {
      const hasOlderUnalertedOverdue = payload.overdueTasks.some((t) => {
        const key = getTaskOccurrenceKey(t);
        const dueNotifiedAt = key ? this.prefs.notifiedTasks[key] : null;
        return !dueNotifiedAt || nowMs - dueNotifiedAt >= OVERDUE_REMINDER_INTERVAL_MS;
      });
      if (!hasOlderUnalertedOverdue) {
        return false;
      }
    }

    this._inFlight = true;
    try {
      const sent = await this._dispatchNotification(payload.title, {
        body: payload.body,
        tag: 'tarefas-overdue-hourly',
        renotify: true,
      });
      if (sent) {
        this.prefs.lastNotifiedAt = nowMs;
        this._savePrefs(nowMs);
        this.emit();
      }
      return sent;
    } finally {
      this._inFlight = false;
    }
  }

  _scheduleNextDueCheck(nowMs = Date.now()) {
    if (this.nextDueTimerId) {
      clearTimeout(this.nextDueTimerId);
      this.nextDueTimerId = null;
    }
    if (!this.isSupported || this.permission !== 'granted' || !this.enabled) return;

    let soonestDelay = null;
    for (const task of store.tasks) {
      if (task.deletedAt || task.completed || task.isDraft || !task.dueDate || !task.dueTime) {
        continue;
      }
      const dueMs = parseDueTimestamp(task.dueDate, task.dueTime);
      if (dueMs == null || dueMs <= nowMs) continue;
      const delay = dueMs - nowMs;
      if (delay <= OVERDUE_REMINDER_INTERVAL_MS && (soonestDelay === null || delay < soonestDelay)) {
        soonestDelay = delay;
      }
    }

    if (soonestDelay !== null) {
      this.nextDueTimerId = setTimeout(() => {
        this.checkAll();
      }, soonestDelay + 250);
    }
  }

  async checkAll({ forceOverdue = false, nowMs = Date.now() } = {}) {
    await this.checkDueTasks({ nowMs });
    const overdueSent = await this.checkAndNotifyOverdue({ force: forceOverdue, nowMs });
    this._scheduleNextDueCheck(nowMs);
    return overdueSent;
  }

  async requestPermissionAndEnable() {
    if (!this.isSupported) return { status: 'unsupported', notified: false };

    let perm = this.permission;
    if (perm === 'default') {
      try {
        perm = await window.Notification.requestPermission();
      } catch {
        perm = this.permission;
      }
    }

    if (perm !== 'granted') {
      this.emit();
      return { status: perm, notified: false };
    }

    this.prefs.enabled = true;
    this._savePrefs();
    this.emit();

    const dueSent = await this.checkDueTasks();
    const overdueSent = await this.checkAndNotifyOverdue({ force: dueSent.length === 0 });
    this._scheduleNextDueCheck();

    const anySent = dueSent.length > 0 || overdueSent;
    if (!anySent) {
      await this._dispatchNotification('Notificações ativadas', {
        body: 'Você será avisado no horário das tarefas e a cada 1 hora se houver atrasos.',
        tag: 'tarefas-notifications-enabled',
      });
    }
    return { status: 'granted', notified: anySent };
  }

  async toggleEnabled() {
    if (!this.isSupported) return { status: 'unsupported' };
    if (this.permission === 'denied') {
      this.emit();
      return { status: 'denied' };
    }
    if (this.permission !== 'granted') {
      return this.requestPermissionAndEnable();
    }

    this.prefs.enabled = !this.prefs.enabled;
    this._savePrefs();
    this.emit();

    if (this.prefs.enabled) {
      await this.checkAll({ forceOverdue: false });
      return { status: 'enabled' };
    }
    if (this.nextDueTimerId) {
      clearTimeout(this.nextDueTimerId);
      this.nextDueTimerId = null;
    }
    return { status: 'paused' };
  }

  async init() {
    this.prefs = await this._loadPrefs();
    if (!this.isSupported) return;

    if (!this.timerId) {
      this.timerId = setInterval(() => {
        this.checkAll();
      }, 30 * 1000);
    }

    store.subscribe(() => {
      this.checkAll();
    });

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'OPEN_TASK' && event.data.taskId) {
          if (store.getTaskById(event.data.taskId)) {
            store.openDetail(event.data.taskId);
          }
        }
      });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.checkAll();
        }
      });
    }

    this.checkAll();
  }
}

export const notifications = new NotificationManager();
