// Motor seguro de avaliação de fórmulas de planilha (parser recursivo, sem eval)

export function colToIndex(letters) {
  let idx = 0;
  const upper = String(letters).toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function indexToCol(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function cellKey(r, c) {
  return `${indexToCol(c)}${r + 1}`;
}

export function parseCellRef(ref) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(ref || '').trim());
  if (!m) return null;
  return { c: colToIndex(m[1]), r: parseInt(m[2], 10) - 1 };
}

export function parseRangeRef(rangeStr, sheetBounds = null) {
  const str = String(rangeStr || '').trim();
  const parts = str.split(':');
  if (parts.length === 1) {
    const p = parseCellRef(parts[0]);
    return p ? { r1: p.r, c1: p.c, r2: p.r, c2: p.c } : null;
  }
  if (parts.length === 2) {
    const a = parseCellRef(parts[0]);
    const b = parseCellRef(parts[1]);
    if (a && b) {
      return {
        r1: Math.min(a.r, b.r),
        c1: Math.min(a.c, b.c),
        r2: Math.max(a.r, b.r),
        c2: Math.max(a.c, b.c),
      };
    }
    // Intervalo de colunas inteiras (ex: A:C ou $B:$D)
    const colA = /^\$?([A-Za-z]{1,3})$/.exec(parts[0].trim());
    const colB = /^\$?([A-Za-z]{1,3})$/.exec(parts[1].trim());
    if (colA && colB) {
      const c1 = colToIndex(colA[1]);
      const c2 = colToIndex(colB[1]);
      const maxR = Math.max(0, (sheetBounds?.rows || 100) - 1);
      return { r1: 0, c1: Math.min(c1, c2), r2: maxR, c2: Math.max(c1, c2) };
    }
    // Intervalo de linhas inteiras (ex: 1:5)
    const rowA = /^\$?(\d+)$/.exec(parts[0].trim());
    const rowB = /^\$?(\d+)$/.exec(parts[1].trim());
    if (rowA && rowB) {
      const r1 = parseInt(rowA[1], 10) - 1;
      const r2 = parseInt(rowB[1], 10) - 1;
      const maxC = Math.max(0, (sheetBounds?.cols || 26) - 1);
      return { r1: Math.min(r1, r2), c1: 0, r2: Math.max(r1, r2), c2: maxC };
    }
  }
  return null;
}

export function rangeToString(r1, c1, r2, c2) {
  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);
  const a = cellKey(minR, minC);
  const b = cellKey(maxR, maxC);
  return a === b ? a : `${a}:${b}`;
}

export function extractRefsFromFormula(formula) {
  if (typeof formula !== 'string' || !formula.startsWith('=')) return [];
  const refs = [];
  const re = /(?:'((?:[^']|'')+)'!|([A-Za-zÀ-ÿ0-9_.]+)!)?(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)/g;
  let m;
  while ((m = re.exec(formula)) !== null) {
    const rawSheet = m[1] ? m[1].replace(/''/g, "'") : (m[2] || null);
    refs.push({
      raw: m[0],
      sheetName: rawSheet,
      range: m[3],
    });
  }
  return refs;
}

// Conversão de datas seriais do Excel (sistema 1900 com bug do ano bissexto de 1900)
const EXCEL_EPOCH_OFFSET = 25569; // 1970-01-01 em serial Excel

export function excelSerialToDate(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial)) return null;
  let adj = serial;
  if (adj > 0 && adj < 60) {
    // Antes de 01/03/1900 no calendário Excel (sem 29/02/1900 fictício)
    adj += 1;
  }
  const ms = Math.round((adj - EXCEL_EPOCH_OFFSET) * 86400 * 1000);
  return new Date(ms);
}

export function dateToExcelSerial(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return NaN;
  const utcMs = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds()
  );
  let serial = utcMs / (86400 * 1000) + EXCEL_EPOCH_OFFSET;
  if (serial < 60) serial -= 1;
  return serial;
}

function pad2(n) {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function formatUtcDate(d) {
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

function formatUtcTime(d) {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

function parseDateInput(v) {
  if (v instanceof Date) return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return excelSerialToDate(v);
  }
  const s = String(v ?? '').trim();
  if (!s) return null;
  // dd/mm/yyyy [hh:mm[:ss]]
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (br) {
    let year = parseInt(br[3], 10);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const month = parseInt(br[2], 10) - 1;
    const day = parseInt(br[1], 10);
    const hr = br[4] ? parseInt(br[4], 10) : 0;
    const mn = br[5] ? parseInt(br[5], 10) : 0;
    const sc = br[6] ? parseInt(br[6], 10) : 0;
    return new Date(Date.UTC(year, month, day, hr, mn, sc));
  }
  // yyyy-mm-dd
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (iso) {
    return new Date(
      Date.UTC(
        parseInt(iso[1], 10),
        parseInt(iso[2], 10) - 1,
        parseInt(iso[3], 10),
        iso[4] ? parseInt(iso[4], 10) : 0,
        iso[5] ? parseInt(iso[5], 10) : 0,
        iso[6] ? parseInt(iso[6], 10) : 0
      )
    );
  }
  const num = toNumber(s);
  if (!Number.isNaN(num)) return excelSerialToDate(num);
  return null;
}

export const NUMBER_FORMATS = [
  { id: 'auto', label: 'Automático', shortLabel: 'Automático', defaultDecimals: undefined },
  { id: 'number', label: 'Número (1.234,56)', shortLabel: 'Número', defaultDecimals: 2 },
  { id: 'integer', label: 'Inteiro (1.235)', shortLabel: 'Inteiro', defaultDecimals: 0 },
  { separator: true },
  { id: 'currency_brl', label: 'Moeda R$ (R$ 1.234,56)', shortLabel: 'Moeda R$', defaultDecimals: 2 },
  { id: 'currency_usd', label: 'Dólar US$ (US$ 1.234,56)', shortLabel: 'Dólar US$', defaultDecimals: 2 },
  { id: 'currency_eur', label: 'Euro € (€ 1.234,56)', shortLabel: 'Euro €', defaultDecimals: 2 },
  { id: 'currency_gbp', label: 'Libra £ (£ 1.234,56)', shortLabel: 'Libra £', defaultDecimals: 2 },
  { id: 'accounting', label: 'Contábil R$ (R$ 1.234,56)', shortLabel: 'Contábil', defaultDecimals: 2 },
  { separator: true },
  { id: 'percent', label: 'Porcentagem (12,50%)', shortLabel: 'Porcentagem', defaultDecimals: 2 },
  { id: 'scientific', label: 'Científico (1,23e+3)', shortLabel: 'Científico', defaultDecimals: 2 },
  { separator: true },
  { id: 'date', label: 'Data (dd/mm/aaaa)', shortLabel: 'Data', defaultDecimals: undefined },
  { id: 'datetime', label: 'Data e hora (dd/mm/aaaa hh:mm)', shortLabel: 'Data/Hora', defaultDecimals: undefined },
  { id: 'time', label: 'Hora (hh:mm)', shortLabel: 'Hora', defaultDecimals: undefined },
  { id: 'text', label: 'Texto (@)', shortLabel: 'Texto', defaultDecimals: undefined },
];

const intlCache = new Map();
function getNumberFormatter(locale, options) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let fmt = intlCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, options);
    intlCache.set(key, fmt);
  }
  return fmt;
}

