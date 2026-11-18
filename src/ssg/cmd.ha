use bufio;
use fmt;
use io;
use fs;
use os;
use strings;
use regex;

export type file = struct { 
	path: str,
	content: str
};

export fn write_file(filename: str,
	content: str,
	with_template: bool = false) void = {

	const buffer: [][]u8 = [];
	const file = os::create(filename, fs::mode::USER_RW)!;
	defer io::close(file)!;

	if (with_template) {
		append(buffer, strings::toutf8(header))!;
		append(buffer, strings::toutf8(content))!;
		append(buffer, strings::toutf8(footer))!;
	} else {
		append(buffer, strings::toutf8(content))!;
	};

	for (let b .. buffer)
		fmt::printfln("Escrevendo {}: {} bytes",
			filename, io::writeall(file, b)!)!;
};

export fn write_page(filename: str, content: str) void = {
	return write_file(filename, content, true);
};

export fn convert_gmi(filename: str,
	include_title: bool = true,
	homepage: bool = false,
	go_back_to_blog: bool = true
	) []str = {

	const file = match (os::open(filename)) {
	case let file: io::file =>
		yield file;
	case let err: fs::error =>
		fmt::fatalf("Error opening file: {}: {}",
			filename, fs::strerror(err));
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

	const link_with_title = regex::compile(`=> ([^ ]*) (.*)`)!;
	const link_without_title = regex::compile(`=> (.*)`)!;
	const heading_level_3 = regex::compile(`### (.*)`)!;
	const heading_level_2 = regex::compile(`## (.*)`)!;
	const heading_level_1 = regex::compile(`# (.*)`)!;
	const list_item = regex::compile(`^\* (.*)`)!;
	const quote = regex::compile(`^> (.*)`)!;
	const title = regex::compile(`blog/([0-9]{4})-([0-9]{2})-([0-9]{2})-(.*)`)!;

	const back_button = "<a class='link' href='{}'>&uarr; {}</a>";

	const title_of_post = regex::replace(&title, filename, `\4`)!;

	if (include_title && go_back_to_blog && !homepage) {
		append(converted_lines,
			strings::concat(nav_button(back_button, "/blog", "Voltar ao blog"),
				"<h1>",
				strings::replace(title_of_post, "_", " ")!,
				"</h1>")!)!;
	} else if (!homepage) {
		append(converted_lines, home_button())!;
	};

	let current_line = 0;
	let inside_pre = false;
	let inside_string = false;
	for (let line .. lines) {
		if (strings::contains(line, "```") && !inside_pre) {
			inside_pre = true;
			append(converted_lines, "<pre>")!;
		} else if (inside_pre) {
			let code: str = "";

			// Strings
			const tokens = strings::torunes(line) as []rune;
			for (let t .. tokens) {
				if (t == '"' && !inside_string) {
					inside_string = true;
					code = strings::concat(code, "<span class='text'>\"")!;
				} else if (t == '"' && inside_string) {
					inside_string = false;
					code = strings::concat(code, "\"</span>")!;
				} else {
					let runes: []rune = [t];
					code = strings::concat(code, strings::fromrunes(runes)!)!;
				};
			};

			const keywords = strings::tokenize(line, "<>[](){};.:&*,/=+- \t\"\'");
			for (true) {
				const current_keyword = strings::next_token(&keywords);
				if (current_keyword is str) {
					// Keywords
					if (current_keyword as str == "export") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "fn") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "const") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "let") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "for") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "if") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "else") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "switch") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "match") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "case") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "break") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "yield") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "type") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "defer") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "return") code = strings::replace(code, current_keyword as str, strings::concat("<span class='keyword'>", current_keyword as str, "</span>")!)!;
					// Built-ins
					if (current_keyword as str == "use") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "len") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "free") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "assert") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "offset") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "struct") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "insert") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "append") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "@test") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "@init") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "@fini") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "@symbol") code = strings::replace(code, current_keyword as str, strings::concat("<span class='builtin'>", current_keyword as str, "</span>")!)!;
					// Types
					if (current_keyword as str == "void") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "str") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "int") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "i8") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "i16") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "i32") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "i64") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "u8") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "u16") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "u32") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "u64") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "f32") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "f64") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "rune") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "opaque") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "never") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "bool") code = strings::replace(code, current_keyword as str, strings::concat("<span class='type'>", current_keyword as str, "</span>")!)!;
					// Booleans
					if (current_keyword as str == "true") code = strings::replace(code, current_keyword as str, strings::concat("<span class='bool'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "false") code = strings::replace(code, current_keyword as str, strings::concat("<span class='bool'>", current_keyword as str, "</span>")!)!;
					// Operators
					if (current_keyword as str == "!") code = strings::replace(code, current_keyword as str, strings::concat("<span class='operator'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "?") code = strings::replace(code, current_keyword as str, strings::concat("<span class='operator'>", current_keyword as str, "</span>")!)!;
					if (current_keyword as str == "```" && inside_pre) {
						code = "";
						inside_pre = false;
						append(converted_lines, "</pre>")!;
					};
				};
				if (current_keyword is done) break;
			};
			append(converted_lines, code)!;
		} else if (regex::test(&link_with_title, line)! && !inside_pre) {
			const result = regex::replace(&link_with_title, line, `<a href="\1">\2</a>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&link_without_title, line)! && !inside_pre) {
			const result = regex::replace(&link_without_title, line, `<a href="\1">\1</a>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_3, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_3, line, `<h3>\1</h3>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_2, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_2, line, `<h2>\1</h2>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_1, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_1, line, `<h1>\1</h1>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&list_item, line)! && !inside_pre) {
			const result = regex::replace(&list_item, line, `<li>\1</li>`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&quote, line)! && !inside_pre) {
			const result = regex::replace(&quote, line, `<blockquote>\1</blockquote>`)!;
			append(converted_lines, result)!;
		} else {
			append(converted_lines, strings::concat("<p>", line, "</p>")!)!;
		};
		current_line += 1;
	};

	return converted_lines;
};

