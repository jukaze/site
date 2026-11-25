"use strict";
import { create_page, create_priv_page, slug, tag } from "./common.js";
import posts from "./db/posts.js";

export function blog() {
    create_page(
        "blog",
        "Blog",
        `<div id="post_list"></div>`,
    );

    const title = document.getElementById("blog_title");

    title.setAttribute(
        "style",
        "display: flex; justify-content: space-between",
    );

    title.appendChild(
        tag(
            "span",
            {
                "style":
                    "align-self: end; color: var(--h2); font-size: x-large",
            },
            `${posts.length} posts`,
        ),
    );

    for (const post of posts) {
        create_priv_page(
            `blog/${slug(post.title)}`,
            `<time>
                <span class="post_date">${post.date.replaceAll(".", "/")}</span>
                <span>&mdash;</span>
                <span class="read_time">~${
                Math.ceil(post.content.split(" ").length / 238)
            } minutos de leitura</span>
            </time>` + post.title,
            post.content,
            "#/blog",
        );
        document.getElementById("post_list").appendChild(
            tag(
                "a",
                {
                    "class": "blog_entry",
                    "style": "display: block",
                    "href": `#/blog/${slug(post.title)}`,
                },
                `<span class="post_date">${post.date}</span> <span>&mdash;</span> ${post.title}`,
            ),
        );
    }
}

export default blog;
