use ssg::*;
use fmt;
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

	const assets: []file = [
		styles,
	];

	for (let a .. assets) write_file(a.path, a.content);

	const pages = os::readdir("pages")!;

	for (let p .. pages) {
		let gmi: []str = [];

		if (p.name == "index") {
			gmi = convert_gmi(strings::concat("pages/", p.name)!, false, true);
		} else {
			gmi = convert_gmi(strings::concat("pages/", p.name)!, false);
		};

		let bytes: size = 0;

		fmt::printf("Escrevendo public/{}.html: ", p.name)!;
		const file = os::create(strings::concat("public/", p.name, ".html")!, fs::mode::USER_RW)!;
		bytes = bytes + io::write(file, strings::toutf8(header))!;
		for (let l .. gmi) {
			bytes = bytes + io::write(file, strings::toutf8(l))!;
		};
		bytes = bytes + io::write(file, strings::toutf8(footer))!;
		fmt::printfln("{} bytes", bytes)!;
	};
};
