"use strict";

import { slug, tag } from "./dom.js";
import { markup } from "./markup.js";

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
