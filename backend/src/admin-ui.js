// Páginas da área restrita, servidas pelo próprio Worker. O script do navegador monta tudo com textContent.
// Ele fica em um texto (String.raw), por isso não usa crases nem "${".
import { respond } from "./lib/http.js";

const HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Brasaferro — área restrita</title>
<link rel="stylesheet" href="/admin/style.css">
</head>
<body>
<header><h1>Brasaferro <span>área restrita</span></h1><div id="who"></div></header>
<nav id="tabs" hidden></nav>
<main id="view"><p>Carregando…</p></main>
<div id="tip" hidden></div>
<script src="/admin/app.js"></script>
</body>
</html>`;

const CSS = `
:root { --ink:#120b0e; --panel:#1b1115; --line:#4a3424; --text:#f1e3c2; --muted:#b7a58c; --ember:#e8772e; --gold:#c8a24a; --bad:#e5484d; --good:#6baf4b; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--ink); color: var(--text); font: 15px/1.5 "Segoe UI", system-ui, sans-serif; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 20px; border-bottom: 2px solid var(--line); }
h1 { margin: 0; font-size: 1.15rem; font-family: "Palatino Linotype", Georgia, serif; }
h1 span { color: var(--muted); font-weight: normal; font-size: .9rem; }
h2 { font-size: 1.15rem; margin: 0 0 10px; }
h3 { font-size: .98rem; margin: 0 0 8px; }
nav { display: flex; gap: 4px; flex-wrap: wrap; padding: 8px 20px; border-bottom: 1px solid var(--line); }
nav button[aria-current="page"] { border-color: var(--ember); color: #fff; }
main { padding: 18px 20px 40px; max-width: 1100px; margin: 0 auto; }
a { color: var(--gold); }
button, input, select, textarea { font: inherit; color: var(--text); background: #100a0c; border: 1px solid var(--line); padding: 7px 11px; border-radius: 4px; }
button { cursor: pointer; }
button:hover { border-color: var(--gold); }
button.primary { background: var(--ember); color: #1d0d04; border-color: #ffc27a; font-weight: 600; }
button.danger { border-color: var(--bad); color: #ffb3b5; }
button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 3px solid #ffd355; outline-offset: 2px; }
form { display: grid; gap: 10px; max-width: 520px; background: var(--panel); border: 1px solid var(--line); padding: 16px; border-radius: 6px; margin-bottom: 16px; }
label { display: grid; gap: 4px; color: var(--muted); }
label.check { display: flex; gap: 8px; align-items: center; }
input, textarea, select { width: 100%; }
input[type="checkbox"] { width: auto; }
.error { color: #ff9ea1; margin: 0; min-height: 1em; }
.muted { color: var(--muted); }
.key { font: 1.15rem Consolas, monospace; letter-spacing: .08em; word-break: break-all; background: #000; padding: 10px; border-radius: 4px; }
.codes { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 6px; font-family: Consolas, monospace; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; margin-bottom: 14px; }
.tile, .card { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 12px 14px; }
.tile small { color: var(--muted); display: block; }
.tile b { font-size: 1.7rem; font-weight: 600; }
.tile .state { font-size: 1rem; }
.ok { color: var(--good); }
.fail { color: #ff9ea1; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
.card.wide { grid-column: 1 / -1; }
.plot { display: flex; align-items: flex-end; gap: 2px; height: 150px; border-bottom: 1px solid var(--line); border-top: 1px solid rgba(74, 52, 36, .5); }
.col { flex: 1; height: 100%; display: flex; align-items: flex-end; justify-content: center; }
.col .bar { width: 100%; max-width: 24px; background: var(--ember); border-radius: 4px 4px 0 0; }
.col:hover .bar, .col .bar:focus { background: #ffa552; }
.scale { font-size: .8rem; color: var(--muted); }
.axis { display: flex; justify-content: space-between; font-size: .8rem; color: var(--muted); }
.rank { display: grid; grid-template-columns: minmax(90px, 160px) 1fr auto; gap: 8px; align-items: center; margin: 5px 0; }
.rank i { display: block; height: 10px; background: var(--ember); border-radius: 0 4px 4px 0; min-width: 2px; }
.rank span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
details { margin-top: 8px; }
summary { cursor: pointer; color: var(--muted); font-size: .85rem; }
table { border-collapse: collapse; width: 100%; font-size: .9rem; }
th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: left; vertical-align: top; }
td.num { font-variant-numeric: tabular-nums; }
.scroll { overflow-x: auto; }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
td img { width: 90px; height: 56px; object-fit: cover; }
#tip { position: fixed; pointer-events: none; background: #000; border: 1px solid var(--gold); padding: 4px 8px; font-size: .85rem; border-radius: 4px; z-index: 5; }
`;

const JS = String.raw`"use strict";
(function () {
  var view = document.getElementById("view"), tabs = document.getElementById("tabs"), who = document.getElementById("who"), tip = document.getElementById("tip");
  var me = null;
  var ROLES = { viewer: "Leitura", editor: "Editor", owner: "Dono" };
  var KINDS = { login_fail: "Login com erro", lockout: "Conta travada", blocked: "Bloqueado por excesso", rate: "Excesso de pedidos", origin: "Origem estranha", scan: "Varredura", setup_fail: "Instalação negada", invite_fail: "Convite inválido", confirm_fail: "Confirmação negada", forbidden: "Sem permissão", restore: "Backup restaurado" };

  function append(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(function (k) { append(el, k); });
    else el.append(kid);
  }
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function screen() { view.replaceChildren(); append(view, Array.prototype.slice.call(arguments)); }
  function when(seconds) { return seconds ? new Date(seconds * 1000).toLocaleString("pt-BR") : "—"; }

  async function api(method, path, body) {
    var headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (me && method !== "GET") headers["X-CSRF-Token"] = me.csrf;
    var res = await fetch("/admin/api/" + path, { method: method, headers: headers, credentials: "same-origin", body: body === undefined ? undefined : JSON.stringify(body) });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      if (res.status === 401 && me && data.error === "Entre para continuar.") { me = null; start(); }
      throw new Error(data.error || "Falha (" + res.status + ")");
    }
    return data;
  }

  function form(title, fields, submitLabel, onSubmit, intro) {
    var error = h("p", { class: "error", role: "alert" });
    var inputs = {};
    var rows = fields.map(function (f) {
      var input = f.type === "textarea" ? h("textarea", { name: f.name, rows: f.rows || 6, maxlength: f.max })
        : f.type === "select" ? h("select", { name: f.name }, f.options.map(function (o) { return h("option", { value: o[0], text: o[1] }); }))
        : h("input", { name: f.name, type: f.type || "text", autocomplete: f.autocomplete || "off", maxlength: f.max, inputmode: f.inputmode });
      if (f.value !== undefined) input.value = f.value;
      if (f.type === "checkbox") input.checked = !!f.checked;
      inputs[f.name] = input;
      return f.type === "checkbox" ? h("label", { class: "check" }, input, f.label) : h("label", {}, f.label, input);
    });
    var button = h("button", { type: "submit", class: "primary", text: submitLabel });
    return h("form", { onsubmit: async function (e) {
      e.preventDefault();
      error.textContent = "";
      button.disabled = true;
      var values = {};
      Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].type === "checkbox" ? inputs[k].checked : inputs[k].value; });
      try { await onSubmit(values); } catch (err) { error.textContent = err.message; }
      button.disabled = false;
    } }, title ? h("h2", { text: title }) : null, intro || null, rows, error, button);
  }

  // ---------- entrada ----------
  async function start() {
    tabs.hidden = true;
    who.replaceChildren();
    var invite = location.hash.indexOf("#convite=") === 0 ? location.hash.slice(9) : "";
    try {
      var status = await api("GET", "status");
      if (invite) return acceptScreen(invite);
      if (status.needsSetup) return setupScreen(status.setupEnabled);
      try { me = (await api("GET", "me")).me; return open(tabList()[0][0]); } catch (e) { me = null; }
      loginScreen();
    } catch (e) { screen(h("p", { class: "error", text: e.message })); }
  }

  function samePassword(v) { if (v.password !== v.again) throw new Error("As senhas não são iguais."); }

  function setupScreen(enabled) {
    if (!enabled) return screen(h("p", { text: "Primeira instalação: defina o segredo SETUP_TOKEN (20 caracteres ou mais) nas variáveis do Worker e recarregue." }));
    screen(form("Primeira conta (dono)", [
      { name: "token", label: "Código de instalação (SETUP_TOKEN)", type: "password" },
      { name: "username", label: "Usuário", max: 32, autocomplete: "username" },
      { name: "password", label: "Senha (12 caracteres ou mais)", type: "password", autocomplete: "new-password" },
      { name: "again", label: "Repita a senha", type: "password", autocomplete: "new-password" }
    ], "Criar conta", async function (v) {
      samePassword(v);
      enrollScreen(await api("POST", "setup", { token: v.token, username: v.username, password: v.password }));
    }));
  }

  function acceptScreen(invite) {
    screen(form("Aceitar convite", [
      { name: "password", label: "Crie uma senha (12 caracteres ou mais)", type: "password", autocomplete: "new-password" },
      { name: "again", label: "Repita a senha", type: "password", autocomplete: "new-password" }
    ], "Continuar", async function (v) {
      samePassword(v);
      var made = await api("POST", "accept", { invite: invite, password: v.password });
      history.replaceState(null, "", "/admin/");
      enrollScreen(made);
    }));
  }

  function enrollScreen(data) {
    var intro = h("div", {},
      h("p", { text: "Abra um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator, 2FAS) e adicione uma conta com esta chave:" }),
      h("p", { class: "key", text: data.secret.match(/.{1,4}/g).join(" ") }),
      h("p", {}, h("a", { href: data.uri, text: "Abrir no aplicativo deste aparelho" })));
    screen(form("Segundo fator", [{ name: "code", label: "Código de 6 dígitos do aplicativo", inputmode: "numeric", max: 6, autocomplete: "one-time-code" }],
      "Confirmar", async function (v) {
        var done = await api("POST", "enroll", { enrollToken: data.enrollToken, code: v.code.trim() });
        me = done.me;
        recoveryScreen(done.recoveryCodes);
      }, intro));
  }

  function recoveryScreen(codes) {
    screen(h("h2", { text: "Códigos de recuperação" }),
      h("p", { text: "Cada um entra uma vez se você perder o celular. Guarde fora deste computador: eles não aparecem de novo." }),
      h("div", { class: "codes" }, codes.map(function (c) { return h("code", { text: c }); })),
      h("p", {}, h("button", { class: "primary", text: "Guardei os códigos", onclick: function () { open("painel"); } })));
  }

  function loginScreen() {
    screen(form("Entrar", [
      { name: "username", label: "Usuário", autocomplete: "username" },
      { name: "password", label: "Senha", type: "password", autocomplete: "current-password" },
      { name: "code", label: "Código do aplicativo (ou de recuperação)", autocomplete: "one-time-code", max: 24 }
    ], "Entrar", async function (v) {
      me = (await api("POST", "login", v)).me;
      open("painel");
    }));
  }

  // ---------- área ----------
  function tabList() {
    var rank = { viewer: 1, editor: 2, owner: 3 }[me.role];
    return [["painel", "Painel", 1], ["noticias", "Notícias", 2], ["midia", "Mídia", 2], ["versoes", "Versões", 3], ["catalogo", "Catálogo", 1],
      ["seguranca", "Segurança", 3], ["contas", "Contas", 3], ["backups", "Backups", 3], ["conta", "Minha conta", 1]].filter(function (t) { return rank >= t[2]; });
  }

  async function open(name) {
    tabs.hidden = false;
    tabs.replaceChildren();
    append(tabs, tabList().map(function (t) { return h("button", { "aria-current": t[0] === name ? "page" : null, text: t[1], onclick: function () { open(t[0]); } }); }));
    who.replaceChildren();
    append(who, [h("span", { class: "muted", text: me.username + " · " + ROLES[me.role] + "  " }),
      h("button", { text: "Sair", onclick: async function () { try { await api("POST", "logout", {}); } finally { me = null; start(); } } })]);
    screen(h("p", { class: "muted", text: "Carregando…" }));
    try { await pages[name](); } catch (e) { screen(h("p", { class: "error", text: e.message })); }
  }

  function table(headers, rows) {
    return h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map(function (t) { return h("th", { scope: "col", text: t }); }))),
      h("tbody", {}, rows.map(function (cells) { return h("tr", {}, cells.map(function (c) { return h("td", { class: typeof c === "number" ? "num" : "" }, c === null || c === undefined ? "—" : typeof c === "number" ? String(c) : c); })); }))));
  }
  function hover(el, text) {
    function show(e) {
      tip.textContent = text; tip.hidden = false;
      var box = el.getBoundingClientRect();
      tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, box.left)) + "px";
      tip.style.top = Math.max(8, (e && e.clientY ? e.clientY : box.top) - 32) + "px";
    }
    function hide() { tip.hidden = true; }
    el.addEventListener("mousemove", show); el.addEventListener("mouseleave", hide);
    el.addEventListener("focusin", function () { show(); }); el.addEventListener("focusout", hide);
  }
  function columns(title, points, label) {
    var max = Math.max.apply(null, [1].concat(points.map(function (p) { return p.value; })));
    var plot = h("div", { class: "plot" });
    points.forEach(function (p) {
      var bar = h("span", { class: "bar", tabindex: "0", "aria-label": label(p.key) + ": " + p.value });
      bar.style.height = (p.value ? Math.max(2, Math.round(p.value / max * 100)) : 0) + "%";
      var col = h("span", { class: "col" }, bar);
      hover(col, label(p.key) + ": " + p.value);
      plot.append(col);
    });
    return h("section", { class: "card wide" }, h("h3", { text: title }), h("div", { class: "scale", text: "máximo: " + max }), plot,
      h("div", { class: "axis" }, h("span", { text: label(points[0].key) }), h("span", { text: label(points[points.length - 1].key) })),
      h("details", {}, h("summary", { text: "Ver como tabela" }), table(["Quando", "Total"], points.map(function (p) { return [label(p.key), p.value]; }))));
  }
  function ranking(title, points, empty) {
    var max = Math.max.apply(null, [1].concat(points.map(function (p) { return p.value; })));
    return h("section", { class: "card" }, h("h3", { text: title }), points.length ? points.map(function (p) {
      var bar = h("i");
      bar.style.width = Math.round(p.value / max * 100) + "%";
      return h("div", { class: "rank" }, h("span", { text: p.key || "(direto)", title: p.key }), h("span", {}, bar), h("span", { class: "num", text: String(p.value) }));
    }) : h("p", { class: "muted", text: empty }));
  }
  function filled(points, keys) {
    var found = {};
    points.forEach(function (p) { found[p.key] = p.value; });
    return keys.map(function (k) { return { key: k, value: found[k] || 0 }; });
  }

  var pages = {};

  pages.painel = async function () {
    var d = await api("GET", "dashboard");
    var days = [], base = Date.parse(d.day + "T00:00:00Z");
    for (var i = 29; i >= 0; i--) days.push(new Date(base - i * 86400000).toISOString().slice(0, 10));
    var hours = [];
    for (var n = 0; n < 24; n++) hours.push(String(n));
    var blocked = 0, suspicious = 0, failed = 0;
    d.security.forEach(function (s) {
      if (s.kind === "login_fail") failed += s.value;
      else if (s.kind === "blocked" || s.kind === "rate" || s.kind === "lockout") blocked += s.value;
      else suspicious += s.value;
    });
    var job = function (name) { return d.jobs.filter(function (j) { return j.name === name; })[0]; };
    var backup = job("backup"), upkeep = job("maintenance");
    var tile = function (label, value, extra) { return h("div", { class: "tile" }, h("small", { text: label }), typeof value === "object" ? value : h("b", { text: String(value) }), extra ? h("small", { text: extra }) : null); };
    var state = function (ok, text) { return h("b", { class: "state " + (ok ? "ok" : "fail"), text: (ok ? "✔ " : "✖ ") + text }); };
    screen(
      h("div", { class: "row" }, h("h2", { text: "Painel" }), h("button", { text: "Atualizar", onclick: function () { open("painel"); } })),
      h("div", { class: "tiles" },
        tile("Visitantes agora", d.today.now, "últimos 5 minutos"), tile("Visitantes hoje", d.today.visitors), tile("Visitas hoje", d.today.views), tile("Visitas no total", d.totals.views),
        tile("Downloads hoje", d.today.downloads), tile("Downloads no total", d.totals.downloads, "cliques no botão"),
        tile("Logins com erro (24 h)", failed), tile("Bloqueios (24 h)", blocked), tile("Eventos suspeitos (24 h)", suspicious),
        tile("Erros do servidor (24 h)", d.errors), tile("Sessões de administrador", d.sessions),
        tile("Banco de dados", state(d.services.database, "respondendo")),
        tile("Backup", state(d.services.backups && backup && backup.ok, !d.services.backups ? "desligado" : backup ? (backup.ok ? "em dia" : "falhou") : "nunca rodou"), backup ? when(backup.last_run_at) : null),
        tile("Rotina diária", state(upkeep && upkeep.ok, upkeep ? "rodou" : "nunca rodou"), upkeep ? when(upkeep.last_run_at) : null)),
      h("div", { class: "cards" },
        columns("Visitas por dia (30 dias)", filled(d.byDay, days), function (k) { return k.slice(8) + "/" + k.slice(5, 7); }),
        columns("Horários de pico (7 dias, horário de Brasília)", filled(d.byHour, hours), function (k) { return k + "h"; }),
        ranking("Páginas mais acessadas (30 dias)", d.pages, "Sem visitas ainda."),
        ranking("De onde vêm (30 dias)", d.referrers, "Sem origem registrada."),
        h("section", { class: "card" }, h("h3", { text: "Segurança nas últimas 24 h" }), d.security.length
          ? table(["Tipo", "Vezes"], d.security.map(function (s) { return [KINDS[s.kind] || s.kind, s.value]; })) : h("p", { class: "muted", text: "Nada registrado." })),
        d.logins ? h("section", { class: "card" }, h("h3", { text: "Últimas entradas" }), d.logins.length
          ? table(["Quando", "Conta"], d.logins.map(function (l) { return [when(l.at), l.username + (l.detail ? " (" + l.detail + ")" : "")]; }))
          : h("p", { class: "muted", text: "Nenhuma ainda (o cadastro não conta)." })) : null,
        d.lastErrors && d.lastErrors.length ? h("section", { class: "card wide" }, h("h3", { text: "Últimos erros" }), table(["Quando", "Rota", "Mensagem"], d.lastErrors.map(function (e) { return [when(e.at), e.route, e.message]; }))) : null));
  };

  pages.noticias = async function () {
    var list = await api("GET", "news");
    var editor = function (item) {
      return form(item ? "Editar notícia" : "Nova notícia", [
        { name: "title", label: "Título", max: 120, value: item ? item.title : "" },
        { name: "body", label: "Texto", type: "textarea", max: 5000, value: item ? item.body : "" },
        { name: "published", label: "Publicada", type: "checkbox", checked: item && item.published }
      ], "Salvar", async function (v) {
        await api(item ? "PUT" : "POST", item ? "news/" + item.id : "news", v);
        open("noticias");
      });
    };
    var holder = h("div", {}, editor(null));
    screen(holder, table(["Título", "Estado", "Atualizada", ""], list.map(function (n) {
      return [n.title, n.published ? "publicada" : "rascunho", when(n.updated_at), h("div", { class: "row" },
        h("button", { text: "Editar", onclick: function () { holder.replaceChildren(editor(n)); scrollTo(0, 0); } }),
        h("button", { class: "danger", text: "Apagar", onclick: async function () { if (confirm("Apagar a notícia \"" + n.title + "\"?")) { await api("DELETE", "news/" + n.id, {}); open("noticias"); } } }))];
    })));
  };

  pages.midia = async function () {
    var list = await api("GET", "media");
    screen(h("p", { class: "muted", text: "Ocultar tira o item do catálogo público da API. As páginas do site usam esta lista quando o servidor está ligado." }),
      table(["", "Arquivo", "Legenda", "Situação"], list.map(function (m) {
        var caption = h("input", { value: m.caption, maxlength: 200 });
        caption.addEventListener("change", async function () { try { await api("PATCH", "media/" + m.id, { caption: caption.value }); } catch (e) { alert(e.message); } });
        var thumb = "";
        if (m.kind === "image") {
          thumb = h("img", { src: "/assets/img/gallery/t_" + m.file.replace(/\.png$/, ".jpg"), alt: "", loading: "lazy" });
          thumb.addEventListener("error", function () { thumb.remove(); });
        }
        return [thumb || "vídeo", m.file, caption, h("button", { text: m.hidden ? "Oculta — mostrar" : "Visível — ocultar", class: m.hidden ? "danger" : "",
          onclick: async function () { await api("PATCH", "media/" + m.id, { hidden: !m.hidden }); open("midia"); } })];
      })));
  };

  pages.versoes = async function () {
    var list = await api("GET", "releases");
    var holder = h("div", { class: "cards" });
    var edit = function (r) {
      holder.replaceChildren();
      append(holder, [form(r ? "Versão " + r.version : "Nova versão", [
        { name: "version", label: "Número (1.2.3)", value: r ? r.version : "", max: 11 },
        { name: "date", label: "Data", type: "date", value: r ? r.released_on : "" },
        { name: "title", label: "Nome da atualização", max: 120, value: r ? r.title : "" },
        { name: "notes", label: "Notas (uma por linha)", type: "textarea", value: r ? r.notes.join("\n") : "" },
        { name: "published", label: "Publicada no site", type: "checkbox", checked: r && r.published }
      ], "Salvar versão", async function (v) {
        await api("PUT", "releases/" + v.version.trim(), { date: v.date, title: v.title, published: v.published, notes: v.notes.split("\n").map(function (s) { return s.trim(); }).filter(Boolean) });
        open("versoes");
      }), r ? form("Arquivo publicado na Release do GitHub", [
        { name: "name", label: "Nome do arquivo", value: r.files[0] ? r.files[0].name : "Brasaferro-" + r.version + "-win64.zip" },
        { name: "bytes", label: "Tamanho em bytes", inputmode: "numeric", value: r.files[0] ? r.files[0].bytes : "" },
        { name: "sha256", label: "SHA-256", value: r.files[0] ? r.files[0].sha256 : "", max: 64 }
      ], "Salvar arquivo", async function (v) {
        await api("PUT", "releases/" + r.version + "/file", { name: v.name.trim(), bytes: Number(v.bytes), sha256: v.sha256.trim() });
        open("versoes");
      }, h("p", { class: "muted", text: "O endereço é montado pelo servidor e só aponta para o repositório oficial." })) : null]);
    };
    edit(null);
    screen(table(["Versão", "Data", "Título", "Situação", "Arquivo", ""], list.map(function (r) {
      return [r.version, r.released_on, r.title, r.published ? "publicada" : "oculta", r.files[0] ? r.files[0].name : "—", h("button", { text: "Editar", onclick: function () { edit(r); } })];
    })), h("p", {}, h("button", { text: "Nova versão", onclick: function () { edit(null); } })), holder);
  };

  pages.catalogo = async function () {
    var list = await api("GET", "catalog");
    var names = { character: "Personagem", equipment: "Equipamento", map: "Mapa", boss: "Chefe" };
    screen(h("p", { class: "muted", text: "Copiado do próprio jogo a cada versão (somente leitura)." }),
      table(["Tipo", "Nome", "Versão do jogo"], list.map(function (c) { return [names[c.kind] || c.kind, c.name, c.game_version]; })));
  };

  pages.seguranca = async function () {
    var events = await api("GET", "security"), actions = await api("GET", "audit");
    screen(h("h2", { text: "Registro de segurança" }), table(["Quando", "Tipo", "Endereço (reduzido)", "Detalhe"], events.map(function (e) { return [when(e.at), KINDS[e.kind] || e.kind, e.ip, e.detail]; })),
      h("h2", { text: "Ações dos administradores" }), table(["Quando", "Conta", "Ação", "Detalhe"], actions.map(function (a) { return [when(a.at), a.username, a.action, a.detail]; })));
  };

  pages.contas = async function () {
    var list = await api("GET", "admins");
    var out = h("div");
    screen(form("Convidar administrador", [
      { name: "username", label: "Usuário", max: 32 },
      { name: "role", label: "Papel", type: "select", options: [["viewer", "Leitura (só o painel)"], ["editor", "Editor (notícias e mídia)"], ["owner", "Dono (tudo)"]] }
    ], "Gerar convite", async function (v) {
      var made = await api("POST", "invites", v);
      out.replaceChildren(h("p", { text: "Envie este endereço por um canal seguro. Vale por 24 horas e uma única vez:" }), h("p", { class: "key", text: location.origin + "/admin/#convite=" + made.invite }));
    }), out, table(["Conta", "Papel", "Segundo fator", "Última entrada", ""], list.map(function (a) {
      var mine = a.username === me.username;
      return [a.username, ROLES[a.role], a.totp_enabled ? "ligado" : "pendente", when(a.last_login_at), mine ? "você" : h("div", { class: "row" },
        h("button", { text: a.disabled ? "Reativar" : "Desativar", class: a.disabled ? "" : "danger", onclick: async function () { await api("PATCH", "admins/" + a.id, { disabled: !a.disabled }); open("contas"); } }),
        a.locked_until ? h("button", { text: "Destravar", onclick: async function () { await api("PATCH", "admins/" + a.id, { unlock: true }); open("contas"); } }) : null)];
    })));
  };

  pages.backups = async function () {
    var d = await api("GET", "backups");
    if (!d.enabled) return screen(h("p", { text: "Backups automáticos desligados: crie um bucket R2, ligue a variável BACKUPS no wrangler.toml e publique de novo. O D1 também guarda o histórico (Time Travel)." }));
    screen(h("p", {}, h("button", { class: "primary", text: "Fazer backup agora", onclick: async function () { await api("POST", "backups", {}); open("backups"); } })),
      table(["Backup", "Tamanho"], d.list.map(function (b) { return [b.name, b.bytes + " bytes"]; })),
      d.list.length ? form("Restaurar um backup", [
        { name: "name", label: "Qual", type: "select", options: d.list.map(function (b) { return [b.name, b.name]; }) },
        { name: "code", label: "Código atual do aplicativo", inputmode: "numeric", max: 6 }
      ], "Restaurar", async function (v) {
        if (!confirm("Restaurar apaga o que mudou depois deste backup. Continuar?")) return;
        await api("POST", "backups/restore", v);
        me = null;
        start();
      }) : null);
  };

  pages.conta = async function () {
    screen(form("Trocar a senha", [
      { name: "current", label: "Senha atual", type: "password", autocomplete: "current-password" },
      { name: "password", label: "Senha nova", type: "password", autocomplete: "new-password" },
      { name: "again", label: "Repita a senha nova", type: "password", autocomplete: "new-password" },
      { name: "code", label: "Código do aplicativo", inputmode: "numeric", max: 6 }
    ], "Trocar", async function (v) {
      samePassword(v);
      await api("POST", "password", { current: v.current, password: v.password, code: v.code });
      screen(h("p", { class: "ok", text: "Senha trocada. As outras sessões foram encerradas." }));
    }));
  };

  start();
})();`;

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const files = {
  "/admin/": [HTML, "text/html; charset=utf-8"],
  "/admin/style.css": [CSS, "text/css; charset=utf-8"],
  "/admin/app.js": [JS, "text/javascript; charset=utf-8"]
};

export function adminAsset(path) {
  if (!Object.prototype.hasOwnProperty.call(files, path)) return null;
  const [body, type] = files[path];
  return respond(body, 200, { "Content-Type": type, "Content-Security-Policy": CSP, "Cross-Origin-Opener-Policy": "same-origin", "X-Robots-Tag": "noindex" });
}
