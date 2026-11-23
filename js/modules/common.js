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
        .replaceAll("ó", "o")
        .replaceAll("ò", "o")
        .replaceAll("ô", "o")
        .replaceAll("õ", "o")
        .replaceAll("ç", "c");
}

export function markup(text) {
    let inside_pre = false;
    let result = [""];
    const keywords = [
        "exit",
        "for",
        "while",
        "do",
        "done"
    ];

    const lines = text.split("\n");

    for (let line of lines) {
        if (line.includes("'''") && !inside_pre) {
            inside_pre = true;
            result.push("<pre>\n");
        } else if (line.includes("'''") && inside_pre) {
            inside_pre = false;
            result.push("</pre>\n");
        } else if (inside_pre) {
            line = line.replace(/(["'])(?:\\.|(?!\1)[^\\\r\n])*\1/g, "<span style='color:#73c936 !important'>$&</span>");
            for (let k of keywords) if (line.includes(k)) line = line.replace(k, "<span style='color: #ffdd33'>" + k + "</span>")
            result.push(line);
            result.push("\n");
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
        document.getElementsByTagName("body")[0].setAttribute("id", "body")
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
        return tag("a", {"href":url}, url)
    } else {
        return tag("a", {"href":url}, name)
    }
}

export function create_page(
    name,
    title,
    content,
    priv = false,
    back_url = "#/",
    _class,
) {
    const id = slug(name);

    tag(
        "section",
        { "id": `/${id}`, "class": _class },
        tag("br"),
        tag("a", { "class": "back_button", "href": back_url }, "&uarr; Voltar"),
        tag("h1", { "id": `${id}_title` }, title),
        tag("div", { "id": `${id}_content` }, content),
    );

    if (!priv) {
        page_list.push(
            {
                id: `/#/${id}`,
                title: `${title}`,
            },
        );
    }
}

export function create_priv_page(name, title, content, back_url = "#/", _class) {
    create_page(name, title, content, true, back_url, _class);
}
