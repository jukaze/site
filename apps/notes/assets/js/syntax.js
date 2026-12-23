import { escapeHtml } from './utils.js';

/* =========================================================
   SYNTAX HIGHLIGHTING (HTML, CSS, JAVASCRIPT, C)
   ========================================================= */
const CODE_LANG_ALIASES = {
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  svg: 'html',
  css: 'css',
  javascript: 'javascript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ecmascript: 'javascript',
  c: 'c',
  h: 'c'
};

export function normalizeCodeLang(rawLang) {
  const first = String(rawLang || '')
    .trim()
    .toLowerCase()
    .split(/[\s{]/)[0];
  return CODE_LANG_ALIASES[first] || '';
}

function tok(cls, text) {
  if (!text) return '';
  return `<span class="tok-${cls}">${escapeHtml(text)}</span>`;
}

function highlightStringWithEscapes(str, formatSpecifiers) {
  let out = '';
  let buf = '';
  let i = 0;

  const flush = () => {
    if (buf) {
      out += tok('string', buf);
      buf = '';
    }
  };

  while (i < str.length) {
    if (str[i] === '\\' && i + 1 < str.length) {
      flush();
      let len = 2;
      const next = str[i + 1];
      if (next === 'x' && /^[0-9a-fA-F]{2}/.test(str.slice(i + 2))) len = 4;
      else if (next === 'u' && str[i + 2] === '{') {
        const end = str.indexOf('}', i + 3);
        if (end !== -1 && end - i <= 10) len = end - i + 1;
      } else if (next === 'u' && /^[0-9a-fA-F]{4}/.test(str.slice(i + 2))) len = 6;
      else if (/[0-7]/.test(next)) {
        const m = str.slice(i + 1).match(/^[0-7]{1,3}/);
        if (m) len = 1 + m[0].length;
      }
      out += tok('escape', str.slice(i, i + len));
      i += len;
      continue;
    }

    if (formatSpecifiers && str[i] === '%') {
      const m = str
        .slice(i)
        .match(/^%(?:%|[-+0 #]*(?:\d+|\*)?(?:\.(?:\d+|\*))?(?:hh|h|ll|l|j|z|t|L)?[diuoxXfFeEgGaAcspn])/);
      if (m) {
        flush();
        out += tok('escape', m[0]);
        i += m[0].length;
        continue;
      }
    }

    buf += str[i];
    i++;
  }

  flush();
  return out;
}

const JS_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break',
  'continue', 'return', 'try', 'catch', 'finally', 'throw', 'new', 'delete',
  'typeof', 'instanceof', 'in', 'of', 'void', 'yield', 'await', 'async',
  'import', 'export', 'from', 'as', 'extends', 'super', 'with', 'debugger'
]);

const JS_TYPES = new Set([
  'const', 'let', 'var', 'function', 'class', 'static', 'get', 'set'
]);

const JS_LITERALS = new Set([
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'this', 'globalThis'
]);

const JS_BUILTINS = new Set([
  'console', 'window', 'document', 'Math', 'JSON', 'Array', 'Object', 'String',
  'Number', 'Boolean', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Error',
  'TypeError', 'RangeError', 'SyntaxError', 'Date', 'RegExp', 'Symbol', 'BigInt',
  'URL', 'URLSearchParams', 'fetch', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame',
  'navigator', 'localStorage', 'sessionStorage'
]);

const JS_REGEX_PREV_KEYWORDS = new Set([
  'return', 'throw', 'case', 'delete', 'void', 'typeof', 'instanceof',
  'in', 'of', 'new', 'yield', 'await', 'else', 'do'
]);

function isIdentStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentChar(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

function tokenizeJs(code, startIndex, stopAtBrace) {
  let out = '';
  let i = startIndex;
  let braceDepth = 0;
  let canRegex = true;
  let afterDot = false;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (stopAtBrace && ch === '}' && braceDepth === 0) {
      return { html: out, end: i + 1 };
    }

    if (/\s/.test(ch)) {
      let j = i;
      while (j < code.length && /\s/.test(code[j])) j++;
      out += escapeHtml(code.slice(i, j));
      i = j;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      let j = i + 2;
      while (j < code.length && code[j] !== '\n') j++;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const endIdx = code.indexOf('*/', i + 2);
      const j = endIdx === -1 ? code.length : endIdx + 2;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // Template literal
    if (ch === '`') {
      out += tok('string', '`');
      i++;
      let segStart = i;
      while (i < code.length) {
        if (code[i] === '\\' && i + 1 < code.length) {
          i += 2;
          continue;
        }
        if (code[i] === '$' && code[i + 1] === '{') {
          if (i > segStart) out += highlightStringWithEscapes(code.slice(segStart, i), false);
          out += tok('escape', '${');
          const inner = tokenizeJs(code, i + 2, true);
          out += inner.html;
          out += tok('escape', '}');
          i = inner.end;
          segStart = i;
          continue;
        }
        if (code[i] === '`') {
          if (i > segStart) out += highlightStringWithEscapes(code.slice(segStart, i), false);
          out += tok('string', '`');
          i++;
          segStart = i;
          break;
        }
        i++;
      }
      if (i > segStart) out += highlightStringWithEscapes(code.slice(segStart, i), false);
      canRegex = false;
      afterDot = false;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        if (code[j] === '\n') break;
        j++;
      }
      out += highlightStringWithEscapes(code.slice(i, j), false);
      i = j;
      canRegex = false;
      afterDot = false;
      continue;
    }

    // Regex literal
    if (ch === '/' && canRegex) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < code.length && code[j] !== '\n') {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === '[') inClass = true;
        else if (code[j] === ']') inClass = false;
        else if (code[j] === '/' && !inClass) {
          j++;
          while (j < code.length && /[dgimsuvy]/.test(code[j])) j++;
          closed = true;
          break;
        }
        j++;
      }
      if (closed) {
        out += tok('regex', code.slice(i, j));
        i = j;
        canRegex = false;
        afterDot = false;
        continue;
      }
    }

    // Number
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next || ''))) {
      const m = code
        .slice(i)
        .match(/^(?:0[xX][0-9a-fA-F_]+n?|0[bB][01_]+n?|0[oO][0-7_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?[\d_]+)?n?)/);
      if (m) {
        out += tok('number', m[0]);
        i += m[0].length;
        canRegex = false;
        afterDot = false;
        continue;
      }
    }

    // Identifier / keyword
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < code.length && isIdentChar(code[j])) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
      const isCall = code[k] === '(';

      if (!afterDot && JS_KEYWORDS.has(word)) {
        out += tok('keyword', word);
        canRegex = JS_REGEX_PREV_KEYWORDS.has(word);
      } else if (!afterDot && JS_TYPES.has(word)) {
        out += tok('type', word);
        canRegex = false;
      } else if (!afterDot && JS_LITERALS.has(word)) {
        out += tok('literal', word);
        canRegex = false;
      } else if (isCall) {
        out += tok('function', word);
        canRegex = false;
      } else if (!afterDot && JS_BUILTINS.has(word)) {
        out += tok('builtin', word);
        canRegex = false;
      } else if (afterDot) {
        out += tok('property', word);
        canRegex = false;
      } else {
        out += escapeHtml(word);
        canRegex = false;
      }
      i = j;
      afterDot = false;
      continue;
    }

    // Braces tracking for template interpolation
    if (ch === '{') braceDepth++;
    else if (ch === '}' && braceDepth > 0) braceDepth--;

    // Multi-char operators
    const op3 = code.slice(i, i + 3);
    const op2 = code.slice(i, i + 2);
    if (/^(===|!==|>>>|<<=|>>=|&&=|\|\|=|\?\?=|\.\.\.)$/.test(op3)) {
      out += tok('operator', op3);
      i += 3;
      canRegex = op3 !== '...';
      afterDot = false;
      continue;
    }
    if (/^(==|!=|<=|>=|&&|\|\||\?\?|=>|\+\+|--|<<|>>|\+=|-=|\*=|\/=|%=|\*\*|\?\.)$/.test(op2)) {
      out += tok('operator', op2);
      i += 2;
      canRegex = op2 !== '++' && op2 !== '--' && op2 !== '?.';
      afterDot = op2 === '?.';
      continue;
    }

    if (/[+\-*/%=&|^~<>!?]/.test(ch)) {
      out += tok('operator', ch);
      canRegex = true;
      afterDot = false;
    } else if (ch === '.') {
      out += tok('punctuation', ch);
      canRegex = false;
      afterDot = true;
    } else if (/[()[\]{},;:]/.test(ch)) {
      out += tok('punctuation', ch);
      canRegex = ch !== ')' && ch !== ']';
      afterDot = false;
    } else {
      out += escapeHtml(ch);
      afterDot = false;
    }
    i++;
  }

  return { html: out, end: i };
}

