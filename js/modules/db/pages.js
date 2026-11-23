"use strict";

export const pages = [
    {
        title: "Teste",
        content: `
Esta é apenas uma página de testes.

## Citações

> "Aos amigos Danone, aos inimigos a Lei Felca"
> — EduUu, Games

## Listas

* 1.
* 2.
* 3.

## Links

=> /#/teste
=> /#/teste Página de testes

## Syntax Highlighting

JS:
'''
"use strict";
import { create_page, create_priv_page, markup, slug, tag } from "./common.js";
import { posts } from "./db/posts.js";

export function blog() {
    create_page(
        "blog",
        "Blog",
        tag("div", {}, tag("div", { "id": "post_list" })),
    );

    const title = document.getElementById("blog_title");

    title.setAttribute("style", "display: flex; justify-content: space-between")
    title.appendChild(tag("span", {"style":"padding-top: 1em; color: var(--h2); font-size: x-large"}, \`\${posts.length} posts\`));

    for (let post of posts) {
        create_priv_page(
            \`blog/\${slug(post.title)}\`,
            \`<time>\${post.date.replaceAll(".", "/")} | ~\${Math.ceil(post.content.split(" ").length / 238)} minutos de leitura</time>\` + post.title,
            markup(post.content),
            "#/blog",
            "post",
        );
        document.getElementById("post_list").appendChild(
            tag("a", {
                "class":"blog_entry",
                "style": "display: block",
                "href": \`#/blog/\${slug(post.title)}\`,
            }, \`<span class="post_date">\${post.date} | </span>\${post.title}\`),
        );
    }
}

export default blog;
'''

Hare:
'''
export fn convert_gmi(filename: str, include_title: bool = true, homepage: bool = false, go_back_to_blog: bool = true) []str = {
	const file = match (os::open(filename)) {
	case let file: io::file =>
		yield file;
	case let err: fs::error =>
		fmt::fatalf("Error opening file: {}: {}", filename, fs::strerror(err));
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

	const link_with_title = regex::compile(\`=> ([^ ]*) (.*)\`)!;
	const link_without_title = regex::compile(\`=> (.*)\`)!;
	const heading_level_3 = regex::compile(\`### (.*)\`)!;
	const heading_level_2 = regex::compile(\`## (.*)\`)!;
	const heading_level_1 = regex::compile(\`# (.*)\`)!;
	const list_item = regex::compile(\`^\* (.*)\`)!;
	const quote = regex::compile(\`^> (.*)\`)!;
	const title = regex::compile(\`blog/([0-9]{4})-([0-9]{2})-([0-9]{2})-(.*)\`)!;

	const back_to_blog = \`
	<h1 style='font-weight: normal; font-size: inherit; margin: 0'>
	  <a class='link' href='/blog'>&uarr; Voltar</a>
	</h1>
	<h1>
	\`;
	const middle_of_title = regex::replace(&title, filename, \`\\4\`)!;

	if (include_title && go_back_to_blog && !homepage) {
		append(converted_lines, strings::concat(back_to_blog,
			strings::replace(middle_of_title, "_", " ")!,
			"</h1>")!)!;
	} else if (!homepage) {
		append(converted_lines, "<h1 style='font-weight: normal; font-size: inherit; margin: 0'><a class='link' href='/'>&uarr; Voltar</a></h1>")!;
	};

	let inside_pre = false;
	for (let line .. lines) {
		if (strings::contains(line, "\`\`\`") && !inside_pre) {
			inside_pre = true;
			append(converted_lines, "<pre>")!;
		} else if (strings::contains(line, "\`\`\`") && inside_pre) {
			inside_pre = false;
			append(converted_lines, "</pre>")!;
		} else if (inside_pre) {
			append(converted_lines, line)!;
		} else if (regex::test(&link_with_title, line)! && !inside_pre) {
			const result = regex::replace(&link_with_title, line, \`<a href="\\1">\\2</a>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&link_without_title, line)! && !inside_pre) {
			const result = regex::replace(&link_without_title, line, \`<a href="\\1">\\1</a>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_3, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_3, line, \`<h3>\\1</h3>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_2, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_2, line, \`<h2>\\1</h2>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&heading_level_1, line)! && !inside_pre) {
			const result = regex::replace(&heading_level_1, line, \`<h1>\\1</h1>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&list_item, line)! && !inside_pre) {
			const result = regex::replace(&list_item, line, \`<li>\\1</li>\`)!;
			append(converted_lines, result)!;
		} else if (regex::test(&quote, line)! && !inside_pre) {
			const result = regex::replace(&quote, line, \`<blockquote>\\1</blockquote>\`)!;
			append(converted_lines, result)!;
		} else {
			append(converted_lines, strings::concat("<p>", line, "</p>")!)!;
		};
	};

	return converted_lines;
};

'''
        `
    },
    {
        title: "Sobre mim",
        content: `
Olá! Tudo bem com você? Espero que sim! Meu nickname é Tukain, mas meu nome
verdadeiro é Diogo Fernandes. Sou brasileiro e gosto deste vasto mundo chamado
internet (algumas partes dele pelo menos, não vamos comentar muito sobre as
demais).

Atualmente tenho 21 anos, e desde meus 14 anos eu fico mexendo com Linux. Já
cheguei a sonhar em ser programador, mas com o passar dos anos isso foi
esfriando, até que chegou o Boom das IAs e tacou nitrogênio líquido encima dele.

Mas essa fase minha fez com que eu obtivesse conhecimento de várias coisas
envolvendo computadores, o que vira e mexe é uma grande mão na roda.

Foi por conta dela que aprendi a usar Shell Scripts, criar sites, brincar um
pouco com Docker, customizar a distro Linux que está instalada na minha máquina
(atualmente é o Alpine) entre outras coisas.

Não sou muito de ler, mas tenho alguns mangás físicos e alguns livros digitais
(quem sabe um dia eu leio).
`,
    },
    {
        title: "Minha coleção de jogos",
        content: `
Desde de pequeno eu tenho contato com jogos, é seguro dizer que eles tiveram
influência na minha personalidade e também me deram diversos ensinamentos, fora,
obviamente, a diversão proporcionada por eles.

Essa é a minha atual coleção de jogos do meu Nintendo Switch:

* Alan Wake: Remastered
* Batman Arkham City
* Bioshock 2: Remastered
* Bioshock Infinite
* Bioshock: Remastered
* Blasphemous
* Broforce
* Burnout Paradise: Remastered
* Dead Cells
* Devil May Cry 3: Special Edition
* Doom (2016)
* Doom 1+2
* Dragon Ball Fighterz
* Hades
* Hotline Miami Collection
* Human Fall Flat
* Mario Kart 8: Deluxe
* Metal Gear Solid 3: Snake Eater
* Outlast
* Portal
* Portal 2
* Quake
* Quake 2
* Rain World
* Resident Evil 4
* Resident Evil 6
* Resident Evil: Revelations 2
* Saints Row IV: Re-Elected
* Saints Row: The Third
* Sonic Mania
* Super Chicken Jumper
* Super Smash Bros: Ultimate
* Superhot
* The Legend of Zelda: Breath of the Wild
* Undertale
* Untitled Goose Game
* Warhammer 40,000: Boltgun
`,
    },
    {
        title: "Lista de leitura",
        content: `
Eu não sou o tipo de pessoa que curte muito ler, porém tem certas obras que me atraem (boa parte são mangás).

## Jujutsu Kaisen, Vol. 1
> Em um mundo onde espíritos amaldiçoados se alimentam de humanos desavisados, fragmentos do lendário e temido demônio Ryomen Sukuna foram perdidos e espalhados. Se algum demônio consumir partes do corpo de Sukuna, o poder que ele ganhar poderá destruir o mundo como o conhecemos. Felizmente, existe uma misteriosa escola de feiticeiros de jujutsu que existe para proteger a existência precária dos vivos do sobrenatural!
Páginas lidas: 192/192

## Jujutsu Kaisen, Vol. 2
> Quando um útero amaldiçoado aparece em um centro de detenção, a Escola Jujutsu envia Itadori e os outros calouros para lidar com a situação. No entanto, a maldição que eles encontram é muito mais forte do que esperavam! Itadori e seus amigos agora têm duas opções: fugir e talvez sobreviver, ou lutar e morrer. Enquanto estão distraídos, maldições poderosas com planos misteriosos sobre a Escola Jujutsu e Satoru Gojo estão se reunindo...
Páginas lidas: 192/192

## Jujutsu Kaisen, Vol. 3
> A tensão aumenta à medida que o Evento da Boa Vontade entre os campi de Tóquio e Quioto da Escola Jujutsu se aproxima. Mas antes mesmo que a competição comece, alguns estudantes de Quioto confrontam Fushiguro e Kugisaki. Enquanto isso, o treinamento de Yuji é interrompido por um crime misterioso envolvendo alterações corporais grotescas causadas por um espírito amaldiçoado...
Páginas lidas: 192/192

## Akira, Vol. 1
> Após atropelar uma criança de aparência estranha, Tetsuo Shima (o melhor amigo de Kaneda), começa a sentir algumas reações anormais. Isso acaba chamando a atenção do governo que está projetando diversas experiências secretas e acabam sequestrando Tetsuo. Nesta aventura cheia de ficção, Kaneda entra em cena para salvar o amigo, enquanto uma terrível e monstruosa entidade ameaça despertar. 
Páginas lidas: 352/352

## Akira, Vol. 2
> Tetsuo renasce como Número 41, com um poder maior do que Kaneda ou o governo poderiam imaginar. Depois de ingerir a cápsula roubada, escapa do controle do Coronel e ataca a fortaleza escondida embaixo do Estádio Olímpico. Enquanto isso, Miyako, fundadora de uma nova religião, prevê uma grande catástrofe, provocada pelo despertar de AKIRA. O que é AKIRA, o maior segredo da nação?!
Páginas lidas: 304/304

## Akira, Vol. 3
> Kaneda e Kei conseguem escapar da base secreta subterrânea, levando com eles um misterioso garoto com o número 28 na palma da mão. Mal sabiam eles que esse indivíduo era AKIRA, o maior segredo da nação, que tinha despertado!! A disputa pela posse do garoto agora ocorre em três frentes: de um lado, a guerrilha comandada por Nezu; do outro, o Exército sob as ordens do Coronel; e por último, a seita da sacerdotiza Miyako. Quem o tiver em mãos obterá um grande poder ou…?!
Páginas lidas: 280/280

## Hellsing, Vol. 6
> A Guerra Chegou! A Organização Millenium invade com ferocidade as terras britânicas e o caos se instala. Integra, Seras e Walter preparam uma frágil defesa, enquanto esperam o retorno de Alucard… Quem Vencerá o conflito?!
Páginas lidas: 192/192

## Chainsaw Man, Vol. 1
> Denji é um jovem extremamente pobre que junto de Pochita, seu demônio de estimação, trabalha feito um condenado como Caçador de Demônios para pagar a imensa dívida que possui. Mas sua vida de miséria está prestes a mudar graças a uma traição brutal!! Aqui começa a história de um novo anti-herói que com um demônio em seu corpo, caça demônios!!
Páginas lidas: 192/192

## Tokyo Ghoul, Vol. 1
> Ghouls vivem entre nós, assim como pessoas normais em todos os aspectos — exceto pelo seu desejo por carne humana. Ken Kaneki é um estudante universitário comum até que um encontro violento o transforma no primeiro híbrido meio humano meio ghoul. Preso entre dois mundos, ele precisa sobreviver às guerras territoriais entre Ghouls, aprender mais sobre a sociedade Ghoul e dominar seus novos poderes.
Páginas lidas: 224/224

## Tokyo Ghoul, Vol. 2
> Além de ter que aceitar sua nova condição como um meio Ghoul, Kaneki precisa aprender com os membros da Anteiku a se comportar como um deles para continuar vivendo entre os humanos. Porém, os recentes eventos ocorridos no Distrito 20 atraem investigadores ao local, e eles não demonstram ter tempo ou disposição para discernir o caráter de seus alvos.
Páginas lidas: 73/213

## Eterna Vigilância
> Em 2013, Edward Snowden, ex-analista da CIA (Agência Central de Inteligência) que também trabalhou como agente da NSA (Agência Nacional de Segurança), chocou o mundo ao desmascarar detalhes dos serviços secretos americanos. Snowden revelou que o governo dos Estados Unidos estava sigilosamente desenvolvendo meios para coletar todos os telefonemas, mensagens de texto e e-mails enviados em qualquer país do mundo. O resultado seria um sistema sem precedente de vigilância em massa capaz de se intrometer na vida particular de qualquer pessoa.
Páginas lidas: 82/356

## Assassins Creed: A Cruzada Secreta
> Muito antes de Ezio Auditore nascer e lutar pelo Credo dos Assassinos, a poderosa Irmandade já estava em plena ação. É Niccolò, pai do famoso Marco Polo, quem, em 1257, revela a história de Altaïr Ibn-La’Ahad, um dos mais importantes e extraordinários entre os Assassinos.
Páginas lidas: 0/336

## Assassins Creed: Renascença
> Traído pelas famílias que governam as cidades-estado italianas, um jovem embarca em uma jornada épica em busca de vingança. Para erradicar a corrupção e restaurar a honra de sua família, ele irá aprender a Arte dos Assassinos.
Páginas lidas: 47/378

## Assassins Creed: Irmandade
> A outrora influente e próspera cidade de Roma está em decadência. Há sofrimento e degradação por todo lado, e seus cidadãos vivem à sombra da impiedosa família Bórgia. Ezio Auditore, com o passar dos anos, ganhou força e sabedoria para manter e honrar o Credo dos Assassinos. É ele o único capaz de libertar os habitantes da tirania que assola esta região da Itália.
Páginas lidas: 0/392

## Cyberpunk 2077: Trauma Team
> Nadia, uma paramédica assistente da poderosa Trauma Team International, é a única sobrevivente de uma missão de resgate fracassada, que terminou em extermínio de toda a sua equipe. Após aceitar continuar na poderosa companhia e partir para uma nova missão, Nadia descobre que precisa salvar Apex ― o homem responsável pelas mortes de sua antiga equipe.
Páginas lidas: 96/96

## Neuromancer
> Como punição por tentar enganar os patrões, o sistema nervoso de Case foi contaminado por uma toxina que o impede de entrar no mundo virtual. Agora, ele vaga pelos subúrbios de Tóquio, cometendo pequenos crimes para sobreviver, e acaba se envolvendo em uma jornada que mudará para sempre o mundo e a percepção da realidade.
Páginas lidas: 6/374

## Count Zero
> Algo estranho acontece no ciberespaço.  Sete anos após os eventos narrados em Neuromancer, a matrix se estende sobre a Terra, envolvendo pessoas, empresas e informações. Sem qualquer controle, inúmeras Inteligências Artificiais se proliferam e se tornam sencientes, transformando-se em deuses vodus. Eles interagem com a humanidade e ameaçam a segurança de indivíduos e de grandes corporações. 
Páginas lidas: 0/360

## Mona Lisa Overdrive
> As Inteligências Artificiais assombram a matrix. O ciberespaço, essa espécie de alucinação coletiva, está cada vez mais perigoso. As Inteligências Artificiais atingiram a autoconsciência e dividem esse espaço com os mais inusitados personagens, movidos por interesses diversos e intenções nem sempre lícitas.
Páginas lidas: 0/369

## The C Programming Language
> Os autores apresentam o guia completo para programação em linguagem C padrão ANSI. Escrito pelos desenvolvedores da linguagem C, esta nova versão ajuda os leitores a se manterem atualizados com o padrão ANSI finalizado para C, ao mesmo tempo em que mostra como aproveitar o rico conjunto de operadores, a economia de expressão, o fluxo de controle e as estruturas de dados de C.
Páginas lidas: 0/274

## A Divina Comédia
> “Diante de mim as coisas não foram criadas Pois são eternas, e eterno, duro Deixai toda esperança vós que entrais.  Estas palavras eu as vi escritas em tinta escuríssima no alto de uma porta, o que me levou a dizer: – Mestre, o sentido dessas palavras me angustia. E ele me respondeu, lucidamente: – Aqui convém perder todo o medo, toda covardia deve morrer aqui. Estamos no sítio de que lhe falei, onde tu verás as almas punidas que perderam a noção da verdade.”
Páginas lidas: 15/404
`,
    },
];
export default pages;
