"use strict";

const KEYWORDS = new Set([
    "exit", "for", "while", "do", "done", "fn", "function", "const", "let",
    "export", "if", "fi", "of", "in", "else", "elif", "with", "return",
    "class", "then", "as", "is", "case", "esac", "switch", "match", "yield",
    "defer", "break", "continue", "append", "insert", "delete", "assert",
    "static", "abort", "def", "free", "offset", "len", "sizeof", "typedef",
    "type", "import", "use", "from",
]);

const TYPES = new Set([
    "void", "char", "short", "int", "signed", "unsigned", "long", "float",
    "double", "_Bool", "bool", "_Complex", "_Decimal32", "_Decimal64",
    "_Decimal128", "_BitInt", "nullptr_t", "size_t", "ptrdiff_t", "intptr_t",
    "uintptr_t", "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t",
    "uint16_t", "uint32_t", "uint64_t", "wchar_t", "char8_t", "char16_t",
    "char32_t", "struct", "union", "enum", "str", "f32", "f64", "i8", "i16",
    "i32", "i64", "u8", "u16", "u32", "u64", "uint", "uintptr", "never",
    "nomem", "nullable", "rune", "size", "opaque",
]);

const BOOLEANS = new Set(["true", "false", "null"]);

const TOKEN_RE =
    /(&(?:lt|gt|amp);)|(\/\/[^\n]*)|(["'])(?:\\.|(?!\3)[^\\\r\n])*\3|(`(?:\\[\s\S]|[^\\`])*`)|\b([a-zA-Z_]\w*)\b|\b(\d+(?:\.\d+)?)\b/g;

export function slug(text) {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9/\s]/g, "")
        .trim()
        .replace(/\s+/g, "_");
}

function escapeHtml(text) {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

export function colorize(text) {
    return escapeHtml(text).replace(
        TOKEN_RE,
        (match, entity, comment, quote, backtick, word, num) => {
            if (entity) return entity;
            if (comment) return `<span class="tok-comment">${comment}</span>`;
            if (quote || backtick) return `<span class="tok-str">${match}</span>`;
            if (word) {
                if (KEYWORDS.has(word)) return `<span class="tok-kw">${word}</span>`;
                if (TYPES.has(word)) return `<span class="tok-type">${word}</span>`;
                if (BOOLEANS.has(word)) return `<span class="tok-bool">${word}</span>`;
                return word;
            }
            if (num) return `<span class="tok-num">${num}</span>`;
            return match;
        },
    );
}

export function inline(text) {
    const saved = [];
    const stash = (value) => {
        const id = saved.length;
        saved.push(value);
        return `\x00${id}\x00`;
    };

    // 1. Protege escapes, código inline e tags HTML existentes (ex: <a>, <code>)
    let out = text
        .replace(/\\([\\*_`~=\[\]])/g, (_, ch) => stash(escapeHtml(ch)))
        .replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`))
        .replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, (m) => stash(m))
        .replace(/<[^>]+>/g, (m) => stash(m));

    // 2. Links inline [texto](url) — protege a URL antes de aplicar estilos
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, rawHref) => {
        const href = rawHref.startsWith("/#/") ? rawHref.slice(1) : rawHref;
        const attrs = /^https?:\/\//.test(href)
            ? `href="${href}" target="_blank" rel="noopener noreferrer"`
            : `href="${href}"`;
        return `${stash(`<a ${attrs}>`)}${label}${stash("</a>")}`;
    });

    // 3. Formatação inline
    out = out
        .replace(/\*\*\*([\s\S]+?)\*\*\*/g, "<strong><em>$1</em></strong>")
        .replace(/(?<![\p{L}\p{N}_])___([\s\S]+?)___(?![\p{L}\p{N}_])/gu, "<strong><em>$1</em></strong>")
        .replace(/\*\*([\s\S]+?)\*\*(?!\*)/g, "<strong>$1</strong>")
        .replace(/(?<![\p{L}\p{N}_])__([\s\S]+?)__(?![\p{L}\p{N}_])/gu, "<strong>$1</strong>")
        .replace(/(?<!\*)\*([^\s*](?:[^*]*?[^\s*])?)\*(?!\*)/g, "<em>$1</em>")
        .replace(/(?<![\p{L}\p{N}_])_([^\s_](?:[^_]*?[^\s_])?)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
        .replace(/~~([^\s~](?:[\s\S]*?[^\s~])?)~~/g, "<del>$1</del>")
        .replace(/==([^\s=](?:[\s\S]*?[^\s=])?)==/g, "<mark>$1</mark>");

    // 4. Restaura conteúdo protegido
    return out.replace(/\x00(\d+)\x00/g, (_, id) => saved[Number(id)]);
}

