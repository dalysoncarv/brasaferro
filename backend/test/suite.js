// Roteiro de testes do servidor. Roda no Node (node.test.mjs) e no navegador (index.html).
// Cada teste recebe um banco novo, só com o esquema.
import worker from "../src/index.js";
import { fromBase32, totpCode } from "../src/lib/crypto.js";
import { BASE, Client, fakeRequest, makeEnv, SITE } from "./helpers.js";

function assert(condition, message) { if (!condition) throw new Error(message); }
const equal = (actual, expected, message) => assert(actual === expected, message + ": esperado " + JSON.stringify(expected) + ", veio " + JSON.stringify(actual));
const row = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();
const count = async (env, sql, ...args) => (await row(env, sql, ...args)).n;

const PASSWORD = "uma frase longa e so minha 42";
const code = (env, secret, offset = 0) => totpCode(fromBase32(secret), Math.floor(env.clock.now / 30) + offset);
const nextCode = env => { env.clock.now += 30; };

// Instala o dono pela própria API e devolve o cliente já dentro.
async function setupOwner(env, ip) {
  const client = new Client(env, worker, ip);
  const made = await client.call("POST", "/admin/api/setup", { body: { token: env.SETUP_TOKEN, username: "dono", password: PASSWORD } });
  equal(made.status, 201, "instalação");
  const secret = made.data.secret;
  const done = await client.call("POST", "/admin/api/enroll", { body: { enrollToken: made.data.enrollToken, code: await code(env, secret) } });
  equal(done.status, 200, "segundo fator");
  return { client, secret, recovery: done.data.recoveryCodes };
}

async function invite(env, owner, username, role, ip) {
  const made = await owner.call("POST", "/admin/api/invites", { body: { username, role } });
  equal(made.status, 201, "convite");
  const client = new Client(env, worker, ip);
  const accepted = await client.call("POST", "/admin/api/accept", { body: { invite: made.data.invite, password: PASSWORD } });
  equal(accepted.status, 201, "aceite");
  const done = await client.call("POST", "/admin/api/enroll", { body: { enrollToken: accepted.data.enrollToken, code: await code(env, accepted.data.secret) } });
  equal(done.status, 200, "segundo fator do convidado");
  return { client, secret: accepted.data.secret, token: made.data.invite };
}

const event = (env, extra = {}, body = { type: "view", page: "home" }, ip = "198.51.100.4") =>
  worker.fetch(fakeRequest(BASE + "/api/event", {
    method: "POST", body,
    headers: { "CF-Connecting-IP": ip, "User-Agent": "Mozilla/5.0 (teste)", Origin: SITE, "Content-Type": "text/plain", ...extra }
  }), env);