export function formatNumberValue(val, style = {}) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return String(val ?? '');
  const fmt = style?.numFormat || 'auto';
  const dec = Number.isInteger(style?.decimals) ? Math.max(0, Math.min(8, style.decimals)) : undefined;

  switch (fmt) {
    case 'number': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'integer': {
      const d = dec ?? 0;
      return getNumberFormatter('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'currency_brl': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'currency_usd': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'currency_eur': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'currency_gbp': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { style: 'currency', currency: 'GBP', minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'accounting': {
      const d = dec ?? 2;
      const cur = style?.currencyCode || 'BRL';
      const formatted = getNumberFormatter('pt-BR', {
        style: 'currency',
        currency: cur,
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      }).format(Math.abs(val));
      return val < 0 ? `(${formatted})` : formatted;
    }
    case 'percent': {
      const d = dec ?? 2;
      return getNumberFormatter('pt-BR', { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(val);
    }
    case 'scientific': {
      const d = dec ?? 2;
      return val.toExponential(d).replace('.', ',');
    }
    case 'date': {
      const d = excelSerialToDate(val);
      return d ? formatUtcDate(d) : String(val);
    }
    case 'datetime': {
      const d = excelSerialToDate(val);
      return d ? `${formatUtcDate(d)} ${formatUtcTime(d)}` : String(val);
    }
    case 'time': {
      const frac = ((val % 1) + 1) % 1;
      const totalMin = Math.round(frac * 24 * 60);
      const hh = Math.floor(totalMin / 60) % 24;
      const mm = totalMin % 60;
      return `${pad2(hh)}:${pad2(mm)}`;
    }
    case 'auto':
    default:
      if (dec !== undefined) {
        return getNumberFormatter('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(val);
      }
      return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(4)));
  }
}

export function parseFormattedNumber(v) {
  return toNumber(v);
}

function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return NaN;

  let s = String(v).trim();
  if (!s) return NaN;

  let isPct = false;
  if (s.endsWith('%')) {
    isPct = true;
    s = s.slice(0, -1).trim();
  }

  let negParen = false;
  if (/^\(.*\)$/.test(s)) {
    negParen = true;
    s = s.slice(1, -1).trim();
  }

  let negSign = false;
  if (s.startsWith('-')) {
    negSign = true;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim();
  }

  s = s.replace(/^(?:R\$|US\$|EUR|BRL|USD|GBP|[$€£])\s*/i, '');
  if (s.startsWith('-')) {
    negSign = !negSign;
    s = s.slice(1).trim();
  }

  s = s.replace(/\s+/g, '');
  if (!s) return NaN;

  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    // 1.234.567 sem decimais -> não tratar como 1.234567 se tiver >=2 blocos de .000
    if ((s.match(/\./g) || []).length >= 2) {
      s = s.replace(/\./g, '');
    }
  } else {
    s = s.replace(',', '.');
  }

  if (!/^\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(s)) return NaN;
  let n = parseFloat(s);
  if (negParen || negSign) n = -n;
  if (isPct) n = n / 100;
  return n;
}

