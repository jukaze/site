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
    list-style-type: square;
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

    &:hover, &:focus-visible {
        background-color: var(--accent);
        color: var(--background);
        outline: none;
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

        &:hover, &:focus-visible {
            text-decoration: none;
        }
    }
}

hr {
    border: var(--border);
    border-bottom: none;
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

    a {
        display: initial;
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

.text {
    color: #b8bb26;
    .keyword,
    .builtin,
    .bool,
    .type,
    .operator {
        color: inherit;
    }
}

.keyword {
    color: #fb4934;
}

.builtin {
    color: #8ec07c;
}

.bool {
    color: #d3869b;
}

.type {
    color: #fabd2f;
}

.operator {
    color: #fe8019;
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
