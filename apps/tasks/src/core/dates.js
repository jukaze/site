export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function toDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateStr(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function addDays(dateStr, days) {
  const d = parseDateStr(dateStr) || new Date();
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return toDateStr(copy);
}

export function addMonths(dateStr, months) {
  const d = parseDateStr(dateStr) || new Date();
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, maxDay));
  return toDateStr(target);
}

export function addYears(dateStr, years) {
  const d = parseDateStr(dateStr) || new Date();
  const day = d.getDate();
  const target = new Date(d.getFullYear() + years, d.getMonth(), 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, maxDay));
  return toDateStr(target);
}

export function todayStr() {
  return toDateStr(new Date());
}

export function isDatePast(dateStr, timeStr = null, now = new Date()) {
  if (!dateStr) return false;
  const tStr = toDateStr(now);
  if (dateStr < tStr) return true;
  if (dateStr > tStr) return false;
  if (timeStr && /^\d{2}:\d{2}$/.test(timeStr)) {
    const [hh, mm] = timeStr.split(':').map(Number);
    const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    return due.getTime() < now.getTime();
  }
  return false;
}

export function isTaskOverdue(task, now = new Date()) {
  if (!task || task.completed || task.deletedAt || task.isDraft) return false;
  if (!task.dueDate) return false;
  return isDatePast(task.dueDate, task.dueTime, now);
}

export function isTaskDueToday(task, now = new Date()) {
  if (!task || task.completed || task.deletedAt || task.isDraft) return false;
  return task.dueDate === toDateStr(now);
}

export function isTaskScheduledFuture(task, now = new Date()) {
  if (!task || task.completed || task.deletedAt || task.isDraft) return false;
  return Boolean(task.dueDate && task.dueDate > toDateStr(now));
}

export function formatDateLabel(dateStr, timeStr = null) {
  if (!dateStr) return 'Sem data';
  const today = todayStr();
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);

  let label;
  if (dateStr === today) {
    label = 'Hoje';
  } else if (dateStr === tomorrow) {
    label = 'Amanhã';
  } else if (dateStr === yesterday) {
    label = 'Ontem';
  } else {
    const d = parseDateStr(dateStr);
    if (!d) return dateStr;
    const nowYear = new Date().getFullYear();
    const opts =
      d.getFullYear() === nowYear
        ? { day: '2-digit', month: 'short' }
        : { day: '2-digit', month: 'short', year: 'numeric' };
    label = new Intl.DateTimeFormat('pt-BR', opts).format(d).replace('.', '');
  }

  return timeStr ? `${label} · ${timeStr}` : label;
}

export function formatDateFull(dateStr) {
  const d = parseDateStr(dateStr) || new Date();
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortDate(dateStr) {
  const d = parseDateStr(dateStr);
  if (!d) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(d);
}

export function formatDateTimeIso(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(d)
    .replace('.', '');
}

export function formatLocalDateTimeSeconds(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}`;
}

export function formatBackupFilenameTimestamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return toDateStr(new Date());
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}`;
}

export function daysRemainingInTrash(deletedAt, now = new Date()) {
  if (!deletedAt) return TRASH_RETENTION_DAYS;
  const elapsedMs = now.getTime() - new Date(deletedAt).getTime();
  const remaining = Math.ceil(TRASH_RETENTION_DAYS - elapsedMs / MS_PER_DAY);
  return Math.max(0, Math.min(TRASH_RETENTION_DAYS, remaining));
}

export function isTrashExpired(deletedAt, now = new Date()) {
  if (!deletedAt) return false;
  const elapsedMs = now.getTime() - new Date(deletedAt).getTime();
  return elapsedMs >= TRASH_RETENTION_DAYS * MS_PER_DAY;
}

export const WEEKDAY_PHRASES = [
  'Todo domingo',
  'Toda segunda',
  'Toda terça',
  'Toda quarta',
  'Toda quinta',
  'Toda sexta',
  'Todo sábado',
];

