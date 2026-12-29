"use strict";
(() => {
  const { h, icon, shots, video, inCategory, src } = window.BF;
  const game = window.BRASAFERRO;
  const SOURCES = { Chefe: "Vem de um chefe", Inimigo: "Vem de um inimigo", Bau: "Vem de baús", Evento: "Vem de um evento", Exploracao: "Vem da exploração", Missao: "Vem de uma missão" };
  const pages = [
    { key: "guerreiro", symbol: "sword", archetype: "Guerreiro", keys: ["guerreiro", "guerreira-ylva"] },
    { key: "arqueira", symbol: "bow", archetype: "Arqueira", keys: ["arqueira"] },
    { key: "maga", symbol: "staff", archetype: "Maga", keys: ["maga"] }
  ];

  const skill = s => h("div", { class: "skill" }, h("b", { text: s.name }), h("span", { text: s.description }), h("small", { text: "Recarga: " + s.cooldown + " s" }));
  // As duas raridades mais altas ficam veladas: o nome verdadeiro não vem para o site.
  const ladder = (title, names) => h("div", { class: "card" }, h("div", { class: "in" }, h("h4", { text: title }),
    h("ol", { class: "ladder" }, names.map((name, r) => h("li", {}, h("span", { class: "r" + r, text: name }), h("span", { text: game.rarities[r] }))))));

  document.getElementById("jump").append(...pages.map(p => h("a", { class: "btn", href: "#" + p.key }, icon(p.symbol), p.archetype)));

  document.getElementById("classes").append(...pages.map((page, index) => {
    const heroes = page.keys.map(k => game.classes.find(c => c.key === k));
    const main = heroes[0];
    const images = inCategory(page.key);
    const names = heroes.map(c => c.heroName);
    const uniques = game.uniques.filter(u => names.includes(u.className));
    const sets = game.sets.filter(s => s.archetype === page.archetype);
    const clip = video(page.key, "Vídeo de jogo: " + page.archetype);
    const gallery = h("div", { class: "shots" });
    shots(images.slice(0, 8), gallery);

    const section = h("section", { class: "block class-block" + (index % 2 ? "" : " alt"), id: page.key }, h("div", { class: "wrap" },
      h("div", { class: "title" }, h("h2", {}, icon(page.symbol), " " + page.archetype), h("p", { text: names.join(" e ") + " · " + main.style })),
      h("div", { class: "split" },
        h("div", {}, heroes.map(c => h("div", { class: "reveal" }, h("h3", { text: c.heroName }), h("p", { text: c.description }),
          h("div", { class: "grid tight" }, c.skills.map(skill)), h("p", {})))),
        clip ? h("div", { class: "video-card framed-img reveal" }, clip)
          : images[0] ? h("img", { class: "framed-img pixel reveal", src: src(images[0]), alt: images[0].caption, loading: "lazy" }) : null),
      h("h3", { text: "Especializações no nível 10" }),
      h("div", { class: "grid wide" }, main.specs.map(s => h("article", { class: "card reveal" }, h("div", { class: "in" },
        h("h4", { text: s.name }), h("p", { text: s.description }), h("span", { class: "badge", text: "Terceira habilidade" }), skill(s.skill))))),
      h("p", {}),
      h("h3", { text: "Equipamentos" }),
      h("div", { class: "grid" }, ladder("Armas", main.weapons), ladder("Armaduras", main.armors), ladder(page.key === "maga" ? "Grimórios" : page.key === "arqueira" ? "Aljavas" : "Escudos", main.offhands)),
      h("p", { class: "muted small" }, "Há ainda elmos, luvas, botas, anéis e amuletos. Os dois últimos degraus de cada lista são descobertos jogando."),
      sets.length ? h("h3", { text: "Conjuntos" }) : null,
      h("div", { class: "grid wide" }, sets.map(s => h("article", { class: "card reveal" }, h("div", { class: "in" },
        h("h4", { text: s.name }), h("p", {}, h("b", { text: "2 peças: " }), s.two), h("p", {}, h("b", { text: "4 peças: " }), s.four),
        h("ul", { class: "chips" }, s.pieces.map(piece => h("li", { class: "chip", text: piece }))))))),
      h("p", {}),
      h("h3", { text: "Itens únicos" }),
      h("div", { class: "grid wide" }, uniques.map(u => h("article", { class: "card reveal" }, h("div", { class: "in item" },
        h("img", { src: "assets/img/icons/" + u.icon + ".png", alt: "", width: 48, height: 48, loading: "lazy" }),
        h("div", {}, h("h4", { class: "r7", text: u.name }), h("p", { class: "muted", text: u.slot + " · " + u.className + " · " + (SOURCES[u.source] || "Origem desconhecida") }), h("p", { text: u.lore })))))),
      h("p", {}),
      images.length ? h("h3", { text: "Imagens" }) : null,
      gallery));
    return section;
  }));
})();
