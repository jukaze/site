# Tarefas

Aplicativo de lista de tarefas (to-do) desenvolvido como **Progressive Web App (PWA)** em **HTML, CSS e JavaScript puro** (módulos ES nativos do navegador), sem frameworks, sem Vite, sem Node.js e sem processo de compilação. Basta copiar a pasta do aplicativo e servi-la com qualquer servidor HTTP estático.

## Funcionalidades

- **Cinco categorias de tarefas**:
  - **Hoje** — tarefas previstas para o dia atual e tarefas atrasadas em destaque.
  - **Agendadas** — tarefas com data futura definida.
  - **Rascunhos** — tarefas salvas para revisar depois, enviadas via `!` no início do título, botão **Rascunho**, menu de 3 pontos ou automaticamente ao detectar um conflito.
  - **Arquivadas** — histórico de tarefas concluídas.
  - **Recorrentes** — tarefas que se repetem (`diária`, `dias úteis`, `fins de semana`, `semanal`, `mensal`, `anual` ou regras naturais personalizadas). Ao concluir uma tarefa recorrente, uma cópia concluída é arquivada e a tarefa original avança automaticamente para a próxima ocorrência.
- **Detecção automática de conflitos**:
  - Ao criar uma tarefa no mesmo horário, com diferença de até 30 minutos ou com título repetido/muito parecido, o app preserva o que você digitou em **Rascunhos** e abre um aviso explicando o motivo, listando as tarefas conflitantes como botões clicáveis que levam direto até elas.
- **Prioridades com cores e ordenação automática**:
  - **Alta** (vermelho), **Média** (laranja) e **Baixa** (verde).
  - Cards ordenados automaticamente por prioridade, com atrasadas primeiro.
  - Modal visual em formato de cards explicando quando aplicar cada nível.
- **Tags e suporte inline (`#nome-da-tag`)**:
  - Digite `#nome-da-tag` diretamente no campo de criação: a tag ganha destaque em roxo enquanto você digita, aparece na prévia, é criada automaticamente caso ainda não exista e é **removida do título** quando a tarefa é salva.
  - Modal dedicado para gerenciar, selecionar, criar e excluir tags.
- **Campo de criação com linguagem natural (PT-BR)**:
  - Reconhecimento automático de datas, horários, rascunhos e recorrências ao digitar, por exemplo:
    - `"!Aguar as plantas às 16h"` (envia direto para **Rascunhos**)
    - `"para amanhã"`, `"depois de amanhã"`, `"hoje"`, `"ontem"`
    - `"daqui a 3 dias"`, `"daqui a duas semanas"`, `"daqui a 5 dias úteis"`, `"daqui a um mês"`
    - `"no início da próxima semana"`, `"no fim do mês"`, `"no início do próximo ano"`
    - dias da semana (`"na sexta"`, `"próxima segunda"`), datas explícitas (`"25/12"`, `"dia 15"`)
    - horários (`"às 14h"`, `"18:30"`, `"de manhã"`, `"à tarde"`, `"à noite"`)
    - recorrências (`"todo dia"`, `"dias úteis"`, `"todo fim de semana"`, `"todo domingo"`, `"toda segunda-feira"`, `"todo dia 5"`, `"a cada 3 dias"`, `"todo início de semana"`, `"todo fim de mês"`, `"todo início/fim de ano"`, `"todo dia 10 de março"`)
  - Botões na barra do campo para agendamento manual, tags, **Rascunho** e prioridade.
- **Interações nos cards**:
  - Botão circular (radio) à esquerda para concluir/arquivar (ou reabrir em Arquivadas).
  - Toque/clique no título abre a **página completa de edição**, onde é possível alterar título, data, horário, recorrência, prioridade, tags e detalhes extras (e ativar rascunhos).
  - Menu de 3 pontos (`⋮`) à direita: reagendar, alterar prioridade, editar tarefa, enviar aos rascunhos / ativar tarefa e excluir.
  - Gestos de arrastar: **para a esquerda** move para a lixeira; **para a direita** arquiva/conclui.
- **Lixeira com retenção de 30 dias**:
  - Tarefas excluídas ficam armazenadas por 30 dias e depois são removidas permanentemente de forma automática.
  - Ao restaurar uma tarefa com data vencida, ela é automaticamente marcada como **atrasada**.
  - Ação para esvaziar a lixeira com confirmação dentro do app.
