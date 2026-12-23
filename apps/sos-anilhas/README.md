# S.O.S. ANILHAS

Calculadora visual e simétrica de montagem de anilhas para barras olímpicas e padrão de **10 kg**, **15 kg** e **20 kg**, desenvolvida **100% em HTML, CSS e JavaScript puro (Vanilla)**, sem React, frameworks ou bibliotecas externas.

O projeto funciona como **PWA (Progressive Web App)** com suporte offline via Service Worker, tema escuro inspirado na paleta **Monokai Pro** e persistência automática das preferências no `localStorage`.

---

## Funcionalidades

- **Cálculo ótimo automático:** escolhe sempre a combinação com o menor número de anilhas (priorizando as maiores, incluindo múltiplas anilhas de 25 kg por lado quando necessário).
- **Montagem simétrica:** tudo o que é exibido para um lado é espelhado automaticamente no outro lado da barra.
- **Faixa completa de 10 a 200 kg:**
  - Atalhos rápidos para **40, 50, 60, 70, 80, 90 e 100 kg**.
  - Botões **− / +** e setas do teclado (**← / →**) com incremento de **5 em 5 kg**, de **10 a 200 kg**.
- **Regras reais de barra (modo automático e manual):**
  - Barra de **10 kg**: permitida até **50 kg**.
  - Barra de **15 kg**: permitida até **100 kg**.
  - Barra de **20 kg**: disponível para toda a faixa (e obrigatória acima de **100 kg**).
  - Ao travar uma barra manualmente e ultrapassar o limite dela, o app a mantém *guardada* e faz a substituição temporária, restaurando-a automaticamente ao retornar para a faixa permitida.
- **Visualização SVG animada:** desenha a barra e cada anilha proporcionalmente com as cores Monokai Pro e animação de encaixe (respeitando `prefers-reduced-motion`).
- **Painel "No total":** mostra a soma exata de anilhas + barra e a contagem total de peças.
- **Painel "Troca por lado":** indica exatamente o que **Sai**, **Entra**, **Fica** ou se há troca de **Barra** ao subir 5 kg em relação ao peso anterior.
- **Tabela de referência (40 a 100 kg):** resumo visual com clique direto para saltar para o peso desejado.
- **Modo Widget:** suporte responsivo via hash na URL (`#hatch_view=widget&hatch_size=small|medium|large|watch|watch_round`).
- **Instalação como app (PWA):** botão **Instalar app** exibido automaticamente em navegadores compatíveis, com cache offline completo.
- **Persistência local:** salva o último peso selecionado e a barra manual no navegador (`localStorage`).

---

## Estrutura de arquivos

Todos os caminhos no projeto são **relativos** (`./`), garantindo funcionamento tanto na raiz de um servidor quanto em subdiretórios (como GitHub Pages).

```text
.
├── index.html                    # Estrutura HTML semântica principal
├── css/
│   └── styles.css                # Estilos completos (tema Monokai Pro, responsivo e animações)
├── js/
│   ├── viewport.js               # Detecção de modo app / widget antes da renderização
│   ├── constants.js              # Constantes (limites, barras, anilhas, cores e dimensões SVG)
│   ├── storage.js                # Leitura e gravação do estado no localStorage
│   ├── calculator.js             # Regras das barras, algoritmo mínimo de anilhas e cálculo de trocas
│   ├── pwa.js                    # Registro do Service Worker e controle do botão de instalação
│   ├── app.js                    # Ponto de entrada que conecta estado, eventos e componentes
│   └── components/
│       ├── weightSelector.js     # Barra superior de seleção rápida (40 a 100 kg)
│       ├── barSelector.js        # Seletor de barra (10, 15 e 20 kg) e texto de modo
│       ├── barbellSvg.js         # Renderização SVG simétrica da barra e anilhas
│       ├── stagePanel.js         # Palco principal (peso total, fórmula, selo, −/+ e por lado)
│       ├── infoPanels.js         # Painéis "No total" e "Troca por lado"
│       └── weightsList.js        # Tabela de referência (40 a 100 kg) e linhas do widget
├── icon.svg                      # Ícone vetorial (favicon, Apple Touch Icon e PWA)
├── manifest.webmanifest          # Manifesto PWA com caminhos relativos
├── sw.js                         # Service Worker com cache offline dos módulos
├── LICENSE                       # Licença de domínio público (The Unlicense)
└── README.md                     # Documentação completa
```

---

## Requisitos

Este PWA **não possui processo de compilação**, **não usa Vite, Node.js, empacotadores ou dependências externas**. Todos os arquivos já estão prontos para execução direta no navegador usando **HTML, CSS e ES Modules nativos**, com caminhos relativos (`./`).

