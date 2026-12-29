"use strict";
(() => {
  const { h, shots, video, gallery, inCategory } = window.BF;
  const $ = id => document.getElementById(id);
  const categories = [["", "Tudo"], ["gameplay", "Gameplay"], ["mapas", "Mapas"], ["chefes", "Chefes"], ["inimigos", "Inimigos"],
    ["guerreiro", "Guerreiro"], ["maga", "Maga"], ["arqueira", "Arqueira"], ["armaduras", "Armaduras"], ["armas", "Armas"],
    ["habilidades", "Habilidades"], ["talentos", "Árvore de talentos"], ["segredos", "Segredos"], ["interface", "Interface e HUD"]];

  function choose(key) {
    const items = key ? inCategory(key) : gallery();
    shots(items, $("shots"));
    $("count").textContent = items.length ? items.length + " imagens" : "Ainda não há capturas nesta categoria.";
    for (const b of $("filters").children) b.setAttribute("aria-pressed", String(b.dataset.key === key));
  }
  $("filters").append(...categories.filter(([key]) => !key || inCategory(key).length).map(([key, label]) =>
    h("button", { class: "chip", type: "button", "data-key": key, "aria-pressed": "false", text: label, onclick: () => { history.replaceState(null, "", key ? "#" + key : location.pathname); choose(key); } })));
  const asked = location.hash.slice(1);
  choose(categories.some(([key]) => key === asked) ? asked : "");

  const clips = [
    ["trailer", "Trailer oficial", "A história, as classes, os mapas e os chefes."],
    ["chefes", "Lutas contra chefes", "Os golpes marcados no chão e as fases."],
    ["guerreiro", "Guerreiro", "Bram em combate: golpe em área e muralha."],
    ["maga", "Maga", "Odila: fogo, gelo e cura."],
    ["arqueira", "Arqueira", "Nara: saraivada, esquiva e tiro certeiro."],
    ["mapas", "Exploração dos mapas", "A estrada por várias regiões e os objetos de cada uma."],
    ["talentos", "Árvore de talentos", "Passeio pelas árvores, com os nós escondidos."],
    ["lendarios", "Equipamentos raros", "Um item único caindo e as peças em uso."]
  ];
  const cards = clips.map(([name, title, text]) => {
    const player = video(name, title);
    return player ? h("article", { class: "card video-card" }, h("div", { class: "in" }, player, h("h3", { text: title }), h("p", { class: "muted", text }))) : null;
  }).filter(Boolean);
  if (cards.length) $("clips").append(...cards);
  else $("videos").remove();
})();
