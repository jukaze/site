"use strict";

import { slug, tag } from "../core/dom.js";
import { createPage } from "../core/page.js";

export function registerHomePage(posts) {
    const homeSection = createPage({
        route: "/",
        title: "",
        showBack: false,
        content: `
# C:/Tukain
### Nerdices / Pitacos / Humor quebrado
Este é o meu pequeno espaço no gingantesco mundo da internet

### Últimos posts
<div id="posts" class="card-list"></div>

### Onde você pode me encontrar
=> https://neocities.org/site/tukainpng Neocities
=> https://github.com/jukaze Github
=> https://codeberg.org/tukain Codeberg
=> https://codefloe.com/tukain Codefloe
`,
    });

    homeSection.dataset.title = "Tukain";

    const postsEl = document.getElementById("posts");
    if (posts.length === 0) {
        postsEl.append(tag("p", {}, "Nenhum post encontrado."));
    } else {
        for (const post of posts.slice(0, 3)) {
            postsEl.append(
                tag(
                    "a",
                    { class: "card-link", href: `#/blog/${slug(post.title)}` },
                    tag("span", { class: "card-title" }, post.title),
                    tag("span", { class: "post-date" }, post.date.replaceAll(".", "/")),
                ),
            );
        }
    }

    postsEl.append(
        tag("a", { class: "gem-link", href: "#/blog" }, "Ver mais posts..."),
    );
}
