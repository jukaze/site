import { formatDateLabel } from './dates.js';
import { normalizeText } from './utils.js';

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas',
  'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'para', 'pra', 'pro', 'com', 'sem', 'sob', 'sobre',
  'e', 'ou', 'que', 'se', 'me', 'te', 'ao', 'aos',
]);

const CLOSE_TIME_MINUTES = 10;
const MAX_CONFLICTS = 4;

function timeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function cleanTitleForCompare(title) {
  return normalizeText(String(title || ''))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeTitle(cleanTitle) {
  if (!cleanTitle) return [];
  return cleanTitle
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function evaluateTitleSimilarity(titleA, titleB) {
  const cleanA = cleanTitleForCompare(titleA);
  const cleanB = cleanTitleForCompare(titleB);
  if (!cleanA || !cleanB) return null;

  if (cleanA === cleanB) {
    return { kind: 'duplicate', score: 1, message: 'Título idêntico a uma tarefa existente' };
  }

  const tokensA = tokenizeTitle(cleanA);
  const tokensB = tokenizeTitle(cleanB);

  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const setA = new Set(tokensA);
    const setB = new Set(tokensB);
    let intersection = 0;
    for (const tok of setA) {
      if (setB.has(tok)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    const jaccard = union > 0 ? intersection / union : 0;
    if (jaccard >= 0.6) {
      return { kind: 'similar', score: 0.8 + jaccard * 0.15, message: 'Título muito similar a uma tarefa existente' };
    }
  }

  const minLen = Math.min(cleanA.length, cleanB.length);
  const maxLen = Math.max(cleanA.length, cleanB.length);

  if (minLen >= 8 && (cleanA.includes(cleanB) || cleanB.includes(cleanA))) {
    const ratio = minLen / maxLen;
    if (ratio >= 0.45) {
      return { kind: 'similar', score: 0.78 + ratio * 0.15, message: 'Título muito similar a uma tarefa existente' };
    }
  }

  if (minLen >= 5 && maxLen <= 80 && minLen / maxLen >= 0.55) {
    const dist = levenshtein(cleanA, cleanB);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.78) {
      return { kind: 'similar', score: sim * 0.9, message: 'Título muito similar a uma tarefa existente' };
    }
  }

  return null;
}

function evaluateTimeConflict(candidate, existing) {
  if (!candidate.dueDate || !existing.dueDate) return null;
  if (candidate.dueDate !== existing.dueDate) return null;

  const candMin = timeToMinutes(candidate.dueTime);
  const existMin = timeToMinutes(existing.dueTime);
  if (candMin === null || existMin === null) return null;

  const diff = Math.abs(candMin - existMin);
  if (diff === 0) {
    return {
      kind: 'same_time',
      score: 1,
      message: `Mesmo horário (${formatDateLabel(existing.dueDate, existing.dueTime)})`,
    };
  }
  if (diff < CLOSE_TIME_MINUTES) {
    return {
      kind: 'close_time',
      score: 0.85 - diff / 100,
      message: `Horário muito próximo (${diff} min de diferença)`,
    };
  }
  return null;
}

/**
 * Finds active tasks that conflict with a newly proposed task by time overlap/proximity
 * or duplicate/highly similar title. Ignores completed, deleted, and draft tasks.
 */
export function findTaskConflicts(candidate, existingTasks = []) {
  if (!candidate || !candidate.title) return [];

  const results = [];
  for (const task of existingTasks) {
    if (!task || task.completed || task.deletedAt || task.isDraft) continue;
    if (candidate.id && task.id === candidate.id) continue;

    const reasons = [];
    let weight = 0;

    const timeConflict = evaluateTimeConflict(candidate, task);
    if (timeConflict) {
      reasons.push({ kind: timeConflict.kind, message: timeConflict.message });
      weight += timeConflict.score;
    }

    const titleConflict = evaluateTitleSimilarity(candidate.title, task.title);
    if (titleConflict) {
      reasons.push({ kind: titleConflict.kind, message: titleConflict.message });
      weight += titleConflict.score;
    }

    if (reasons.length > 0) {
      results.push({ task, reasons, weight });
    }
  }

  return results
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_CONFLICTS)
    .map(({ task, reasons }) => ({ task, reasons }));
}
