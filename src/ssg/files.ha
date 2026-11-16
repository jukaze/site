// TODO: Usar o `convert_gmi` para converter cada `file` e usar o resultado
// dele para criar as demais páginas.

export const teste = file {
	path = "public/teste.html",
	content = `# teste
Isso é só um teste  

=> https://harelang.org`,
};

export const homepage = file {
	path = "public/index.html",
	content = `# C:/Tukain/
### Linux / Nerdices / Pitacos / Humor quebrado
Este é o meu pequeno espaço no gingantesco mundo da internet ☺

### Páginas:
=> /blog Blog
=> /aboutme.html Sobre mim

### Redes sociais:
=> https://neocities.org/site/tukainpng Neocities
=> https://codeberg.org/tukain Codeberg
=> https://codefloe.com/tukain Codefloe
`,
};

export const aboutme = file {
	path = "public/aboutme.html",
	content = `# Sobre mim
Olá! Tudo bem com você? Espero que sim! Meu nickname é Tukain, mas meu nome verdadeiro é Diogo Fernandes. Sou brasileiro e gosto deste vasto mundo chamado internet (algumas partes dele pelo menos, não vamos comentar muito sobre as demais).

Atualmente tenho 21 anos, e desde meus 14 anos eu fico mexendo com Linux. Já cheguei a sonhar em ser programador, mas com o passar dos anos isso foi esfriando, até que chegou o Boom das IAs e tacou nitrogênio líquido encima dele.

Mas essa fase minha fez com que eu obtivesse conhecimento de várias coisas envolvendo computadores, o que vira e mexe é uma grande mão na roda.

Foi por conta dela que aprendi a usar Shell Scripts, criar sites, brincar um pouco com Docker, customizar a distro Linux que está instalada na minha máquina (atualmente é o Alpine) entre outras coisas.

Não sou muito de ler, mas tenho alguns mangás físicos e alguns livros digitais (quem sabe um dia eu leio).
`,
};

export const styles = file {
	path = "public/styles.css",
	content = `
:root {
    --accent:       #73c936;
    --active:       #f43841;
    --background:   #181818;
    --foreground:   #eeeeee;
    --grey:         #282828;

    --h1:           #ffdd33;
    --h2:           #cc8c3c;
    --h3:           #96a6c8;

    --bold:         #f33841;

    --border: solid .2em var(--grey);
}

*::-webkit-scrollbar {
    display: none;
}

* {
    margin: 0;
    padding: 0;
}

@font-face {
    src: url('/8bit.woff2');
    font-family: '8bit';
}

html {
    position: relative;
    font-family: "8bit", "Sans Serif", sans, system-ui;
    scroll-behavior: smooth;
}

body {
    background-color: var(--background);
    color: var(--foreground);
    max-width: 120ch;
    display: block;
    margin: auto;
}

li {
    line-height: 1.5;
    list-style-position: inside;
    margin: .7em 0;

    & + & {
        margin-top: 0;
    }
}

a {
    text-decoration: none;
    color: var(--accent);
    padding: 3px 5px;
    display: block;

    &:hover {
        background-color: var(--accent);
        color: var(--background);
    }

    &:active {
        background-color: var(--active);
    }

    &[href^="http"] {
        text-decoration: underline;
        text-underline-offset: .2em;

        &::after {
            content: "\2197";
        }

        &:hover {
            text-decoration: none;
        }
    }

    &.link + br + br {
        display: none;
    }
}

hr {
    border: var(--border);
    border-bottom: none;
    & + br, & + br + br {
        display: none;
    }
}

pre {
    padding: 3px;
    margin-bottom: 1em;
    background-color: var(--grey);
    font-family: inherit;
    overflow-x: scroll;
}

p {
    line-height: 1.4;
    margin-bottom: 1em;

    a {
        display: initial;
    }
}

blockquote {
    background-color: var(--grey);
    color: var(--foreground);
    border-left: solid 5px var(--accent);
    padding: 10px 20px;
    display: block;

    &:active {
        background-color: var(--accent);
        color: var(--background);

        a {
            color: var(--background);
            background-color: var(--active);
        }
    }

    & + br + br {
        display: none;
    }
}

hr {
    margin-top: 0.5em;
    margin-bottom: 0.5em;
}

h1, h2, h3 {
    margin-top: 0.5em;
    margin-bottom: 0.5em;
    font-weight: normal;
}

h1 {
    color: var(--h1);
}

h2 {
    color: var(--h2);
}

h3 {
    color: var(--h3);
}

time {
    color: var(--accent);
    font-size: x-large;
}

b, strong {
    font-weight: normal;
    color: var(--bold);
}

main {
    display: block;
    margin-left: auto;
    margin-right: auto;
    padding: 1em;
    font-size: x-large;
    line-height: 1.2;
    min-height: 80vh;
}

@view-transition {
    navigation: auto;
}

@media only screen and (orientation: portrait) {
    main {
        font-size: large;

        h1 {
            font-size: xx-large;
        }

        h2 {
            font-size: xx-large;
        }

        h3 {
            font-size: larger;
        }

        .link {
            font-size: larger;
            margin: .5em auto;
        }
    }
}
`
};
