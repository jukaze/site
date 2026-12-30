"use strict";

import { initCodeCopy } from "./core/highlight.js";
import { initNav } from "./core/nav.js";
import { initRouter } from "./core/router.js";
import { initTheme } from "./core/theme.js";
import pages from "./data/pages.js";
import posts from "./data/posts.js";
import { registerBlogPages } from "./pages/blog.js";
import { registerHomePage } from "./pages/home.js";
import { registerStaticPages } from "./pages/static.js";
import { registerTestPage } from "./pages/teste.js";

initTheme();
initCodeCopy();

registerHomePage(posts);
registerStaticPages(pages);
registerBlogPages(posts);
registerTestPage();

const { setMenuOpen } = initNav(pages);
initRouter({ onNavigate: () => setMenuOpen(false) });