- **Busca em tempo real**:
  - Pesquisa por título, detalhes, tags, datas, horários, prioridade, recorrência e status (incluindo `"atrasada"`, `"concluída"` e `"rascunho"`).
  - Atalho de teclado `Ctrl+K` / `Cmd+K`.
- **Tema claro e escuro + backup JSON**:
  - Alternância entre tema escuro (Monokai Pro Dark) e tema claro (Monokai Pro Light), salva localmente.
  - Exportação de todas as tarefas e tags para `.json` e importação nos modos **Mesclar** ou **Substituir tudo**.
- **Progresso do dia e PWA 100% offline**:
  - Barra de progresso exibindo quantas tarefas previstas para hoje já foram concluídas.
  - Todos os caminhos são relativos (`./`), sem requisições externas e com escopo isolado para conviver com outros PWAs no mesmo domínio.

## Estrutura do projeto

```text
├── index.html                  # Documento principal e metadados PWA
├── manifest.webmanifest        # Manifesto do PWA (caminhos relativos e ID isolado)
├── sw.js                       # Service Worker para cache offline de todo o app
├── icon.svg                    # Ícone vetorial
├── pwa-192x192.png             # Ícone PNG 192x192
├── pwa-512x512.png             # Ícone PNG 512x512
├── pwa-maskable-512x512.png    # Ícone maskable para Android
├── apple-touch-icon.png        # Ícone para iOS Safari
└── src/
    ├── main.js                 # Inicialização, atalhos e orquestração das views
    ├── core/
    │   ├── store.js            # Estado, localStorage, lixeira 30 dias, rascunhos e JSON
    │   ├── conflicts.js        # Detecção de conflitos de horário e títulos similares
    │   ├── dates.js            # Cálculos de data, atraso e recorrência (pt-BR)
    │   ├── nlp.js              # Parser de linguagem natural, #tags e prefixo !
    │   ├── search.js           # Motor de busca por metadados
    │   ├── theme.js            # Alternância e persistência de tema claro/escuro
    │   ├── pwa.js              # Registro do SW, prompt de instalação e status online/offline
    │   ├── icons.js            # Ícones SVG inline
    │   └── utils.js            # Utilitários seguros de DOM e texto
    ├── components/
    │   ├── Sidebar.js          # Barra lateral desktop e widgets reutilizáveis
    │   ├── MobileNav.js        # Cabeçalho mobile e páginas de busca/categorias
    │   ├── PromptComposer.js   # Campo de criação com destaque de #tags / ! e prévia NLP
    │   ├── TaskList.js         # Listagem, agrupamento e estados vazios
    │   ├── TaskCard.js         # Card com radio, metadados, menu e swipe
    │   ├── TaskDetailView.js   # Página completa de edição de tarefa
    │   ├── Modals.js           # Modais de conflito, prioridade, tags, agendamento, JSON e confirmação
    │   └── Toast.js            # Notificações com ação de desfazer
    └── styles/
        ├── tokens.css          # Variáveis de cores (Monokai Pro Dark e Light) e tipografia
        ├── base.css            # Reset, acessibilidade e scrollbars
        ├── layout.css          # Grid desktop, mobile e overlays
        └── components.css      # Estilos dos componentes
```

## Armazenamento

Todos os dados são salvos localmente no navegador via `localStorage`:
- Tarefas e tags: chave `monotask_pwa_state_v1`
- Preferência de tema: chave `tarefas_theme_v1`

Não há servidor backend nem envio de dados para terceiros.

## Como executar (sem compilação)

Não é necessário instalar dependências, rodar `npm build` nem usar Vite ou Node.js. Basta copiar esta pasta (ou apenas `index.html`, `manifest.webmanifest`, `sw.js`, os ícones e a pasta `src/`) para qualquer servidor HTTP estático:

- **Nginx / Apache / Caddy / IIS / GitHub Pages / Cloudflare Pages / Netlify**: aponte o servidor para este diretório (em subpasta ou raiz — todos os caminhos usam `./`).
- **Para testar localmente com Python** (já incluído na maioria dos sistemas):

```bash
python3 -m http.server 3000
```

Depois acesse `http://localhost:3000` (ou use HTTPS em produção para habilitar instalação PWA e Service Worker em outros dispositivos).

## Licença

Este projeto está em **domínio público** sob a [Unlicense](./LICENSE).