export const RECURRENCE_LABELS = {
  daily: 'Diária',
  weekdays: 'Dias úteis',
  weekends: 'Fins de semana',
  weekly: 'Semanal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

export const VALID_RECURRENCE_TYPES = new Set([
  'daily',
  'weekdays',
  'weekends',
  'weekly',
  'monthly',
  'yearly',
  'every_n_days',
  'every_n_weeks',
  'every_n_months',
  'custom_weekdays',
]);

const VALID_RECURRENCE_ANCHORS = new Set([
  'week_start',
  'month_start',
  'month_end',
  'year_start',
  'year_end',
]);

const ANCHOR_LABELS = {
  week_start: 'Todo início de semana',
  month_start: 'Todo início de mês',
  month_end: 'Todo fim de mês',
  year_start: 'Todo início de ano',
  year_end: 'Todo fim de ano',
};

export function sanitizeRecurrence(rec) {
  if (!rec || typeof rec !== 'object' || !VALID_RECURRENCE_TYPES.has(rec.type)) return null;
  const out = { type: rec.type };

  if (rec.type === 'monthly' && Number.isInteger(rec.dayOfMonth) && rec.dayOfMonth >= 1 && rec.dayOfMonth <= 31) {
    out.dayOfMonth = rec.dayOfMonth;
  } else if (rec.type === 'weekly' && Number.isInteger(rec.weekday) && rec.weekday >= 0 && rec.weekday <= 6) {
    out.weekday = rec.weekday;
  } else if (rec.type === 'custom_weekdays' && Array.isArray(rec.days) && rec.days.length > 0) {
    out.days = [...new Set(rec.days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
    if (out.days.length === 0) return null;
  } else if (rec.type === 'yearly') {
    if (
      Number.isInteger(rec.month) &&
      rec.month >= 0 &&
      rec.month <= 11 &&
      Number.isInteger(rec.dayOfMonth) &&
      rec.dayOfMonth >= 1 &&
      rec.dayOfMonth <= 31
    ) {
      out.month = rec.month;
      out.dayOfMonth = rec.dayOfMonth;
    }
  } else if (
    (rec.type === 'every_n_days' || rec.type === 'every_n_weeks' || rec.type === 'every_n_months') &&
    Number.isInteger(rec.interval) &&
    rec.interval >= 1 &&
    rec.interval <= 365
  ) {
    out.interval = rec.interval;
  } else if (rec.type === 'every_n_days' || rec.type === 'every_n_weeks' || rec.type === 'every_n_months') {
    return null;
  }

  if (typeof rec.anchor === 'string' && VALID_RECURRENCE_ANCHORS.has(rec.anchor)) {
    out.anchor = rec.anchor;
  }

  return out;
}

export function isCustomRecurrence(recurrence) {
  if (!recurrence || !recurrence.type) return false;
  if (recurrence.anchor && VALID_RECURRENCE_ANCHORS.has(recurrence.anchor)) return true;
  if (recurrence.type === 'monthly' && Number.isInteger(recurrence.dayOfMonth)) return true;
  if (recurrence.type === 'weekly' && Number.isInteger(recurrence.weekday)) return true;
  if (recurrence.type === 'custom_weekdays' && Array.isArray(recurrence.days) && recurrence.days.length > 0) return true;
  if (recurrence.type === 'yearly' && Number.isInteger(recurrence.month) && Number.isInteger(recurrence.dayOfMonth)) return true;
  if (
    (recurrence.type === 'every_n_days' ||
      recurrence.type === 'every_n_weeks' ||
      recurrence.type === 'every_n_months') &&
    Number.isInteger(recurrence.interval)
  ) {
    return true;
  }
  return false;
}

export function getRecurrenceLabel(recurrence) {
  if (!recurrence || !recurrence.type) return '';
  if (recurrence.anchor && ANCHOR_LABELS[recurrence.anchor]) {
    return ANCHOR_LABELS[recurrence.anchor];
  }
  switch (recurrence.type) {
    case 'monthly':
      if (Number.isInteger(recurrence.dayOfMonth)) {
        return `Todo dia ${recurrence.dayOfMonth}`;
      }
      return RECURRENCE_LABELS.monthly;
    case 'weekly':
      if (Number.isInteger(recurrence.weekday) && WEEKDAY_PHRASES[recurrence.weekday]) {
        return WEEKDAY_PHRASES[recurrence.weekday];
      }
      return RECURRENCE_LABELS.weekly;
    case 'custom_weekdays':
      if (Array.isArray(recurrence.days) && recurrence.days.length > 0) {
        const names = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
        const dayStrs = recurrence.days.map((d) => names[d]).filter(Boolean);
        if (dayStrs.length === 1) return `Toda ${dayStrs[0]}`;
        if (dayStrs.length === 2) return `${dayStrs[0].charAt(0).toUpperCase() + dayStrs[0].slice(1)} e ${dayStrs[1]}`;
        const last = dayStrs[dayStrs.length - 1];
        const rest = dayStrs.map((s, idx) => (idx === 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s)).slice(0, -1).join(', ');
        return `${rest} e ${last}`;
      }
      return 'Dias personalizados';
    case 'yearly':
      if (Number.isInteger(recurrence.month) && Number.isInteger(recurrence.dayOfMonth)) {
        const dd = String(recurrence.dayOfMonth).padStart(2, '0');
        const mm = String(recurrence.month + 1).padStart(2, '0');
        return `Todo ${dd}/${mm}`;
      }
      return RECURRENCE_LABELS.yearly;
    case 'every_n_days':
      return recurrence.interval === 1 ? 'Diária' : `A cada ${recurrence.interval} dias`;
    case 'every_n_weeks':
      return recurrence.interval === 1 ? 'Semanal' : `A cada ${recurrence.interval} semanas`;
    case 'every_n_months':
      return recurrence.interval === 1 ? 'Mensal' : `A cada ${recurrence.interval} meses`;
    default:
      return RECURRENCE_LABELS[recurrence.type] || '';
  }
}

export function nextMonthlyDayDate(dayOfMonth, now = new Date()) {
  const today = toDateStr(now);
  const maxThis = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  let target = new Date(now.getFullYear(), now.getMonth(), Math.min(dayOfMonth, maxThis));
  if (toDateStr(target) < today) {
    const maxNext = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
    target = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(dayOfMonth, maxNext));
  }
  return toDateStr(target);
}

export function nextMonthEndDate(now = new Date(), monthOffset = 0) {
  return toDateStr(new Date(now.getFullYear(), now.getMonth() + 1 + monthOffset, 0));
}

export function nextRecurringWeekdayDate(weekday, now = new Date()) {
  const diff = (weekday - now.getDay() + 7) % 7;
  return toDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff));
}