function normalizeFuncName(name) {
  let up = String(name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Remove prefixos internos do Excel (_xlfn., _xlpm., _xlws.)
  up = up.replace(/^(?:_XLFN\.|_XLPM\.|_XLWS\.)+/g, '');

  const map = {
    SOMA: 'SUM',
    SUM: 'SUM',
    MEDIA: 'AVERAGE',
    AVERAGE: 'AVERAGE',
    AVG: 'AVERAGE',
    MIN: 'MIN',
    MINIMO: 'MIN',
    MAX: 'MAX',
    MAXIMO: 'MAX',
    'CONT.NUM': 'COUNT',
    CONTNUM: 'COUNT',
    COUNT: 'COUNT',
    'CONT.VALORES': 'COUNTA',
    CONTVALORES: 'COUNTA',
    COUNTA: 'COUNTA',
    'CONTAR.VAZIO': 'COUNTBLANK',
    COUNTBLANK: 'COUNTBLANK',
    SOMASE: 'SUMIF',
    SUMIF: 'SUMIF',
    SOMASES: 'SUMIFS',
    SUMIFS: 'SUMIFS',
    'CONT.SE': 'COUNTIF',
    COUNTIF: 'COUNTIF',
    'CONT.SES': 'COUNTIFS',
    COUNTIFS: 'COUNTIFS',
    MEDIASE: 'AVERAGEIF',
    AVERAGEIF: 'AVERAGEIF',
    MEDIASES: 'AVERAGEIFS',
    AVERAGEIFS: 'AVERAGEIFS',
    SOMARPRODUTO: 'SUMPRODUCT',
    SUMPRODUCT: 'SUMPRODUCT',
    MED: 'MEDIAN',
    MEDIAN: 'MEDIAN',
    DESVPAD: 'STDEV',
    'DESVPAD.A': 'STDEV',
    'DESVPAD.S': 'STDEV',
    STDEV: 'STDEV',
    'STDEV.S': 'STDEV',
    STDEVA: 'STDEV',

    SE: 'IF',
    IF: 'IF',
    SES: 'IFS',
    IFS: 'IFS',
    SEERRO: 'IFERROR',
    IFERROR: 'IFERROR',
    'SENAO.DISP': 'IFNA',
    IFNA: 'IFNA',
    E: 'AND',
    AND: 'AND',
    OU: 'OR',
    OR: 'OR',
    NAO: 'NOT',
    NOT: 'NOT',
    XO: 'XOR',
    XOR: 'XOR',

    PROCV: 'VLOOKUP',
    VLOOKUP: 'VLOOKUP',
    PROCH: 'HLOOKUP',
    HLOOKUP: 'HLOOKUP',
    PROCX: 'XLOOKUP',
    XLOOKUP: 'XLOOKUP',
    INDICE: 'INDEX',
    INDEX: 'INDEX',
    CORRESP: 'MATCH',
    MATCH: 'MATCH',
    ESCOLHER: 'CHOOSE',
    CHOOSE: 'CHOOSE',
    LIN: 'ROW',
    ROW: 'ROW',
    COL: 'COLUMN',
    COLUMN: 'COLUMN',
    LINS: 'ROWS',
    ROWS: 'ROWS',
    COLS: 'COLUMNS',
    COLUMNS: 'COLUMNS',

    POTENCIA: 'POWER',
    POWER: 'POWER',
    RAIZ: 'SQRT',
    SQRT: 'SQRT',
    ARRED: 'ROUND',
    ROUND: 'ROUND',
    'ARREDONDAR.PARA.CIMA': 'ROUNDUP',
    ROUNDUP: 'ROUNDUP',
    'ARREDONDAR.PARA.BAIXO': 'ROUNDDOWN',
    ROUNDDOWN: 'ROUNDDOWN',
    TRUNCAR: 'TRUNC',
    TRUNC: 'TRUNC',
    TETO: 'CEILING',
    'TETO.MAT': 'CEILING',
    CEILING: 'CEILING',
    FLOOR: 'FLOOR',
    ARREDMULTB: 'MROUND',
    MROUND: 'MROUND',
    ABS: 'ABS',
    SINAL: 'SIGN',
    SIGN: 'SIGN',
    PI: 'PI',
    MOD: 'MOD',
    INT: 'INT',
    LN: 'LN',
    LOG: 'LOG',
    LOG10: 'LOG10',
    EXP: 'EXP',
    ALEATORIO: 'RAND',
    RAND: 'RAND',
    ALEATORIOENTRE: 'RANDBETWEEN',
    RANDBETWEEN: 'RANDBETWEEN',

    CONCAT: 'CONCAT',
    CONCATENAR: 'CONCAT',
    CONCATENATE: 'CONCAT',
    UNIRTEXTO: 'TEXTJOIN',
    TEXTJOIN: 'TEXTJOIN',
    'NUM.CARACT': 'LEN',
    NÚMCARACT: 'LEN',
    LEN: 'LEN',
    ESQUERDA: 'LEFT',
    LEFT: 'LEFT',
    DIREITA: 'RIGHT',
    RIGHT: 'RIGHT',
    'EXT.TEXTO': 'MID',
    MID: 'MID',
    MAIUSCULA: 'UPPER',
    UPPER: 'UPPER',
    MINUSCULA: 'LOWER',
    LOWER: 'LOWER',
    'PRI.MAIUSCULA': 'PROPER',
    PROPER: 'PROPER',
    ARRUMAR: 'TRIM',
    TRIM: 'TRIM',
    SUBSTITUIR: 'SUBSTITUTE',
    SUBSTITUTE: 'SUBSTITUTE',
    PROCURAR: 'FIND',
    FIND: 'FIND',
    LOCALIZAR: 'SEARCH',
    SEARCH: 'SEARCH',
    TEXTO: 'TEXT',
    TEXT: 'TEXT',
    VALOR: 'VALUE',
    VALUE: 'VALUE',
    REPT: 'REPT',
    REPETIR: 'REPT',

    HOJE: 'TODAY',
    TODAY: 'TODAY',
    AGORA: 'NOW',
    NOW: 'NOW',
    DATA: 'DATE',
    DATE: 'DATE',
    ANO: 'YEAR',
    YEAR: 'YEAR',
    MES: 'MONTH',
    MONTH: 'MONTH',
    DIA: 'DAY',
    DAY: 'DAY',
    HORA: 'HOUR',
    HOUR: 'HOUR',
    MINUTO: 'MINUTE',
    MINUTE: 'MINUTE',
    SEGUNDO: 'SECOND',
    SECOND: 'SECOND',
    'DIA.DA.SEMANA': 'WEEKDAY',
    WEEKDAY: 'WEEKDAY',
    DATADIF: 'DATEDIF',
    DATEDIF: 'DATEDIF',

    'ECEL.VAZIA': 'ISBLANK',
    ISBLANK: 'ISBLANK',
    ENUM: 'ISNUMBER',
    'E.NUM': 'ISNUMBER',
    ISNUMBER: 'ISNUMBER',
    ETEXTO: 'ISTEXT',
    'E.TEXTO': 'ISTEXT',
    ISTEXT: 'ISTEXT',
    EERROS: 'ISERROR',
    EERRO: 'ISERROR',
    ISERROR: 'ISERROR',
    ENAODISP: 'ISNA',
    ISNA: 'ISNA',
  };
  return map[up] || up;
}

// Tokenizador de expressões Excel (EN + PT-BR)
function tokenize(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"') {
      let s = '';
      i++;
      while (i < expr.length) {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          s += '"';
          i += 2;
        } else if (expr[i] === '"') {
          i++;
          break;
        } else {
          s += expr[i++];
        }
      }
      tokens.push({ type: 'STRING', value: s });
      continue;
    }
    if (ch === "'") {
      // Referência com nome de aba: 'Aba 2'!A1:B3 (suporta '' escapado)
      let sheet = '';
      i++;
      while (i < expr.length) {
        if (expr[i] === "'" && expr[i + 1] === "'") {
          sheet += "'";
          i += 2;
        } else if (expr[i] === "'") {
          i++;
          break;
        } else {
          sheet += expr[i++];
        }
      }
      if (expr[i] === '!') {
        i++;
        let ref = '';
        while (i < expr.length && /[A-Za-z0-9$:]/.test(expr[i])) {
          ref += expr[i++];
        }
        tokens.push({ type: 'REF', sheetName: sheet, value: ref });
        continue;
      }
      tokens.push({ type: 'STRING', value: sheet });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] || ''))) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i++];
      }
      // Notação científica: 1.5e-4, 2E+3
      if ((expr[i] === 'e' || expr[i] === 'E') && /[+-0-9]/.test(expr[i + 1] || '')) {
        num += expr[i++];
        if (expr[i] === '+' || expr[i] === '-') num += expr[i++];
        while (i < expr.length && /[0-9]/.test(expr[i])) num += expr[i++];
      }
      // Intervalo de linhas inteiras tipo 1:5 dentro de função (se seguido de : e dígitos e não estiver em outra coisa)
      if (expr[i] === ':' && /^\d+$/.test(num) && /[0-9$]/.test(expr[i + 1] || '')) {
        const saveI = i;
        i++;
        let end = '';
        if (expr[i] === '$') {
          end += '$';
          i++;
        }
        while (i < expr.length && /[0-9]/.test(expr[i])) end += expr[i++];
        if (end && !/[A-Za-z]/.test(expr[i] || '')) {
          tokens.push({ type: 'REF', sheetName: null, value: `${num}:${end}` });
          continue;
        }
        i = saveI;
      }
      tokens.push({ type: 'NUMBER', value: parseFloat(num) });
      continue;
    }
    if (ch === '#' && /[A-Za-zÀ-ÿ0-9/]/.test(expr[i + 1] || '')) {
      let errTok = '#';
      i++;
      while (i < expr.length && /[A-Za-zÀ-ÿ0-9/!?]/.test(expr[i])) {
        errTok += expr[i++];
      }
      tokens.push({ type: 'ERROR', value: errTok });
      continue;
    }
    if (/[A-Za-zÀ-ÿ_$]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[A-Za-zÀ-ÿ0-9_$.]/.test(expr[i])) {
        id += expr[i++];
      }
      // Referência de intervalo (A1:B5 ou A:C)
      if (expr[i] === ':' && (/^\$?[A-Za-z]{1,3}\$?\d+$/.test(id) || /^\$?[A-Za-z]{1,3}$/.test(id))) {
        i++;
        let end = '';
        while (i < expr.length && /[A-Za-z0-9$]/.test(expr[i])) {
          end += expr[i++];
        }
        tokens.push({ type: 'REF', sheetName: null, value: `${id}:${end}` });
        continue;
      }
      if (expr[i] === '!') {
        i++;
        let ref = '';
        while (i < expr.length && /[A-Za-z0-9$:]/.test(expr[i])) {
          ref += expr[i++];
        }
        tokens.push({ type: 'REF', sheetName: id, value: ref });
        continue;
      }
      if (/^\$?[A-Za-z]{1,3}\$?\d+$/.test(id) && expr[i] !== '(') {
        tokens.push({ type: 'REF', sheetName: null, value: id });
        continue;
      }
      tokens.push({ type: 'IDENT', value: id });
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['<=', '>=', '<>'].includes(two)) {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }
    if ('+-*/^%&=<>;,()'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' || ch === ';' ? ch : 'OP', value: ch });
      i++;
      continue;
    }
    throw new Error('#ERRO!');
  }
  return tokens;
}

