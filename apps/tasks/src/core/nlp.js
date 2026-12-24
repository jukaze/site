import {
  addDays,
  addMonths,
  addYears,
  formatDateLabel,
  getRecurrenceLabel,
  nextCustomWeekdayDate,
  nextMonthEndDate,
  nextMonthlyDayDate,
  nextRecurringWeekdayDate,
  nextWeekendDate,
  nextYearlyDate,
  toDateStr,
} from './dates.js';

const WEEKDAYS = {
  domingo: 0,
  domingos: 0,
  dom: 0,
  segunda: 1,
  segundas: 1,
  'segunda-feira': 1,
  'segundas-feiras': 1,
  seg: 1,
  terca: 2,
  tercas: 2,
  'terca-feira': 2,
  'tercas-feiras': 2,
  ter: 2,
  quarta: 3,
  quartas: 3,
  'quarta-feira': 3,
  'quartas-feiras': 3,
  qua: 3,
  quinta: 4,
  quintas: 4,
  'quinta-feira': 4,
  'quintas-feiras': 4,
  qui: 4,
  sexta: 5,
  sextas: 5,
  'sexta-feira': 5,
  'sextas-feiras': 5,
  sex: 5,
  sabado: 6,
  sabados: 6,
  sab: 6,
};

const MONTHS = {
  janeiro: 0,
  jan: 0,
  fevereiro: 1,
  fev: 1,
  marco: 2,
  mar: 2,
  abril: 3,
  abr: 3,
  maio: 4,
  mai: 4,
  junho: 5,
  jun: 5,
  julho: 6,
  jul: 6,
  agosto: 7,
  ago: 7,
  setembro: 8,
  set: 8,
  outubro: 9,
  out: 9,
  novembro: 10,
  nov: 10,
  dezembro: 11,
  dez: 11,
};

const WORD_NUMBERS = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezasseis: 16,
  dezessete: 17,
  dezassete: 17,
  dezoito: 18,
  dezenove: 19,
  dezanove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
};

function stripAccentsWithMap(input) {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    out += input[i]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
  return out;
}

function parseQty(token) {
  if (!token) return 1;
  const clean = token.trim().toLowerCase();
  if (/^\d+$/.test(clean)) return Math.max(0, parseInt(clean, 10));
  if (WORD_NUMBERS[clean] != null) return WORD_NUMBERS[clean];
  // Compound numbers like "vinte e um", "trinta e cinco", "cento e vinte"
  const parts = clean.split(/\s+e\s+/);
  if (parts.length > 1) {
    let total = 0;
    for (const part of parts) {
      if (WORD_NUMBERS[part] == null) return 1;
      total += WORD_NUMBERS[part];
    }
    return total > 0 ? total : 1;
  }
  return 1;
}

function addBusinessDays(dateStr, count) {
  let current = dateStr;
  let remaining = Math.max(0, count);
  while (remaining > 0) {
    current = addDays(current, 1);
    const d = new Date(
      Number(current.slice(0, 4)),
      Number(current.slice(5, 7)) - 1,
      Number(current.slice(8, 10))
    );
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) remaining -= 1;
  }
  return current;
}

function nextWeekdayDate(targetDay, forceNextWeek, now) {
  const current = now.getDay();
  let diff = (targetDay - current + 7) % 7;
  if (diff === 0 || forceNextWeek) {
    diff = diff === 0 ? 7 : diff + (forceNextWeek && diff < 7 ? 7 : 0);
    if (forceNextWeek && diff > 13) diff -= 7;
  }
  return toDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff));
}

function removeRanges(original, ranges) {
  if (!ranges.length) return original.trim();
  const sorted = [...ranges].sort((a, b) => b[0] - a[0]);
  let result = original;
  for (const [start, end] of sorted) {
    result = result.slice(0, start) + ' ' + result.slice(end);
  }
  return result
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^(?:para|pra|em|na|no|nas|nos|aos|as|às)\s+/i, '')
    .replace(/\s+(?:para|pra|em|na|no|nas|nos|aos|de)$/i, '')
    .replace(/^[,.;:\s-]+|[,.;:\s-]+$/g, '')
    .trim();
}

const PRIORITY_TOKEN_MAP = {
  1: { level: 1, priority: 'low', label: 'Baixa' },
  2: { level: 2, priority: 'medium', label: 'Média' },
  3: { level: 3, priority: 'high', label: 'Alta' },
};

