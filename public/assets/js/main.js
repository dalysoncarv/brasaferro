"use strict";
// Partes comuns a todas as páginas. Nada de innerHTML com dados: tudo é criado como texto e elemento.
(() => {
  const config = window.SITE_CONFIG || {};
  const releases = window.BRASAFERRO_RELEASES || [];
  const build = window.BRASAFERRO_BUILD || null;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SVG = "http://www.w3.org/2000/svg";

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
    return el;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG, "use");
    use.setAttribute("href", "assets/img/ui.svg#" + name);
    svg.append(use);
    return svg;
  }

  const repoUrl = () => (/^[\w.-]+\/[\w.-]+$/.test(config.repo || "") ? "https://github.com/" + config.repo : null);
  const downloadUrl = () => (repoUrl() && build && build.file
    ? repoUrl() + "/releases/download/v" + build.version + "/" + encodeURIComponent(build.file) : null);
  const version = () => (build && build.version) || (releases[0] && releases[0].version) || "";
  const megabytes = bytes => (bytes ? (bytes / 1048576).toFixed(1).replace(".", ",") + " MB" : "—");
  const date = iso => (iso ? iso.split("-").reverse().join("/") : "—");

  // ---------- contagem anônima (só se houver servidor configurado) ----------
  function track(type, data) {
    if (!config.apiBase || !/^https:\/\//.test(config.apiBase)) return;
    if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
    const body = JSON.stringify({ type, page: document.body.dataset.page || "", ...data });
    navigator.sendBeacon(config.apiBase.replace(/\/$/, "") + "/api/event", new Blob([body], { type: "text/plain" }));
  }

  // ---------- cabeçalho e rodapé ----------
  const pages = [["home", "index.html", "Início"], ["download", "download.html", "Download"], ["classes", "classes.html", "Classes"],
    ["mundo", "mundo.html", "Mapas e chefes"], ["talentos", "talentos.html", "Talentos"], ["segredos", "segredos.html", "Segredos"],
    ["galeria", "galeria.html", "Galeria"]];

  function layout() {
    const current = document.body.dataset.page;
    const header = document.getElementById("site-header");
    if (header) {
      const nav = h("nav", { class: "nav", id: "nav", "aria-label": "Principal" },
        pages.map(([key, href, label]) => h("a", { href, "aria-current": key === current ? "page" : null, text: label })),
        repoUrl() ? h("a", { href: repoUrl(), rel: "noopener", text: "GitHub" }) : null);
      const toggle = h("button", {
        class: "btn nav-toggle", type: "button", "aria-controls": "nav", "aria-expanded": "false", "aria-label": "Abrir menu",
        onclick: () => { const open = nav.classList.toggle("open"); toggle.setAttribute("aria-expanded", String(open)); }
      }, icon("menu"));
      header.className = "site-header";
      header.append(h("div", { class: "wrap" },
        h("a", { class: "brand", href: "index.html", "aria-label": "Brasaferro, início" },
          h("img", { class: "emblem pixel", src: "assets/img/brand/emblem.svg", alt: "", width: 34, height: 36 }),
          h("img", { class: "word pixel", src: "assets/img/brand/logo.svg", alt: "Brasaferro", width: 150, height: 23 })),
        toggle, nav));
    }
    const footer = document.getElementById("site-footer");
    if (footer) {
      footer.className = "site-footer";
      footer.append(h("div", { class: "wrap" },
        h("p", { text: "Brasaferro é um projeto independente e gratuito. Sem compras, sem anúncios, sem conta." }),
        h("nav", { "aria-label": "Rodapé" },
          h("a", { href: "download.html", text: "Download" }),
          h("a", { href: "privacidade.html", text: "Privacidade" }),
          h("a", { href: "creditos.html", text: "Créditos" }),
          repoUrl() ? h("a", { href: repoUrl(), rel: "noopener", text: "Código no GitHub" }) : null),
        h("p", { class: "small", text: "Versão atual: " + version() + " · As imagens deste site são capturas do próprio jogo." })));
    }
  }

  // ---------- botões de download ----------
  function wireDownloads(root) {
    const url = downloadUrl();
    for (const a of (root || document).querySelectorAll("[data-download]")) {
      const label = a.querySelector("span") || a;
      if (url) {
        a.setAttribute("href", url);
        a.addEventListener("click", () => track("download", { version: version() }));
      } else {
        a.removeAttribute("href");
        a.setAttribute("aria-disabled", "true");
        a.setAttribute("title", "A Release ainda não foi publicada.");
        label.textContent = "Download em breve";
      }
    }
    for (const el of (root || document).querySelectorAll("[data-build-meta]")) {
      el.textContent = "Versão " + version() + " · Windows 10 e 11 (64 bits)" + (build ? " · " + megabytes(build.bytes) : "") + " · gratuito";
    }
  }

  // ---------- brasas no ar ----------
  function embers(host) {
    if (reduced) return;
    const canvas = h("canvas", { class: "embers", "aria-hidden": "true" });
    host.append(canvas);
    const ctx = canvas.getContext("2d");
    let width = 0, height = 0, visible = true, sparks = [];
    const spawn = anywhere => ({
      x: Math.random() * width, y: anywhere ? Math.random() * height : height + 8,
      size: 2 + Math.floor(Math.random() * 3) * 2, speed: .25 + Math.random() * .9,
      phase: Math.random() * 6.3, color: ["#ffd878", "#f89c32", "#c8441c"][Math.floor(Math.random() * 3)]
    });
    const resize = () => {
      width = canvas.width = host.clientWidth;
      height = canvas.height = host.clientHeight;
      sparks = Array.from({ length: Math.round(width / 22) }, () => spawn(true));
    };
    const frame = time => {
      if (visible) {
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < sparks.length; i++) {
          const s = sparks[i];
          s.y -= s.speed;
          s.x += Math.sin(time / 900 + s.phase) * .35;
          if (s.y < -8) sparks[i] = spawn(false);
          ctx.globalAlpha = Math.max(0, Math.min(1, s.y / height)) * (.55 + .45 * Math.sin(time / 260 + s.phase));
          ctx.fillStyle = s.color;
          ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
        }
      }
      requestAnimationFrame(frame);
    };
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(host);
    addEventListener("resize", resize);
    resize();
    requestAnimationFrame(frame);
  }

  // ---------- surgir ao rolar ----------
  function reveal(root) {
    const targets = (root || document).querySelectorAll(".reveal:not(.in)");
    if (reduced || !("IntersectionObserver" in window)) { targets.forEach(t => t.classList.add("in")); return; }
    const seen = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("in"); observer.unobserve(entry.target); }
    }, { rootMargin: "0px 0px -8% 0px" });
    targets.forEach(t => seen.observe(t));
  }

  // ---------- imagem ampliada ----------
  let box, boxImage, boxText, boxList = [], boxAt = 0, boxFrom = null;
  function show(i) {
    boxAt = (i + boxList.length) % boxList.length;
    boxImage.src = boxList[boxAt].src;
    boxImage.alt = boxList[boxAt].caption;
    boxText.textContent = boxList[boxAt].caption + "  (" + (boxAt + 1) + "/" + boxList.length + ")";
  }
  function close() {
    box.hidden = true;
    document.body.style.overflow = "";
    if (boxFrom) boxFrom.focus();
  }
  function lightbox(list, start, from) {
    if (!box) {
      boxImage = h("img", { alt: "" });
      boxText = h("p", {});
      const button = (label, action) => h("button", { class: "btn", type: "button", onclick: action, text: label });
      box = h("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": "Imagem ampliada", hidden: true },
        h("div", { class: "stage", onclick: e => { if (e.target !== boxImage) close(); } }, boxImage),
        h("div", { class: "bar" }, button("‹ Anterior", () => show(boxAt - 1)), boxText,
          button("Próxima ›", () => show(boxAt + 1)), button("Fechar", close)));
      document.body.append(box);
      addEventListener("keydown", e => {
        if (box.hidden) return;
        if (e.key === "Escape") close();
        else if (e.key === "ArrowLeft") show(boxAt - 1);
        else if (e.key === "ArrowRight") show(boxAt + 1);
        else if (e.key === "Tab") {           // o foco fica dentro da janela
          const stops = [...box.querySelectorAll("button")];
          const next = stops[(stops.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
          next.focus();
          e.preventDefault();
        }
      });
    }
    boxList = list;
    boxFrom = from || null;
    box.hidden = false;
    document.body.style.overflow = "hidden";
    show(start);
    box.querySelector(".bar button:last-child").focus();
  }

  // ---------- imagens do jogo ----------
  const gallery = () => window.BRASAFERRO_GALERIA || [];
  const inCategory = key => gallery().filter(g => g.categories.includes(key));
  const picture = name => gallery().find(g => g.file.startsWith(name)) || null;
  const src = item => "assets/img/gallery/" + item.file;
  const thumb = item => "assets/img/gallery/" + item.thumb;

  // Grade de miniaturas que abre a imagem ampliada.
  function shots(items, holder) {
    const list = items.map(item => ({ src: src(item), caption: item.caption }));
    holder.replaceChildren(...items.map((item, i) => h("button", {
      class: "shot", type: "button", "aria-label": "Ampliar: " + item.caption,
      onclick: e => lightbox(list, i, e.currentTarget)
    }, h("img", { src: thumb(item), alt: item.caption, loading: "lazy", width: 640, height: 400 }), h("span", { text: item.caption }))));
  }

  // Vídeo gravado dentro do jogo; devolve null se ele não existir.
  function video(name, label) {
    const info = (window.BRASAFERRO_VIDEOS || []).find(v => v.name === name);
    if (!info) return null;
    return h("video", { controls: true, preload: "none", playsinline: true, poster: "assets/video/" + info.poster, "aria-label": label },
      h("source", { src: "assets/video/" + info.file, type: "video/mp4" }));
  }

  window.BF = { h, icon, track, repoUrl, downloadUrl, version, megabytes, date, config, releases, build,
    wireDownloads, embers, reveal, lightbox, shots, video, gallery, inCategory, picture, src, thumb };

  layout();
  document.querySelectorAll("[data-embers]").forEach(embers);
  track("view", { from: document.referrer ? new URL(document.referrer).hostname : "" });
  // As páginas montam o conteúdo e, no fim, ligam botões e animações.
  addEventListener("DOMContentLoaded", () => { wireDownloads(); reveal(); });
})();
