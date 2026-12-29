"use strict";
(() => {
  const { h, video, picture, src, lightbox } = window.BF;
  const game = window.BRASAFERRO;
  const pad = n => String(n).padStart(2, "0");

  const image = (name, alt, className) => {
    const item = picture(name);
    if (!item) return null;
    return h("img", {
      class: className, src: src(item), alt, loading: "lazy", width: item.w, height: item.h,
      onclick: () => lightbox([{ src: src(item), caption: item.caption }], 0)
    });
  };

  function region(r) {
    const last = r.index === game.regions.length - 1;
    const boss = game.bosses[r.index];
    const bossShot = last
      ? h("img", { src: "assets/img/secret-boss.jpg", alt: "Silhueta de um chefe desconhecido", loading: "lazy" })
      : image("chefe_" + pad(r.index) + "_" + boss.key + "_luta", boss.name + " em combate", "pixel");
    return h("article", { class: "card region reveal", id: "regiao-" + (r.index + 1) }, h("div", { class: "in" },
      image("mapa_" + pad(r.index), "Mapa " + r.name, "media pixel"),
      h("h3", {}, (r.index + 1) + ". " + r.name),
      game.elder && game.elder[r.index] ? h("blockquote", { class: "quote" }, game.elder[r.index], h("cite", { text: "Ancião Oren" })) : null,
      h("p", {}, h("b", { text: "No mapa: " }), r.feature + " — " + r.featureHint),
      h("p", {}, h("b", { text: r.eventName + ": " }), r.eventText),
      h("ul", { class: "chips", "aria-label": "Inimigos" }, r.enemies.map(e => h("li", { class: "chip", text: e }))),
      h("div", { class: "boss" + (last ? " secret" : "") },
        h("h4", { text: last ? "??????" : boss.name }),
        bossShot,
        last
          ? h("p", { class: "muted small", text: "Ninguém que desceu até o fim voltou para descrevê-lo." })
          : h("p", { class: "small" }, h("b", { text: "Golpes conhecidos: " }), boss.attacks.join(", "),
              boss.hiddenAttacks ? h("span", { class: "muted", text: " · e mais " + boss.hiddenAttacks + " que você só vê enfrentando" }) : null))));
  }

  const acts = [["Ato I", "O reino do Rei Aldric", 1], ["Ato II", "Além da coroa, o que o Rei mantinha trancado", 2]];
  document.getElementById("jump").append(...game.regions.map(r => h("a", { class: "chip", href: "#regiao-" + (r.index + 1), text: (r.index + 1) + ". " + r.name })));
  document.getElementById("acts").append(...acts.map(([name, subtitle, act], i) => h("section", { class: "block" + (i ? " alt" : "") }, h("div", { class: "wrap" },
    h("div", { class: "title" }, h("h2", { text: name }), h("p", { text: subtitle })),
    h("div", { class: "grid wide" }, game.regions.filter(r => r.act === act).map(region))))));

  const clip = video("chefes", "Lutas contra chefes");
  if (clip) document.getElementById("video").append(h("h3", { class: "center", text: "Lutas contra chefes" }), h("div", { class: "framed-img" }, clip));
})();