function getUrlRanges(rawText) {
  const ranges = [];
  const re = /https?:\/\/\S+/gi;
  let m;
  while ((m = re.exec(rawText)) !== null) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

function isInsideRanges(idx, ranges) {
  for (const [s, e] of ranges) {
    if (idx >= s && idx < e) return true;
  }
  return false;
}

/**
 * Extracts inline priority tokens (:1 = low, :2 = medium, :3 = high) from anywhere
 * in raw prompt text without colliding with times like 19:30 or URLs.
 */
export function extractInlinePriority(rawText) {
  const text = String(rawText || '');
  const urlRanges = getUrlRanges(text);
  const re = /:([123])(?![a-zA-Z0-9À-ÿ_])/g;
  const ranges = [];
  const tokens = [];
  let lastPriority = null;
  let lastLabel = null;
  let match;

  while ((match = re.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (isInsideRanges(start, urlRanges)) continue;
    const prev = start > 0 ? text[start - 1] : '';
    if (/\d/.test(prev)) continue;
    // Skip numbered step markers like ":1. item" or ":2) item"
    if (/^[.)]\s/.test(text.slice(end))) continue;
    const info = PRIORITY_TOKEN_MAP[match[1]];
    if (!info) continue;
    ranges.push([start, end]);
    tokens.push({
      start,
      end,
      level: info.level,
      priority: info.priority,
      label: info.label,
      text: match[0],
    });
    lastPriority = info.priority;
    lastLabel = info.label;
  }

  return { priority: lastPriority, label: lastLabel, ranges, tokens };
}

/**
 * Extracts inline hashtags such as #nome-da-tag from raw prompt text.
 * Supports glued syntax like !#teste:2, #a#b, and :2#teste.
 */
export function extractInlineTags(rawText) {
  const text = String(rawText || '');
  const urlRanges = getUrlRanges(text);
  const priorityRanges = extractInlinePriority(text).ranges;
  const re = /(#[a-zA-Z0-9À-ÿ_-]+)/g;
  const tagNames = [];
  const seen = new Set();
  const ranges = [];
  let lastTagEnd = -1;
  let match;

  while ((match = re.exec(text)) !== null) {
    const start = match.index;
    const token = match[1];
    const end = start + token.length;
    if (isInsideRanges(start, urlRanges)) continue;

    const prev = start > 0 ? text[start - 1] : '';
    const precededByPriority = priorityRanges.some(([, pe]) => pe === start);
    const precededByTag = start === lastTagEnd;
    const validBoundary =
      start === 0 || /\s/.test(prev) || prev === '!' || precededByTag || precededByPriority;
    if (!validBoundary) continue;

    const name = token.slice(1).toLowerCase();
    if (!name) continue;
    ranges.push([start, end]);
    lastTagEnd = end;
    if (!seen.has(name)) {
      seen.add(name);
      tagNames.push(name);
    }
  }

  return { tagNames, ranges };
}

/**
 * Checks if raw prompt text contains a leading draft '!' marker (standalone or combined
 * with inline #tags and :1/:2/:3 priority tokens such as !#teste:2 foo, #teste! foo,
 * or :2!#teste foo) to send the task directly to Rascunhos.
 */
export function extractDraftPrefix(rawText) {
  const text = String(rawText || '');
  let cursor = 0;
  let bangRange = null;

  // Walk the leading syntax cluster (whitespace, !+, #tag, :1/:2/:3)
  while (cursor < text.length) {
    const slice = text.slice(cursor);
    const wsMatch = /^\s+/.exec(slice);
    if (wsMatch) {
      cursor += wsMatch[0].length;
      continue;
    }
    const bangMatch = /^(!+)/.exec(slice);
    if (bangMatch) {
      if (!bangRange) {
        bangRange = [cursor, cursor + bangMatch[1].length];
      }
      cursor += bangMatch[1].length;
      continue;
    }
    const tagMatch = /^(#[a-zA-Z0-9À-ÿ_-]+)/.exec(slice);
    if (tagMatch) {
      cursor += tagMatch[1].length;
      continue;
    }
    const prioMatch = /^:([123])(?![a-zA-Z0-9À-ÿ_])/.exec(slice);
    if (prioMatch) {
      cursor += prioMatch[0].length;
      continue;
    }
    break;
  }

  if (!bangRange) {
    return { isDraft: false, range: null, bangRange: null, strippedText: text };
  }

  const strippedText = (text.slice(0, bangRange[0]) + ' ' + text.slice(bangRange[1]))
    .replace(/\s+/g, ' ')
    .trim();

  return {
    isDraft: true,
    range: bangRange,
    bangRange,
    strippedText,
  };
}

function cleanStepTitle(raw, isLast) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[,;:\-\s]+/, '').replace(/[,;\s]+$/, '');
  if (!isLast) {
    s = s.replace(/,?\s+e$/i, '').trim();
  }
  return s.trim();
}

/**
 * Extracts natural-language numbered steps from prompt text, such as:
 * "Lista de compras: 1. 4 ovos, 2. 1 caixa de leite, 3. trigo"
 * Steps are returned sorted ascending by their numeric marker.
 */
export function extractInlineSteps(rawText, preMaskedRanges = null) {
  const text = String(rawText || '');
  if (!text) return { steps: [], range: null, markerRanges: [] };

  const maskRangeLocal = (str, s, e) =>
    str.slice(0, s) + ' '.repeat(Math.max(0, e - s)) + str.slice(e);

  let cleanText = text;
  if (Array.isArray(preMaskedRanges)) {
    for (const [s, e] of preMaskedRanges) {
      cleanText = maskRangeLocal(cleanText, s, e);
    }
  } else {
    const draft = extractDraftPrefix(text);
    if (draft.isDraft && draft.range) {
      cleanText = maskRangeLocal(cleanText, draft.range[0], draft.range[1]);
    }
    const prio = extractInlinePriority(text);
    for (const [s, e] of prio.ranges) {
      cleanText = maskRangeLocal(cleanText, s, e);
    }
    const tags = extractInlineTags(text);
    for (const [s, e] of tags.ranges) {
      cleanText = maskRangeLocal(cleanText, s, e);
    }
  }

  const markerRe = /(?:^|[\s,;:\-–])(\d{1,2})([.)])\s+/g;
  const markers = [];
  let match;
  while ((match = markerRe.exec(cleanText)) !== null) {
    const numStr = match[1];
    const num = parseInt(numStr, 10);
    if (!Number.isInteger(num) || num < 0) continue;
    const numOffset = match[0].indexOf(numStr);
    const tokenStart = match.index + numOffset;
    const bodyStart = match.index + match[0].length;
    markers.push({
      num,
      order: markers.length,
      tokenStart,
      markerEnd: tokenStart + numStr.length + 1,
      bodyStart,
    });
  }

  if (markers.length === 0) {
    return { steps: [], range: null, markerRanges: [] };
  }

  // Require at least 2 numbered items, OR a single "1." explicitly introduced by ":"
  const beforeFirst = cleanText.slice(0, markers[0].tokenStart);
  const introducedByColon = /:\s*$/.test(beforeFirst);
  if (markers.length < 2 && !(markers.length === 1 && markers[0].num === 1 && introducedByColon)) {
    return { steps: [], range: null, markerRanges: [] };
  }

  const parsedItems = [];
  const stepHighlightRanges = [];
  for (let i = 0; i < markers.length; i++) {
    const cur = markers[i];
    const next = markers[i + 1];
    const rawSlice = cleanText.slice(cur.bodyStart, next ? next.tokenStart : cleanText.length);
    const title = cleanStepTitle(rawSlice, i === markers.length - 1);
    if (title) {
      parsedItems.push({ num: cur.num, order: cur.order, title });
      let trimmedSlice = rawSlice.replace(/[,;\s]+$/, '');
      if (i < markers.length - 1) {
        trimmedSlice = trimmedSlice.replace(/,?\s+e$/i, '').replace(/[,;\s]+$/, '');
      }
      const itemEnd = Math.max(cur.markerEnd, cur.bodyStart + trimmedSlice.length);
      stepHighlightRanges.push([cur.tokenStart, itemEnd]);
    }
  }

  if (parsedItems.length === 0) {
    return { steps: [], range: null, markerRanges: [] };
  }
  if (markers.length >= 2 && parsedItems.length < 2) {
    return { steps: [], range: null, markerRanges: [] };
  }

  // Sort by the explicit numeric marker ascending, keeping typing order for ties
  parsedItems.sort((a, b) => (a.num !== b.num ? a.num - b.num : a.order - b.order));

  const sepMatch = /[:\-–]?\s*$/.exec(beforeFirst);
  const rangeStart = sepMatch ? sepMatch.index : markers[0].tokenStart;
  const steps = parsedItems.map((item) => ({
    title: item.title,
    completed: false,
  }));

  return {
    steps,
    range: [rangeStart, text.length],
    markerRanges: stepHighlightRanges,
  };
}