function highlightJs(code) {
  return tokenizeJs(code, 0, false).html;
}

const C_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break',
  'continue', 'return', 'goto', 'sizeof', '_Alignof', '_Generic', '_Static_assert'
]);

const C_TYPES = new Set([
  'void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned',
  'const', 'volatile', 'restrict', 'static', 'extern', 'auto', 'register', 'inline',
  'typedef', 'struct', 'union', 'enum', 'bool', '_Bool', 'size_t', 'ssize_t',
  'ptrdiff_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t', 'uint8_t', 'uint16_t',
  'uint32_t', 'uint64_t', 'intptr_t', 'uintptr_t', 'FILE'
]);

const C_LITERALS = new Set([
  'NULL', 'true', 'false', 'EOF', 'stdin', 'stdout', 'stderr',
  'EXIT_SUCCESS', 'EXIT_FAILURE'
]);

function highlightCPreprocessor(line) {
  const m = line.match(/^(\s*)(#\s*[A-Za-z_]\w*)(.*)$/s);
  if (!m) return tok('meta', line);
  const [, indent, directive, rest] = m;
  let out = escapeHtml(indent) + tok('keyword', directive);

  if (/^#\s*include$/.test(directive)) {
    const inc = rest.match(/^(\s*)(<[^>\n]*>|"[^"\n]*")(.*)$/s);
    if (inc) {
      out += escapeHtml(inc[1]) + tok('string', inc[2]) + escapeHtml(inc[3]);
      return out;
    }
  }

  let i = 0;
  while (i < rest.length) {
    const ch = rest[i];
    if (ch === '/' && rest[i + 1] === '/') {
      const nl = rest.indexOf('\n', i);
      const end = nl === -1 ? rest.length : nl;
      out += tok('comment', rest.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '/' && rest[i + 1] === '*') {
      const end = rest.indexOf('*/', i + 2);
      const j = end === -1 ? rest.length : end + 2;
      out += tok('comment', rest.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < rest.length) {
        if (rest[j] === '\\' && j + 1 < rest.length) {
          j += 2;
          continue;
        }
        if (rest[j] === q) {
          j++;
          break;
        }
        j++;
      }
      out += highlightStringWithEscapes(rest.slice(i, j), false);
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const nm = rest.slice(i).match(/^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][+-]?\d+)?)[uUlLfF]*/);
      if (nm) {
        out += tok('number', nm[0]);
        i += nm[0].length;
        continue;
      }
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < rest.length && /[A-Za-z0-9_]/.test(rest[j])) j++;
      out += tok('meta', rest.slice(i, j));
      i = j;
      continue;
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}

function highlightC(code) {
  let out = '';
  let i = 0;
  let atLineStart = true;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '\n') {
      out += '\n';
      i++;
      atLineStart = true;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      let j = i;
      while (j < code.length && (code[j] === ' ' || code[j] === '\t' || code[j] === '\r')) j++;
      out += escapeHtml(code.slice(i, j));
      i = j;
      continue;
    }

    // Preprocessor directive
    if (atLineStart && ch === '#') {
      let j = i;
      while (j < code.length) {
        if (code[j] === '\n') {
          if (code[j - 1] === '\\') {
            j++;
            continue;
          }
          break;
        }
        j++;
      }
      out += highlightCPreprocessor(code.slice(i, j));
      i = j;
      atLineStart = false;
      continue;
    }

    atLineStart = false;

    // Line comment
    if (ch === '/' && next === '/') {
      let j = i + 2;
      while (j < code.length && code[j] !== '\n') j++;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const j = end === -1 ? code.length : end + 2;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // String literal
    if (ch === '"') {
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === '"') {
          j++;
          break;
        }
        if (code[j] === '\n') break;
        j++;
      }
      out += highlightStringWithEscapes(code.slice(i, j), true);
      i = j;
      continue;
    }

    // Char literal
    if (ch === "'") {
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === "'") {
          j++;
          break;
        }
        if (code[j] === '\n') break;
        j++;
      }
      out += highlightStringWithEscapes(code.slice(i, j), false);
      i = j;
      continue;
    }

    // Number
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next || ''))) {
      const m = code
        .slice(i)
        .match(/^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)[uUlLfF]*/);
      if (m) {
        out += tok('number', m[0]);
        i += m[0].length;
        continue;
      }
    }

    // Identifier / keyword / type / function
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
      const isCall = code[k] === '(';

      if (C_KEYWORDS.has(word)) {
        out += tok('keyword', word);
      } else if (C_TYPES.has(word)) {
        out += tok('type', word);
      } else if (C_LITERALS.has(word)) {
        out += tok('literal', word);
      } else if (isCall) {
        out += tok('function', word);
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }

    // Multi-char operators
    const op3 = code.slice(i, i + 3);
    const op2 = code.slice(i, i + 2);
    if (/^(<<=|>>=|\.\.\.)$/.test(op3)) {
      out += tok('operator', op3);
      i += 3;
      continue;
    }
    if (/^(->|==|!=|<=|>=|&&|\|\||\+\+|--|<<|>>|\+=|-=|\*=|\/=|%=|&=|\|=|\^=)$/.test(op2)) {
      out += tok('operator', op2);
      i += 2;
      continue;
    }

    if (/[+\-*/%=&|^~<>!?]/.test(ch)) {
      out += tok('operator', ch);
    } else if (/[()[\]{},;:.]/.test(ch)) {
      out += tok('punctuation', ch);
    } else {
      out += escapeHtml(ch);
    }
    i++;
  }

  return out;
}

