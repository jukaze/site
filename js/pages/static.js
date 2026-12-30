"use strict";

import { slug } from "../core/dom.js";
import { createPage } from "../core/page.js";

export function registerStaticPages(pages) {
    for (const page of pages) {
        createPage({
            route: `/${slug(page.title)}`,
            showBack: false,
            title: page.title,
            content: page.content,
        });
    }

    createPage({
        route: "/not_found",
        title: "Erro 404 — Página não encontrada",
        content: "A página que você estava procurando não existe.",
    });
}
