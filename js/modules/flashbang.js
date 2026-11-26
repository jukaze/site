"use strict";

import { tag } from "./common.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function clear_mess() {
    await sleep(1);
    window.location.hash = "/";
    await sleep(1000);
    // '?' significa ignorar caso não existir
    document.querySelector("#flashbang")?.remove();
    await sleep(4000);
    document.querySelector("#light-mode")?.remove();
}

export function flashbang() {
    const light_mode = document.querySelector('a[href="#light-mode"]');

    light_mode.addEventListener("click", () => {
        const style = `
display: block;
position: absolute;
top: 0;
left: 0;
width: 100vw;
height: 100vh
        `;

        const eminem = new Image();
        eminem.src = "/assets/flashbang.webp";
        eminem.setAttribute("id", "flashbang");
        eminem.style = style;
        eminem.onload = () => {
            document.body.appendChild(eminem);
        };

        document.body.appendChild(
            tag(
                "div",
                {
                    "style": style,
                    "id": "light-mode",
                },
            ),
        );

        const flashbang = document.getElementById("light-mode").animate([
            { backgroundColor: "#fff" }, // 33%
            { backgroundColor: "#fff" }, // 33%
            { backgroundColor: "transparent" }, // 33%
        ], {
            delay: 800,
            duration: 4000,
        });

        flashbang.play();
        clear_mess();
    });
}

export default flashbang;