function cssBlockContainsNestedRule(code, openIdx) {
  let depth = 1;
  let i = openIdx + 1;
  while (i < code.length && depth > 0) {
    const ch = code[i];
    if (ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < code.length) {
        if (code[i] === '\\' && i + 1 < code.length) {
          i += 2;
          continue;
        }
        if (code[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '{') return true;
    if (ch === '}') depth--;
    i++;
  }
  return false;
}

function highlightCss(code) {
  let out = '';
  let i = 0;
  const contextStack = ['rules'];
  let inValue = false;

  while (i < code.length) {
    const ch = code[i];
    const ctx = contextStack[contextStack.length - 1] || 'rules';

    if (/\s/.test(ch)) {
      let j = i;
      while (j < code.length && /\s/.test(code[j])) j++;
      out += escapeHtml(code.slice(i, j));
      i = j;
      continue;
    }

    // Comment
    if (ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      const j = end === -1 ? code.length : end + 2;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // String
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '\\' && j + 1 < code.length) {
          j += 2;
          continue;
        }
        if (code[j] === q) {
          j++;
          break;
        }
        if (code[j] === '\n') break;
        j++;
      }
      out += highlightStringWithEscapes(code.slice(i, j), false);
      i = j;
      continue;
    }

    if (ch === '{') {
      contextStack.push(cssBlockContainsNestedRule(code, i) ? 'rules' : 'decls');
      inValue = false;
      out += tok('punctuation', '{');
      i++;
      continue;
    }

    if (ch === '}') {
      if (contextStack.length > 1) contextStack.pop();
      inValue = false;
      out += tok('punctuation', '}');
      i++;
      continue;
    }

    if (ch === ';') {
      inValue = false;
      out += tok('punctuation', ';');
      i++;
      continue;
    }

    if (ctx === 'decls') {
      if (ch === ':' && !inValue) {
        inValue = true;
        out += tok('punctuation', ':');
        i++;
        continue;
      }

      if (!inValue) {
        const prop = code.slice(i).match(/^(--[A-Za-z0-9_-]+|-?[A-Za-z_][A-Za-z0-9_-]*)/);
        if (prop) {
          out += tok(prop[0].startsWith('--') ? 'attr' : 'property', prop[0]);
          i += prop[0].length;
          continue;
        }
      } else {
        // !important
        const imp = code.slice(i).match(/^!\s*important\b/i);
        if (imp) {
          out += tok('keyword', imp[0]);
          i += imp[0].length;
          continue;
        }

        // Hex color
        const hex = code.slice(i).match(/^#[0-9a-fA-F]{3,8}\b/);
        if (hex) {
          out += tok('number', hex[0]);
          i += hex[0].length;
          continue;
        }

        // Number with optional CSS unit
        const num = code.slice(i).match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:%|px|rem|em|vw|vh|vmin|vmax|ch|ex|cm|mm|in|pt|pc|deg|rad|grad|turn|s|ms|fr|Hz|kHz)?\b/);
        if (num && (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || '')) || ((ch === '-' || ch === '+') && /[0-9.]/.test(code[i + 1] || '')))) {
          out += tok('number', num[0]);
          i += num[0].length;
          continue;
        }

        // Custom property or CSS function / keyword
        const ident = code.slice(i).match(/^(--[A-Za-z0-9_-]+|-?[A-Za-z_][A-Za-z0-9_-]*)/);
        if (ident) {
          if (code[i + ident[0].length] === '(') {
            out += tok('function', ident[0]);
          } else if (ident[0].startsWith('--')) {
            out += tok('attr', ident[0]);
          } else {
            out += escapeHtml(ident[0]);
          }
          i += ident[0].length;
          continue;
        }
      }
    } else {
      // Selectors & at-rules context
      if (ch === '@') {
        const at = code.slice(i).match(/^@[A-Za-z_-]+/);
        if (at) {
          out += tok('keyword', at[0]);
          i += at[0].length;
          continue;
        }
      }

      if (ch === '.' || ch === '#') {
        const sel = code.slice(i).match(/^[.#][A-Za-z_-][A-Za-z0-9_-]*/);
        if (sel) {
          out += tok('selector', sel[0]);
          i += sel[0].length;
          continue;
        }
      }

      if (ch === ':') {
        const pseudo = code.slice(i).match(/^::?[A-Za-z_-][A-Za-z0-9_-]*/);
        if (pseudo) {
          out += tok('attr', pseudo[0]);
          i += pseudo[0].length;
          continue;
        }
      }

      const tag = code.slice(i).match(/^[A-Za-z_][A-Za-z0-9_-]*/);
      if (tag) {
        out += tok('tag', tag[0]);
        i += tag[0].length;
        continue;
      }
    }

    if (/[()[\],:>]/.test(ch)) {
      out += tok('punctuation', ch);
    } else if (/[+*~=^$|]/.test(ch)) {
      out += tok('operator', ch);
    } else {
      out += escapeHtml(ch);
    }
    i++;
  }

  return out;
}