const isErrVal = (v) => typeof v === 'string' && v.startsWith('#');

function matchesCriteria(val, criteria) {
  const cStr = String(criteria ?? '');
  const m = /^(<=|>=|<>|<|>|=)(.*)$/.exec(cStr);
  if (m) {
    const op = m[1];
    const targetRaw = m[2];
    const targetNum = toNumber(targetRaw);
    const valNum = typeof val === 'number' ? val : toNumber(val);
    if (!Number.isNaN(targetNum) && targetRaw.trim() !== '' && !Number.isNaN(valNum) && val !== '') {
      if (op === '=') return valNum === targetNum;
      if (op === '<>') return valNum !== targetNum;
      if (op === '<') return valNum < targetNum;
      if (op === '>') return valNum > targetNum;
      if (op === '<=') return valNum <= targetNum;
      if (op === '>=') return valNum >= targetNum;
    }
    const vs = String(val ?? '').toLowerCase();
    const ts = targetRaw.toLowerCase();
    if (op === '=') return vs === ts;
    if (op === '<>') return vs !== ts;
    if (op === '<') return vs < ts;
    if (op === '>') return vs > ts;
    if (op === '<=') return vs <= ts;
    if (op === '>=') return vs >= ts;
  }
  if (typeof criteria === 'number' || (!Number.isNaN(toNumber(cStr)) && !/[*?]/.test(cStr) && cStr.trim() !== '')) {
    const cn = typeof criteria === 'number' ? criteria : toNumber(cStr);
    const vn = typeof val === 'number' ? val : toNumber(val);
    if (!Number.isNaN(cn) && !Number.isNaN(vn) && val !== '') return vn === cn;
  }
  if (/[*?]/.test(cStr)) {
    const escaped = cStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(String(val ?? ''));
  }
  return String(val ?? '').toLowerCase() === cStr.toLowerCase();
}

