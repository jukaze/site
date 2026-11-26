"use strict";

import { create_priv_page } from "./common.js";

function check_url() {
    console.log(window.location.pathname)
    if (
        document.getElementById(window.location.hash.replace("#", "")) === null
    ) {
        window.location.hash = "#/404";
    }
}

export function not_found() {
    create_priv_page(
        "404",
        "<b>Erro 404</b> &mdash; Página não encontrada",
        "A página que você estava procurando não existe.",
        "#/",
    );

    check_url();

    window.addEventListener("hashchange", () => {
        check_url();
    });
}

export default not_found;
