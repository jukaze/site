"use strict";

import { initCodeCopy } from "./core/highlight.js";
import { initNav } from "./core/nav.js";
import { loadPosts } from "./core/posts.js";
import { initRouter } from "./core/router.js";
import { initTheme } from "./core/theme.js";
import pages from "./data/pages.js";
import { registerBlogPages } from "./pages/blog.js";
import { registerHomePage } from "./pages/home.js";
import { registerStaticPages } from "./pages/static.js";
import { registerTestPage } from "./pages/teste.js";

initTheme();
initCodeCopy();

const { setMenuOpen } = initNav(pages);
registerStaticPages(pages);
registerTestPage();

async function init() {
    const posts = await loadPosts();
    registerHomePage(posts);
    registerBlogPages(posts);
    initRouter({ onNavigate: () => setMenuOpen(false) });
}

init();
