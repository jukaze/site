"use strict";

import { escapeHtml } from "./dom.js";
import { renderCodeBlock } from "./highlight.js";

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
    let codeLang = "";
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

        if (mode === "pre") {
            if (line === "'''") {
                out.push(renderCodeBlock(codeLines.join("\n"), codeLang));
                codeLines = [];
                codeLang = "";
                mode = null;
            } else {
                codeLines.push(rawLine);
            }
            continue;
        }

        if (line.startsWith("'''")) {
            flushParagraph();
            flushList();
            codeLang = line.slice(3).trim();
            mode = "pre";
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
    if (mode === "pre") out.push(renderCodeBlock(codeLines.join("\n"), codeLang));
    if (mode === "details") out.push("</details>");

    return out.join("\n");
}
