use ssg::*;
use os;
use strings;

export fn main() void = {
	const src_dir = "blog";
	const out_posts = create_dirs(src_dir);
	const src_posts = os::readdir(src_dir)!;

	for (let p .. src_posts) {
		generate_file(strings::concat(src_dir, "/", p.name)!);
	};

	blog_page(src_posts, out_posts);

	const pages: []file = [
		homepage,
		aboutme,
	];

	const assets: []file = [
		styles,
	];

	for (let p .. pages) write_page(p.path, p.content);
	for (let a .. assets) write_file(a.path, a.content);
};
