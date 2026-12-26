# Finanças

Aplicativo web progressivo (PWA) para controle financeiro pessoal, desenvolvido com **HTML, CSS e JavaScript puros** (ES Modules nativos), sem frameworks, sem processo de compilação e sem dependências de Node.js ou Vite. Todos os arquivos utilizam caminhos relativos, permitindo copiar o diretório diretamente para qualquer servidor HTTP estático e usar normalmente — inclusive offline.

## Funcionalidades

- **Visão Geral & Lançamentos**
  - Registro de receitas e despesas com data, descrição, categoria e valor.
  - Resumo financeiro (receitas, despesas, saldo líquido, taxa de economia e ticket médio).
  - Gráficos interativos **Por Categoria** (rosca) e **Fluxo Mensal** (barras e linha de saldo), com filtro ao clicar.
  - Busca, filtros por tipo, categoria e período, ordenação e edição rápida ou inline.
- **Cartão de Crédito**
  - Gerenciamento de múltiplos cartões (nome, cor e dia de vencimento).
  - Controle de compras à vista (`1/1`) e parceladas, com cálculo do valor restante e projeção para os próximos 8 meses.
  - Botões **Lançar Fatura** (envia o total do cartão como despesa nos Lançamentos) e **Excluir** diretamente em cada cartão.
  - Ação para avançar faturas em `+1 mês` e limpar compras quitadas.
- **Mensalidades**
  - Cadastro de contas fixas e assinaturas com dia de vencimento, categoria, valor e meio de pagamento.
  - Controle de status (**Pago** / **Pendente** / **Pausada**), distribuição por categoria e progresso mensal.
  - Lançamento automático para **Cartão de Crédito** (quando vinculada a um cartão) ou **Lançamentos** (PIX, débito, boleto ou dinheiro).
- **Modos de visualização**
  - **Mínima**: interface compacta focada nos indicadores e listas principais (com texto deslizante para nomes e valores longos em cartões).
  - **Simples**: indicadores principais combinados com os gráficos de resumo.
  - **Detalhada**: formulários inline, filtros completos, tabelas editáveis e ações avançadas.
- **Personalização & Exportação (JSON, CSV e PDF)**
  - Tema **Monokai Pro** (escuro padrão) e **Monokai Pro Light** (claro).
  - Seleção de moeda (`R$`, `$`, `€`, `£`).
  - Importação e exportação de backup completo em **JSON** (incluindo arrastar e soltar).
  - Exportação de planilhas em **CSV** (UTF-8 com separador `;`) para relatório completo, lançamentos (todos ou filtrados), cartão ou mensalidades.
  - Exportação de relatório em **PDF** (gerado 100% no navegador) com seleção de período (este mês, mês passado, últimos 3/6/12 meses ou data personalizada), opção de **agrupar lançamentos iguais** por descrição e páginas finais com os gráficos **Despesas por Categoria** e **Receitas por Categoria**.

## Como usar

Não é necessário instalar pacotes nem compilar nada. Basta copiar os arquivos do diretório para qualquer servidor web HTTP (inclusive em subpastas, como `https://seusite.com/financas/`).

### 1. Servindo localmente com qualquer servidor HTTP

Escolha qualquer servidor estático na pasta do projeto:

```bash
# Python 3
python3 -m http.server 8080

# PHP
php -S localhost:8080

# BusyBox / Caddy / Nginx / Apache
caddy file-server --listen :8080
```

Depois abra `http://localhost:8080` no navegador.

> **Importante:** por exigência dos navegadores para ES Modules e Service Workers, abra o aplicativo por meio de um servidor HTTP (`http://localhost` ou `https://`), e não abrindo o `index.html` diretamente via `file://`.

### 2. Instalando como aplicativo (PWA)
Ao acessar o app em HTTPS ou `localhost`, utilize o botão **Instalar App** no cabeçalho (ou a opção de instalação do próprio navegador) para adicioná-lo à tela inicial/desktop e usá-lo offline.

### 3. Fazendo backup dos seus dados
Como o armazenamento é local no navegador (`IndexedDB`), limpezas de cache/dados do site podem apagar os registros. Para manter seus dados seguros:
1. Clique em **Importar / Exportar** no cabeçalho.
2. Clique em **Baixar JSON** para salvar um backup completo, **Baixar CSV** para abrir em planilhas ou **Exportar PDF** para gerar um relatório formatado.
3. Para restaurar em outro dispositivo ou navegador, selecione ou arraste o arquivo `.json` salvo na área **Importar Backup (.JSON)**.

## Estrutura do projeto

```text
.
├── index.html             # Estrutura principal da aplicação
├── styles.css             # Estilos, temas Monokai Pro e responsividade
├── app.js                 # Ponto de entrada (ES Module nativo)
├── manifest.webmanifest   # Manifesto PWA com caminhos relativos
├── sw.js                  # Service Worker para cache offline
├── icon.svg               # Ícone vetorial do app
├── js/
│   ├── actions.js         # Callbacks compartilhados entre módulos
│   ├── charts.js          # Gráficos em Canvas e interações
│   ├── constants.js       # Constantes, categorias e paleta
│   ├── credit.js          # Lógica de cartões e compras
│   ├── dom.js             # Referências centralizadas aos elementos DOM
│   ├── marquee.js         # Efeito de texto deslizante no modo Mínima
│   ├── modals.js          # Modais de backup, exportação PDF, adição e edição
│   ├── pdf.js             # Gerador puro de PDF com gráficos por categoria
│   ├── pwa.js             # Registro do Service Worker e instalação
│   ├── state.js           # Estado compartilhado e helpers de IDs/cartões
│   ├── db.js              # Camada de persistência IndexedDB
│   ├── storage.js         # Persistência IndexedDB e JSON/CSV
│   ├── subscriptions.js   # Lógica de mensalidades e assinaturas
│   ├── transactions.js    # Lógica de lançamentos, KPIs e filtros
│   ├── ui.js              # Abas, modos de visualização, tema e eventos globais
│   └── utils.js           # Formatação, datas, toasts e edição inline
├── LICENSE                # Licença de domínio público (The Unlicense)
└── README.md              # Este guia
```

## Privacidade

O aplicativo não utiliza servidor próprio, login ou envio de dados para terceiros. Todas as informações financeiras permanecem armazenadas exclusivamente no navegador do usuário.

## Licença

Liberado em domínio público sob [The Unlicense](./LICENSE).