function highlightHtmlTag(tagText) {
  const m = tagText.match(/^(<\/?)([A-Za-z][A-Za-z0-9:._-]*)/);
  if (!m) return escapeHtml(tagText);

  let out = tok('punctuation', m[1]) + tok('tag', m[2]);
  let i = m[0].length;

  while (i < tagText.length) {
    const ch = tagText[i];

    if (/\s/.test(ch)) {
      let j = i;
      while (j < tagText.length && /\s/.test(tagText[j])) j++;
      out += escapeHtml(tagText.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '/' && tagText[i + 1] === '>') {
      out += tok('punctuation', '/>');
      i += 2;
      continue;
    }
    if (ch === '>') {
      out += tok('punctuation', '>');
      i++;
      continue;
    }
    if (ch === '=') {
      out += tok('operator', '=');
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      while (j < tagText.length && tagText[j] !== q) j++;
      if (j < tagText.length) j++;
      out += tok('string', tagText.slice(i, j));
      i = j;
      continue;
    }

    const attr = tagText.slice(i).match(/^[^\s="'<>\/]+/);
    if (attr) {
      out += tok('attr', attr[0]);
      i += attr[0].length;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return { html: out, tagName: m[2].toLowerCase(), isClosing: m[1] === '</' };
}

function highlightHtml(code) {
  let out = '';
  let i = 0;

  while (i < code.length) {
    // HTML comment
    if (code.startsWith('<!--', i)) {
      const end = code.indexOf('-->', i + 4);
      const j = end === -1 ? code.length : end + 3;
      out += tok('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // DOCTYPE / declaration
    if (/^<!/i.test(code.slice(i, i + 2))) {
      const end = code.indexOf('>', i + 2);
      const j = end === -1 ? code.length : end + 1;
      out += tok('meta', code.slice(i, j));
      i = j;
      continue;
    }

    // Tag
    if (code[i] === '<' && /^<\/?[A-Za-z]/.test(code.slice(i, i + 3))) {
      let j = i + 1;
      let quote = '';
      while (j < code.length) {
        const ch = code[j];
        if (quote) {
          if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '>') {
          j++;
          break;
        }
        j++;
      }
      const rawTag = code.slice(i, j);
      const parsed = highlightHtmlTag(rawTag);
      if (typeof parsed === 'string') {
        out += parsed;
        i = j;
        continue;
      }
      out += parsed.html;
      i = j;

      // Embedded <style> or <script> content
      if (!parsed.isClosing && !rawTag.trimEnd().endsWith('/>')) {
        if (parsed.tagName === 'style') {
          const closeRe = /<\/style\s*>/gi;
          closeRe.lastIndex = i;
          const match = closeRe.exec(code);
          if (match) {
            out += highlightCss(code.slice(i, match.index));
            i = match.index;
          }
        } else if (parsed.tagName === 'script') {
          const typeMatch = rawTag.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
          const scriptType = typeMatch ? typeMatch[1].toLowerCase() : '';
          const isJs =
            !scriptType ||
            scriptType === 'module' ||
            scriptType.includes('javascript') ||
            scriptType.includes('ecmascript');
          if (isJs) {
            const closeRe = /<\/script\s*>/gi;
            closeRe.lastIndex = i;
            const match = closeRe.exec(code);
            if (match) {
              out += highlightJs(code.slice(i, match.index));
              i = match.index;
            }
          }
        }
      }
      continue;
    }

    // HTML entities
    if (code[i] === '&') {
      const ent = code.slice(i).match(/^&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]+);/);
      if (ent) {
        out += tok('literal', ent[0]);
        i += ent[0].length;
        continue;
      }
    }

    // Plain text up to next '<' or '&'
    let j = i + 1;
    while (j < code.length && code[j] !== '<' && code[j] !== '&') j++;
    out += escapeHtml(code.slice(i, j));
    i = j;
  }

  return out;
}

export function highlightCode(code, rawLang) {
  const lang = normalizeCodeLang(rawLang);
  if (!code) return ' ';
  switch (lang) {
    case 'html':
      return highlightHtml(code);
    case 'css':
      return highlightCss(code);
    case 'javascript':
      return highlightJs(code);
    case 'c':
      return highlightC(code);
    default:
      return escapeHtml(code);
  }
}
