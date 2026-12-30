"use strict";

export function slug(text) {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9/\s]/g, "")
        .trim()
        .replace(/\s+/g, "_");
}

export function escapeHtml(text) {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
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