export function nextWeekendDate(now = new Date()) {
  const dow = now.getDay();
  if (dow === 0 || dow === 6) return toDateStr(now);
  return toDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - dow)));
}

export function nextYearlyDate(monthIdx, dayOfMonth, now = new Date()) {
  const today = toDateStr(now);
  const maxThis = new Date(now.getFullYear(), monthIdx + 1, 0).getDate();
  let target = new Date(now.getFullYear(), monthIdx, Math.min(dayOfMonth, maxThis));
  if (toDateStr(target) < today) {
    const maxNext = new Date(now.getFullYear() + 1, monthIdx + 1, 0).getDate();
    target = new Date(now.getFullYear() + 1, monthIdx, Math.min(dayOfMonth, maxNext));
  }
  return toDateStr(target);
}

function addMonthsWithDay(dateStr, months, dayOfMonth) {
  const d = parseDateStr(dateStr) || new Date();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(dayOfMonth, maxDay));
  return toDateStr(target);
}

function addYearsWithMonthDay(dateStr, years, monthIdx, dayOfMonth) {
  const d = parseDateStr(dateStr) || new Date();
  const target = new Date(d.getFullYear() + years, monthIdx, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(dayOfMonth, maxDay));
  return toDateStr(target);
}

export function stepRecurrenceDate(dateStr, recurrence) {
  const current = dateStr || todayStr();
  if (!recurrence || !recurrence.type) return addDays(current, 1);

  if (recurrence.anchor === 'month_end') {
    const d = parseDateStr(current) || new Date();
    const endThisMonth = toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    if (endThisMonth > current) return endThisMonth;
    return toDateStr(new Date(d.getFullYear(), d.getMonth() + 2, 0));
  }

  switch (recurrence.type) {
    case 'daily':
      return addDays(current, 1);
    case 'weekdays': {
      let next = addDays(current, 1);
      let d = parseDateStr(next);
      while (d && (d.getDay() === 0 || d.getDay() === 6)) {
        next = addDays(next, 1);
        d = parseDateStr(next);
      }
      return next;
    }
    case 'weekends': {
      let next = addDays(current, 1);
      let d = parseDateStr(next);
      while (d && d.getDay() !== 0 && d.getDay() !== 6) {
        next = addDays(next, 1);
        d = parseDateStr(next);
      }
      return next;
    }
    case 'weekly': {
      if (Number.isInteger(recurrence.weekday)) {
        const d = parseDateStr(current) || new Date();
        const diff = (recurrence.weekday - d.getDay() + 7) % 7 || 7;
        return addDays(current, diff);
      }
      return addDays(current, 7);
    }
    case 'monthly': {
      if (Number.isInteger(recurrence.dayOfMonth)) {
        const d = parseDateStr(current) || new Date();
        if (d.getDate() < recurrence.dayOfMonth) {
          const candidate = addMonthsWithDay(current, 0, recurrence.dayOfMonth);
          if (candidate > current) return candidate;
        }
        return addMonthsWithDay(current, 1, recurrence.dayOfMonth);
      }
      return addMonths(current, 1);
    }
    case 'yearly': {
      if (Number.isInteger(recurrence.month) && Number.isInteger(recurrence.dayOfMonth)) {
        const candidateThisYear = addYearsWithMonthDay(current, 0, recurrence.month, recurrence.dayOfMonth);
        if (candidateThisYear > current) return candidateThisYear;
        return addYearsWithMonthDay(current, 1, recurrence.month, recurrence.dayOfMonth);
      }
      return addYears(current, 1);
    }
    case 'every_n_days':
      return addDays(current, Math.max(1, recurrence.interval || 1));
    case 'every_n_weeks':
      return addDays(current, Math.max(1, recurrence.interval || 1) * 7);
    case 'every_n_months':
      return addMonths(current, Math.max(1, recurrence.interval || 1));
    case 'custom_weekdays': {
      if (Array.isArray(recurrence.days) && recurrence.days.length > 0) {
        let next = addDays(current, 1);
        let guard = 0;
        while (guard < 14) {
          const d = parseDateStr(next);
          if (d && recurrence.days.includes(d.getDay())) {
            return next;
          }
          next = addDays(next, 1);
          guard += 1;
        }
      }
      return addDays(current, 1);
    }
    default:
      return addDays(current, 1);
  }
}

