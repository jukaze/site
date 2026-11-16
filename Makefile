all: ssg public
	rm -rf public
	mkdir -p public
	cp -r assets/* public
	./ssg