export const tests = [
  ["arquivos do site, página 404 própria e varredura registrada", async env => {
    const client = new Client(env, worker);
    equal((await client.call("GET", "/")).status, 200, "início");
    const missing = await client.call("GET", "/nao-existe");
    equal(missing.status, 404, "arquivo que não existe");
    assert(missing.text.includes("pagina nao encontrada"), "a 404 do site deveria aparecer");
    for (const path of ["/.env", "/wp-login.php", "/.git/config"]) equal((await client.call("GET", path)).status, 404, path);
    equal(await count(env, "SELECT COUNT(*) AS n FROM security_log WHERE kind = 'scan'"), 3, "varreduras registradas");
  }],

  ["saúde e cabeçalhos de segurança", async env => {
    const res = await new Client(env, worker).call("GET", "/api/health");
    equal(res.status, 200, "saúde");
    equal(res.data.ok, true, "banco");
    equal(res.headers.get("X-Content-Type-Options"), "nosniff", "nosniff");
    assert(res.headers.get("Strict-Transport-Security").includes("max-age="), "HSTS");
    assert(res.headers.get("Content-Security-Policy").includes("default-src 'none'"), "CSP");
    equal(res.headers.get("X-Frame-Options"), "DENY", "moldura");
  }],

  ["contagem anônima: só a própria origem, respeita GPC, ignora robôs e confere os campos", async env => {
    equal((await event(env)).status, 204, "visita válida");
    const saved = await row(env, "SELECT * FROM events");
    assert(saved && /^[0-9a-f]{32}$/.test(saved.visitor), "código do visitante");
    assert(!JSON.stringify(saved).includes("198.51.100"), "o endereço não pode ficar na contagem");
    equal((await event(env, { Origin: "https://mau.exemplo" })).status, 403, "outra origem");
    equal((await event(env, { "Sec-GPC": "1" })).status, 204, "GPC");
    equal((await event(env, { "User-Agent": "Googlebot/2.1" })).status, 204, "robô");
    equal(await count(env, "SELECT COUNT(*) AS n FROM events"), 1, "só a visita válida foi gravada");
    equal((await event(env, {}, { type: "view", page: "../x" })).status, 400, "página inventada");
    equal((await event(env, {}, { type: "apagar", page: "home" })).status, 400, "tipo inventado");
    equal((await event(env, { "Content-Type": "application/xml" })).status, 415, "tipo de conteúdo");
    equal((await event(env, {}, "x".repeat(3000))).status, 413, "grande demais");
    equal((await event(env, {}, "{quebrado")).status, 400, "JSON quebrado");
    equal((await new Client(env, worker).call("GET", "/api/event")).status, 405, "método");
  }],

  ["contagem com limite por endereço", async env => {
    for (let i = 0; i < 60; i++) equal((await event(env)).status, 204, "pedido " + i);
    equal((await event(env)).status, 429, "o 61º no mesmo minuto");
    equal((await event(env, {}, { type: "download", page: "download" }, "198.51.100.99")).status, 204, "outro endereço continua livre");
    assert(await count(env, "SELECT COUNT(*) AS n FROM security_log WHERE kind = 'rate'") > 0, "excesso registrado");
  }],

  ["conteúdo público: só o publicado e o visível", async env => {
    await run(env, "INSERT INTO releases VALUES ('1.0.0', '2026-01-01', 'velha', '[\"a\"]', 0, 1)");
    await run(env, "INSERT INTO releases VALUES ('2.0.0', '2026-02-01', 'nova', '[\"b\"]', 1, 1)");
    await run(env, "INSERT INTO news (title, body, published, published_at, updated_at) VALUES ('rascunho', 'x', 0, NULL, 1)");
    await run(env, "INSERT INTO news (title, body, published, published_at, updated_at) VALUES ('publicada', 'y', 1, 5, 5)");
    await run(env, "INSERT INTO media (file, kind, caption, hidden, updated_at) VALUES ('a.png', 'image', 'a', 0, 1), ('b.png', 'image', 'b', 1, 1)");
    await run(env, "INSERT INTO catalog VALUES ('boss', 'oculto', '???', '{}', '3.1.0')");
    const client = new Client(env, worker);
    const releases = (await client.call("GET", "/api/releases")).data;
    equal(releases.map(r => r.version).join(), "2.0.0", "versões");
    equal((await client.call("GET", "/api/news")).data.map(n => n.title).join(), "publicada", "notícias");
    equal((await client.call("GET", "/api/media")).data.map(m => m.file).join(), "a.png", "mídia");
    equal((await client.call("GET", "/api/catalog?kind=boss")).data[0].name, "???", "catálogo");
    equal((await client.call("GET", "/api/catalog?kind=admins")).status, 400, "tabela fora do catálogo");
    equal((await client.call("GET", "/api/admins")).status, 404, "rota que não existe");
    const cors = await client.call("GET", "/api/news", { headers: { Origin: "https://mau.exemplo" } });
    equal(cors.headers.get("Access-Control-Allow-Origin"), null, "CORS de outro site");
    equal((await client.call("GET", "/api/news", { headers: { Origin: SITE } })).headers.get("Access-Control-Allow-Origin"), SITE, "CORS do site");
  }],

  ["instalação: recusa código errado, senha fraca e pedido sem origem; depois cria o dono com segundo fator", async env => {
    const client = new Client(env, worker);
    const status = (await client.call("GET", "/admin/api/status")).data;
    equal(status.needsSetup, true, "falta instalar");
    equal(status.setupEnabled, true, "instalação ligada");
    const body = { token: env.SETUP_TOKEN, username: "dono", password: PASSWORD };
    equal((await client.call("POST", "/admin/api/setup", { body, headers: { Origin: undefined } })).status, 403, "sem origem");
    equal((await client.call("POST", "/admin/api/setup", { body: { ...body, token: "errado-errado-errado-errado" } })).status, 403, "código errado");
    for (const password of ["curta", "senha1234567890", "aaaaaaaaaaaaaaaa", "o dono mais forte 1"])
      equal((await client.call("POST", "/admin/api/setup", { body: { ...body, password } })).status, 400, "senha fraca: " + password);
    const fresh = new Client(env, worker, "203.0.113.8");       // o limite da instalação é por endereço
    const made = await fresh.call("POST", "/admin/api/setup", { body });
    equal(made.status, 201, "instalação");
    assert(made.data.uri.startsWith("otpauth://totp/Brasaferro:dono"), "endereço do aplicativo");
    equal((await fresh.call("POST", "/admin/api/login", { body: { username: "dono", password: PASSWORD, code: await code(env, made.data.secret) } })).status, 401, "ainda sem segundo fator confirmado");
    const right = await code(env, made.data.secret);
    const wrong = right === "000000" ? "111111" : "000000";
    equal((await fresh.call("POST", "/admin/api/enroll", { body: { enrollToken: made.data.enrollToken, code: wrong } })).status, 401, "código errado no cadastro");
    const done = await fresh.call("POST", "/admin/api/enroll", { body: { enrollToken: made.data.enrollToken, code: right } });
    equal(done.status, 200, "cadastro");
    equal(done.data.recoveryCodes.length, 10, "códigos de recuperação");
    for (const flag of ["__Host-bf_admin=", "Secure", "HttpOnly", "SameSite=Strict", "Path=/"]) assert(fresh.setCookie.includes(flag), "cookie sem " + flag);
    equal((await client.call("GET", "/admin/api/status")).data.needsSetup, false, "instalado");
    equal((await new Client(env, worker, "203.0.113.9").call("POST", "/admin/api/setup", { body })).status, 409, "não instala duas vezes");
  }],

  ["nada sensível fica em claro no banco", async env => {
    const { client, secret, recovery } = await setupOwner(env);
    const admin = await row(env, "SELECT * FROM admins");
    assert(admin.password_hash.startsWith("pbkdf2$"), "senha com derivação");
    assert(!JSON.stringify(admin).includes(PASSWORD) && !admin.totp_secret.includes(secret), "senha ou segredo em claro");
    const session = await row(env, "SELECT * FROM sessions");
    assert(!client.cookie.includes(session.token_hash), "o banco guarda só o resumo do cookie");
    const codes = (await env.DB.prepare("SELECT code_hash FROM recovery_codes").all()).results.map(c => c.code_hash);
    assert(!codes.some(c => recovery.includes(c)), "códigos de recuperação em claro");
  }],

  ["login: erro genérico, código não se repete e o de recuperação vale uma vez", async env => {
    const { secret, recovery } = await setupOwner(env);
    nextCode(env);
    const client = new Client(env, worker, "203.0.113.20");
    const login = async body => client.call("POST", "/admin/api/login", { body: { username: "dono", password: PASSWORD, ...body } });
    const wrong = await login({ password: "outra senha qualquer longa", code: await code(env, secret) });
    const nobody = await login({ username: "ninguem", code: "123456" });
    equal(wrong.status, 401, "senha errada");
    equal(wrong.data.error, nobody.data.error, "a mensagem não pode revelar se o usuário existe");
    const now = await code(env, secret);
    equal((await login({ code: now })).status, 200, "entrada certa");
    equal((await login({ code: now })).status, 401, "o mesmo código de novo");
    equal((await login({ code: recovery[0] })).status, 200, "recuperação");
    equal((await login({ code: recovery[0] })).status, 401, "recuperação usada");
    assert(await count(env, "SELECT COUNT(*) AS n FROM security_log WHERE detail = 'usuário inexistente'") === 1, "o nome digitado errado não é registrado");
  }],

  ["a conta trava depois de 5 erros e volta depois de 15 minutos", async env => {
    const { secret } = await setupOwner(env);
    nextCode(env);
    const client = new Client(env, worker, "203.0.113.30");
    for (let i = 0; i < 5; i++) equal((await client.call("POST", "/admin/api/login", { body: { username: "dono", password: "errada errada errada", code: "000000" } })).status, 401, "erro " + i);
    const good = async () => client.call("POST", "/admin/api/login", { body: { username: "dono", password: PASSWORD, code: await code(env, secret) } });
    equal((await good()).status, 401, "travada mesmo com a senha certa");
    assert(await count(env, "SELECT COUNT(*) AS n FROM security_log WHERE kind = 'lockout'") === 1, "trava registrada");
    env.clock.now += 15 * 60 + 1;
    equal((await good()).status, 200, "destravada");
  }],

  ["excesso de tentativas de um endereço é bloqueado", async env => {
    const client = new Client(env, worker, "203.0.113.40");
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await client.call("POST", "/admin/api/login", { body: { username: "x", password: "y", code: "000000" } })).status;
    equal(last, 429, "a 11ª tentativa");
    assert(await count(env, "SELECT COUNT(*) AS n FROM security_log WHERE kind = 'blocked'") > 0, "bloqueio registrado");
  }],

  ["sessão: exige cookie, vence parada, vence em 8 horas e acaba ao sair", async env => {
    const { client, secret } = await setupOwner(env);
    equal((await new Client(env, worker).call("GET", "/admin/api/dashboard")).status, 401, "sem cookie");
    equal((await client.call("GET", "/admin/api/dashboard")).status, 200, "com cookie");
    env.clock.now += 29 * 60;
    equal((await client.call("GET", "/admin/api/me")).status, 200, "ainda ativa");
    env.clock.now += 31 * 60;
    equal((await client.call("GET", "/admin/api/me")).status, 401, "parada por 31 minutos");

    const login = async () => equal((await client.call("POST", "/admin/api/login", { body: { username: "dono", password: PASSWORD, code: await code(env, secret) } })).status, 200, "entrar de novo");
    await login();
    let status = 200;
    for (let i = 0; i < 20 && status === 200; i++) { env.clock.now += 25 * 60; status = (await client.call("GET", "/admin/api/me")).status; }
    equal(status, 401, "mesmo ativa, vence em 8 horas");

    nextCode(env);
    await login();
    const old = client.cookie;
    equal((await client.call("POST", "/admin/api/logout", { body: {} })).status, 200, "sair");
    client.cookie = old;
    equal((await client.call("GET", "/admin/api/me")).status, 401, "o cookie antigo não vale mais");
  }],

  ["CSRF: sem o código de segurança, ou vindo de outro site, nada muda", async env => {
    const { client } = await setupOwner(env);
    const body = { title: "oi", body: "texto" };
    equal((await client.call("POST", "/admin/api/news", { body, headers: { "X-CSRF-Token": undefined } })).status, 403, "sem código");
    equal((await client.call("POST", "/admin/api/news", { body, headers: { "X-CSRF-Token": "0".repeat(32) } })).status, 403, "código errado");
    equal((await client.call("POST", "/admin/api/news", { body, headers: { Origin: "https://mau.exemplo" } })).status, 403, "outra origem");
    equal(await count(env, "SELECT COUNT(*) AS n FROM news"), 0, "nada gravado");
    equal((await client.call("POST", "/admin/api/news", { body })).status, 200, "pedido legítimo");
  }],

  ["papéis: quem só lê não publica, editor não vê a segurança e convite vale uma vez", async env => {
    const { client: owner } = await setupOwner(env);
    const viewer = await invite(env, owner, "leitor", "viewer", "203.0.113.50");
    const editor = await invite(env, owner, "editora", "editor", "203.0.113.51");
    const body = { title: "t", body: "b", published: true };
    equal((await viewer.client.call("POST", "/admin/api/news", { body })).status, 403, "leitor publicando");
    equal((await viewer.client.call("GET", "/admin/api/dashboard")).status, 200, "leitor vê o painel");
    equal((await editor.client.call("POST", "/admin/api/news", { body })).status, 200, "editor publicando");
    for (const path of ["security", "audit", "admins", "backups", "releases"])
      equal((await editor.client.call("GET", "/admin/api/" + path)).status, 403, "editor em " + path);
    equal((await owner.call("GET", "/admin/api/security")).status, 200, "dono vê a segurança");
    equal((await new Client(env, worker, "203.0.113.52").call("POST", "/admin/api/accept", { body: { invite: editor.token, password: PASSWORD } })).status, 403, "convite reutilizado");
    const list = (await owner.call("GET", "/admin/api/admins")).data;
    const id = list.find(a => a.username === "editora").id;
    equal((await owner.call("PATCH", "/admin/api/admins/" + id, { body: { disabled: true } })).status, 200, "desativar");
    equal((await editor.client.call("GET", "/admin/api/me")).status, 401, "a sessão da conta desativada cai");
    const self = list.find(a => a.username === "dono").id;
    equal((await owner.call("PATCH", "/admin/api/admins/" + self, { body: { role: "viewer" } })).status, 400, "não rebaixa a si mesmo");
  }],

  ["texto malicioso é tratado como texto", async env => {
    const { client } = await setupOwner(env);
    const title = "'); DROP TABLE news;-- <script>alert(1)</script>";
    equal((await client.call("POST", "/admin/api/news", { body: { title, body: "x", published: true } })).status, 200, "gravar");
    equal((await client.call("GET", "/api/news")).data[0].title, title, "guardado como texto, sem executar");
    const hack = await new Client(env, worker, "203.0.113.60").call("POST", "/admin/api/login", { body: { username: "dono' OR '1'='1", password: "' OR ''='", code: "000000" } });
    equal(hack.status, 401, "injeção no login");
    equal((await client.call("DELETE", "/admin/api/news/1%20OR%201=1", { body: {} })).status, 404, "injeção no endereço");
    equal((await client.call("POST", "/admin/api/news", { body: { title: "a".repeat(121), body: "x" } })).status, 400, "título longo");
  }],

  ["versões: o arquivo só vem da Release oficial e precisa de um SHA-256 válido", async env => {
    const { client } = await setupOwner(env);
    const file = { name: "Brasaferro-3.1.0-win64.zip", bytes: 1234, sha256: "a".repeat(64) };
    equal((await client.call("PUT", "/admin/api/releases/3.1.0/file", { body: file })).status, 404, "versão ainda não cadastrada");
    equal((await client.call("PUT", "/admin/api/releases/3.1.0", { body: { date: "2026-12-29", title: "Lançamento", notes: ["primeira"], published: false } })).status, 200, "versão");
    equal((await client.call("PUT", "/admin/api/releases/3.1.0/file", { body: { ...file, url: "https://mau.exemplo/x.zip" } })).status, 400, "endereço de fora");
    equal((await client.call("PUT", "/admin/api/releases/3.1.0/file", { body: { ...file, sha256: "zz" } })).status, 400, "hash inválido");
    equal((await client.call("PUT", "/admin/api/releases/3.1.0/file", { body: { ...file, name: "../x.zip" } })).status, 400, "nome inválido");
    const done = await client.call("PUT", "/admin/api/releases/3.1.0/file", { body: file });
    equal(done.data.url, "https://github.com/exemplo/brasaferro/releases/download/v3.1.0/Brasaferro-3.1.0-win64.zip", "endereço oficial");
    equal((await client.call("GET", "/api/releases")).data.length, 0, "rascunho não aparece");
    await client.call("PUT", "/admin/api/releases/3.1.0", { body: { date: "2026-12-29", title: "Lançamento", notes: ["primeira"], published: true } });
    equal((await client.call("GET", "/api/releases")).data[0].files[0].sha256, file.sha256, "publicada com o hash");
  }],

  ["painel: contagens de hoje e totais", async env => {
    const { client } = await setupOwner(env);
    await event(env);
    await event(env, {}, { type: "view", page: "download" });
    await event(env, {}, { type: "download", page: "download" });
    await event(env, {}, { type: "view", page: "home" }, "198.51.100.5");
    const d = (await client.call("GET", "/admin/api/dashboard")).data;
    equal(d.today.views, 3, "visitas");
    equal(d.today.visitors, 2, "visitantes");
    equal(d.today.downloads, 1, "downloads");
    equal(d.totals.views, 3, "total de visitas");
    equal(d.pages.find(p => p.key === "home").value, 2, "página mais vista");
    equal(d.byHour.find(h => h.key === "12").value, 3, "hora de Brasília");
    equal(d.sessions, 1, "sessões");
    equal(d.services.database, true, "banco");
  }],

  ["rotina diária: eventos antigos viram totais e o que venceu é apagado", async env => {
    await run(env, "INSERT INTO events (at, day, hour, type, page, referrer, visitor) VALUES (1, '2026-10-01', 9, 'view', 'home', 'exemplo.com', 'a'), (2, '2026-10-01', 9, 'view', 'home', '', 'a'), (3, '2026-10-01', 10, 'download', 'download', '', 'b')");
    await event(env);
    await run(env, "INSERT INTO security_log (at, kind, ip, ip_hash) VALUES (?1, 'velho', 'x', 'h'), (?2, 'novo', 'x', 'h')", env.clock.now - 91 * 86400, env.clock.now - 86400);
    await run(env, "INSERT INTO audit_log (at, username, action) VALUES (?1, 'x', 'velha')", env.clock.now - 366 * 86400);
    const waiting = [];
    await worker.scheduled({}, env, { waitUntil: p => waiting.push(p) });
    await Promise.all(waiting);
    equal(await count(env, "SELECT COUNT(*) AS n FROM events"), 1, "sobrou o evento recente");
    equal(await count(env, "SELECT value AS n FROM daily_stats WHERE metric = 'views' AND day = '2026-10-01' AND key = 'home'"), 2, "total de visitas");
    equal(await count(env, "SELECT value AS n FROM daily_stats WHERE metric = 'visitors' AND day = '2026-10-01'"), 1, "visitantes");
    equal(await count(env, "SELECT value AS n FROM daily_stats WHERE metric = 'downloads'"), 1, "downloads");
    equal(await count(env, "SELECT value AS n FROM daily_stats WHERE metric = 'referrer' AND key = 'exemplo.com'"), 1, "origem");
    equal((await env.DB.prepare("SELECT kind FROM security_log WHERE kind IN ('velho', 'novo')").all()).results.map(r => r.kind).join(), "novo", "registro de segurança");
    equal(await count(env, "SELECT COUNT(*) AS n FROM audit_log"), 0, "auditoria vencida");
    equal(await count(env, "SELECT COUNT(*) AS n FROM jobs WHERE ok = 1"), 2, "rotina e backup registrados");
    equal(env.BACKUPS.objects.size, 1, "um backup");
  }],

  ["backup cifrado, restauração com código novo e arquivo alterado recusado", async env => {
    const { client, secret } = await setupOwner(env);
    await client.call("POST", "/admin/api/news", { body: { title: "antes do backup", body: "x", published: true } });
    const made = await client.call("POST", "/admin/api/backups", { body: {} });
    equal(made.status, 201, "backup");
    assert(made.data.rows >= 3, "o backup é reaberto e conferido (linhas: " + made.data.rows + ")");
    const bytes = env.BACKUPS.objects.get(made.data.name);
    assert(!new TextDecoder().decode(bytes).includes("antes do backup"), "o backup precisa estar cifrado");
    await client.call("POST", "/admin/api/news", { body: { title: "depois do backup", body: "y", published: true } });
    equal((await client.call("POST", "/admin/api/backups/restore", { body: { name: made.data.name, code: "000000" } })).status, 401, "sem o código não restaura");
    nextCode(env);
    const restored = await client.call("POST", "/admin/api/backups/restore", { body: { name: made.data.name, code: await code(env, secret) } });
    equal(restored.status, 200, "restauração: " + restored.text);
    equal((await client.call("GET", "/api/news")).data.map(n => n.title).join(), "antes do backup", "conteúdo de volta");
    equal(await count(env, "SELECT COUNT(*) AS n FROM sessions"), 0, "sessões encerradas");
    equal(await count(env, "SELECT COUNT(*) AS n FROM admins"), 1, "conta de volta");

    nextCode(env);
    equal((await client.call("POST", "/admin/api/login", { body: { username: "dono", password: PASSWORD, code: await code(env, secret) } })).status, 200, "a conta restaurada entra");
    bytes[bytes.length - 1] ^= 1;
    nextCode(env);
    equal((await client.call("POST", "/admin/api/backups/restore", { body: { name: made.data.name, code: await code(env, secret) } })).status, 400, "arquivo alterado");
  }],

  ["erro interno não vaza detalhes e fica registrado", async env => {
    await run(env, "DROP TABLE news");
    const res = await new Client(env, worker).call("GET", "/api/news");
    equal(res.status, 500, "erro");
    equal(res.data.error, "Erro interno.", "mensagem genérica");
    assert(!res.text.includes("news"), "o nome da tabela não pode aparecer");
    equal(await count(env, "SELECT COUNT(*) AS n FROM errors"), 1, "registrado");
  }],

  ["páginas do painel: política própria, sem cache e script sem erro de sintaxe", async env => {
    const client = new Client(env, worker);
    const redirect = await client.call("GET", "/admin");
    equal(redirect.status, 301, "redireciona");
    equal(redirect.headers.get("Location"), "/admin/", "destino");
    const page = await client.call("GET", "/admin/");
    equal(page.status, 200, "página");
    assert(page.headers.get("Content-Security-Policy").includes("script-src 'self'"), "CSP do painel");
    equal(page.headers.get("Cache-Control"), "no-store", "sem cache");
    const script = await client.call("GET", "/admin/app.js");
    assert(script.headers.get("Content-Type").startsWith("text/javascript"), "tipo do script");
    new Function(script.text);                                   // só confere a sintaxe
    equal((await client.call("GET", "/admin/outra")).status, 404, "arquivo que não existe");
  }],

  ["sem o segredo do servidor, nada administrativo funciona", async env => {
    delete env.SECRET;
    const client = new Client(env, worker);
    equal((await client.call("GET", "/admin/api/status")).status, 503, "painel desligado");
    equal((await event(env)).status, 204, "contagem ignorada");
    equal(await count(env, "SELECT COUNT(*) AS n FROM events"), 0, "nada gravado");
  }]
];

// Roda um teste com um banco novo.
export async function runTest(test, createDb) {
  const env = makeEnv(await createDb());
  await test[1](env);
}
