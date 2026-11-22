"use strict";
import { create_page, create_priv_page, markup, slug, tag } from "./common.js";
import { posts } from "./db/posts.js";

export function blog() {
    create_page(
        "blog",
        "Blog",
        tag("div", {}, tag("div", { "id": "post_list" })),
    );

    const title = document.getElementById("blog_title");

    title.setAttribute("style", "display: flex; justify-content: space-between")
    title.appendChild(tag("span", {"style":"padding-top: 1em; color: var(--h2); font-size: x-large"}, `${posts.length} posts`));

    for (let post of posts) {
        create_priv_page(
            `blog/${slug(post.title)}`,
            `<time>${post.date.replaceAll(".", "/")} | ~${Math.ceil(post.content.split(" ").length / 238)} minutos de leitura</time>` + post.title,
            markup(post.content),
            "#/blog",
            "post",
        );
        document.getElementById("post_list").appendChild(
            tag("a", {
                "class":"blog_entry",
                "style": "display: block",
                "href": `#/blog/${slug(post.title)}`,
            }, `<span class="post_date">${post.date} | </span>${post.title}`),
        );
    }
}

export default blog;