/**
 * Parses Portuguese natural language scheduling expressions and inline #tags from a task prompt.
 * Returns detected dueDate, dueTime, recurrence, tagNames, cleanTitle, isDraftPrefix, and matched snippets.
 */
export function parseNaturalSchedule(rawText, now = new Date(), { ignoreSteps = false } = {}) {
  const text = String(rawText || '');
  const normalized = stripAccentsWithMap(text);
  const today = toDateStr(now);

  let dueDate = null;
  let dueTime = null;
  let recurrence = null;
  const ranges = [];
  const matches = [];

  const maskRange = (str, start, end) =>
    str.slice(0, start) + ' '.repeat(end - start) + str.slice(end);

  let scanBase = normalized;

  // Mask leading ! draft prefix so it is removed from cleanTitle and never interferes with NLP
  const draftPrefix = extractDraftPrefix(text);
  if (draftPrefix.isDraft && draftPrefix.range) {
    ranges.push(draftPrefix.range);
    scanBase = maskRange(scanBase, draftPrefix.range[0], draftPrefix.range[1]);
  }

  // Mask inline :1/:2/:3 priority markers anywhere in the text
  const inlinePriority = extractInlinePriority(text);
  for (const tok of inlinePriority.tokens) {
    ranges.push([tok.start, tok.end]);
    matches.push({ text: tok.text, label: tok.label, kind: 'priority' });
    scanBase = maskRange(scanBase, tok.start, tok.end);
  }

  // Mask inline #tags first so e.g. #hoje or #segunda are never misread as dates
  const inlineTags = extractInlineTags(text);
  for (const [s, e] of inlineTags.ranges) {
    ranges.push([s, e]);
    matches.push({ text: text.slice(s, e), label: text.slice(s, e).toLowerCase(), kind: 'tag' });
    scanBase = maskRange(scanBase, s, e);
  }

  // Extract inline numbered steps ("Lista: 1. ovos, 2. leite") after masking syntax tokens
  const inlineSteps = ignoreSteps
    ? { steps: [], range: null, markerRanges: [] }
    : extractInlineSteps(text, ranges);
  if (inlineSteps.steps.length > 0 && inlineSteps.range) {
    ranges.push(inlineSteps.range);
    matches.push({
      text: text.slice(inlineSteps.range[0], inlineSteps.range[1]).trim(),
      label: `${inlineSteps.steps.length} ${inlineSteps.steps.length === 1 ? 'passo' : 'passos'}`,
      kind: 'steps',
    });
    scanBase = maskRange(scanBase, inlineSteps.range[0], inlineSteps.range[1]);
  }

  const record = (match, label, kind) => {
    const start = match.index;
    const end = start + match[0].length;
    ranges.push([start, end]);
    matches.push({ text: text.slice(start, end).trim(), label, kind });
  };

  // --- Recurrence (specific natural-language patterns first) ---
  const QTY_TOKEN =
    '\\d+|(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cento)\\s+e\\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete|dezoito|dezenove|dezanove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete|dezoito|dezenove|dezanove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem';

  const MONTH_NAMES =
    'janeiro|jan|fevereiro|fev|marco|mar|abril|abr|maio|mai|junho|jun|julho|jul|agosto|ago|setembro|set|outubro|out|novembro|nov|dezembro|dez';

  const WEEKDAY_NAMES =
    'domingos?|dom|segundas?(?:-feiras?)?|seg|tercas?(?:-feiras?)?|ter|quartas?(?:-feiras?)?|qua|quintas?(?:-feiras?)?|qui|sextas?(?:-feiras?)?|sex|sabados?|sab';

  const recRules = [
    // Yearly on specific date: "todo dia 10 de março", "todo ano em 15/08", "todo 25 de dezembro"
    {
      re: new RegExp(
        `\\b(?:todo\\s+ano\\s+(?:no\\s+dia\\s+|dia\\s+|em\\s+)|(?:todo|toda)\\s+(?:o\\s+)?(?:dia\\s+)?|anualmente\\s+(?:no\\s+dia\\s+|dia\\s+|em\\s+))(\\d{1,2})\\s+de\\s+(${MONTH_NAMES})\\b`,
        'i'
      ),
      resolve: (m) => {
        const day = parseInt(m[1], 10);
        const month = MONTHS[m[2].toLowerCase()];
        if (day < 1 || day > 31 || month == null) return null;
        return {
          recurrence: { type: 'yearly', month, dayOfMonth: day },
          dueDate: nextYearlyDate(month, day, now),
        };
      },
    },
    {
      re: /\b(?:todo\s+ano|anualmente)\s+(?:no\s+dia\s+|dia\s+|em\s+)(\d{1,2})\/(\d{1,2})\b/i,
      resolve: (m) => {
        const day = parseInt(m[1], 10);
        const month = parseInt(m[2], 10) - 1;
        if (day < 1 || day > 31 || month < 0 || month > 11) return null;
        return {
          recurrence: { type: 'yearly', month, dayOfMonth: day },
          dueDate: nextYearlyDate(month, day, now),
        };
      },
    },
    // Monthly on specific day: "todo dia 5", "dia 10 de todo mês", "mensalmente no dia 15", "todo mês dia 20"
    {
      re: /\b(?:(?:para\s+o\s+|no\s+)?dia\s+(\d{1,2})\s+(?:de\s+)?(?:todo|cada)\s+mes|(?:todo|toda|cada)\s+(?:o\s+)?dia\s+(\d{1,2})|(?:todo\s+mes|mensalmente)\s+(?:no\s+|para\s+o\s+)?dia\s+(\d{1,2}))\b/i,
      resolve: (m) => {
        const day = parseInt(m[1] || m[2] || m[3], 10);
        if (!Number.isInteger(day) || day < 1 || day > 31) return null;
        return {
          recurrence: { type: 'monthly', dayOfMonth: day },
          dueDate: nextMonthlyDayDate(day, now),
        };
      },
    },
    // Interval recurrence: "a cada 3 dias", "de 2 em 2 semanas", "a cada 2 meses", "toda segunda semana"
    {
      re: new RegExp(
        `\\b(?:a\\s+cada\\s+(${QTY_TOKEN})\\s+(dias?|semanas?|mes(?:es)?)|de\\s+(${QTY_TOKEN})\\s+em\\s+(?:${QTY_TOKEN})\\s+(dias?|semanas?|mes(?:es)?))\\b`,
        'i'
      ),
      resolve: (m) => {
        const qty = Math.min(365, Math.max(1, parseQty(m[1] || m[3])));
        const unit = (m[2] || m[4] || '').toLowerCase();
        if (unit.startsWith('dia')) {
          return { recurrence: qty === 1 ? { type: 'daily' } : { type: 'every_n_days', interval: qty } };
        }
        if (unit.startsWith('semana')) {
          return { recurrence: qty === 1 ? { type: 'weekly' } : { type: 'every_n_weeks', interval: qty } };
        }
        if (unit.startsWith('mes')) {
          return { recurrence: qty === 1 ? { type: 'monthly' } : { type: 'every_n_months', interval: qty } };
        }
        return null;
      },
    },
    // Weekends: "todo fim de semana", "todos os finais de semana", "nos fins de semana"
    {
      re: /\b(?:todo\s+(?:os?\s+)?(?:fim|final|finais|fins)\s+de\s+semana|todos\s+os\s+(?:finais|fins)\s+de\s+semana|(?:nos?|aos?)\s+(?:finais|fins)\s+de\s+semana)\b/i,
      resolve: () => ({
        recurrence: { type: 'weekends' },
        dueDate: nextWeekendDate(now),
      }),
    },
    // Period boundary recurrence: "todo início de semana", "todo fim de mês", "no início de todo mês", "todo fim de ano", etc.
    {
      re: /\b(?:(?:para|pra)\s+)?(?:(?:no|ao|em)\s+)?(?:(?:todo|toda|cada|a\s+cada)\s+(?:o\s+|a\s+)?(?:inicio|comeco)\s+(?:de|da)\s+semana|(?:inicio|comeco)\s+(?:de\s+)?(?:toda|cada)\s+(?:a\s+)?semana)\b/i,
      resolve: () => ({
        recurrence: { type: 'weekly', weekday: 1, anchor: 'week_start' },
        dueDate: nextRecurringWeekdayDate(1, now),
      }),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:(?:no|ao|em)\s+)?(?:(?:todo|toda|cada|a\s+cada)\s+(?:o\s+|a\s+)?(?:(?:inicio|comeco)\s+(?:de|do)|primeiro\s+dia\s+(?:de|do))\s+mes|(?:(?:inicio|comeco)|primeiro\s+dia)\s+(?:de\s+)?(?:todo|cada)\s+(?:o\s+)?mes)\b/i,
      resolve: () => ({
        recurrence: { type: 'monthly', dayOfMonth: 1, anchor: 'month_start' },
        dueDate: nextMonthlyDayDate(1, now),
      }),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:(?:no|ao|em)\s+)?(?:(?:todo|toda|cada|a\s+cada)\s+(?:o\s+)?(?:(?:fim|final)\s+(?:de|do)|ultimo\s+dia\s+(?:de|do))\s+mes|(?:(?:fim|final)|ultimo\s+dia)\s+(?:de\s+)?(?:todo|cada)\s+(?:o\s+)?mes)\b/i,
      resolve: () => ({
        recurrence: { type: 'monthly', dayOfMonth: 31, anchor: 'month_end' },
        dueDate: nextMonthEndDate(now, 0),
      }),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:(?:no|ao|em)\s+)?(?:(?:todo|toda|cada|a\s+cada)\s+(?:o\s+)?(?:inicio|comeco)\s+(?:de|do)\s+ano|(?:inicio|comeco)\s+(?:de\s+)?(?:todo|cada)\s+(?:o\s+)?ano)\b/i,
      resolve: () => ({
        recurrence: { type: 'yearly', month: 0, dayOfMonth: 1, anchor: 'year_start' },
        dueDate: nextYearlyDate(0, 1, now),
      }),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:(?:no|ao|em)\s+)?(?:(?:todo|toda|cada|a\s+cada)\s+(?:o\s+)?(?:fim|final)\s+(?:de|do)\s+ano|(?:fim|final)\s+(?:de\s+)?(?:todo|cada)\s+(?:o\s+)?ano)\b/i,
      resolve: () => ({
        recurrence: { type: 'yearly', month: 11, dayOfMonth: 31, anchor: 'year_end' },
        dueDate: nextYearlyDate(11, 31, now),
      }),
    },
    // Custom arbitrary multiple weekdays recurrence: "segunda, quarta e sexta", "nas terças, quintas e sábados", "de segunda a sexta"
    {
      re: new RegExp(
        `\\b(?:(?:todas\\s+as|todos\\s+os|nas|nos|aos|de|todo|toda|cada|a\\s+cada)\\s+)?((?:${WEEKDAY_NAMES})(?:\\s*(?:,|e|a|ate|–|-)\\s*(?:${WEEKDAY_NAMES}))+)\\b`,
        'i'
      ),
      resolve: (m) => {
        const str = m[1].toLowerCase();
        const foundDays = new Set();
        const rangeMatch = new RegExp(
          `^(${WEEKDAY_NAMES})\\s*(?:a|ate|–|-)\\s*(${WEEKDAY_NAMES})$`,
          'i'
        ).exec(str.trim());
        if (rangeMatch) {
          const startDay = WEEKDAYS[rangeMatch[1].toLowerCase()];
          const endDay = WEEKDAYS[rangeMatch[2].toLowerCase()];
          if (startDay != null && endDay != null && startDay !== endDay) {
            let cur = startDay;
            let guard = 0;
            while (guard < 7) {
              foundDays.add(cur);
              if (cur === endDay) break;
              cur = (cur + 1) % 7;
              guard += 1;
            }
          }
        } else {
          const tokenRe = new RegExp(`\\b(${WEEKDAY_NAMES})\\b`, 'gi');
          let tok;
          while ((tok = tokenRe.exec(str)) !== null) {
            const val = WEEKDAYS[tok[1].toLowerCase()];
            if (val != null) foundDays.add(val);
          }
        }
        const days = [...foundDays].sort((a, b) => a - b);
        if (days.length <= 1) return null;
        return {
          recurrence: { type: 'custom_weekdays', days },
          dueDate: nextCustomWeekdayDate(days, now),
        };
      },
    },
    // Specific weekday recurrence: "todo domingo", "toda segunda-feira", "todas as quartas", "todos os sábados"
    {
      re: new RegExp(
        `\\b(?:todo\\s+o|todos\\s+os|toda\\s+a|todas\\s+as|todo|toda|cada|aos|as)\\s+(${WEEKDAY_NAMES})\\b`,
        'i'
      ),
      resolve: (m) => {
        const wd = WEEKDAYS[m[1].toLowerCase()];
        if (wd == null) return null;
        return {
          recurrence: { type: 'weekly', weekday: wd },
          dueDate: nextRecurringWeekdayDate(wd, now),
        };
      },
    },
    // Generic recurrence phrases
    { re: /\b(?:todo\s+(?:os\s+)?dias?|todos\s+os\s+dias|diariamente)\b/i, resolve: () => ({ recurrence: { type: 'daily' } }) },
    { re: /\b(?:(?:nos|em|todos\s+os)\s+)?dias\s+uteis\b/i, type: 'weekdays', resolve: () => ({ recurrence: { type: 'weekdays' } }) },
    { re: /\b(?:toda\s+semana|semanalmente|todas\s+as\s+semanas)\b/i, resolve: () => ({ recurrence: { type: 'weekly' } }) },
    { re: /\b(?:todo\s+mes|mensalmente|todos\s+os\s+meses)\b/i, resolve: () => ({ recurrence: { type: 'monthly' } }) },
    { re: /\b(?:todo\s+ano|anualmente|todos\s+os\s+anos)\b/i, resolve: () => ({ recurrence: { type: 'yearly' } }) },
  ];

  for (const rule of recRules) {
    const m = rule.re.exec(scanBase);
    if (m) {
      if (rule.type === 'weekdays') {
        const before = scanBase.slice(Math.max(0, m.index - 40), m.index);
        if (/(?:daqui(?:\s+(?:a|ha))?|dentro\s+de|em)\s+(?:uns?\s+|umas?\s+)?(?:\d+|[a-z]+(?:\s+e\s+[a-z]+)?)\s*$/i.test(before)) {
          continue;
        }
      }
      const res = rule.resolve(m);
      if (!res || !res.recurrence) continue;
      recurrence = res.recurrence;
      if (res.dueDate) dueDate = res.dueDate;
      record(m, getRecurrenceLabel(recurrence), 'recurrence');
      break;
    }
  }

  // Build masked copy so date/time rules don't double-match consumed tokens
  let scan = normalized;
  for (const [s, e] of ranges) scan = maskRange(scan, s, e);

  // --- Relative time offsets ("em 30 minutos", "daqui 1 hora", "daqui a meia hora", "em 1 hora e meia", "em 1h30") ---
  const REL_PREFIX =
    '(?:(?:para|pra)\\s+)?(?:daqui\\s+(?:a|ha)\\s+|daqui\\s+|em\\s+|dentro\\s+de\\s+)(?:uns?\\s+|umas?\\s+)?';
  const addMinutesFromNow = (minutesToAdd) => {
    const target = new Date(now.getTime() + minutesToAdd * 60 * 1000);
    return {
      date: toDateStr(target),
      time: `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`,
    };
  };

  const relativeTimeHandlers = [
    {
      re: new RegExp(
        `\\b${REL_PREFIX}(${QTY_TOKEN})\\s*(?:horas?|hrs?|h)\\s+e\\s+(meia|${QTY_TOKEN})(?:\\s*(?:minutos?|mins?))?\\b`,
        'i'
      ),
      resolve: (m) => {
        const hrs = parseQty(m[1]);
        const extraRaw = m[2].toLowerCase();
        const mins = extraRaw === 'meia' ? 30 : parseQty(extraRaw);
        const total = hrs * 60 + mins;
        if (!Number.isFinite(total) || total <= 0) return null;
        return addMinutesFromNow(total);
      },
    },
    {
      re: new RegExp(`\\b${REL_PREFIX}(\\d{1,3})\\s*h\\s*(\\d{1,2})\\b`, 'i'),
      resolve: (m) => {
        const hrs = parseInt(m[1], 10);
        const mins = parseInt(m[2], 10);
        if (mins > 59) return null;
        const total = hrs * 60 + mins;
        if (total <= 0) return null;
        return addMinutesFromNow(total);
      },
    },
    {
      re: new RegExp(`\\b${REL_PREFIX}meia\\s+hora\\b`, 'i'),
      resolve: () => addMinutesFromNow(30),
    },
    {
      re: new RegExp(`\\b${REL_PREFIX}(${QTY_TOKEN})\\s*(minutos?|mins?|horas?|hrs?|h)\\b`, 'i'),
      resolve: (m) => {
        const qty = parseQty(m[1]);
        const unit = m[2].toLowerCase();
        if (!Number.isFinite(qty) || qty <= 0) return null;
        const minutesToAdd = unit.startsWith('min') ? qty : qty * 60;
        return addMinutesFromNow(minutesToAdd);
      },
    },
  ];

  let relativeTimeMatched = false;
  for (const h of relativeTimeHandlers) {
    const m = h.re.exec(scan);
    if (m) {
      const resolved = h.resolve(m);
      if (resolved) {
        dueDate = resolved.date;
        dueTime = resolved.time;
        relativeTimeMatched = true;
        const label =
          resolved.date === today ? resolved.time : formatDateLabel(resolved.date, resolved.time);
        record(m, label, 'time');
        scan = maskRange(scan, m.index, m.index + m[0].length);
        break;
      }
    }
  }

  // --- Dates (ordered from most specific to least specific) ---
  const dateHandlers = [
    {
      re: /\b(?:(?:para|pra)\s+)?depois\s+de\s+amanha\b/i,
      resolve: () => addDays(today, 2),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:daqui\s+(?:a|ha)\s+|daqui\s+|em\s+|dentro\s+de\s+)(?:uma?\s+)?quinzena\b/i,
      resolve: () => addDays(today, 15),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:daqui\s+(?:a|ha)\s+|daqui\s+|em\s+|dentro\s+de\s+)meio\s+mes\b/i,
      resolve: () => addDays(today, 15),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?(?:daqui\s+(?:a|ha)\s+|daqui\s+|em\s+|dentro\s+de\s+)(?:uns?\s+|umas?\s+)?(\d+|(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cento)\s+e\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete|dezoito|dezenove|dezanove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete|dezoito|dezenove|dezanove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem)\s+(dias?\s+uteis|dias?|semanas?|mes(?:es)?|bimestres?|trimestres?|semestres?|anos?)\b/i,
      resolve: (m) => {
        const qty = parseQty(m[1]);
        const unit = m[2].replace(/\s+/g, ' ');
        if (unit.includes('uteis')) return addBusinessDays(today, qty);
        if (unit.startsWith('dia')) return addDays(today, qty);
        if (unit.startsWith('semana')) return addDays(today, qty * 7);
        if (unit.startsWith('bimestre')) return addMonths(today, qty * 2);
        if (unit.startsWith('trimestre')) return addMonths(today, qty * 3);
        if (unit.startsWith('semestre')) return addMonths(today, qty * 6);
        if (unit.startsWith('mes')) return addMonths(today, qty);
        if (unit.startsWith('ano')) return addYears(today, qty);
        return today;
      },
    },
    // Period boundary one-off dates ("início da semana", "fim do mês", "início do próximo mês", etc.)
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+d(?:a|esta|essa)\s+semana\b/i,
      resolve: () => nextRecurringWeekdayDate(1, now),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+da\s+(?:proxima\s+semana|semana\s+que\s+vem)\b/i,
      resolve: () => {
        const diff = (8 - now.getDay()) % 7 || 7;
        return addDays(today, diff);
      },
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:fim|final)\s+d(?:a|o)\s+(?:proxima\s+semana|semana\s+que\s+vem)\b/i,
      resolve: () => {
        const diffToNextMon = (8 - now.getDay()) % 7 || 7;
        return addDays(today, diffToNextMon + 4);
      },
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:fim|final)\s+de\s+semana(?:\s+que\s+vem)?\b|\b(?:(?:para|pra|no)\s+)?(?:proximo\s+)?(?:fim|final)\s+de\s+semana\b/i,
      resolve: (m) => {
        const sat = nextWeekendDate(now);
        if (/proxima|proximo|que\s+vem/i.test(m[0])) {
          return addDays(sat, 7);
        }
        return sat;
      },
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:fim|final)\s+d(?:a|esta|essa)\s+semana\b/i,
      resolve: () => nextRecurringWeekdayDate(5, now),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+do\s+(?:proximo\s+mes|mes\s+que\s+vem)\b/i,
      resolve: () => toDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 1)),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+d(?:o|este|esse)\s+mes\b/i,
      resolve: () => nextMonthlyDayDate(1, now),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:(?:fim|final)|ultimo\s+dia)\s+do\s+(?:proximo\s+mes|mes\s+que\s+vem)\b/i,
      resolve: () => nextMonthEndDate(now, 1),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:(?:fim|final)|ultimo\s+dia)\s+d(?:o|este|esse)\s+mes\b/i,
      resolve: () => nextMonthEndDate(now, 0),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+do\s+(?:proximo\s+ano|ano\s+que\s+vem)\b/i,
      resolve: () => toDateStr(new Date(now.getFullYear() + 1, 0, 1)),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:inicio|comeco)\s+d(?:o|este|esse)\s+ano\b/i,
      resolve: () => nextYearlyDate(0, 1, now),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:fim|final)\s+do\s+(?:proximo\s+ano|ano\s+que\s+vem)\b/i,
      resolve: () => toDateStr(new Date(now.getFullYear() + 1, 11, 31)),
    },
    {
      re: /\b(?:(?:para|pra|no|na|em|ao)\s+)?(?:o\s+)?(?:fim|final)\s+d(?:o|este|esse)\s+ano\b/i,
      resolve: () => nextYearlyDate(11, 31, now),
    },
    {
      re: /\b(?:(?:para|pra|na)\s+)?(?:semana\s+que\s+vem|proxima\s+semana)\b/i,
      resolve: () => addDays(today, 7),
    },
    {
      re: /\b(?:(?:para|pra|no)\s+)?(?:mes\s+que\s+vem|proximo\s+mes)\b/i,
      resolve: () => addMonths(today, 1),
    },
    {
      re: /\b(?:(?:para|pra|no)\s+)?(?:ano\s+que\s+vem|proximo\s+ano)\b/i,
      resolve: () => addYears(today, 1),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?amanha\b/i,
      resolve: () => addDays(today, 1),
    },
    {
      re: /\b(?:(?:para|pra)\s+)?hoje\b/i,
      resolve: () => today,
    },
    {
      re: /\bontem\b/i,
      resolve: () => addDays(today, -1),
    },
    {
      re: /\b(?:(?:para|pra|na|no|em)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i,
      resolve: (m) => {
        const day = parseInt(m[1], 10);
        const month = parseInt(m[2], 10);
        if (day < 1 || day > 31 || month < 1 || month > 12) return null;
        let year = m[3] ? parseInt(m[3], 10) : now.getFullYear();
        if (year < 100) year += 2000;
        let candidate = toDateStr(new Date(year, month - 1, day));
        if (!m[3] && candidate < today) {
          candidate = toDateStr(new Date(year + 1, month - 1, day));
        }
        return candidate;
      },
    },
    {
      re: /\b(?:(?:para|pra|dia|no\s+dia)\s+)?(\d{1,2})\s+de\s+(janeiro|jan|fevereiro|fev|marco|mar|abril|abr|maio|mai|junho|jun|julho|jul|agosto|ago|setembro|set|outubro|out|novembro|nov|dezembro|dez)(?:\s+de\s+(\d{4}))?\b/i,
      resolve: (m) => {
        const day = parseInt(m[1], 10);
        const monthIdx = MONTHS[m[2].toLowerCase()];
        if (day < 1 || day > 31 || monthIdx == null) return null;
        const year = m[3] ? parseInt(m[3], 10) : now.getFullYear();
        let candidate = toDateStr(new Date(year, monthIdx, day));
        if (!m[3] && candidate < today) {
          candidate = toDateStr(new Date(year + 1, monthIdx, day));
        }
        return candidate;
      },
    },
    {
      re: /\b(?:(?:para|pra|na|no)\s+)?(?:(proxima|proximo)\s+)?(segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado|domingo)(?:\s+que\s+vem)?\b/i,
      resolve: (m) => {
        const wd = WEEKDAYS[m[2].toLowerCase()];
        if (wd == null) return null;
        const forceNext = Boolean(m[1]) || /que\s+vem/i.test(m[0]);
        return nextWeekdayDate(wd, forceNext, now);
      },
    },
    {
      re: /\b(?:para\s+o\s+|no\s+|para\s+)?dia\s+(\d{1,2})\b/i,
      resolve: (m) => {
        const day = parseInt(m[1], 10);
        if (day < 1 || day > 31) return null;
        const maxThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        let target = new Date(now.getFullYear(), now.getMonth(), Math.min(day, maxThisMonth));
        if (toDateStr(target) < today) {
          const maxNext = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
          target = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(day, maxNext));
        }
        return toDateStr(target);
      },
    },
  ];

  if (!relativeTimeMatched) {
    for (const h of dateHandlers) {
      const m = h.re.exec(scan);
      if (m) {
        const resolved = h.resolve(m);
        if (resolved) {
          dueDate = resolved;
          record(m, formatDateLabel(resolved), 'date');
          scan = maskRange(scan, m.index, m.index + m[0].length);
          break;
        }
      }
    }
  }

  // --- Times ---
  const timeHandlers = [
    {
      re: /\b(?:as|às|a)?\s*(\d{1,2}):(\d{2})\b/i,
      resolve: (m) => {
        const hh = parseInt(m[1], 10);
        const mm = parseInt(m[2], 10);
        if (hh > 23 || mm > 59) return null;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      },
    },
    {
      re: /\b(?:as\s+)?(\d{1,2})\s*h(?:\s*(\d{2}))?(?:\s*(?:horas?|hrs?))?\b/i,
      resolve: (m) => {
        const hh = parseInt(m[1], 10);
        const mm = m[2] ? parseInt(m[2], 10) : 0;
        if (hh > 23 || mm > 59) return null;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      },
    },
    {
      re: /\b(?:ao\s+)?meio[- ]dia\b/i,
      resolve: () => '12:00',
    },
    {
      re: /\b(?:a\s+)?meia[- ]noite\b/i,
      resolve: () => '00:00',
    },
    {
      re: /\b(?:de|pela)\s+manha\b/i,
      resolve: () => '09:00',
    },
    {
      re: /\b(?:a|de|pela)\s+tarde\b/i,
      resolve: () => '14:00',
    },
    {
      re: /\b(?:a|de|pela)\s+noite\b/i,
      resolve: () => '20:00',
    },
  ];

  if (!relativeTimeMatched) {
    for (const h of timeHandlers) {
      const m = h.re.exec(scan);
      if (m) {
        const resolved = h.resolve(m);
        if (resolved) {
          dueTime = resolved;
          record(m, resolved, 'time');
          break;
        }
      }
    }
  }

  const cleanTitle = removeRanges(text, ranges);

  return {
    dueDate,
    dueTime,
    recurrence,
    priority: inlinePriority.priority,
    priorityLabel: inlinePriority.label,
    tagNames: inlineTags.tagNames,
    steps: inlineSteps.steps,
    stepMarkerRanges: inlineSteps.markerRanges,
    isDraftPrefix: draftPrefix.isDraft,
    cleanTitle: cleanTitle || draftPrefix.strippedText.trim() || text.trim(),
    matches,
    hasDetection: Boolean(
      dueDate ||
        dueTime ||
        recurrence ||
        inlinePriority.priority ||
        inlineTags.tagNames.length ||
        inlineSteps.steps.length ||
        draftPrefix.isDraft
    ),
  };
}