export function markup(text) {
    const lines = text.trim().split("\n");
    const out = [];
    let paragraph = [];
    let listItems = [];
    let codeLines = [];
    let mode = null; // "pre" | "details"

    const flushParagraph = () => {
        if (paragraph.length > 0) {
            out.push(`<p>${inline(paragraph.join(" "))}</p>`);
            paragraph = [];
        }
    };

    const flushList = () => {
        if (listItems.length > 0) {
            out.push(`<ul>${listItems.join("")}</ul>`);
            listItems = [];
        }
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();

        if (line === "'''") {
            flushParagraph();
            flushList();
            if (mode === "pre") {
                out.push(`<pre><code>${colorize(codeLines.join("\n"))}</code></pre>`);
                codeLines = [];
                mode = null;
            } else {
                mode = "pre";
            }
            continue;
        }

        if (mode === "pre") {
            codeLines.push(rawLine);
            continue;
        }

        if (line === "|") {
            flushParagraph();
            flushList();
            if (mode === "details") {
                out.push("</details>");
                mode = null;
            } else {
                out.push("<details>");
                mode = "details";
            }
            continue;
        }

        if (line === "") {
            flushParagraph();
            flushList();
            continue;
        }

        if (mode === "details" && /^#{1,3}\s+/.test(line)) {
            flushParagraph();
            flushList();
            out.push(`<summary>${inline(line.replace(/^#{1,3}\s+/, ""))}</summary>`);
            continue;
        }

        if (/^###\s+/.test(line)) {
            flushParagraph();
            flushList();
            out.push(`<h3>${inline(line.slice(4))}</h3>`);
        } else if (/^##\s+/.test(line)) {
            flushParagraph();
            flushList();
            out.push(`<h2>${inline(line.slice(3))}</h2>`);
        } else if (/^#\s+/.test(line)) {
            flushParagraph();
            flushList();
            out.push(`<h1>${inline(line.slice(2))}</h1>`);
        } else if (/^=>\s+/.test(line)) {
            flushParagraph();
            flushList();
            const match = line.match(/^=>\s+(\S+)(?:\s+(.+))?$/);
            if (match) {
                const rawHref = match[1];
                const href = rawHref.startsWith("/#/") ? rawHref.slice(1) : rawHref;
                const label = match[2] ? inline(match[2]) : rawHref;
                const attrs = /^https?:\/\//.test(href)
                    ? `href="${href}" target="_blank" rel="noopener noreferrer"`
                    : `href="${href}"`;
                out.push(`<a class="gem-link" ${attrs}>${label}</a>`);
            }
        } else if (/^\*\s+/.test(line)) {
            flushParagraph();
            listItems.push(`<li>${inline(line.slice(2))}</li>`);
        } else if (/^>\s*/.test(line)) {
            flushParagraph();
            flushList();
            out.push(`<blockquote>${inline(line.replace(/^>\s*/, ""))}</blockquote>`);
        } else if (/^<(div|\/div)\b/i.test(line)) {
            flushParagraph();
            flushList();
            out.push(rawLine);
        } else {
            flushList();
            paragraph.push(line);
        }
    }

    flushParagraph();
    flushList();
    if (mode === "pre") out.push(`<pre><code>${colorize(codeLines.join("\n"))}</code></pre>`);
    if (mode === "details") out.push("</details>");

    return out.join("\n");
}

export function tag(name, attributes = {}, ...children) {
    const element = document.createElement(name);

    for (const [key, value] of Object.entries(attributes)) {
        element.setAttribute(key, value);
    }

    for (const child of children) {
        if (typeof child === "string") {
            element.insertAdjacentHTML("beforeend", child);
        } else if (typeof child === "number") {
            element.append(String(child));
        } else if (child) {
            element.append(child);
        }
    }

    return element;
}

export function createPage({
    route,
    title,
    content,
    backUrl = "#/",
    meta = "",
    showBack = true,
}) {
    const app = document.getElementById("app");
    const cleanRoute = route.startsWith("/") ? route : `/${slug(route)}`;
    const children = [];

    if (showBack) {
        children.push(tag("a", { class: "back-btn", href: backUrl }, "Voltar"));
    }

    if (meta) {
        children.push(tag("div", { class: "post-meta" }, meta));
    }

    if (title) {
        children.push(tag("h1", {}, title));
    }

    children.push(tag("div", { class: "page-content" }, markup(content)));

    const section = tag(
        "section",
        {
            class: "page-section",
            "data-route": cleanRoute,
            "data-title": title || "Tukain",
        },
        ...children,
    );

    return app.appendChild(section);
}