Basta copiar o diretório para qualquer lugar e servi-lo com **qualquer servidor HTTP estático**.

> **Importante:** não abra o `index.html` diretamente pelo protocolo `file://`, pois os navegadores bloqueiam ES Modules (`<script type="module">`) e Service Workers fora de `http://` ou `https://`.

---

## Instalação e execução local

Copie a pasta do projeto para onde desejar e sirva o diretório com qualquer servidor HTTP de sua preferência:

### Opção 1: Python (já instalado na maioria dos sistemas)

```bash
python3 -m http.server 8080
```

Depois abra no navegador: [http://localhost:8080](http://localhost:8080)

### Opção 2: PHP

```bash
php -S localhost:8080
```

### Opção 3: Caddy / Nginx / Apache

Aponte a raiz (`root` / `DocumentRoot`) do servidor para este diretório (ou para um subdiretório, já que todos os caminhos são relativos).

Exemplo com Caddy:

```bash
caddy file-server --listen :8080
```

### Opção 4: VS Code (Live Server)

1. Abra a pasta do projeto no Visual Studio Code.
2. Instale a extensão **Live Server**.
3. Clique com o botão direito em `index.html` e selecione **Open with Live Server**.

---

## Como usar

1. **Escolha o peso desejado:**
   - Clique em um dos botões principais no topo (**40 a 100 kg**), ou
   - Clique nos botões **−** e **+** para ajustar de **5 em 5 kg** (de **10 kg** até **200 kg**), ou
   - Use as teclas de seta **←** e **→** no teclado, ou
   - Clique em qualquer linha da tabela **40 a 100 kg** no final da página.
2. **Defina a barra (opcional):**
   - Por padrão, a barra fica em modo **Automático** para minimizar o número total de anilhas.
   - Toque em **10 kg**, **15 kg** ou **20 kg** para travar uma barra manualmente.
   - Para voltar à seleção inteligente, clique em **Voltar à barra automática**.
3. **Confira a montagem:**
   - Veja o diagrama simétrico da barra e a leitura **Por lado**.
   - Use o cartão **No total** para separar as anilhas antes de montar.
   - Use o cartão **Troca por lado** para saber o que remover, manter ou adicionar ao subir a carga em 5 kg.
4. **Instalar no celular ou desktop (PWA):**
   - Acesse via HTTPS (ou `localhost`).
   - Clique em **Instalar app** (quando disponível no navegador) ou use **"Adicionar à tela inicial"** no menu do navegador (Safari no iOS / Chrome no Android).
   - Após o primeiro acesso, o aplicativo abre normalmente mesmo **sem conexão com a internet**.

---

## Tabela de cores das anilhas (Monokai Pro)

| Anilha | Cor | Código Hex |
| --- | --- | --- |
| 25 kg | Rosa | `#ff6188` |
| 20 kg | Ciano | `#78dce8` |
| 15 kg | Amarelo | `#ffd866` |
| 10 kg | Verde | `#a9dc76` |
| 5 kg | Branco suave | `#e6e4e7` |
| 2,5 kg | Roxo | `#ab9df2` |

---

## Modo Widget (visualização compacta)

Você pode abrir o app em formato widget adicionando parâmetros no hash da URL:

- `./index.html#hatch_view=widget&hatch_size=small`
- `./index.html#hatch_view=widget&hatch_size=medium`
- `./index.html#hatch_view=widget&hatch_size=large`
- `./index.html#hatch_view=widget&hatch_size=watch`
- `./index.html#hatch_view=widget&hatch_size=watch_round`

---

## Publicação estática (GitHub Pages, Netlify, etc.)

Por usar exclusivamente arquivos estáticos e caminhos relativos, basta enviar todos os arquivos para qualquer hospedagem estática (como **GitHub Pages**, **Netlify** ou **Cloudflare Pages**), sem etapa obrigatória de compilação ou dependências externas.

---

## Compatibilidade com múltiplos PWAs no mesmo domínio

Se você hospeda mais de um PWA no mesmo domínio (por exemplo em subpastas como `meudominio.com/sos-anilhas/` ou sob a mesma raiz):

- **Identidade única (`id: "?app=sos-anilhas"`):** o navegador reconhece este app de forma independente, evitando que a instalação sobrescreva outro PWA do mesmo domínio.
- **Escopo restrito (`scope: "./"`):** o Service Worker e o manifesto atuam exclusivamente dentro da pasta onde o app for hospedado.
- **Cache isolado (`sos-anilhas-*`):** a limpeza e a leitura de cache nunca tocam nem apagam os arquivos de outros aplicativos instalados no mesmo domínio.

---

## Licença

Este projeto é dedicado ao **domínio público** sob a licença **The Unlicense**. Consulte o arquivo [LICENSE](./LICENSE) para mais detalhes.
