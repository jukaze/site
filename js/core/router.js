"use strict";

export function initRouter({ onNavigate } = {}) {
    function navigate() {
        onNavigate?.();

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
}
