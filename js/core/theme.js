"use strict";

const THEME_KEY = "tukain-theme";

export function initTheme() {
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
}
