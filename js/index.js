"use strict";
import {
    create_page,
    create_priv_page,
    markup,
    slug,
    tag,
} from "./modules/common.js";
import pages from "./modules/db/pages.js";
import posts from "./modules/db/posts.js";
import blog from "./modules/blog.js";
import teste from "./modules/teste.js";

for (const page of pages) {
    create_page(`${slug(page.title)}`, page.title, page.content);
}

function home() {
    tag(
        "main",
        { "id": "/" },
        markup(`
# C:/Tukain
### Nerdices / Pitacos / Humor quebrado
Este é o meu pequeno espaço no gingantesco mundo da internet ☺

### Últimos posts:
<div id='posts'></div>

### Outras páginas:
<div id='pages'></div>

### Redes sociais:
=> https://neocities.org/site/tukainpng Neocities
=> https://codeberg.org/tukain Codeberg
=> https://codefloe.com/tukain Codefloe

=> #light-mode Modo claro
        `),
    );

    for (let p = 0; p <= 2; p++) {
        document.getElementById("posts").appendChild(
            tag(
                "a",
                {
                    "class": "blog_entry",
                    "style": "display: block",
                    "href": `#/blog/${slug(posts[p].title)}`,
                },
                `<span class="post_date">${
                    posts[p].date
                }</span> <span>&mdash;</span> ${posts[p].title}`,
            ),
        );
    }

    document.getElementById("posts").appendChild(
        tag(
            "a",
            { "style": "display: block", "href": `#/blog` },
            "Ver mais...",
        ),
    );

    for (const p of pages) {
        document.getElementById("pages").appendChild(
            tag(
                "a",
                {
                    "style": "display: block",
                    "href": `#/${slug(p.title)}`,
                },
                `&rarr; ${p.title}`,
            ),
        );
    }
}

blog();
teste();
home();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const light_mode = document.querySelector('a[href="#light-mode"]');

async function clear_mess() {
    await sleep(1000);
    // '?' significa ignorar caso não existir
    document.querySelector("#light-mode-img")?.remove();
    await sleep(4000);
    document.querySelector("#light-mode")?.remove();
    window.location.hash = "/";
}

light_mode.addEventListener("click", () => {
    document.getElementById("/").appendChild(
        tag(
            "img",
            {
                "id": "light-mode-img",
                "style": `
                     display: block;
                     position: absolute;
                     top: 0;
                     left: 0;
                     width: 100vw;
                     height: 100vh
                `,
                "src": "/assets/flashbang.webp",
            },
        ),
        tag("div", { "id": "light-mode" }),
    );

    const flashbang = document.getElementById("light-mode");

    flashbang.setAttribute(
        "style",
        `
        display: block;
        position: absolute;
        top: 0;
        left: 0;
        min-width: 100vw;
        min-height: 100vh;
    `,
    );

    const flashbang_animation = flashbang.animate([
        { backgroundColor: "#fff" },
        { backgroundColor: "#fff" },
        { backgroundColor: "transparent" },
    ], {
        delay: 800,
        duration: 4000,
    });

    flashbang_animation.play();
    clear_mess();
});

create_priv_page(
    "404",
    "<b>Erro 404</b> &mdash; Página não encontrada",
    "A página que você estava procurando não existe.",
    "#/",
);

window.addEventListener("hashchange", (hash) => {
    if (
        document.getElementById(window.location.hash.replace("#", "")) ===
            null && window.location.hash != "#light-mode"
    ) {
        window.location.hash = "#/404";
    }
});
