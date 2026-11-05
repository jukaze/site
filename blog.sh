#!/bin/sh
INPUT=$1 # DON'T CHANGE THIS

[ "$2" = "-v" ] && set -x
set -e

################################################################################

SITE_NAME="C:/Tukain/"
SITE_URL="https://tukain.win"
SITE_FEED="true"
SITE_LANG="pt-br"
SITE_AUTHOR="tukain"
SITE_NOTE="Linux / Nerdices / Pitacos / Humor quebrado"
SITE_DESCRIPTION="Este é o meu pequeno espaço no gingantesco mundo da internet &#9786;"
SITE_FAVICON_NAME="fav"
SITE_FAVICON_TYPE="png"
LATEST_POSTS_TEXT="Últimos posts:"
VIEW_MORE_TEXT="Ver mais..."
SOCIAL_LINKS_TEXT="Redes sociais:"
OTHER_PAGES_TEXT="Outras páginas:"
SOCIAL_LINKS="https://neocities.org/site/tukainpng Neocities \
              https://codeberg.org/tukain          Codeberg"

################################################################################

mkdir -p content assets temp/log public/log

slug_basename() {
    basename $(echo $FILE \
		   | awk -F'[0-9]{4}-[0-9]{2}-[0-9]{2}-' '{print $2}' \
		   | sed -e 's/ç/c/g' \
			 -e 's/ã/a/g' \
			 -e 's/â/a/g' \
			 -e 's/á/a/g' \
			 -e 's/à/a/g' \
			 -e 's/í/i/g' \
			 -e 's/é/e/g' \
			 -e 's/è/e/g' \
			 -e 's/ê/e/g' \
			 -e 's/ô/o/g' \
			 -e 's/ó/o/g' \
			 -e 's/ò/o/g' \
			 -e 's/ò/o/g' \
			 -e 's/õ/o/g' \
			 -e 's/://g' \
			 -e 's/@//g' \
			 -e 's/\$//g' \
			 -e 's/\%//g' \
			 -e 's/\///g' \
			 -e 's/\&//g' \
			 -e 's/\*//g' \
			 -e 's/!//g' \
			 -e 's/?//g') .gmi
}

post_dates() {
    POST_YEAR=$(echo $FILE  | awk -F'-' '{print $1}')
    POST_MONTH=$(echo $FILE | awk -F'-' '{print $2}')
    POST_DAY=$(echo $FILE   | awk -F'-' '{print $3}')
}

create_html() {
    local OLD_IFS="$IFS"
    local IFS="
"
    local INSIDE_PRE=0

    cat << EOF
<!DOCTYPE html>
<html lang="pt-br">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="generator" content="blog.sh" />
    <meta name="description" content="$SITE_DESCRIPTION" />
    <meta name="author" content="$SITE_AUTHOR" />
    <link rel="stylesheet" href="/assets/styles.css">
    <link
      rel="icon"
      href="/assets/$SITE_FAVICON_NAME.$SITE_FAVICON_TYPE"
      type="image/$SITE_FAVICON_TYPE" />
    <title>$SITE_NAME</title>
  </head>
  <main>
EOF

    for LINE in $(cat $1)
    do
	if [ $LINE = '```' ]; then
	    if [ "$INSIDE_PRE" -eq 0 ]; then
		printf '<pre>'
		INSIDE_PRE=1
	    else
		printf '</pre>'
		INSIDE_PRE=0
	    fi
	else
	    echo $LINE | sed -e 's#=> \([^ ]*\) \(.*\)#<a href="\1">\2</a>#' \
			     -e 's#=> \(.*\)#<a href="\1">\1</a>#' \
			     -e 's/^### \(.*\)/<h3>\1<\/h3>/' \
			     -e 's/^## \(.*\)/<h2>\1<\/h2>/' \
			     -e 's/^# \(.*\)/<h1>\1<\/h1>/' \
			     -e 's#^\* \(.*\)#<li>\1</li>#' \
			     -e 's#^> \(.*\)#<blockquote><p>\1</p></blockquote>#' \
			     -e 's#^---------.*$#<hr>#' \
			     -e 's/$/<br><br>/g'
	fi
    done

    cat << EOF
    </main>
  </body>
</html>
EOF

    local IFS="OLD_IFS"
}

create_home() {
    set -- $SOCIAL_LINKS
    [ -z "$1" ] || [ -z "$2" ]    && SITE_LINK_1_DISPLAY="display: none"
    [ -z "$3" ] || [ -z "$4" ]    && SITE_LINK_2_DISPLAY="display: none"
    [ -z "$5" ] || [ -z "$6" ]    && SITE_LINK_3_DISPLAY="display: none"
    [ -z "$7" ] || [ -z "$8" ]    && SITE_LINK_4_DISPLAY="display: none"
    [ -z "$9" ] || [ -z "${10}" ] && SITE_LINK_5_DISPLAY="display: none"

    cat << EOF > temp/index.gmi
# $SITE_NAME
### $SITE_NOTE
$SITE_DESCRIPTION

$([ "$LATEST_POSTS_TEXT" ] && echo "### $LATEST_POSTS_TEXT")
```
if [ "$LATEST_POSTS_TEXT" ]; then
  for FILE in $(ls -1 content | sort -r | head -n5);
  do
    post_dates
    printf "=> /log/posts/$POST_YEAR/$POST_MONTH/$POST_DAY/$(slug_basename) "
    printf "$POST_DAY/$POST_MONTH/$POST_YEAR | "
    printf "$(basename "$(echo $FILE | awk -F'[0-9]{4}-[0-9]{2}-[0-9]{2}-' '{print $2}' | tr '-' ' ')" .gmi)\n"
  done
fi
```
=> /log $VIEW_MORE_TEXT

$([ ! -z "$OTHER_PAGES_TEXT" ] && echo "### $OTHER_PAGES_TEXT")
```
for FILE in $(ls -1 pages);
do
    printf "=> $FILE "
    printf "$(basename "$(echo $FILE | tr '-' ' ')" .gmi)\n"
done
```

$([ "$SOCIAL_LINKS" ] && echo "### $SOCIAL_LINKS_TEXT")
=> $1 $2
=> $3 $4
=> $5 $6
=> $7 $8
=> $9 ${10}

EOF
}

