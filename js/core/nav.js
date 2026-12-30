"use strict";

import { slug, tag } from "./dom.js";

export function initNav(pages) {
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

    document.addEventListener("click", (event) => {
        if (mainNav.classList.contains("open") && !event.target.closest(".app-bar")) {
            setMenuOpen(false);
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && mainNav.classList.contains("open")) {
            setMenuOpen(false);
        }
    });

    return { setMenuOpen };
}
