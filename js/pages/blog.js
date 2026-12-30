"use strict";

import { slug, tag } from "../core/dom.js";
import { createPage } from "../core/page.js";

export function registerBlogPages(posts) {
    const listContainer = tag("div", { id: "post_list", class: "card-list" });

    for (const post of posts) {
        const postSlug = slug(post.title);
        const words = post.content.trim().split(/\s+/).length;
        const minutes = Math.max(1, Math.ceil(words / 238));
        const formattedDate = post.date.replaceAll(".", "/");

        createPage({
            route: `/blog/${postSlug}`,
            title: post.title,
            meta: `<time>${formattedDate}</time><span>&bull;</span><span>~${minutes} ${minutes === 1 ? "minuto" : "minutos"} de leitura</span>`,
            content: post.content,
            backUrl: "#/blog",
        });

        listContainer.append(
            tag(
                "a",
                { class: "card-link", href: `#/blog/${postSlug}` },
                tag("span", { class: "card-title" }, post.title),
                tag("span", { class: "post-date" }, formattedDate),
            ),
        );
    }

    const blogSection = createPage({
        route: "/blog",
        title: "Blog",
        showBack: false,
        content: "",
        backUrl: "#/",
    });

    const heading = blogSection.querySelector("h1");
    const header = tag(
        "div",
        { class: "section-header" },
        heading.cloneNode(true),
        tag("span", { class: "badge" }, `${posts.length} posts`),
    );
    heading.replaceWith(header);
    blogSection.querySelector(".page-content").append(listContainer);
}