export function evaluateWorkbook(workbook) {
  const sheets = workbook.sheets || [];
  const cache = new Map();
  const visiting = new Set();
  const definedNames = workbook.definedNames || {};

  function getSheetByName(name, fallback) {
    if (!name) return fallback;
    const lower = name.trim().toLowerCase();
    return sheets.find((s) => s.name.trim().toLowerCase() === lower) || null;
  }

  function evalCell(sheet, key) {
    const cId = `${sheet.id}::${key}`;
    if (cache.has(cId)) return cache.get(cId);
    if (visiting.has(cId)) return '#CICLO!';

    const raw = sheet.cells?.[key];
    if (raw === undefined || raw === null || raw === '') {
      cache.set(cId, '');
      return '';
    }
    const str = String(raw);
    if (!str.startsWith('=')) {
      if (sheet.styles?.[key]?.numFormat === 'text') {
        cache.set(cId, str);
        return str;
      }
      if (str === 'VERDADEIRO' || str === 'TRUE') {
        cache.set(cId, true);
        return true;
      }
      if (str === 'FALSO' || str === 'FALSE') {
        cache.set(cId, false);
        return false;
      }
      const n = toNumber(str);
      const val = Number.isNaN(n) ? str : n;
      cache.set(cId, val);
      return val;
    }

    visiting.add(cId);
    let result;
    try {
      const tokens = tokenize(str.slice(1));
      let pos = 0;

      const peek = () => tokens[pos];
      const consume = () => tokens[pos++];

      const resolveRangeValues = (sheetName, rangeStr) => {
        const target = getSheetByName(sheetName, sheet);
        if (!target) throw new Error('#REF!');
        const parsed = parseRangeRef(rangeStr, target);
        if (!parsed) throw new Error('#REF!');
        const vals = [];
        for (let r = parsed.r1; r <= parsed.r2; r++) {
          for (let c = parsed.c1; c <= parsed.c2; c++) {
            vals.push(evalCell(target, cellKey(r, c)));
          }
        }
        vals._rows = parsed.r2 - parsed.r1 + 1;
        vals._cols = parsed.c2 - parsed.c1 + 1;
        vals._r1 = parsed.r1;
        vals._c1 = parsed.c1;
        vals._sheet = target;
        return vals;
      };

      const flattenNums = (args) => {
        const nums = [];
        for (const a of args) {
          if (Array.isArray(a)) {
            for (const x of a) {
              if (typeof x === 'boolean') continue; // Excel ignora booleanos dentro de intervalos em SUM/AVERAGE
              const n = toNumber(x);
              if (!Number.isNaN(n)) nums.push(n);
            }
          } else {
            const n = toNumber(a);
            if (!Number.isNaN(n)) nums.push(n);
          }
        }
        return nums;
      };

      const scalar = (v) => (Array.isArray(v) ? v[0] : v);

      const parseComparison = () => {
        let left = parseConcat();
        while (peek()?.type === 'OP' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().value)) {
          const op = consume().value;
          const right = parseConcat();
          const lv = scalar(left);
          const rv = scalar(right);
          if (isErrVal(lv)) { left = lv; continue; }
          if (isErrVal(rv)) { left = rv; continue; }
          if (op === '=' || op === '<>') {
            let eq;
            if (typeof lv === 'string' && typeof rv === 'string') {
              eq = lv.toLowerCase() === rv.toLowerCase();
            } else {
              eq = lv == rv;
            }
            left = op === '=' ? eq : !eq;
          } else {
            const ln = typeof lv === 'string' ? lv.toLowerCase() : lv;
            const rn = typeof rv === 'string' ? rv.toLowerCase() : rv;
            if (op === '<') left = ln < rn;
            else if (op === '>') left = ln > rn;
            else if (op === '<=') left = ln <= rn;
            else if (op === '>=') left = ln >= rn;
          }
        }
        return left;
      };

      const parseConcat = () => {
        let left = parseAddSub();
        while (peek()?.type === 'OP' && peek().value === '&') {
          consume();
          const right = parseAddSub();
          const lv = scalar(left);
          const rv = scalar(right);
          if (isErrVal(lv)) { left = lv; continue; }
          if (isErrVal(rv)) { left = rv; continue; }
          left = String(lv ?? '') + String(rv ?? '');
        }
        return left;
      };

      const parseAddSub = () => {
        let left = parseMulDiv();
        while (peek()?.type === 'OP' && (peek().value === '+' || peek().value === '-')) {
          const op = consume().value;
          const right = parseMulDiv();
          const lv = scalar(left);
          const rv = scalar(right);
          if (isErrVal(lv)) { left = lv; continue; }
          if (isErrVal(rv)) { left = rv; continue; }
          const ln = toNumber(lv) || 0;
          const rn = toNumber(rv) || 0;
          left = op === '+' ? ln + rn : ln - rn;
        }
        return left;
      };

      const parseMulDiv = () => {
        let left = parsePow();
        while (peek()?.type === 'OP' && (peek().value === '*' || peek().value === '/')) {
          const op = consume().value;
          const right = parsePow();
          const lv = scalar(left);
          const rv = scalar(right);
          if (isErrVal(lv)) { left = lv; continue; }
          if (isErrVal(rv)) { left = rv; continue; }
          const ln = toNumber(lv) || 0;
          const rn = toNumber(rv) || 0;
          if (op === '/') {
            if (rn === 0) throw new Error('#DIV/0!');
            left = ln / rn;
          } else {
            left = ln * rn;
          }
        }
        return left;
      };

      const parsePow = () => {
        let left = parseUnary();
        if (peek()?.type === 'OP' && peek().value === '^') {
          consume();
          const right = parsePow();
          const ln = toNumber(scalar(left)) || 0;
          const rn = toNumber(scalar(right)) || 0;
          left = Math.pow(ln, rn);
        }
        return left;
      };

      const parseUnary = () => {
        if (peek()?.type === 'OP' && peek().value === '-') {
          consume();
          const v = scalar(parseUnary());
          if (isErrVal(v)) return v;
          return -(toNumber(v) || 0);
        }
        if (peek()?.type === 'OP' && peek().value === '+') {
          consume();
          return parseUnary();
        }
        let val = parsePrimary();
        while (peek()?.type === 'OP' && peek().value === '%') {
          consume();
          const sv = scalar(val);
          val = isErrVal(sv) ? sv : (toNumber(sv) || 0) / 100;
        }
        return val;
      };

      const parseSafeArg = () => {
        try {
          return parseComparison();
        } catch (err) {
          return err?.message?.startsWith('#') ? err.message : '#ERRO!';
        }
      };

      const parsePrimary = () => {
        const tok = peek();
        if (!tok) throw new Error('#VALOR!');
        if (tok.type === 'NUMBER') {
          consume();
          return tok.value;
        }
        if (tok.type === 'STRING') {
          consume();
          return tok.value;
        }
        if (tok.type === 'ERROR') {
          consume();
          return tok.value;
        }
        if (tok.type === 'REF') {
          consume();
          const vals = resolveRangeValues(tok.sheetName, tok.value);
          return tok.value.includes(':') ? vals : vals[0];
        }
        if (tok.type === '(') {
          consume();
          const v = parseComparison();
          if (peek()?.type === ')') consume();
          return v;
        }
        if (tok.type === 'IDENT') {
          consume();
          const upper = tok.value.toUpperCase();
          if (upper === 'VERDADEIRO' || upper === 'TRUE') return true;
          if (upper === 'FALSO' || upper === 'FALSE') return false;

          if (peek()?.type === '(') {
            consume();
            const fnNorm = normalizeFuncName(tok.value);
            const catchErrors = ['IFERROR', 'IFNA', 'ISERROR', 'ISNA'].includes(fnNorm);
            const args = [];
            while (peek() && peek().type !== ')') {
              if (peek().type === ';' || peek().type === ',') {
                args.push(undefined);
                consume();
                if (peek()?.type === ')') args.push(undefined);
                continue;
              }
              args.push(catchErrors ? parseSafeArg() : parseComparison());
              if (peek()?.type === ';' || peek()?.type === ',') {
                consume();
                if (peek()?.type === ')') args.push(undefined);
              } else {
                break;
              }
            }
            if (peek()?.type === ')') consume();
            return callFunc(fnNorm, args, flattenNums, { sheet, key, resolveRangeValues });
          }

          // Named ranges / definedNames do workbook importado do Excel
          const dnKey = Object.keys(definedNames).find((k) => k.toUpperCase() === upper);
          if (dnKey) {
            const dnExpr = String(definedNames[dnKey] || '').trim();
            const refM = /^(?:'((?:[^']|'')+)'!|([A-Za-zÀ-ÿ0-9_.]+)!)?(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)$/.exec(dnExpr);
            if (refM) {
              const sName = refM[1] ? refM[1].replace(/''/g, "'") : (refM[2] || null);
              const vals = resolveRangeValues(sName, refM[3]);
              return refM[3].includes(':') ? vals : vals[0];
            }
            const dnNum = toNumber(dnExpr);
            return Number.isNaN(dnNum) ? dnExpr : dnNum;
          }

          throw new Error('#NOME?');
        }
        throw new Error('#ERRO!');
      };

      result = parseComparison();
      if (typeof result === 'number' && !Number.isFinite(result)) {
        result = '#DIV/0!';
      }
      if (typeof result === 'number') {
        result = Math.round(result * 1e10) / 1e10;
      }
    } catch (err) {
      result = err?.message?.startsWith('#') ? err.message : '#ERRO!';
    } finally {
      visiting.delete(cId);
    }

    cache.set(cId, result);
    return result;
  }

  function callFunc(fn, args, flattenNums, ctx) {
    const scalar = (v) => (Array.isArray(v) ? v[0] : v);
    const asArr = (v) => (Array.isArray(v) ? v : [v]);

    switch (fn) {
      case 'SUM':
        return flattenNums(args).reduce((a, b) => a + b, 0);
      case 'AVERAGE': {
        const nums = flattenNums(args);
        if (!nums.length) return '#DIV/0!';
        return nums.reduce((a, b) => a + b, 0) / nums.length;
      }
      case 'MIN': {
        const nums = flattenNums(args);
        return nums.length ? Math.min(...nums) : 0;
      }
      case 'MAX': {
        const nums = flattenNums(args);
        return nums.length ? Math.max(...nums) : 0;
      }
      case 'MEDIAN': {
        const nums = flattenNums(args).sort((a, b) => a - b);
        if (!nums.length) return '#NÚM!';
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      case 'STDEV': {
        const nums = flattenNums(args);
        if (nums.length < 2) return '#DIV/0!';
        const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
        const variance = nums.reduce((acc, x) => acc + (x - avg) ** 2, 0) / (nums.length - 1);
        return Math.sqrt(variance);
      }
      case 'COUNT':
        return flattenNums(args).length;
      case 'COUNTA': {
        let count = 0;
        for (const a of args) {
          if (Array.isArray(a)) count += a.filter((x) => x !== '' && x !== null && x !== undefined).length;
          else if (a !== '' && a !== null && a !== undefined) count += 1;
        }
        return count;
      }
      case 'COUNTBLANK': {
        let count = 0;
        for (const a of args) {
          if (Array.isArray(a)) count += a.filter((x) => x === '' || x === null || x === undefined).length;
          else if (a === '' || a === null || a === undefined) count += 1;
        }
        return count;
      }
      case 'SUMIF': {
        const critRange = asArr(args[0]);
        const criteria = scalar(args[1]);
        const sumRange = args[2] !== undefined ? asArr(args[2]) : critRange;
        let total = 0;
        for (let i = 0; i < critRange.length; i++) {
          if (matchesCriteria(critRange[i], criteria)) {
            const n = toNumber(sumRange[i]);
            if (!Number.isNaN(n)) total += n;
          }
        }
        return total;
      }
      case 'SUMIFS': {
        const sumRange = asArr(args[0]);
        let total = 0;
        for (let i = 0; i < sumRange.length; i++) {
          let ok = true;
          for (let p = 1; p + 1 < args.length; p += 2) {
            const cr = asArr(args[p]);
            const crit = scalar(args[p + 1]);
            if (!matchesCriteria(cr[i], crit)) {
              ok = false;
              break;
            }
          }
          if (ok) {
            const n = toNumber(sumRange[i]);
            if (!Number.isNaN(n)) total += n;
          }
        }
        return total;
      }
      case 'COUNTIF': {
        const critRange = asArr(args[0]);
        const criteria = scalar(args[1]);
        let count = 0;
        for (let i = 0; i < critRange.length; i++) {
          if (matchesCriteria(critRange[i], criteria)) count++;
        }
        return count;
      }
      case 'COUNTIFS': {
        const firstRange = asArr(args[0]);
        let count = 0;
        for (let i = 0; i < firstRange.length; i++) {
          let ok = true;
          for (let p = 0; p + 1 < args.length; p += 2) {
            const cr = asArr(args[p]);
            const crit = scalar(args[p + 1]);
            if (!matchesCriteria(cr[i], crit)) {
              ok = false;
              break;
            }
          }
          if (ok) count++;
        }
        return count;
      }
      case 'AVERAGEIF': {
        const critRange = asArr(args[0]);
        const criteria = scalar(args[1]);
        const avgRange = args[2] !== undefined ? asArr(args[2]) : critRange;
        let total = 0;
        let cnt = 0;
        for (let i = 0; i < critRange.length; i++) {
          if (matchesCriteria(critRange[i], criteria)) {
            const n = toNumber(avgRange[i]);
            if (!Number.isNaN(n)) {
              total += n;
              cnt++;
            }
          }
        }
        return cnt ? total / cnt : '#DIV/0!';
      }
      case 'SUMPRODUCT': {
        const arrays = args.map(asArr);
        if (!arrays.length) return 0;
        const len = arrays[0].length;
        let total = 0;
        for (let i = 0; i < len; i++) {
          let prod = 1;
          for (const a of arrays) {
            const n = toNumber(a[i]);
            prod *= Number.isNaN(n) ? 0 : n;
          }
          total += prod;
        }
        return total;
      }

      // Lógica
      case 'IF': {
        const rawCond = scalar(args[0]);
        if (isErrVal(rawCond)) return rawCond;
        const cond = typeof rawCond === 'number' ? rawCond !== 0 : Boolean(rawCond);
        if (cond) {
          return args.length >= 2 ? (args[1] !== undefined ? scalar(args[1]) : 0) : true;
        }
        return args.length >= 3 ? (args[2] !== undefined ? scalar(args[2]) : 0) : false;
      }
      case 'IFS': {
        for (let i = 0; i + 1 < args.length; i += 2) {
          const cond = scalar(args[i]);
          if (isErrVal(cond)) return cond;
          if (typeof cond === 'number' ? cond !== 0 : Boolean(cond)) {
            return scalar(args[i + 1]);
          }
        }
        return '#N/D';
      }
      case 'IFERROR': {
        const v = scalar(args[0]);
        return isErrVal(v) ? (args[1] !== undefined ? scalar(args[1]) : '') : v;
      }
      case 'IFNA': {
        const v = scalar(args[0]);
        return v === '#N/D' || v === '#N/A' ? (args[1] !== undefined ? scalar(args[1]) : '') : v;
      }
      case 'AND': {
        const items = args.flatMap(asArr).filter((x) => x !== '' && x !== undefined);
        return items.length ? items.every((x) => (typeof x === 'number' ? x !== 0 : Boolean(x))) : '#VALOR!';
      }
      case 'OR': {
        const items = args.flatMap(asArr).filter((x) => x !== '' && x !== undefined);
        return items.length ? items.some((x) => (typeof x === 'number' ? x !== 0 : Boolean(x))) : '#VALOR!';
      }
      case 'NOT':
        return !Boolean(scalar(args[0]));
      case 'XOR': {
        const items = args.flatMap(asArr).filter((x) => x !== '' && x !== undefined);
        return items.filter((x) => (typeof x === 'number' ? x !== 0 : Boolean(x))).length % 2 === 1;
      }

      // Pesquisa e Referência
      case 'VLOOKUP': {
        const needle = scalar(args[0]);
        const table = args[1];
        const colIdx = Math.floor(toNumber(scalar(args[2])) || 0);
        const exact = args[3] === undefined ? true : !Boolean(scalar(args[3]));
        if (!Array.isArray(table)) return '#VALOR!';
        const rows = table._rows || 1;
        const cols = table._cols || table.length;
        if (colIdx < 1 || colIdx > cols) return '#REF!';
        for (let r = 0; r < rows; r++) {
          const cell = table[r * cols];
          const match = exact
            ? matchesCriteria(cell, needle) && !/[*?]/.test(String(needle ?? ''))
              ? String(cell ?? '').toLowerCase() === String(needle ?? '').toLowerCase()
              : matchesCriteria(cell, needle)
            : Number(cell) <= Number(needle);
          if (match) return table[r * cols + (colIdx - 1)];
        }
        return '#N/D';
      }
      case 'HLOOKUP': {
        const needle = scalar(args[0]);
        const table = args[1];
        const rowIdx = Math.floor(toNumber(scalar(args[2])) || 0);
        const exact = args[3] === undefined ? true : !Boolean(scalar(args[3]));
        if (!Array.isArray(table)) return '#VALOR!';
        const rows = table._rows || 1;
        const cols = table._cols || table.length;
        if (rowIdx < 1 || rowIdx > rows) return '#REF!';
        for (let c = 0; c < cols; c++) {
          const cell = table[c];
          const match = exact
            ? String(cell ?? '').toLowerCase() === String(needle ?? '').toLowerCase()
            : Number(cell) <= Number(needle);
          if (match) return table[(rowIdx - 1) * cols + c];
        }
        return '#N/D';
      }
      case 'XLOOKUP': {
        const needle = scalar(args[0]);
        const lookupArr = asArr(args[1]);
        const returnArr = asArr(args[2]);
        const ifNotFound = args[3] !== undefined ? scalar(args[3]) : '#N/D';
        const idx = lookupArr.findIndex((v) => String(v ?? '').toLowerCase() === String(needle ?? '').toLowerCase());
        return idx >= 0 ? (returnArr[idx] ?? '') : ifNotFound;
      }
      case 'INDEX': {
        const arr = args[0];
        const rowNum = Math.floor(toNumber(scalar(args[1])) || 1);
        const colNum = args[2] !== undefined ? Math.floor(toNumber(scalar(args[2])) || 1) : 1;
        if (!Array.isArray(arr)) return arr;
        const rows = arr._rows || 1;
        const cols = arr._cols || arr.length;
        if (rowNum < 1 || rowNum > rows || colNum < 1 || colNum > cols) return '#REF!';
        return arr[(rowNum - 1) * cols + (colNum - 1)];
      }
      case 'MATCH': {
        const needle = scalar(args[0]);
        const arr = asArr(args[1]);
        const matchType = args[2] !== undefined ? Math.floor(toNumber(scalar(args[2]))) : 1;
        if (matchType === 0) {
          const idx = arr.findIndex((v) => matchesCriteria(v, needle));
          return idx >= 0 ? idx + 1 : '#N/D';
        }
        for (let i = 0; i < arr.length; i++) {
          if (String(arr[i] ?? '').toLowerCase() === String(needle ?? '').toLowerCase()) return i + 1;
        }
        return '#N/D';
      }
      case 'CHOOSE': {
        const idx = Math.floor(toNumber(scalar(args[0])) || 0);
        if (idx < 1 || idx >= args.length) return '#VALOR!';
        return scalar(args[idx]);
      }
      case 'ROW': {
        if (args[0] && Array.isArray(args[0]) && args[0]._r1 !== undefined) return args[0]._r1 + 1;
        const p = parseCellRef(ctx.key);
        return p ? p.r + 1 : 1;
      }
      case 'COLUMN': {
        if (args[0] && Array.isArray(args[0]) && args[0]._c1 !== undefined) return args[0]._c1 + 1;
        const p = parseCellRef(ctx.key);
        return p ? p.c + 1 : 1;
      }
      case 'ROWS':
        return Array.isArray(args[0]) ? (args[0]._rows || 1) : 1;
      case 'COLUMNS':
        return Array.isArray(args[0]) ? (args[0]._cols || 1) : 1;

      // Matemática
      case 'POWER':
        return Math.pow(toNumber(scalar(args[0])) || 0, toNumber(scalar(args[1])) || 0);
      case 'SQRT': {
        const n = toNumber(scalar(args[0]));
        if (Number.isNaN(n) || n < 0) return '#NÚM!';
        return Math.sqrt(n);
      }
      case 'ROUND': {
        const n = toNumber(scalar(args[0])) || 0;
        const d = toNumber(scalar(args[1])) || 0;
        const f = Math.pow(10, d);
        return Math.round(n * f) / f;
      }
      case 'ROUNDUP': {
        const n = toNumber(scalar(args[0])) || 0;
        const d = toNumber(scalar(args[1])) || 0;
        const f = Math.pow(10, d);
        return (n >= 0 ? Math.ceil(n * f) : Math.floor(n * f)) / f;
      }
      case 'ROUNDDOWN':
      case 'TRUNC': {
        const n = toNumber(scalar(args[0])) || 0;
        const d = toNumber(scalar(args[1])) || 0;
        const f = Math.pow(10, d);
        return Math.trunc(n * f) / f;
      }
      case 'CEILING': {
        const n = toNumber(scalar(args[0])) || 0;
        const sig = toNumber(scalar(args[1])) || 1;
        return sig === 0 ? 0 : Math.ceil(n / sig) * sig;
      }
      case 'FLOOR': {
        const n = toNumber(scalar(args[0])) || 0;
        const sig = toNumber(scalar(args[1])) || 1;
        return sig === 0 ? '#DIV/0!' : Math.floor(n / sig) * sig;
      }
      case 'MROUND': {
        const n = toNumber(scalar(args[0])) || 0;
        const m = toNumber(scalar(args[1])) || 1;
        return m === 0 ? 0 : Math.round(n / m) * m;
      }
      case 'ABS':
        return Math.abs(toNumber(scalar(args[0])) || 0);
      case 'SIGN': {
        const n = toNumber(scalar(args[0])) || 0;
        return n > 0 ? 1 : n < 0 ? -1 : 0;
      }
      case 'MOD': {
        const a = toNumber(scalar(args[0])) || 0;
        const b = toNumber(scalar(args[1])) || 0;
        return b === 0 ? '#DIV/0!' : ((a % b) + b) % b;
      }
      case 'INT':
        return Math.floor(toNumber(scalar(args[0])) || 0);
      case 'LN': {
        const n = toNumber(scalar(args[0]));
        return n > 0 ? Math.log(n) : '#NÚM!';
      }
      case 'LOG10': {
        const n = toNumber(scalar(args[0]));
        return n > 0 ? Math.log10(n) : '#NÚM!';
      }
      case 'LOG': {
        const n = toNumber(scalar(args[0]));
        const base = args[1] !== undefined ? toNumber(scalar(args[1])) : 10;
        return n > 0 && base > 0 && base !== 1 ? Math.log(n) / Math.log(base) : '#NÚM!';
      }
      case 'EXP':
        return Math.exp(toNumber(scalar(args[0])) || 0);
      case 'RAND':
        return Math.random();
      case 'RANDBETWEEN': {
        const low = Math.ceil(toNumber(scalar(args[0])) || 0);
        const high = Math.floor(toNumber(scalar(args[1])) || 0);
        return Math.floor(Math.random() * (high - low + 1)) + low;
      }
      case 'PI':
        return Math.PI;

      // Texto
      case 'CONCAT':
        return args
          .flatMap((a) => (Array.isArray(a) ? a : [a]))
          .map((x) => (x ?? '').toString())
          .join('');
      case 'TEXTJOIN': {
        const delim = String(scalar(args[0]) ?? '');
        const ignoreEmpty = Boolean(scalar(args[1]));
        const parts = args.slice(2).flatMap(asArr).map((x) => String(x ?? ''));
        return (ignoreEmpty ? parts.filter((x) => x !== '') : parts).join(delim);
      }
      case 'LEN':
        return String(scalar(args[0]) ?? '').length;
      case 'LEFT':
        return String(scalar(args[0]) ?? '').slice(0, Math.max(0, toNumber(scalar(args[1])) || 1));
      case 'RIGHT': {
        const s = String(scalar(args[0]) ?? '');
        const n = Math.max(0, toNumber(scalar(args[1])) || 1);
        return n === 0 ? '' : s.slice(-n);
      }
      case 'MID': {
        const s = String(scalar(args[0]) ?? '');
        const start = Math.max(1, Math.floor(toNumber(scalar(args[1])) || 1));
        const len = Math.max(0, Math.floor(toNumber(scalar(args[2])) || 0));
        return s.slice(start - 1, start - 1 + len);
      }
      case 'UPPER':
        return String(scalar(args[0]) ?? '').toUpperCase();
      case 'LOWER':
        return String(scalar(args[0]) ?? '').toLowerCase();
      case 'PROPER':
        return String(scalar(args[0]) ?? '').replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      case 'TRIM':
        return String(scalar(args[0]) ?? '').trim().replace(/\s+/g, ' ');
      case 'SUBSTITUTE': {
        const s = String(scalar(args[0]) ?? '');
        const oldT = String(scalar(args[1]) ?? '');
        const newT = String(scalar(args[2]) ?? '');
        return oldT ? s.split(oldT).join(newT) : s;
      }
      case 'FIND': {
        const sub = String(scalar(args[0]) ?? '');
        const str = String(scalar(args[1]) ?? '');
        const start = Math.max(0, (toNumber(scalar(args[2])) || 1) - 1);
        const idx = str.indexOf(sub, start);
        return idx >= 0 ? idx + 1 : '#VALOR!';
      }
      case 'SEARCH': {
        const sub = String(scalar(args[0]) ?? '').toLowerCase();
        const str = String(scalar(args[1]) ?? '').toLowerCase();
        const start = Math.max(0, (toNumber(scalar(args[2])) || 1) - 1);
        const idx = str.indexOf(sub, start);
        return idx >= 0 ? idx + 1 : '#VALOR!';
      }
      case 'VALUE': {
        const n = toNumber(scalar(args[0]));
        return Number.isNaN(n) ? '#VALOR!' : n;
      }
      case 'REPT':
        return String(scalar(args[0]) ?? '').repeat(Math.max(0, Math.min(500, Math.floor(toNumber(scalar(args[1])) || 0))));
      case 'TEXT': {
        const val = scalar(args[0]);
        const fmt = String(scalar(args[1]) ?? '').toLowerCase();
        if (fmt.includes('dd') || fmt.includes('yy')) {
          const d = parseDateInput(val);
          if (d) return formatUtcDate(d);
        }
        if (fmt.includes('%') && typeof val === 'number') {
          return formatNumberValue(val, { numFormat: 'percent', decimals: (fmt.split('.')[1] || '').replace(/[^0#]/g, '').length || 0 });
        }
        if (typeof val === 'number') return formatNumberValue(val, { numFormat: 'number', decimals: 2 });
        return String(val ?? '');
      }

      // Data & Hora
      case 'TODAY':
        return new Date().toLocaleDateString('pt-BR');
      case 'NOW':
        return `${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      case 'DATE': {
        const y = Math.floor(toNumber(scalar(args[0])) || 2025);
        const m = Math.floor(toNumber(scalar(args[1])) || 1);
        const d = Math.floor(toNumber(scalar(args[2])) || 1);
        return Math.round(dateToExcelSerial(new Date(y, m - 1, d)));
      }
      case 'YEAR': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCFullYear() : '#VALOR!';
      }
      case 'MONTH': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCMonth() + 1 : '#VALOR!';
      }
      case 'DAY': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCDate() : '#VALOR!';
      }
      case 'HOUR': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCHours() : '#VALOR!';
      }
      case 'MINUTE': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCMinutes() : '#VALOR!';
      }
      case 'SECOND': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCSeconds() : '#VALOR!';
      }
      case 'WEEKDAY': {
        const d = parseDateInput(scalar(args[0]));
        return d ? d.getUTCDay() + 1 : '#VALOR!';
      }
      case 'DATEDIF': {
        const d1 = parseDateInput(scalar(args[0]));
        const d2 = parseDateInput(scalar(args[1]));
        const unit = String(scalar(args[2]) ?? 'D').toUpperCase();
        if (!d1 || !d2) return '#VALOR!';
        if (unit === 'D') return Math.floor((d2.getTime() - d1.getTime()) / 86400000);
        if (unit === 'M') return (d2.getUTCFullYear() - d1.getUTCFullYear()) * 12 + (d2.getUTCMonth() - d1.getUTCMonth());
        if (unit === 'Y') return d2.getUTCFullYear() - d1.getUTCFullYear();
        return Math.floor((d2.getTime() - d1.getTime()) / 86400000);
      }

      // Tipos e Validação
      case 'ISBLANK': {
        const v = scalar(args[0]);
        return v === '' || v === null || v === undefined;
      }
      case 'ISNUMBER':
        return typeof scalar(args[0]) === 'number';
      case 'ISTEXT':
        return typeof scalar(args[0]) === 'string' && !isErrVal(scalar(args[0]));
      case 'ISERROR':
        return isErrVal(scalar(args[0]));
      case 'ISNA':
        return scalar(args[0]) === '#N/D' || scalar(args[0]) === '#N/A';

      default:
        throw new Error('#NOME?');
    }
  }

  return {
    getValue(sheet, key) {
      return evalCell(sheet, key);
    },
    getNumeric(sheet, key) {
      const v = evalCell(sheet, key);
      return toNumber(v);
    },
    getDisplay(sheet, key) {
      const st = sheet.styles?.[key] || {};
      if (st.numFormat === 'text') {
        const raw = sheet.cells?.[key];
        if (raw !== undefined && raw !== null && !String(raw).startsWith('=')) {
          return String(raw);
        }
      }
      const v = evalCell(sheet, key);
      if (v === true) return 'VERDADEIRO';
      if (v === false) return 'FALSO';
      if (typeof v === 'number') {
        // Se for fórmula =DATA(...) sem formato explícito, mostra como data
        const raw = String(sheet.cells?.[key] ?? '').trim().toUpperCase();
        if (!st.numFormat && /^=(?:DATA|DATE)\(/.test(raw)) {
          return formatNumberValue(v, { numFormat: 'date' });
        }
        return formatNumberValue(v, st);
      }
      return String(v ?? '');
    },
    getMatrix(sheet, rangeStr) {
      const parsed = parseRangeRef(rangeStr, sheet);
      if (!parsed) return [];
      const rows = [];
      for (let r = parsed.r1; r <= parsed.r2; r++) {
        const row = [];
        for (let c = parsed.c1; c <= parsed.c2; c++) {
          row.push(this.getDisplay(sheet, cellKey(r, c)));
        }
        rows.push(row);
      }
      return rows;
    },
  };
}
