"use strict";

import { createPage, slug, tag } from "./common.js";
import pages from "./pages.js";
import posts from "./posts.js";
import blog from "./blog.js";
import teste from "./teste.js";

/* 1. Tema Monokai Pro (Dark / Light) */
const THEME_KEY = "tukain-theme";
const themeBtn = document.getElementById("theme-toggle");
const themeMeta = document.querySelector('meta[name="theme-color"]');

function applyTheme(theme) {
    const isLight = theme === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
    themeBtn.textContent = isLight ? "🌙" : "☀";
    themeMeta.setAttribute("content", isLight ? "#ede7e5" : "#221f22");
    localStorage.setItem(THEME_KEY, theme);
}

const savedTheme = localStorage.getItem(THEME_KEY);
const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
applyTheme(savedTheme || (prefersLight ? "light" : "dark"));

themeBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "light" ? "dark" : "light");
});

/* 2. Página inicial */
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
postsEl.append(
    tag("a", { class: "gem-link", href: "#/blog" }, "Ver mais posts..."),
);

/* 3. Registro das páginas, blog, testes e 404 */
for (const page of pages) {
    createPage({
        route: `/${slug(page.title)}`,
        showBack: false,
        title: page.title,
        content: page.content,
    });
}

blog();
teste();

createPage({
    route: "/not_found",
    title: "Erro 404 — Página não encontrada",
    content: "A página que você estava procurando não existe.",
});

/* 4. Navegação e Menu Hambúrguer */
const mainNav = document.getElementById("main-nav");
const menuBtn = document.getElementById("menu-toggle");

const navItems = [
    { href: "#/", label: "Início" },
    { href: "#/blog", label: "Blog" },
    ...pages.map((p) => ({
        href: `#/${slug(p.title)}`,
        label: p.title,
    })),
];

for (const item of navItems) {
    mainNav.append(tag("a", { class: "nav-link", href: item.href }, item.label));
}

function setMenuOpen(open) {
    mainNav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
    menuBtn.textContent = open ? "✕" : "☰";
}

menuBtn.addEventListener("click", () => {
    setMenuOpen(!mainNav.classList.contains("open"));
});

document.addEventListener("click", async (event) => {
    const copyBtn = event.target.closest(".copy-code-btn");
    if (copyBtn) {
        const codeBlock = copyBtn.closest(".code-block");
        if (!codeBlock) return;

        const code = Array.from(codeBlock.querySelectorAll(".line-code"))
            .map((line) => line.textContent)
            .join("\n");

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(code);
            } else {
                const textarea = document.createElement("textarea");
                textarea.className = "copy-fallback";
                textarea.value = code;
                textarea.setAttribute("readonly", "");
                document.body.append(textarea);
                textarea.select();
                document.execCommand("copy");
                textarea.remove();
            }
            copyBtn.textContent = "Copiado!";
            copyBtn.classList.add("copied");
        } catch {
            copyBtn.textContent = "Erro";
        }

        clearTimeout(copyBtn._copyTimer);
        copyBtn._copyTimer = setTimeout(() => {
            copyBtn.textContent = "Copiar";
            copyBtn.classList.remove("copied");
        }, 1800);
        return;
    }

    if (mainNav.classList.contains("open") && !event.target.closest(".app-bar")) {
        setMenuOpen(false);
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mainNav.classList.contains("open")) {
        setMenuOpen(false);
    }
});

/* 5. Roteador único */
function navigate() {
    setMenuOpen(false);

    if (!window.location.hash) {
        window.location.hash = "#/";
        return;
    }

    const route = window.location.hash.slice(1);
    const sections = document.querySelectorAll(".page-section");
    const target = document.querySelector(`.page-section[data-route="${CSS.escape(route)}"]`);

    if (!target) {
        window.location.hash = "#/not_found";
        return;
    }

    sections.forEach((sec) => sec.classList.toggle("active", sec === target));

    document.querySelectorAll(".nav-link").forEach((link) => {
        const href = link.getAttribute("href");
        const isActive =
            href === window.location.hash ||
            (href === "#/blog" && route.startsWith("/blog/"));
        link.classList.toggle("active", isActive);
    });

    document.title = route === "/" ? "C:/Tukain" : `C:/${target.dataset.title}`;
    window.scrollTo(0, 0);
}

window.addEventListener("hashchange", navigate);
navigate();