export function nextCustomWeekdayDate(days, now = new Date()) {
  if (!Array.isArray(days) || days.length === 0) return toDateStr(now);
  const today = toDateStr(now);
  let candidate = parseDateStr(today) || new Date();
  let guard = 0;
  while (guard < 14) {
    const dateStr = toDateStr(candidate);
    if (days.includes(candidate.getDay())) {
      return dateStr;
    }
    candidate.setDate(candidate.getDate() + 1);
    guard += 1;
  }
  return today;
}

export function nextRecurrenceDate(dateStr, recurrence, now = new Date()) {
  const base = dateStr || toDateStr(now);
  if (!recurrence || !recurrence.type) return base;
  const today = toDateStr(now);

  let next = stepRecurrenceDate(base, recurrence);
  // Ensure the next occurrence is strictly in the future relative to today if base was overdue
  let guard = 0;
  while (next < today && guard < 400) {
    const stepped = stepRecurrenceDate(next, recurrence);
    if (!stepped || stepped <= next) break;
    next = stepped;
    guard += 1;
  }
  return next;
}

export function countOverdueOccurrences(task, now = new Date()) {
  if (!task || task.completed || task.deletedAt || task.isDraft || !task.dueDate) {
    return 0;
  }
  if (!isDatePast(task.dueDate, task.dueTime, now)) {
    return 0;
  }
  if (!task.recurrence || !task.recurrence.type) {
    return 1;
  }

  let count = 0;
  let current = task.dueDate;
  while (current && isDatePast(current, task.dueTime, now) && count < 500) {
    count += 1;
    const next = stepRecurrenceDate(current, task.recurrence);
    if (!next || next <= current) break;
    current = next;
  }
  return count;
}

export function getTaskOverdueCount(task, now = new Date()) {
  if (!isTaskOverdue(task, now)) return 0;
  const computed = countOverdueOccurrences(task, now);
  if (!task.recurrence || !task.recurrence.type) return computed;
  const stored = Number.isInteger(task.overdueCount) && task.overdueCount > 0 ? task.overdueCount : 0;
  return Math.max(computed, stored);
}

