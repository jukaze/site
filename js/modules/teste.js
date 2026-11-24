"use strict";

import { create_priv_page, markup } from "./common.js";

export function teste() {
    create_priv_page(
        "teste",
        "Página de testes",
        markup(`
Esta é apenas uma página de testes.

## Citações

> "Aos amigos Danone, aos inimigos a Lei Felca"
> — EduUu, Games

## Listas

* 1.
* 2.
* 3.

## Links

=> /#/teste
=> /#/teste Página de testes

## Syntax Highlighting

JS:
'''
"use strict";
import { create_page, create_priv_page, markup, slug, tag } from "./common.js";
import { posts } from "./db/posts.js";

export function blog() {
    create_page(
        "blog",
        "Blog",
        tag("div", {}, tag("div", { "id": "post_list" })),
    );

    const title = document.getElementById("blog_title");

    title.setAttribute("style", "display: flex; justify-content: space-between")
    title.appendChild(tag("span", {"style":"padding-top: 1em; color: var(--h2); font-size: x-large"}, \`\${posts.length} posts\`));

    for (let post of posts) {
        create_priv_page(
            \`blog/\${slug(post.title)}\`,
            \`<time>\${post.date.replaceAll(".", "/")} | ~\${Math.ceil(post.content.split(" ").length / 238)} minutos de leitura</time>\` + post.title,
            markup(post.content),
            "#/blog",
            "post",
        );
        document.getElementById("post_list").appendChild(
            tag("a", {
                "class":"blog_entry",
                "style": "display: block",
                "href": \`#/blog/\${slug(post.title)}\`,
            }, \`<span class="post_date">\${post.date} | </span>\${post.title}\`),
        );
    }
}

export default blog;
'''

Hare:
'''
export fn convert_gmi(filename: str, include_title: bool = true, homepage: bool = false, go_back_to_blog: bool = true) []str = {
    const file = match (os::open(filename)) {
    case let file: io::file =>
        yield file;
    case let err: fs::error =>
        fmt::fatalf("Error opening file: {}: {}", filename, fs::strerror(err));
    };
    defer io::close(file)!;

    let lines: []str = [];
    let converted_lines: []str = [];

    for (true) {
        const line = match(bufio::read_line(file)!) {
        case let line: []u8 =>
            yield line;
        case io::EOF =>
            break;
        };
        append(lines, strings::fromutf8(line)!)!;
    };

    const link_with_title = regex::compile(\`=> ([^ ]*) (.*)\`)!;
    const link_without_title = regex::compile(\`=> (.*)\`)!;
    const heading_level_3 = regex::compile(\`### (.*)\`)!;
    const heading_level_2 = regex::compile(\`## (.*)\`)!;
    const heading_level_1 = regex::compile(\`# (.*)\`)!;
    const list_item = regex::compile(\`^\* (.*)\`)!;
    const quote = regex::compile(\`^> (.*)\`)!;
    const title = regex::compile(\`blog/([0-9]{4})-([0-9]{2})-([0-9]{2})-(.*)\`)!;

    const back_to_blog = \`
    <h1 style='font-weight: normal; font-size: inherit; margin: 0'>
      <a class='link' href='/blog'>&uarr; Voltar</a>
    </h1>
    <h1>
    \`;
    const middle_of_title = regex::replace(&title, filename, \`\\4\`)!;

    if (include_title && go_back_to_blog && !homepage) {
        append(converted_lines, strings::concat(back_to_blog,
            strings::replace(middle_of_title, "_", " ")!,
            "</h1>")!)!;
    } else if (!homepage) {
        append(converted_lines, "<h1 style='font-weight: normal; font-size: inherit; margin: 0'><a class='link' href='/'>&uarr; Voltar</a></h1>")!;
    };

    let inside_pre = false;
    for (let line .. lines) {
        if (strings::contains(line, "\`\`\`") && !inside_pre) {
            inside_pre = true;
            append(converted_lines, "<pre>")!;
        } else if (strings::contains(line, "\`\`\`") && inside_pre) {
            inside_pre = false;
            append(converted_lines, "</pre>")!;
        } else if (inside_pre) {
            append(converted_lines, line)!;
        } else if (regex::test(&link_with_title, line)! && !inside_pre) {
            const result = regex::replace(&link_with_title, line, \`<a href="\\1">\\2</a>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&link_without_title, line)! && !inside_pre) {
            const result = regex::replace(&link_without_title, line, \`<a href="\\1">\\1</a>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&heading_level_3, line)! && !inside_pre) {
            const result = regex::replace(&heading_level_3, line, \`<h3>\\1</h3>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&heading_level_2, line)! && !inside_pre) {
            const result = regex::replace(&heading_level_2, line, \`<h2>\\1</h2>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&heading_level_1, line)! && !inside_pre) {
            const result = regex::replace(&heading_level_1, line, \`<h1>\\1</h1>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&list_item, line)! && !inside_pre) {
            const result = regex::replace(&list_item, line, \`<li>\\1</li>\`)!;
            append(converted_lines, result)!;
        } else if (regex::test(&quote, line)! && !inside_pre) {
            const result = regex::replace(&quote, line, \`<blockquote>\\1</blockquote>\`)!;
            append(converted_lines, result)!;
        } else {
            append(converted_lines, strings::concat("<p>", line, "</p>")!)!;
        };
    };

    return converted_lines;
};

'''
`),
    );
}

export default teste;
