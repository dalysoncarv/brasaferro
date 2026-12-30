"use strict";
(() => {
  const { h, icon, shots, video, inCategory, releases, repoUrl, date, config } = window.BF;
  const game = window.BRASAFERRO;
  const $ = id => document.getElementById(id);

  const trailer = video("trailer", "Trailer oficial do Brasaferro");
  if (trailer) $("trailer-video").append(trailer);
  else {                                                   // sem vídeo, nem seção nem botão
    $("trailer").remove();
    document.querySelector('a[href="#trailer"]')?.remove();
  }

  const features = [
    ["window", "Num canto da tela", "Janela pequena, redimensionável, com fundo transparente. O clique fora da interface vai para o que está atrás."],
    ["shield", "Equipe de três", "Controle um herói e deixe os outros com a IA, ou ligue o automático e só acompanhe."],
    ["map", "Dois atos, " + game.regions.length + " regiões", "Cada mapa tem inimigos, um chefe de três fases, um objeto interativo e um evento próprio."],
    ["tree", game.talentNodes + " talentos", "Árvores com ramificações, especializações e nós escondidos que pedem façanhas."],
    ["gem", game.uniqueCount + " itens únicos", "Nove raridades, conjuntos de classe, forja e relíquias. As chances de queda aparecem no jogo."],
    ["skull", "Modo Partida", "Ondas, elites e perigos no chão, em quatro dificuldades, com desafios e modo infinito."],
    ["crown", game.achievements + " conquistas", "Várias ficam ocultas até você cumprir o que pedem."],
    ["anvil", "Sem cobranças", "Sem compras, anúncios ou conta. Funciona offline e salva sozinho."]
  ];
  $("features").append(...features.map(([symbol, title, text]) =>
    h("article", { class: "card feature lift reveal" }, h("div", { class: "in" }, icon(symbol), h("h3", { text: title }), h("p", { text })))));

  const classCards = [
    ["guerreiro", "Guerreiro", "Bram e Ylva", "sword"], ["arqueira", "Arqueira", "Nara", "bow"], ["maga", "Maga", "Odila", "staff"]];
  $("classes").append(...classCards.map(([key, name, hero, symbol]) => {
    const info = game.classes.find(c => c.key === key);
    const shot = inCategory(key)[0];
    return h("a", { class: "card reveal", href: "classes.html#" + key }, h("div", { class: "in" },
      shot ? h("img", { class: "media pixel", src: "assets/img/gallery/" + shot.thumb, alt: name + " em combate", loading: "lazy" }) : null,
      h("h3", {}, icon(symbol), name), h("span", { class: "badge", text: hero }), h("p", { text: info ? info.style : "" })));
  }));

  const wanted = ["gameplay_00", "chefe_01", "gameplay_02", "mapa_06", "maga_habilidade", "chefe_04"];
  const picked = wanted.map(window.BF.picture).filter(Boolean);
  if (picked.length) shots(picked, $("highlights"));

  const veiled = game.veiled;
  const teaser = [
    { art: game.legendary[0].icon, title: game.legendary[0].name, kind: "legendary", tag: "Lendária" },
    { art: veiled[0].icon, title: veiled[0].name, kind: "partial", tag: "Mítica" },
    { art: veiled.find(v => v.kind === "secreto").icon, title: "Relíquia selada", kind: "shadow", tag: "Secreta" },
    { art: veiled.find(v => v.kind === "desconhecido").icon, title: "???", kind: "unknown", tag: "Desconhecida" }
  ];
  $("relics").append(...teaser.map(item => h("article", { class: "relic reveal " + item.kind },
    h("img", { class: "art", src: "assets/img/icons/" + item.art + ".png", alt: item.kind === "legendary" ? item.title : "Silhueta de uma relíquia" }),
    h("h3", { text: item.title }), h("span", { class: "badge", text: item.tag }))));

  const latest = releases[0];
  if (latest) {
    $("news").append(h("h2", { text: "Novidades da versão " + latest.version }),
      h("p", { class: "muted", text: latest.title + " · " + date(latest.date) }),
      h("ul", {}, latest.notes.map(n => h("li", { text: n }))),
      h("p", {}, h("a", { href: "download.html#historico", text: "Histórico de versões" })));
  }
  if (repoUrl()) $("repo-line").append(h("a", { href: repoUrl(), rel: "noopener", text: "Código do site e documentação no GitHub" }));

  // Notícias escritas no painel. Sem servidor, sem nada publicado ou com o servidor fora do ar, a seção nem aparece.
  const server = /^https:\/\//.test(config.apiBase || "") ? config.apiBase.replace(/\/$/, "") : "";
  if (server) fetch(server + "/api/news", { cache: "no-cache" })
    .then(response => (response.ok ? response.json() : []))
    .then(showNews)
    .catch(() => {});

  function showNews(list) {
    if (!Array.isArray(list) || !list.length) return;
    // published_at vem em segundos; a data mostrada é a de Brasília. O texto entra sempre como texto, nunca como HTML.
    const day = at => new Date(at * 1000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const cards = list.map((item, i) => h("article", { class: "card", hidden: i >= 3 }, h("div", { class: "in" },
      h("p", { class: "small muted", text: day(item.published_at) }),
      h("h3", { text: item.title }),
      String(item.body).split("\n").filter(line => line.trim()).map(line => h("p", { text: line })))));
    $("noticias-lista").append(...cards);
    if (cards.length > 3) {
      const more = h("button", { class: "btn", type: "button", text: "Ver notícias anteriores",
        onclick: () => { cards.forEach(card => { card.hidden = false; }); more.remove(); } });
      $("noticias-lista").append(more);
    }
    $("noticias").hidden = false;
  }
})();