create_posts() {
    echo "-------------------------"
    echo "Compilação de posts"
    echo "-------------------------"
    for FILE in $(ls ./content)
    do
	echo "Compilando post: $FILE"
	post_dates
	OUT_DIR_BASENAME=$(slug_basename)
	OUT_DIR="temp/log/posts/$POST_YEAR/$POST_MONTH/$POST_DAY/$OUT_DIR_BASENAME"
	OUT_FILE="$OUT_DIR/index.gmi"
	OUT_DIR_HTML="public/log/posts/$POST_YEAR/$POST_MONTH/$POST_DAY/$OUT_DIR_BASENAME"
	OUT_FILE_HTML="$OUT_DIR_HTML/index.html"
	mkdir -p $OUT_DIR $OUT_DIR_HTML

	cat << EOF > $OUT_FILE
=> /log &uarr; Voltar
### $POST_DAY/$POST_MONTH/$POST_YEAR
# $(echo $FILE | awk -F '[0-9]{4}-[0-9]{2}-[0-9]{2}-' '{print $2}' | tr '-' ' ' | sed -e 's/\.gmi//g')
---------

$(cat ./content/$FILE)
EOF

	create_html $OUT_FILE > $OUT_FILE_HTML
    done
}

create_blog() {
    echo "-------------------------"
    echo "Criando lista de posts"
    echo "-------------------------"
    cat << EOF > ./public/feed.xml
<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>$SITE_NAME</title>
    <link>$SITE_URL</link>
    <description>RSS Feed of: $SITE_NAME</description>
EOF

    cat << EOF > temp/log/index.gmi
=> / &uarr; Voltar
# Blog | $(ls ./content | wc -l) posts
---------
EOF

    for FILE in $(ls ./content | sort -r)
    do
	echo "Criando link para: $FILE"
	post_dates
	POST_BASENAME=$(slug_basename)
	POST_URL="/log/posts/$POST_YEAR/$POST_MONTH/$POST_DAY/$POST_BASENAME/"
	POST_TITLE="$POST_DAY/$POST_MONTH/$POST_YEAR | $(basename "$(echo $FILE \
	      | awk -F'[0-9]{4}-[0-9]{2}-[0-9]{2}-' '{print $2}' \
	      | tr '-' ' ')" .gmi)"
	printf "=> $POST_URL $POST_TITLE\n" >> temp/log/index.gmi


	cat << EOF >> ./public/feed.xml
    <item>
      <title>$(echo $POST_TITLE | sed 's/\\t/\t/g')</title>
      <link>$SITE_URL$POST_URL</link>
      <guid>$SITE_URL$POST_URL</guid>
      <pubDate>$(date '+%a, %d %b %Y %T GMT' --date=$POST_YEAR-$POST_MONTH-$POST_DAY)</pubDate>
    </item>
EOF
    done

    printf "\n---------\n\n=> /feed.xml RSS\n" >> temp/log/index.gmi

    create_html temp/log/index.gmi > public/log/index.html
    cat public/log/index.html | sed -e 's/<a/<a class="link"/g' > temp/log/index.html
    mv temp/log/index.html public/log/index.html

    cat << EOF >> ./public/feed.xml
  </channel>
</rss>
EOF
}

create_capsule() {
    [ -d "public" ] && rm -rf public && mkdir -p public
    cp -r assets public

    create_home
    create_posts
    create_blog
    
    echo "-------------------------"
    echo "Compilando demais páginas"
    echo "-------------------------"
    for FILE in $(ls temp/*.gmi)
    do
	echo "Compilando página: $FILE"
	create_html $FILE > ./public/$(basename $FILE .gmi).temp
	cat ./public/$(basename $FILE .gmi).temp | sed 's/\.gmi/\.html/g' | sed -e 's/<a/<a class="link"/g' > ./public/$(basename $FILE .gmi).html
	rm ./public/$(basename $FILE .gmi).temp
    done
    for FILE in $(ls pages)
    do
	echo "Compilando página: $FILE"
	echo "=> / &uarr; Voltar" > temp/$FILE
	cat pages/$FILE >> temp/$FILE
        create_html temp/$FILE > public/$(basename $FILE .gmi).html
    done
    
    rm -rf temp
}

new_post() {
    [ -z "$EDITOR" ] && EDITOR=vim
    printf "Título do post: "
    read TITLE
    TITLE="$(echo $TITLE | tr ' $@%/' '-')"
    $EDITOR content/"$(date '+%Y-%m-%d')-$TITLE"
}

version() {
    printf "\033[32mblog.sh \033[34m(v0.0.6)\033[0m\n"
}

case "$INPUT" in
    "create") create_capsule;;
    "version") version;;
    "new") new_post;;
    *) cat << EOF

Usage: blog.sh <command>

version - shows version number
create  - create the website
new     - new post

EOF
       ;;
esac
