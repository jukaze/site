use ssg::*;
use os;
use io;
use fs;
use bufio;
use temp;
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
		teste,
	];

	const assets: []file = [
		styles,
	];

	for (let p .. pages) {
		if (os::exists("/tmp/temp_gmi_file")) os::remove("/tmp/temp_gmi_file")!;

		write_file("/tmp/temp_gmi_file", p.content);

		let gmi: []str = [];

		if (p.path == "public/index.html") {
			gmi = convert_gmi("/tmp/temp_gmi_file", false, true);
		} else {
			gmi = convert_gmi("/tmp/temp_gmi_file", false);
		};

		const file = os::create(p.path, fs::mode::USER_RW)!;
		io::write(file, strings::toutf8(header))!;
		for (let l .. gmi) {
			io::write(file, strings::toutf8(l))!;
		};
		io::write(file, strings::toutf8(footer))!;
	};

	for (let a .. assets) write_file(a.path, a.content);
};
