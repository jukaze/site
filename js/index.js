"use strict";
import {
    create_page,
    markup,
    page_list,
    slug,
    tag,
} from "./modules/common.js";
import { pages } from "./modules/db/pages.js";
import { posts } from "./modules/db/posts.js";
import { blog } from "./modules/blog.js";

for (let page of pages) {
    create_page(`${slug(page.title)}`, page.title, markup(page.content));
}

function home() {
    tag(
        "main",
        { "id": "body" },
        tag("h1", {}, "C:/Tukain"),
        tag("h3", {}, "Linux / Nerdices / Pitacos / Humor quebrado"),
        tag("p", {}, "Este é o meu pequeno espaço no gingantesco mundo da internet ☺",),
        tag("h3", {}, "Últimos posts:"),
        tag("ul", { "id": "posts" }),
        tag("h3", {}, "Outras páginas:"),
        tag("ul", { "id": "pages" }),
        tag("h3", {}, "Redes sociais:"),
        tag("div",{},
            markup(`
=> https://neocities.org/site/tukainpng Neocities
=> https://codeberg.org/tukain Codeberg
=> https://codefloe.com/tukain Codefloe
`),
        ),
    );

    for (let p = 0; p <= 2; p++) {
        document.getElementById("posts").appendChild(
            tag(
                "a",
                {
                    "class":"blog_entry",
                    "style": "display: block",
                    "href": `#/blog/${slug(posts[p].title)}`
                }, `<span class="post_date">${posts[p].date} | </span>${posts[p].title}`,
            ),
        );
    }

    document.getElementById("posts").appendChild(
        tag(
            "a",
            {
                "style": "display: block",
                "href": `#/blog`
            }, "Ver mais..."
        ),
    );

    for (let p of pages) {
        document.getElementById("pages").appendChild(
            tag(
                "a",
                {
                    "style": "display: block",
                    "href": `#/${slug(p.title)}`
                },
                p.title,
            ),
        );
    }

    // Remove o id `body` do primeiro elemento com esse id.
}

blog();
home();
