# Anotações

**Anotações** é um Progressive Web App (PWA) de anotações em Markdown feito com **HTML, CSS e JavaScript puro (ES Modules)**, sem dependências de runtime. Todos os dados são salvos localmente no navegador (`IndexedDB`), funcionando offline e com caminhos relativos (`./`) para publicação em qualquer raiz ou subdiretório.

## Recursos

- **Pastas e subpastas coloridas:** organize suas anotações em hierarquia ilimitada, com opção de fixar notas importantes.
- **Drag-and-drop:** arraste pastas e anotações para reordenar, mover entre pastas, voltar para a raiz ou enviar para a lixeira (desktop e toque).
- **Tags:** adicione `#tags` às anotações com autocompletar, clique em uma tag na nota ou na barra lateral para filtrar, e busque por pasta, título, conteúdo ou `#tag`.
- **Editor Markdown com 3 modos:**
  - **Inline:** edição bloco a bloco com renderização instantânea.
  - **Dividido:** código Markdown à esquerda e pré-visualização ao lado.
  - **Puro:** texto Markdown simples em tela cheia.
- **Syntax highlighting nativo:** destaque de código no tema Monokai Pro para **HTML** (incluindo `<style>` e `<script>` embutidos), **CSS**, **JavaScript** (`js`, `mjs`, `cjs`) e **C** (`h`), com botão de copiar.
- **Lixeira com restauração:** notas e pastas excluídas podem ser restauradas ou removidas permanentemente.
- **Tema Monokai Pro claro e escuro:** alternância rápida entre os modos escuro (padrão) e claro.
- **Backup em JSON:** exporte (download ou cópia) e importe seus dados em modo de mesclagem ou substituição.
- **PWA instalável e offline:** `manifest.webmanifest` e Service Worker com cache de todos os módulos e assets estáticos.

## Como usar

1. **Criar pastas e notas:** clique no ícone de nova pasta no cabeçalho da barra lateral ou no botão **Nova nota** para começar.
2. **Organizar:** use o ícone de editar/excluir em cada pasta, altere a pasta da nota pelo seletor no topo do editor ou arraste itens diretamente na barra lateral.
3. **Adicionar tags:** abaixo do título da nota, digite o nome da tag e pressione `Enter`, `,` ou clique em `+`. Clique no `×` para remover ou clique na própria tag para filtrar a lista.
4. **Escrever em Markdown:** use a barra de formatação ou digite diretamente (títulos `#`, listas, checklists `- [ ]`, citações `>`, `==destaque==`, tabelas e blocos de código com ```` ```linguagem ````).
5. **Alternar visualização e tema:** escolha entre os modos *Inline*, *Dividido* e *Puro* na barra do editor e use o botão de tema para alternar entre escuro e claro.
6. **Fazer backup:** abra o botão **Dados / JSON** no rodapé da barra lateral para exportar ou importar suas anotações.
7. **Instalar como app:** em navegadores compatíveis, clique no botão **Instalar app** (no iOS, use *Compartilhar → Adicionar à Tela de Início*).

## Estrutura modular

Todos os arquivos ficam organizados a partir da raiz com caminhos relativos (`./`), sem etapa de compilação ou pasta intermediária:

```text
.
├── index.html                  # Estrutura HTML principal
├── manifest.webmanifest        # Manifesto do PWA (ícones, escopo e cores)
├── sw.js                       # Service Worker (cache offline de módulos e assets)
├── LICENSE                     # Licença de domínio público (The Unlicense)
├── README.md                   # Documentação do PWA
└── assets/
    ├── styles.css              # Estilos e tokens do tema Monokai Pro (Dark/Light)
    ├── icon.svg                # Ícone vetorial
    ├── apple-touch-icon.png
    ├── pwa-192x192.png
    ├── pwa-512x512.png
    ├── pwa-maskable-512x512.png
    └── js/
        ├── main.js             # Ponto de entrada, eventos e inicialização
        ├── constants.js        # Configurações e nomes do banco IndexedDB
        ├── db.js               # Persistência local via IndexedDB
        ├── dom.js              # Referências centralizadas aos elementos do DOM
        ├── state.js            # Estado, dados iniciais, persistência e hierarquia
        ├── utils.js            # Utilitários gerais, toast e navegação mobile
        ├── theme.js            # Tema Monokai Pro claro/escuro
        ├── tags.js             # Criação, remoção, filtro e busca por tags
        ├── syntax.js           # Syntax highlighting (HTML, CSS, JavaScript e C)
        ├── markdown.js         # Parser e renderizador Markdown (inline e blocos)
        ├── sidebar.js          # Renderização da árvore de pastas e notas
        ├── dnd.js              # Reordenação e movimentação por drag-and-drop
        ├── editor.js           # Modos Inline, Dividido, Puro e barra Markdown
        ├── modals.js           # Modais de pastas, confirmação e lixeira
        ├── backup.js           # Exportação e importação em JSON
        └── pwa.js              # Status online/offline, instalação e Service Worker
```

## Execução e publicação (Zero Build)

Este PWA **não depende de compilação, bundler, Node.js ou Vite**. Basta copiar os arquivos (`index.html`, `manifest.webmanifest`, `sw.js` e `assets/`) para qualquer diretório e servi-los com qualquer servidor HTTP estático (inclusive em subdiretórios, pois todos os caminhos são relativos):

```bash
# Python
python3 -m http.server 8080

# PHP
php -S localhost:8080
```

Também pode ser publicado diretamente copiando os arquivos para **Nginx**, **Apache**, **Caddy** ou **GitHub Pages**.

> Nota sobre Service Worker e ES Modules: navegadores exigem que o PWA seja aberto via `http://` (ou `https://` / `localhost`), não diretamente por `file://`.

## Licença

Este projeto é dedicado ao **domínio público** sob os termos de [The Unlicense](./LICENSE).
