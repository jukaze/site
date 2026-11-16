use fs;
use io;
use os;
use strings;
use regex;
use sort;
use fmt;
use sort::cmp;

const title = `
<h1 style='font-weight: normal; font-size: inherit; margin: 0'>
  <a class='link' href='/'>&uarr; Voltar</a>
</h1>
<br>
<h1>Blog</h1>
`;

export fn blog_page(src_posts: []fs::dirent, out_posts: []str) void = {
	fmt::print("Criando lista de posts...")!;
	const blog_index = os::create("public/blog/index.html", fs::mode::USER_RW)!;
	let buffer: [][]u8 = [];

	const blog_regex = regex::compile(`.*([0-9]{4})/([0-9]{2})/([0-9]{2})/(.*)`)!;
	const post_regex = regex::compile(`.*([0-9]{4})-([0-9]{2})-([0-9]{2})-(.*)`)!;
	for (let p = 0z; p < len(out_posts); p += 1) {
		append(buffer, strings::toutf8(strings::concat(
					regex::replace(&blog_regex, out_posts[p], `<a class='link' href='/blog/\1/\2/\3/\4'>`)!,
					strings::replace(regex::replace(&post_regex, src_posts[p].name, `\3/\2/\1 | \4</a><br>`)!, "_", " ")!
		)!))!;
	};

	sort::sort(buffer, size(str), &cmp::strs)!;

	const buffer_size = len(buffer);

	// Duplicando strings em alguns locais específicos para poder altera-las
	// sem interferir na ordem após 'sort::sort'
	buffer[0] = strings::toutf8(strings::dup(strings::fromutf8(buffer[1])!)!);
	buffer[1] = strings::toutf8(strings::dup(strings::fromutf8(buffer[1])!)!);
	buffer[0] = strings::toutf8(header);
	buffer[1] = strings::toutf8(title);
	io::write(blog_index, buffer[0])!;
	io::write(blog_index, buffer[1])!;

	// Escrevendo lista de posts em ordem invertida
	for (let b = len(buffer) - 1; b != 1; b -= 1) io::write(blog_index, buffer[b])!;

	buffer[buffer_size - 1] = strings::toutf8(strings::dup(strings::fromutf8(buffer[buffer_size - 1])!)!);
	buffer[buffer_size - 1] = strings::toutf8(footer);
	io::write(blog_index, buffer[buffer_size - 1])!;

	fmt::println("Pronto!")!;
};

