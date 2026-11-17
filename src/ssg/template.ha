use fmt::{asprintf};

export const header = `
<!DOCTYPE html>
<html lang='pt-br'>
  <head>
    <meta charset='utf-8' />
    <meta name='viewport' content='width=device-width, initial-scale=1' />
    <meta name='generator' content='blog.ha' />
    <meta name='author' content='tukain' />
    <link rel='stylesheet' href='/styles.css'>
    <link
      rel='icon'
      href='/favicon.png'
      type='image/png' />
    <title>C:/Tukain</title>
  </head>
  <body>
    <main>
`;

export const footer = `
    </main>
  </body>
</html>
`;

export const button = "<a href='{}'>{}</a>";

export fn nav_button(template: str, url: str, title: str) str = {
	return asprintf(template, url, title)!;
};

export fn home_button() str = {
	return nav_button(button, "/", "&uarr; Início");
};
