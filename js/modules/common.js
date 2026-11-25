"use strict";

export const page_list = [];

export function slug(text) {
    return text.toLowerCase()
        .replaceAll(" ", "_")
        .replaceAll(",", "")
        .replaceAll(".", "")
        .replaceAll(">", "")
        .replaceAll("<", "")
        .replaceAll("-", "")
        .replaceAll("+", "")
        .replaceAll(":", "")
        .replaceAll(";", "")
        .replaceAll("?", "")
        .replaceAll("!", "")
        .replaceAll("%", "")
        .replaceAll("#", "")
        .replaceAll("*", "")
        .replaceAll("&", "")
        .replaceAll("__", "_")
        .replaceAll("___", "_")
        .replaceAll("á", "a")
        .replaceAll("à", "a")
        .replaceAll("â", "a")
        .replaceAll("ã", "a")
        .replaceAll("é", "e")
        .replaceAll("è", "e")
        .replaceAll("ê", "e")
        .replaceAll("í", "i")
        .replaceAll("î", "i")
        .replaceAll("ó", "o")
        .replaceAll("ò", "o")
        .replaceAll("ô", "o")
        .replaceAll("õ", "o")
        .replaceAll("ç", "c");
}

export function colorize(text) {
    text = text.replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll("&q", "&amp;q");

    const keywords_list = [
        "exit",
        "for",
        "while",
        "do",
        "done",
        "fn",
        "function",
        "const",
        "let",
        "while",
        "export",
        "if",
        "fi",
        "of",
        "in",
        "else",
        "elif",
        "with",
        "return",
        "class",
        "then",
        "as",
        "is",
        "case",
        "esac",
        "switch",
        "match",
        "yield",
        "defer",
        "break",
        "continue",
        "append",
        "insert",
        "delete",
        "assert",
        "static",
        "abort",
        "def",
        "free",
        "offset",
        "len",
        "sizeof",
        "struct",
        "typedef",
        "type",
        "import",
        "use",
        "from",
    ];

    const types_list = [
        "void",
        "char",
        "short",
        "int",
        "signed",
        "unsigned",
        "long",
        "float",
        "double",
        "_Bool",
        "bool",
        "_Complex",
        "_Decimal32",
        "_Decimal64",
        "_Decimal128",
        "_BitInt",
        "nullptr_t",
        "size_t",
        "ptrdiff_t",
        "intptr_t",
        "uintptr_t",
        "int8_t",
        "int16_t",
        "int32_t",
        "int64_t",
        "uint8_t",
        "uint16_t",
        "uint32_t",
        "uint64_t",
        "wchar_t",
        "char8_t",
        "char16_t",
        "char32_t",
        "struct",
        "union",
        "enum",
        "str",
        "f32",
        "f64",
        "i16",
        "i32",
        "i64",
        "i8",
        "never",
        "nomem",
        "null",
        "nullable",
        "rune",
        "size",
        "opaque",
        "u16",
        "u32",
        "u64",
        "u8",
        "uint",
        "uintptr",
    ];

    const booleans_list = [
        "true",
        "false",
    ];

    // Strings
    text = text.replace(
        /(["'])(?:\\.|(?!\1)[^\\\r\n])*\1|`(?:\\[\s\S]|[^\\`])*`/g,
        "<span style='color:#73c936 !important'>$&</span>",
    );

    for (const k of keywords_list) {
        const keyword = new RegExp(`\\b${k}\\b`, "g");
        text = text.replace(
            keyword,
            "<span style='color: #ffdd33'>" + k + "</span>",
        );
    }

    for (const t of types_list) {
        const type = new RegExp(`\\b${t}\\b`, "g");
        text = text.replace(
            type,
            "<span style='color: #95a99f'>" + t + "</span>",
        );
    }

    for (const b of booleans_list) {
        const bool = new RegExp(`\\b${b}\\b`, "g");
        text = text.replace(
            bool,
            "<span style='color: #9e95c7'>" + b + "</span>",
        );
    }

    return text;
}

export function markup(text) {
    let inside_pre = false;
    const result = [];
    const lines = text.split("\n");

    for (let line of lines) {
        if (line.includes("'''") && !inside_pre) {
            inside_pre = true;
            result.push("<pre>\n");
        } else if (line.includes("'''") && inside_pre) {
            inside_pre = false;
            result.push("</pre>\n");
        } else if (inside_pre) {
            line = colorize(line);
            result.push(line + "\n");
        } else if (!inside_pre) {
            line = line.replaceAll(/^$/gm, "<p>");
            line = line.replaceAll(/^# (.*)/gm, "<h1>$1</h1>");
            line = line.replaceAll(/^## (.*)/gm, "<h2>$1</h2>");
            line = line.replaceAll(/^### (.*)/gm, "<h3>$1</h3>");
            line = line.replaceAll(
                /^=> ([^ ]*) (.*)/gm,
                "<a style='display: block' href='$1'>$2</a>",
            );
            line = line.replaceAll(
                /^=> (.*)/gm,
                "<a style='display: block' href='$1'>$1</a>",
            );
            line = line.replaceAll(/^\* (.*)/gm, "<li>$1</li>");
            line = line.replaceAll(/^> (.*)/gm, "<blockquote>$1</blockquote>");
            result.push(line + "\n");
        }
    }

    return result.join("");
}

export function tag(name, attributes, ...content) {
    if (document.getElementById("body") === null) {
        document.getElementsByTagName("body")[0].setAttribute("id", "body");
    }
    const element = document.createElement(name);

    for (const attribute in attributes) {
        element.setAttribute(attribute, attributes[attribute]);
    }

    for (const c of content) {
        switch (typeof c) {
            case "string":
                element.innerHTML = c;
                break;
            case "number":
                element.innerText = c;
                break;
            default:
                element.appendChild(c);
        }
    }

    return document.getElementById("body").appendChild(element);
}

export function link(url, name) {
    if (name !== null) {
        return tag("a", { "href": url }, url);
    } else {
        return tag("a", { "href": url }, name);
    }
}

export function create_page(name, title, content, priv = false, back_url) {
    const id = slug(name);

    if (back_url === undefined) {
        tag(
            "section",
            { "id": `/${id}` },
            tag("br"),
            tag("a", {
                "style": "display: block",
                "href": `#/`,
            }, "&uarr; Voltar"),
            tag("h1", { "id": `${id}_title` }, title),
            tag("div", { "id": `${id}_content` }, markup(content)),
        );
    } else {
        tag(
            "section",
            { "id": `/${id}` },
            tag("br"),
            tag("a", {
                "style": "display: block",
                "href": `${back_url}`,
            }, "&uarr; Voltar"),
            tag("h1", { "id": `${id}_title` }, title),
            tag("div", { "id": `${id}_content` }, markup(content)),
        );
    }

    if (!priv) {
        page_list.push(
            {
                id: `/#/${id}`,
                title: `${title}`,
            },
        );
    }
}

export function create_priv_page(name, title, content, back_url) {
    create_page(name, title, content, true, back_url);
}
