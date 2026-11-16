all: ssg public
	rm -rf public/*.html
	rm -rf public/*.css
	rm -rf public/blog/
	./ssg
