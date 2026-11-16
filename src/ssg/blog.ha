use fs;
use io;
use os;
use strings;
use regex;
use sort;
use sort::cmp;

const title = `
<h1 style='font-weight: normal; font-size: inherit; margin: 0'>
  <a class='link' href='/'>&uarr; Voltar</a>
</h1>
<br>
<h1>Blog</h1>
`;

export fn blog_page(src_posts: []fs::dirent, out_posts: []str) void = {
	const blog_index = os::create("public/blog/index.html", fs::mode::USER_RW)!;
	const buffer: [][]u8 = [];

	append(buffer, strings::toutf8(footer))!;

	const blog_regex = regex::compile(`.*([0-9]{4})/([0-9]{2})/([0-9]{2})/(.*)`)!;
	const post_regex = regex::compile(`.*([0-9]{4})-([0-9]{2})-([0-9]{2})-(.*)`)!;
	for (let p = 0z; p < len(out_posts); p += 1) {
		append(buffer, strings::toutf8(strings::concat(
					regex::replace(&blog_regex, out_posts[p], `<a class='link' href='/blog/\1/\2/\3/\4'>`)!,
					strings::replace(regex::replace(&post_regex, src_posts[p].name, `\3/\2/\1 | \4</a><br>`)!, "_", " ")!
		)!))!;
	};

	sort::sort(buffer, size(str), &cmp::strs)!;

	append(buffer, strings::toutf8(title))!;
	append(buffer, strings::toutf8(header))!;
	for (let b = len(buffer) - 1; b != 1; b -= 1)
		io::write(blog_index, buffer[b])!;
	io::write(blog_index, buffer[0])!;
};

