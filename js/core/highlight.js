"use strict";

import { escapeHtml } from "./dom.js";

const JS_KEYWORDS = new Set([
    "async", "await", "break", "case", "catch", "class", "const", "continue",
    "debugger", "default", "delete", "do", "else", "export", "extends",
    "finally", "for", "from", "function", "if", "import", "in", "instanceof",
    "let", "new", "of", "return", "static", "super", "switch", "this",
    "throw", "try", "typeof", "var", "void", "while", "with", "yield",
]);

const JS_TYPES = new Set([
    "Array", "BigInt", "Boolean", "Date", "Error", "Function", "Map", "Math",
    "Number", "Object", "Promise", "RegExp", "Set", "String", "Symbol",
    "WeakMap", "WeakSet", "console", "document", "window",
]);

const JS_BOOLEANS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);

const JS_PATTERN =
    /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<str>"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\[\s\S]|[^\\`])*`)|(?<decorator>@[a-zA-Z_$][\w$]*)|(?<num>\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?n?)\b)|(?<word>\b[a-zA-Z_$][\w$]*\b)/g;

const TS_SPEC = {
    label: "TypeScript",
    keywords: new Set([
        ...JS_KEYWORDS,
        "abstract", "as", "asserts", "declare", "enum", "implements", "infer",
        "interface", "is", "keyof", "module", "namespace", "override",
        "private", "protected", "public", "readonly", "require", "satisfies",
        "type", "using",
    ]),
    types: new Set([
        ...JS_TYPES,
        "any", "bigint", "boolean", "never", "number", "object", "string",
        "symbol", "unknown", "void", "Record", "Partial", "Required",
        "Readonly", "Pick", "Omit", "Exclude", "Extract", "NonNullable",
        "ReturnType", "Parameters",
    ]),
    booleans: JS_BOOLEANS,
    pattern: JS_PATTERN,
};

const JS_SPEC = {
    label: "JavaScript",
    keywords: JS_KEYWORDS,
    types: JS_TYPES,
    booleans: JS_BOOLEANS,
    pattern: JS_PATTERN,
};

