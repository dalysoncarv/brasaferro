"use strict";
(() => {
  const { h, video, inCategory, shots, embers } = window.BF;
  const game = window.BRASAFERRO;
  const art = (name, alt) => h("img", { class: "art", src: "assets/img/icons/" + name + ".png", alt, width: 128, height: 128 });

  const relic = (kind, rarityClass, item, alt, extra) => h("article", { class: "relic reveal " + kind, tabindex: "0" },
    art(item.icon, alt), h("h3", { class: rarityClass, text: item.name }),
    h("span", { class: "badge", text: item.slot + " · " + item.rarity }), extra);

  const veil = kind => game.veiled.filter(v => v.kind === kind);
  const tiers = [
    {
      title: "Lendárias", text: "Forjadas quando a brasa ainda era forte. Estas os registros não conseguiram apagar.",
      cards: game.legendary.map(item => relic("legendary", "r4", item, item.name, h("p", { class: "muted small", text: item.mystery })))
    },
    {
      title: "Míticas", text: "Só pedaços. Um canto de metal, meia palavra, o resto na sombra.",
      cards: veil("mitico").map(item => relic("partial", "r5", item, "Relíquia mítica, mostrada em parte", h("p", { class: "story-line", text: item.mystery })))
    },
    {
      title: "Secretas", text: "Existem. Têm forma. Ninguém aqui vai dizer como chegar até elas.",
      cards: veil("secreto").map(item => relic("shadow", "r6", item, "Silhueta de uma relíquia secreta", h("p", { class: "story-line", text: item.mystery })))
    },
    {
      title: "Desconhecida", text: "Uma página inteira arrancada.",
      cards: veil("desconhecido").map(item => relic("unknown", "r8", item, "Silhueta de um item desconhecido", h("p", { class: "story-line", text: item.mystery })))
    }
  ];

  const host = document.getElementById("vaults");
  host.append(...tiers.map((tier, i) => h("section", { class: "block" + (i % 2 ? " alt" : "") }, h("div", { class: "wrap" },
    h("div", { class: "title" }, h("div", { class: "rule", "aria-hidden": "true" }, "✦"), h("h2", { text: tier.title }), h("p", { text: tier.text })),
    h("div", { class: "vault" }, tier.cards)))));

  const proof = inCategory("armaduras").concat(inCategory("segredos"));
  if (proof.length) {
    const grid = h("div", { class: "shots" });
    shots(proof, grid);
    host.append(h("section", { class: "block" }, h("div", { class: "wrap" },
      h("div", { class: "title" }, h("h2", { text: "Vistas com os próprios olhos" }), h("p", { text: "Capturas do jogo com peças raras em uso." })), grid)));
  }
  host.append(h("section", { class: "block alt" }, h("div", { class: "wrap prose center" },
    h("h2", { text: "E ainda há o resto" }),
    h("p", { text: game.hiddenAchievements + " conquistas não aparecem até serem cumpridas. Parte dos " + game.talentNodes + " talentos se esconde nas árvores. No fundo do último mapa, três runas esperam na ordem certa. E o último chefe não tem retrato." }))));

  const clip = video("lendarios", "Equipamentos lendários no jogo");
  if (clip) document.getElementById("video").append(h("h3", { class: "center", text: "Equipamentos raros em ação" }), h("div", { class: "framed-img" }, clip));
  document.querySelectorAll("#vaults .block").forEach((section, i) => { if (i === 2) { section.style.position = "relative"; embers(section); } });
})();
