use os;
use io;
use fs;
use strings;
use regex;
use errors;
use fmt;

export fn generate_file(filename: str) void = {
	const slug = regex::compile(`[^a-zA-Z0-9/\.\/]`)!;
	const out = strings::concat("public/", regex::replace(&slug, filename, `\1/`)!, "/index.html")!;

	const lines = convert_gmi(filename);
	const buffer: [][]u8 = [];

	const file = match (os::create(out, fs::mode::USER_RW)) {
	case let file: io::file =>
		yield file;
	case errors::noaccess =>
		fmt::fatalf("Erro ao abrir {}: Acesso negado.", filename);
	case let err: fs::error =>
		fmt::fatalf("Erro ao abrir {}: {}", out, fs::strerror(err));
	};

	defer io::close(file)!;

	fmt::println("Convertendo: ", filename)!;
	append(buffer, strings::toutf8(header))!;
	for (let l .. lines) {
		append(buffer, strings::toutf8(l))!;
		append(buffer, strings::toutf8("\n"))!;
	};
	append(buffer, strings::toutf8(footer))!;

	for (let b: size = 0; b < len(buffer); b += 1) {
		io::write(file, buffer[b])!;
	};
};

export fn create_dirs(src_dir: str) []str = {
	const content = os::readdir(src_dir)!;
	const slug = regex::compile(`[^a-zA-Z0-9/\.\/]`)!;
	const result: []str = [];

	for (let post .. content) {
		const path = strings::concat("public/blog/", regex::replace(&slug, post.name, `\1/`)!)!;
		append(result, path)!;

		os::mkdirs(path, fs::mode::USER_RWX)!;
	};

	return result;
};

