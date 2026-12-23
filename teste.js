"use strict";

import { createPage } from "./common.js";

export function teste() {
    createPage({
        route: "/teste",
        title: "Página de testes",
        content: `
Esta é apenas uma página de testes.

## Formatação inline

Texto normal com **negrito**, *itálico*, ***negrito e itálico***, ==destaque==, ~~tachado~~, \`código **literal**\` e [link inline](#/teste).

* Item de lista com **negrito** e ==destaque==
* Variável com \`snake_case\` e texto com snake_case_fora

## Citações

> "Aos amigos Danone, aos inimigos a Lei Felca"
> — EduUu, Games

## Listas

* 1.
* 2.
* 3.

## Details

|
# Teste
> Isso

é

> só

um

> teste
|

## Links

=> #/teste
=> #/teste Página de testes

## Syntax Highlighting

'''
export function tag(name, attributes, ...content) {
    const element = document.createElement(name);

    for (const attribute in attributes) {
        element.setAttribute(attribute, attributes[attribute]);
    }

    return element;
}
'''
`,
    });
}

export default teste;