export function formatMonthYear(year, monthIndex) {
  const d = new Date(year, monthIndex, 1);
  const formatted = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function getCalendarMonthDays(year, monthIndex, now = new Date()) {
  const today = toDateStr(now);
  const firstDay = new Date(year, monthIndex, 1);
  const firstDow = firstDay.getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, monthIndex, 0).getDate();

  const days = [];

  // Previous month padding
  for (let i = firstDow - 1; i >= 0; i--) {
    const dayNum = daysInPrevMonth - i;
    const prevDate = new Date(year, monthIndex - 1, dayNum);
    const dateStr = toDateStr(prevDate);
    days.push({
      dateStr,
      dayNumber: dayNum,
      isCurrentMonth: false,
      isToday: dateStr === today,
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const curDate = new Date(year, monthIndex, d);
    const dateStr = toDateStr(curDate);
    days.push({
      dateStr,
      dayNumber: d,
      isCurrentMonth: true,
      isToday: dateStr === today,
    });
  }

  // Next month padding to complete grid rows
  const remaining = (7 - (days.length % 7)) % 7;
  for (let n = 1; n <= remaining; n++) {
    const nextDate = new Date(year, monthIndex + 1, n);
    const dateStr = toDateStr(nextDate);
    days.push({
      dateStr,
      dayNumber: n,
      isCurrentMonth: false,
      isToday: dateStr === today,
    });
  }

  return days;
}

function toUtcDayNumber(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return null;
  return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY);
}

function fromUtcDayNumber(dayNum) {
  const d = new Date(dayNum * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function utcDayOfWeek(dayNum) {
  return new Date(dayNum * MS_PER_DAY).getUTCDay();
}

function formatYmd(year, monthIndex, day) {
  const y = String(year);
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns all occurrence date strings ('YYYY-MM-DD') of a recurring task within
 * [rangeStartStr, rangeEndStr], starting from startDateStr. Handles arbitrary future
 * months without drift or iteration-cap cutoffs.
 */
export function getRecurrenceOccurrencesInRange(
  startDateStr,
  recurrence,
  rangeStartStr,
  rangeEndStr
) {
  if (!startDateStr || !recurrence || !recurrence.type || !rangeStartStr || !rangeEndStr) {
    return [];
  }
  const startDate = parseDateStr(startDateStr);
  const rangeStart = parseDateStr(rangeStartStr);
  const rangeEnd = parseDateStr(rangeEndStr);
  if (!startDate || !rangeStart || !rangeEnd) return [];
  if (rangeEndStr < startDateStr) return [];

  const effStartStr = rangeStartStr > startDateStr ? rangeStartStr : startDateStr;
  const effStart = parseDateStr(effStartStr);
  if (!effStart) return [];

  const startDayNum = toUtcDayNumber(startDateStr);
  const effDayNum = toUtcDayNumber(effStartStr);
  const endDayNum = toUtcDayNumber(rangeEndStr);
  if (startDayNum === null || effDayNum === null || endDayNum === null) return [];

  const results = [];

  if (recurrence.anchor === 'month_end') {
    const effYM = effStart.getFullYear() * 12 + effStart.getMonth();
    const endYM = rangeEnd.getFullYear() * 12 + rangeEnd.getMonth();
    for (let ym = effYM; ym <= endYM; ym += 1) {
      const y = Math.floor(ym / 12);
      const m = ym % 12;
      const lastDay = new Date(y, m + 1, 0).getDate();
      const dStr = formatYmd(y, m, lastDay);
      if (dStr >= effStartStr && dStr <= rangeEndStr) {
        results.push(dStr);
      }
    }
    return results;
  }

  switch (recurrence.type) {
    case 'daily': {
      for (let d = effDayNum; d <= endDayNum; d += 1) {
        results.push(fromUtcDayNumber(d));
      }
      return results;
    }
    case 'weekdays': {
      for (let d = effDayNum; d <= endDayNum; d += 1) {
        const dow = utcDayOfWeek(d);
        if (dow >= 1 && dow <= 5) {
          results.push(fromUtcDayNumber(d));
        }
      }
      return results;
    }
    case 'weekends': {
      for (let d = effDayNum; d <= endDayNum; d += 1) {
        const dow = utcDayOfWeek(d);
        if (dow === 0 || dow === 6) {
          results.push(fromUtcDayNumber(d));
        }
      }
      return results;
    }
    case 'weekly': {
      const targetDow = Number.isInteger(recurrence.weekday)
        ? recurrence.weekday
        : startDate.getDay();
      for (let d = effDayNum; d <= endDayNum; d += 1) {
        if (utcDayOfWeek(d) === targetDow) {
          results.push(fromUtcDayNumber(d));
        }
      }
      return results;
    }
    case 'custom_weekdays': {
      if (!Array.isArray(recurrence.days) || recurrence.days.length === 0) return results;
      const allowed = new Set(recurrence.days);
      for (let d = effDayNum; d <= endDayNum; d += 1) {
        if (allowed.has(utcDayOfWeek(d))) {
          results.push(fromUtcDayNumber(d));
        }
      }
      return results;
    }
    case 'every_n_days': {
      const interval = Math.max(1, recurrence.interval || 1);
      const diff = effDayNum - startDayNum;
      const rem = diff % interval;
      const first = effDayNum + (rem === 0 ? 0 : interval - rem);
      for (let d = first; d <= endDayNum; d += interval) {
        results.push(fromUtcDayNumber(d));
      }
      return results;
    }
    case 'every_n_weeks': {
      const interval = Math.max(1, recurrence.interval || 1) * 7;
      const diff = effDayNum - startDayNum;
      const rem = diff % interval;
      const first = effDayNum + (rem === 0 ? 0 : interval - rem);
      for (let d = first; d <= endDayNum; d += interval) {
        results.push(fromUtcDayNumber(d));
      }
      return results;
    }
    case 'monthly': {
      const targetDay =
        recurrence.anchor === 'month_start'
          ? 1
          : Number.isInteger(recurrence.dayOfMonth)
          ? recurrence.dayOfMonth
          : startDate.getDate();
      const effYM = effStart.getFullYear() * 12 + effStart.getMonth();
      const endYM = rangeEnd.getFullYear() * 12 + rangeEnd.getMonth();
      for (let ym = effYM; ym <= endYM; ym += 1) {
        const y = Math.floor(ym / 12);
        const m = ym % 12;
        const maxDay = new Date(y, m + 1, 0).getDate();
        const dStr = formatYmd(y, m, Math.min(targetDay, maxDay));
        if (dStr >= effStartStr && dStr <= rangeEndStr) {
          results.push(dStr);
        }
      }
      return results;
    }
    case 'every_n_months': {
      const interval = Math.max(1, recurrence.interval || 1);
      const targetDay = startDate.getDate();
      const startYM = startDate.getFullYear() * 12 + startDate.getMonth();
      const effYM = effStart.getFullYear() * 12 + effStart.getMonth();
      const endYM = rangeEnd.getFullYear() * 12 + rangeEnd.getMonth();
      const k = Math.max(0, Math.ceil((effYM - startYM) / interval));
      for (let ym = startYM + k * interval; ym <= endYM; ym += interval) {
        const y = Math.floor(ym / 12);
        const m = ym % 12;
        const maxDay = new Date(y, m + 1, 0).getDate();
        const dStr = formatYmd(y, m, Math.min(targetDay, maxDay));
        if (dStr >= effStartStr && dStr <= rangeEndStr) {
          results.push(dStr);
        }
      }
      return results;
    }
    case 'yearly': {
      const targetMonth =
        recurrence.anchor === 'year_start'
          ? 0
          : recurrence.anchor === 'year_end'
          ? 11
          : Number.isInteger(recurrence.month)
          ? recurrence.month
          : startDate.getMonth();
      const targetDay =
        recurrence.anchor === 'year_start'
          ? 1
          : recurrence.anchor === 'year_end'
          ? 31
          : Number.isInteger(recurrence.dayOfMonth)
          ? recurrence.dayOfMonth
          : startDate.getDate();
      for (let y = effStart.getFullYear(); y <= rangeEnd.getFullYear(); y += 1) {
        const maxDay = new Date(y, targetMonth + 1, 0).getDate();
        const dStr = formatYmd(y, targetMonth, Math.min(targetDay, maxDay));
        if (dStr >= effStartStr && dStr <= rangeEndStr) {
          results.push(dStr);
        }
      }
      return results;
    }
    default:
      return results;
  }
}

export function doesRecurrenceOccurOnDate(startDateStr, recurrence, dateStr) {
  return getRecurrenceOccurrencesInRange(startDateStr, recurrence, dateStr, dateStr).length > 0;
}



