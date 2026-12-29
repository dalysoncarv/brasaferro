"use strict";
(() => {
  const { h, icon, video } = window.BF;
  const game = window.BRASAFERRO;
  const $ = id => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  const STEP_X = 76, STEP_Y = 76, SIZE = 48, PAD = 46;
  const SYMBOL = { Menor: "•", Maior: "◆", Especial: "✦", Chave: "✪", Mestre: "✪", Ativa: "⚔", Lendario: "?", Segredo: "?", Core: "◉" };
  const KINDS = { Menor: "Talento menor", Maior: "Talento maior", Especial: "Talento especial", Chave: "Talento-chave", Mestre: "Mestria", Ativa: "Habilidade" };

  const el = (tag, attrs, ...kids) => {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    node.append(...kids);
    return node;
  };

  const info = $("info");
  function describe(tree, spot) {
    if (!spot) { info.replaceChildren(h("p", { class: "muted", text: "Passe o mouse ou toque em um nó para ler." })); return; }
    info.replaceChildren(spot.hidden
      ? h("div", {}, h("h4", { class: "r3", text: "???" }), h("p", { text: "Este talento ainda está escondido. O jogo só o mostra a quem cumprir a condição dele." }))
      : h("div", {}, h("h4", { text: spot.n }), h("p", { class: "muted small", text: (KINDS[spot.k] || "Talento") + " · " + tree.name }), h("p", { text: spot.d })));
  }

  function draw(tree) {
    const width = (tree.columns - 1) * STEP_X + PAD * 2, height = (tree.rows - 1) * STEP_Y + PAD * 2;
    const x = s => PAD + s.c * STEP_X, y = s => PAD + s.r * STEP_Y;
    const svg = el("svg", { width, height, viewBox: "0 0 " + width + " " + height, role: "img", "aria-label": "Árvore " + tree.name });
    for (const spot of tree.layout)
      for (const from of spot.from || []) {
        const other = tree.layout[from];
        svg.append(el("line", { class: "edge" + (spot.hidden || other.hidden ? " veiled" : ""), x1: x(other), y1: y(other), x2: x(spot), y2: y(spot) }));
      }
    for (const spot of tree.layout) {
      const kind = spot.hidden ? "veiled" : spot.k === "Chave" || spot.k === "Mestre" ? "keystone" : spot.k === "Especial" ? "special" : "";
      const node = el("g", { class: "node " + kind, tabindex: "0", transform: "translate(" + x(spot) + "," + y(spot) + ")", "aria-label": spot.hidden ? "Talento escondido" : spot.n },
        el("rect", { x: -SIZE / 2, y: -SIZE / 2, width: SIZE, height: SIZE, rx: spot.k === "Menor" ? 12 : 4 }),
        el("text", {}, document.createTextNode(spot.hidden ? "?" : SYMBOL[spot.k] || "•")));
      for (const type of ["mouseenter", "focus", "click"]) node.addEventListener(type, () => describe(tree, spot));
      svg.append(node);
    }
    const box = $("tree");
    box.replaceChildren(svg);
    box.scrollLeft = (width - box.clientWidth) / 2;
    box.scrollTop = 0;
    $("tree-facts").textContent = tree.nodes + " talentos · " + tree.ranks + " níveis · " + tree.hidden + " escondidos";
    describe(tree, null);
  }

  // arrastar com o mouse (no toque, a rolagem do navegador já resolve)
  const box = $("tree");
  let grab = null;
  box.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    grab = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.classList.add("dragging");
  });
  addEventListener("pointermove", e => {
    if (!grab) return;
    box.scrollLeft = grab.left - (e.clientX - grab.x);
    box.scrollTop = grab.top - (e.clientY - grab.y);
  });
  addEventListener("pointerup", () => { grab = null; box.classList.remove("dragging"); });

  const tabs = game.trees.map((tree, i) => h("button", {
    class: "chip", type: "button", "aria-pressed": String(i === 1), text: tree.name === "Legado" ? "Legado (da conta)" : tree.name,
    onclick: e => { tabs.forEach(t => t.setAttribute("aria-pressed", String(t === e.currentTarget))); draw(tree); }
  }));
  $("trees").append(...tabs);
  draw(game.trees[1]);

  const hidden = game.trees.reduce((sum, t) => sum + t.hidden, 0);
  $("intro").textContent = game.talentNodes + " talentos em quatro árvores, " + hidden + " deles escondidos. Cada herói cresce do seu jeito, e a conta guarda o Legado.";

  const steps = [
    ["sword", "Nível", "Lute para subir de nível. Cada nível dá um ponto de talento."],
    ["tree", "Ramos", "Cada classe tem uma árvore com caminhos que se cruzam. Refazer os talentos custa ouro."],
    ["staff", "Especialização", "No nível 10 o herói escolhe um caminho e ganha a terceira habilidade."],
    ["crown", "Legado", "Chefes, conquistas e o Novo jogo + dão pontos para a árvore da conta, que vale para todos."],
    ["eye", "Mistérios", "Parte dos talentos só aparece depois de façanhas: abates, chefes, níveis e segredos."],
    ["anvil", "Forja", "Materiais viram melhorias, peças novas, encantamentos e relíquias permanentes."]
  ];
  $("steps").append(...steps.map(([symbol, title, text]) =>
    h("article", { class: "card feature reveal" }, h("div", { class: "in" }, icon(symbol), h("h3", { text: title }), h("p", { text })))));

  const hints = [...new Set(game.trees.flatMap(t => t.hints || []))].slice(0, 9);
  $("hints").append(...hints.map(text => h("blockquote", { class: "quote reveal", text })));

  const clip = video("talentos", "Demonstração da árvore de talentos");
  if (clip) $("video").append(h("h3", { class: "center", text: "A árvore no jogo" }), h("div", { class: "framed-img" }, clip));
})();