const PYTHON_SPEC = {
    label: "Python",
    keywords: new Set([
        "and", "as", "assert", "async", "await", "break", "case", "class",
        "continue", "def", "del", "elif", "else", "except", "finally", "for",
        "from", "global", "if", "import", "in", "is", "lambda", "match",
        "nonlocal", "not", "or", "pass", "raise", "return", "try", "while",
        "with", "yield",
    ]),
    types: new Set([
        "int", "float", "str", "bool", "list", "dict", "tuple", "set",
        "frozenset", "bytes", "bytearray", "complex", "object", "type",
        "range", "enumerate", "zip", "len", "print", "input", "open", "super",
        "self", "cls", "Exception", "ValueError", "TypeError", "KeyError",
        "Optional", "Union", "Any", "Callable", "Iterable", "Sequence",
    ]),
    booleans: new Set(["True", "False", "None"]),
    pattern:
        /(?<comment>#[^\n]*)|(?<str>[fFrRbBuU]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'))|(?<decorator>@[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*)|(?<num>\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?[jJ]?)\b)|(?<word>\b[a-zA-Z_]\w*\b)/g,
};

const RUBY_SPEC = {
    label: "Ruby",
    keywords: new Set([
        "BEGIN", "END", "alias", "and", "begin", "break", "case", "class",
        "def", "defined?", "do", "else", "elsif", "end", "ensure", "for", "if",
        "in", "module", "next", "not", "or", "redo", "rescue", "retry",
        "return", "self", "super", "then", "undef", "unless", "until", "when",
        "while", "yield", "require", "require_relative", "include", "extend",
        "attr_reader", "attr_writer", "attr_accessor", "puts", "print", "raise",
    ]),
    types: new Set([
        "Array", "Hash", "String", "Integer", "Float", "Symbol", "Numeric",
        "Object", "Class", "Module", "Proc", "Lambda", "Regexp", "Range",
        "Struct", "Time", "File", "Dir", "IO", "Exception", "StandardError",
        "Enumerable", "Comparable",
    ]),
    booleans: new Set(["true", "false", "nil"]),
    pattern:
        /(?<comment>#[^\n]*|=begin[\s\S]*?=end)|(?<str>"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|(?<symbol>:[a-zA-Z_]\w*[!?]?)|(?<num>\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?)\b)|(?<word>\b[a-zA-Z_]\w*(?:[!?](?!\w)|\b))/g,
};

const LUA_SPEC = {
    label: "Lua",
    keywords: new Set([
        "and", "break", "do", "else", "elseif", "end", "for", "function",
        "goto", "if", "in", "local", "not", "or", "repeat", "return", "then",
        "until", "while",
    ]),
    types: new Set([
        "self", "coroutine", "debug", "io", "math", "os", "package", "string",
        "table", "utf8", "_G", "_VERSION", "assert", "collectgarbage", "dofile",
        "error", "getmetatable", "ipairs", "load", "loadfile", "next", "pairs",
        "pcall", "print", "rawequal", "rawget", "rawlen", "rawset", "require",
        "select", "setmetatable", "tonumber", "tostring", "type", "xpcall",
    ]),
    booleans: new Set(["true", "false", "nil"]),
    pattern:
        /(?<comment>--\[(=*)\[[\s\S]*?\]\2\]|--[^\n]*)|(?<str>\[(=*)\[[\s\S]*?\]\3\]|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|(?<num>\b(?:0[xX][\da-fA-F]+(?:\.[\da-fA-F]+)?(?:[pP][+-]?\d+)?|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|(?<word>\b[a-zA-Z_]\w*\b)/g,
};

const SHELL_SPEC = {
    label: "Shell",
    keywords: new Set([
        "if", "then", "else", "elif", "fi", "case", "esac", "for", "while",
        "until", "do", "done", "in", "function", "select", "time", "return",
        "exit", "break", "continue", "export", "local", "readonly", "unset",
        "set", "shift", "echo", "printf", "read", "source",
    ]),
    types: new Set(["true", "false", "test", "cd", "pwd", "ls", "grep", "sed", "awk"]),
    booleans: new Set(["true", "false"]),
    pattern:
        /(?<comment>#[^\n]*)|(?<str>"(?:\\.|[^"\\\r\n])*"|'[^']*')|(?<num>\b\d+(?:\.\d+)?\b)|(?<word>\b[a-zA-Z_]\w*\b)/g,
};

const C_SPEC = {
    label: "C",
    keywords: new Set([
        "auto", "break", "case", "const", "continue", "default", "do", "else",
        "enum", "extern", "for", "goto", "if", "inline", "register", "restrict",
        "return", "sizeof", "static", "struct", "switch", "typedef", "union",
        "volatile", "while",
    ]),
    types: new Set([
        "void", "char", "short", "int", "signed", "unsigned", "long", "float",
        "double", "_Bool", "bool", "_Complex", "size_t", "ptrdiff_t", "intptr_t",
        "uintptr_t", "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t",
        "uint16_t", "uint32_t", "uint64_t", "FILE",
    ]),
    booleans: new Set(["true", "false", "NULL"]),
    pattern:
        /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<str>"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|(?<decorator>#[a-zA-Z_]\w*)|(?<num>\b(?:0[xX][\da-fA-F]+[uUlL]*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[fFuUlL]*)\b)|(?<word>\b[a-zA-Z_]\w*\b)/g,
};

const LANGUAGES = new Map([
    ["js", JS_SPEC],
    ["javascript", JS_SPEC],
    ["mjs", JS_SPEC],
    ["cjs", JS_SPEC],
    ["jsx", JS_SPEC],
    ["ts", TS_SPEC],
    ["typescript", TS_SPEC],
    ["tsx", TS_SPEC],
    ["py", PYTHON_SPEC],
    ["python", PYTHON_SPEC],
    ["rb", RUBY_SPEC],
    ["ruby", RUBY_SPEC],
    ["lua", LUA_SPEC],
    ["sh", SHELL_SPEC],
    ["bash", SHELL_SPEC],
    ["shell", SHELL_SPEC],
    ["zsh", SHELL_SPEC],
    ["c", C_SPEC],
]);

function wrapMultilineToken(cls, raw) {
    return raw
        .split("\n")
        .map((part) => (part.length > 0 ? `<span class="${cls}">${escapeHtml(part)}</span>` : ""))
        .join("\n");
}

function highlightWithSpec(text, spec) {
    let out = "";
    let lastIndex = 0;
    const re = new RegExp(spec.pattern.source, spec.pattern.flags);

    for (const match of text.matchAll(re)) {
        const index = match.index;
        if (index > lastIndex) {
            out += escapeHtml(text.slice(lastIndex, index));
        }

        const raw = match[0];
        const g = match.groups || {};

        if (g.comment) {
            out += wrapMultilineToken("tok-comment", raw);
        } else if (g.str) {
            out += wrapMultilineToken("tok-str", raw);
        } else if (g.decorator) {
            out += wrapMultilineToken("tok-type", raw);
        } else if (g.symbol) {
            out += wrapMultilineToken("tok-num", raw);
        } else if (g.num) {
            out += `<span class="tok-num">${escapeHtml(raw)}</span>`;
        } else if (g.word) {
            if (spec.keywords.has(raw)) {
                out += `<span class="tok-kw">${escapeHtml(raw)}</span>`;
            } else if (spec.types.has(raw)) {
                out += `<span class="tok-type">${escapeHtml(raw)}</span>`;
            } else if (spec.booleans.has(raw)) {
                out += `<span class="tok-bool">${escapeHtml(raw)}</span>`;
            } else {
                out += escapeHtml(raw);
            }
        } else {
            out += escapeHtml(raw);
        }

        lastIndex = index + raw.length;
    }

    if (lastIndex < text.length) {
        out += escapeHtml(text.slice(lastIndex));
    }

    return out;
}

export function colorize(text, lang = "") {
    const spec = LANGUAGES.get(lang.trim().toLowerCase());
    return spec ? highlightWithSpec(text, spec) : escapeHtml(text);
}

export function renderCodeBlock(code, rawLang = "") {
    const cleanLang = rawLang.trim();
    const spec = LANGUAGES.get(cleanLang.toLowerCase());
    const label = spec ? spec.label : (cleanLang || "Texto");
    const highlighted = spec ? highlightWithSpec(code, spec) : escapeHtml(code);
    const linesHtml = highlighted
        .split("\n")
        .map(
            (line, idx) =>
                `<span class="code-line"><span class="line-num" aria-hidden="true">${idx + 1}</span><span class="line-code">${line}</span></span>`,
        )
        .join("");

    return `<div class="code-block"><div class="code-header"><span class="code-lang">${escapeHtml(label)}</span><button type="button" class="copy-code-btn" aria-label="Copiar código">Copiar</button></div><pre class="code-pre"><code class="code-lines">${linesHtml}</code></pre></div>`;
}

export function initCodeCopy() {
    document.addEventListener("click", async (event) => {
        const copyBtn = event.target.closest(".copy-code-btn");
        if (!copyBtn) return;

        const codeBlock = copyBtn.closest(".code-block");
        if (!codeBlock) return;

        const code = Array.from(codeBlock.querySelectorAll(".line-code"))
            .map((line) => line.textContent)
            .join("\n");

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(code);
            } else {
                const textarea = document.createElement("textarea");
                textarea.className = "copy-fallback";
                textarea.value = code;
                textarea.setAttribute("readonly", "");
                document.body.append(textarea);
                textarea.select();
                document.execCommand("copy");
                textarea.remove();
            }
            copyBtn.textContent = "Copiado!";
            copyBtn.classList.add("copied");
        } catch {
            copyBtn.textContent = "Erro";
        }

        clearTimeout(copyBtn._copyTimer);
        copyBtn._copyTimer = setTimeout(() => {
            copyBtn.textContent = "Copiar";
            copyBtn.classList.remove("copied");
        }, 1800);
    });
}
