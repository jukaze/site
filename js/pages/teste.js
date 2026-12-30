"use strict";

import { createPage } from "../core/page.js";

export function registerTestPage() {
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

\`\`\`javascript
export function tag(name, attributes, ...content) {
    const element = document.createElement(name);

    for (const attribute in attributes) {
        element.setAttribute(attribute, attributes[attribute]);
    }

    return element;
}
\`\`\`

\`\`\`typescript
interface User {
    id: number;
    name: string;
    active: boolean;
}

const greet = (user: User): string => \`Olá, \${user.name}!\`;
\`\`\`

\`\`\`python
# Exemplo em Python
def fatorial(n: int) -> int:
    if n <= 1:
        return 1
    return n * fatorial(n - 1)
\`\`\`

\`\`\`ruby
# Exemplo em Ruby
class Pessoa
  attr_reader :nome

  def initialize(nome)
    @nome = nome
  end
end
\`\`\`

\`\`\`lua
-- Exemplo em Lua
local function soma(a, b)
    return a + b
end
print(soma(2, 3))
\`\`\`

\`\`\`
Bloco sem linguagem informada: sem syntax highlighting (return, const, def, true).
\`\`\`
`,
    });
}
