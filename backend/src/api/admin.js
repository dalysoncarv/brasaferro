// API da área restrita. Tudo conferido no servidor: origem, sessão, código anti-CSRF, papel e campos.
import { base32, checkTotp, decrypt, encrypt, fromBase64, hashPassword, keyedHash, MAX_ITERATIONS, randomBytes, randomToken, sameText, sha256Hex, toBase64, verifyPassword } from "../lib/crypto.js";
import { HttpError, integer, json, readJson, text } from "../lib/http.js";
import { clientIp, clock, configured, ipHash, localTime, logSecurity, overLimit } from "../lib/security.js";
import { clearCookie, createSession, IDLE_SECONDS, readSession, requireCsrf, requireSameOrigin } from "../lib/session.js";
import { backupNow, listBackups, restoreBackup } from "../jobs/maintenance.js";

const RANK = { viewer: 1, editor: 2, owner: 3 };
const USERNAME = /^[a-z0-9._-]{3,32}$/i;
const BAD_LOGIN = "Usuário, senha ou código incorretos. Depois de várias tentativas, espere 15 minutos.";
const LOCK_AFTER = 5, LOCK_SECONDS = 900;

const iterations = env => Math.max(10000, Math.min(MAX_ITERATIONS, Number(env.PBKDF2_ITERATIONS) || MAX_ITERATIONS));
const first = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
const list = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;
const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();

async function audit(env, who, action, detail = "") {
  await run(env, "INSERT INTO audit_log (at, admin_id, username, action, detail) VALUES (?1, ?2, ?3, ?4, ?5)",
    clock(env), who.id, who.username, action, String(detail).slice(0, 200));
}

// Limite por endereço; o que passa dele fica no registro de segurança.
async function throttle(env, request, name, limit, seconds) {
  if (await overLimit(env, name, await ipHash(env, clientIp(request)), limit, seconds)) {
    await logSecurity(env, request, "blocked", name);
    throw new HttpError(429, "Muitas tentativas. Espere alguns minutos.");
  }
}

function checkPassword(password, username) {
  if (typeof password !== "string" || password.length < 12 || password.length > 200)
    throw new HttpError(400, "A senha precisa ter de 12 a 200 caracteres.");
  const lower = password.toLowerCase();
  if (lower.includes(username.toLowerCase()) || new Set(lower).size < 6 || /^(password|senha|brasaferro|123456|qwerty)/.test(lower))
    throw new HttpError(400, "Essa senha é fácil demais. Use uma frase longa, só sua.");
}

const totpSecret = (env, admin) => decrypt(env.SECRET, "totp", fromBase64(admin.totp_secret));

async function newAdmin(env, username, password, role) {
  const secret = randomBytes(20), now = clock(env);
  const stored = toBase64(await encrypt(env.SECRET, "totp", secret));
  const row = await first(env, "INSERT INTO admins (username, password_hash, totp_secret, role, created_at) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id",
    username, await hashPassword(password, env.SECRET, iterations(env)), stored, role, now);
  const token = randomToken(24);
  await run(env, "INSERT INTO enrollments (token_hash, admin_id, expires_at) VALUES (?1, ?2, ?3)", await sha256Hex(token), row.id, now + 600);
  const key = base32(secret);
  return { enrollToken: token, secret: key, uri: "otpauth://totp/Brasaferro:" + encodeURIComponent(username) + "?secret=" + key + "&issuer=Brasaferro&digits=6&period=30" };
}

const recoveryCode = () => base32(randomBytes(10)).match(/.{4}/g).join("-").toLowerCase();

const me = (who, session) => ({ username: who.username, role: who.role, csrf: session.csrf, expiresAt: session.expiresAt || session.expires_at, idleSeconds: IDLE_SECONDS });

// ---------- antes de entrar ----------
const open = {
  async status(env) {
    const row = await first(env, "SELECT COUNT(*) AS n FROM admins WHERE totp_enabled = 1");
    return json({ needsSetup: row.n === 0, setupEnabled: String(env.SETUP_TOKEN || "").length >= 20 });
  },

  async setup(env, request) {
    await throttle(env, request, "setup", 5, 900);
    if (String(env.SETUP_TOKEN || "").length < 20) throw new HttpError(403, "A instalação está desligada: defina o segredo SETUP_TOKEN (20 caracteres ou mais).");
    const data = await readJson(request, 4096);
    if (!sameText(String(data.token || ""), env.SETUP_TOKEN)) {
      await logSecurity(env, request, "setup_fail");
      throw new HttpError(403, "Código de instalação incorreto.");
    }
    if ((await first(env, "SELECT COUNT(*) AS n FROM admins WHERE totp_enabled = 1")).n > 0)
      throw new HttpError(409, "A instalação já foi feita.");
    const username = text(data, "username", { min: 3, max: 32, pattern: USERNAME });
    checkPassword(data.password, username);
    await run(env, "DELETE FROM admins");                      // sobra de uma instalação interrompida
    return json(await newAdmin(env, username, data.password, "owner"), 201);
  },

  async accept(env, request) {
    await throttle(env, request, "accept", 5, 900);
    const data = await readJson(request, 4096);
    const hash = await sha256Hex(text(data, "invite", { min: 20, max: 80 }));
    const invite = await first(env, "SELECT * FROM invites WHERE token_hash = ?1 AND expires_at > ?2", hash, clock(env));
    if (!invite) {
      await logSecurity(env, request, "invite_fail");
      throw new HttpError(403, "Convite inválido ou vencido.");
    }
    checkPassword(data.password, invite.username);
    if (await first(env, "SELECT id FROM admins WHERE username = ?1 AND totp_enabled = 1", invite.username))
      throw new HttpError(409, "Esse usuário já existe.");
    await run(env, "DELETE FROM admins WHERE username = ?1", invite.username);
    const made = await newAdmin(env, invite.username, data.password, invite.role);
    await run(env, "DELETE FROM invites WHERE token_hash = ?1", hash);
    return json(made, 201);
  },

  // Confirma o aplicativo de códigos; só então a conta passa a valer.
  async enroll(env, request) {
    await throttle(env, request, "enroll", 10, 600);
    const data = await readJson(request, 4096);
    const hash = await sha256Hex(text(data, "enrollToken", { min: 20, max: 80 }));
    const admin = await first(env, "SELECT a.id, a.username, a.role, a.totp_secret FROM enrollments e JOIN admins a ON a.id = e.admin_id WHERE e.token_hash = ?1 AND e.expires_at > ?2", hash, clock(env));
    if (!admin) throw new HttpError(403, "O prazo da instalação acabou. Comece de novo.");
    const now = clock(env);
    const step = await checkTotp(await totpSecret(env, admin), String(data.code || ""), now);
    if (!step) throw new HttpError(401, "Código incorreto. Confira o relógio do celular.");
    await run(env, "UPDATE admins SET totp_enabled = 1, totp_last_step = ?2, last_login_at = ?3 WHERE id = ?1", admin.id, step, now);
    await run(env, "DELETE FROM enrollments WHERE admin_id = ?1", admin.id);
    const codes = Array.from({ length: 10 }, recoveryCode);
    for (const code of codes)
      await run(env, "INSERT INTO recovery_codes (admin_id, code_hash) VALUES (?1, ?2)", admin.id, await keyedHash(env.SECRET, "recovery", code));
    const session = await createSession(env, admin.id);
    await audit(env, admin, "cadastro");
    return json({ recoveryCodes: codes, me: me(admin, session) }, 200, { "Set-Cookie": session.cookie });
  },

  async login(env, request) {
    await throttle(env, request, "login", 10, 600);
    const data = await readJson(request, 4096);
    const username = String(data.username || "").slice(0, 64), password = String(data.password || "").slice(0, 200);
    const code = String(data.code || "").trim().toLowerCase();
    const now = clock(env);
    const admin = await first(env, "SELECT * FROM admins WHERE username = ?1 AND totp_enabled = 1", username);
    const usable = !!admin && !admin.disabled && admin.locked_until <= now;
    // Quem não existe (ou está travado) gasta o mesmo tempo, para a resposta não revelar quais usuários existem.
    let passwordOk = false;
    if (usable) passwordOk = await verifyPassword(password, admin.password_hash, env.SECRET);
    else await hashPassword(password, env.SECRET, iterations(env));

    let accepted = false, recovery = false;
    if (usable && passwordOk) {
      // A troca é condicional: o mesmo código usado em dois pedidos ao mesmo tempo só vale em um.
      if (/^\d{6}$/.test(code)) {
        const step = await checkTotp(await totpSecret(env, admin), code, now, admin.totp_last_step);
        if (step) accepted = (await run(env, "UPDATE admins SET totp_last_step = ?2 WHERE id = ?1 AND totp_last_step < ?2", admin.id, step)).meta.changes > 0;
      } else if (code) {
        recovery = accepted = (await run(env, "UPDATE recovery_codes SET used_at = ?3 WHERE admin_id = ?1 AND code_hash = ?2 AND used_at IS NULL",
          admin.id, await keyedHash(env.SECRET, "recovery", code), now)).meta.changes > 0;
      }
    }
    if (!accepted) {
      if (usable) {
        const { failed_count } = await first(env, "UPDATE admins SET failed_count = failed_count + 1 WHERE id = ?1 RETURNING failed_count", admin.id);
        if (failed_count >= LOCK_AFTER) {
          await run(env, "UPDATE admins SET failed_count = 0, locked_until = ?2 WHERE id = ?1", admin.id, now + LOCK_SECONDS);
          await logSecurity(env, request, "lockout", admin.username);
        }
      }
      // Só o nome de uma conta que existe vai para o registro: o que for digitado errado pode ser uma senha.
      await logSecurity(env, request, "login_fail", admin ? admin.username : "usuário inexistente");
      throw new HttpError(401, BAD_LOGIN);
    }
    await run(env, "UPDATE admins SET failed_count = 0, locked_until = 0, last_login_at = ?2 WHERE id = ?1", admin.id, now);
    const session = await createSession(env, admin.id);
    await audit(env, admin, "entrada", recovery ? "com código de recuperação" : "");
    return json({ me: me(admin, session) }, 200, { "Set-Cookie": session.cookie });
  }
};

// Confirma de novo o segundo fator antes de uma ação delicada.
async function confirmCode(env, request, session, code) {
  const admin = await first(env, "SELECT * FROM admins WHERE id = ?1", session.id);
  const step = await checkTotp(await totpSecret(env, admin), String(code || ""), clock(env), admin.totp_last_step);
  if (!step) {
    await logSecurity(env, request, "confirm_fail", session.username);
    throw new HttpError(401, "Código do aplicativo incorreto (use um código novo).");
  }
  await run(env, "UPDATE admins SET totp_last_step = ?2 WHERE id = ?1", admin.id, step);
  return admin;
}

// ---------- painel ----------
async function dashboard(env, request, session) {
  const now = clock(env), today = localTime(env, now).day;
  const since = days => localTime(env, now - (days - 1) * 86400).day;
  const count = async (sql, ...args) => (await first(env, sql, ...args)).n || 0;
  const events = "SELECT COUNT(*) AS n FROM events WHERE type = ?1 AND day = ?2";
  const total = async (type, metric) =>
    await count("SELECT COUNT(*) AS n FROM events WHERE type = ?1", type) + await count("SELECT SUM(value) AS n FROM daily_stats WHERE metric = ?1", metric);
  const merged = (metric, column, where, days, extra = "") => list(env,
    "SELECT key, SUM(value) AS value FROM (" +
    "SELECT " + column + " AS key, COUNT(*) AS value FROM events WHERE " + where + " AND day >= ?1 GROUP BY " + column +
    " UNION ALL SELECT " + (metric === "views" && column === "day" ? "day" : "key") + " AS key, value FROM daily_stats WHERE metric = '" + metric + "' AND day >= ?1" +
    ") GROUP BY key " + extra, since(days));

  const data = {
    today: {
      views: await count(events, "view", today),
      visitors: await count("SELECT COUNT(DISTINCT visitor) AS n FROM events WHERE type = 'view' AND day = ?1", today),
      downloads: await count(events, "download", today),
      now: await count("SELECT COUNT(DISTINCT visitor) AS n FROM events WHERE at > ?1", now - 300)
    },
    totals: { views: await total("view", "views"), downloads: await total("download", "downloads") },
    byDay: await merged("views", "day", "type = 'view'", 30, "ORDER BY key"),
    byHour: await merged("hour", "CAST(hour AS TEXT)", "type = 'view'", 7, "ORDER BY CAST(key AS INTEGER)"),
    pages: await merged("views", "page", "type = 'view'", 30, "ORDER BY value DESC LIMIT 10"),
    referrers: await merged("referrer", "referrer", "type = 'view' AND referrer <> ''", 30, "ORDER BY value DESC LIMIT 8"),
    security: await list(env, "SELECT kind, COUNT(*) AS value FROM security_log WHERE at > ?1 GROUP BY kind ORDER BY value DESC", now - 86400),
    errors: await count("SELECT COUNT(*) AS n FROM errors WHERE at > ?1", now - 86400),
    sessions: await count("SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?1 AND last_seen_at > ?2", now, now - IDLE_SECONDS),
    jobs: await list(env, "SELECT name, last_run_at, ok, detail FROM jobs"),
    services: { database: true, backups: !!env.BACKUPS },
    now,
    day: today
  };
  if (session.role === "owner") {
    data.lastErrors = await list(env, "SELECT at, route, message FROM errors ORDER BY id DESC LIMIT 10");
    data.logins = await list(env, "SELECT at, username, detail FROM audit_log WHERE action = 'entrada' ORDER BY id DESC LIMIT 8");
  }
  return json(data);
}

// ---------- rotas com sessão: [método, caminho, papel mínimo, função] ----------
const routes = [
  ["GET", /^me$/, "viewer", async (env, request, session) => json({ me: me(session, session) })],
  ["POST", /^logout$/, "viewer", async (env, request, session) => {
    await run(env, "DELETE FROM sessions WHERE token_hash = ?1", session.token_hash);
    await audit(env, session, "saída");
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie });
  }],
  ["POST", /^password$/, "viewer", async (env, request, session) => {
    await throttle(env, request, "password", 5, 900);
    const data = await readJson(request, 4096);
    const admin = await confirmCode(env, request, session, data.code);
    if (!await verifyPassword(String(data.current || "").slice(0, 200), admin.password_hash, env.SECRET)) throw new HttpError(401, "A senha atual não confere.");
    checkPassword(data.password, admin.username);
    await run(env, "UPDATE admins SET password_hash = ?2 WHERE id = ?1", admin.id, await hashPassword(data.password, env.SECRET, iterations(env)));
    await run(env, "DELETE FROM sessions WHERE admin_id = ?1 AND token_hash <> ?2", admin.id, session.token_hash);
    await audit(env, session, "senha trocada");
    return json({ ok: true });
  }],
  ["GET", /^dashboard$/, "viewer", dashboard],
  ["GET", /^security$/, "owner", async env => json(await list(env, "SELECT at, kind, ip, detail FROM security_log ORDER BY id DESC LIMIT 200"))],
  ["GET", /^audit$/, "owner", async env => json(await list(env, "SELECT at, username, action, detail FROM audit_log ORDER BY id DESC LIMIT 200"))],

  ["GET", /^news$/, "editor", async env => json(await list(env, "SELECT id, title, body, published, published_at, updated_at FROM news ORDER BY id DESC LIMIT 100"))],
  ["POST", /^news$/, "editor", (env, request, session) => saveNews(env, request, session, 0)],
  ["PUT", /^news\/(\d+)$/, "editor", (env, request, session, id) => saveNews(env, request, session, integer(id, { min: 1 }))],
  ["DELETE", /^news\/(\d+)$/, "editor", async (env, request, session, id) => {
    const done = await run(env, "DELETE FROM news WHERE id = ?1", integer(id, { min: 1 }));
    if (!done.meta.changes) throw new HttpError(404, "Notícia não encontrada.");
    await audit(env, session, "notícia apagada", id);
    return json({ ok: true });
  }],

  ["GET", /^releases$/, "owner", async env => {
    const releases = await list(env, "SELECT version, released_on, title, notes, published FROM releases ORDER BY released_on DESC, version DESC");
    const files = await list(env, "SELECT version, name, bytes, sha256, url FROM release_files");
    return json(releases.map(r => ({ ...r, notes: JSON.parse(r.notes), files: files.filter(f => f.version === r.version) })));
  }],
  ["PUT", /^releases\/(\d{1,3}\.\d{1,3}\.\d{1,3})$/, "owner", async (env, request, session, version) => {
    const data = await readJson(request, 16384);
    const date = text(data, "date", { min: 10, max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ });
    const title = text(data, "title", { max: 120 });
    if (!Array.isArray(data.notes) || !data.notes.length || data.notes.length > 30 || data.notes.some(n => typeof n !== "string" || !n || n.length > 300))
      throw new HttpError(400, "Escreva de 1 a 30 notas, com até 300 caracteres cada.");
    await run(env, "INSERT INTO releases (version, released_on, title, notes, published, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) " +
      "ON CONFLICT (version) DO UPDATE SET released_on = excluded.released_on, title = excluded.title, notes = excluded.notes, published = excluded.published, updated_at = excluded.updated_at",
      version, date, title, JSON.stringify(data.notes), data.published ? 1 : 0, clock(env));
    await audit(env, session, "versão salva", version + (data.published ? " (publicada)" : ""));
    return json({ ok: true });
  }],
  // O arquivo só pode apontar para a Release oficial do próprio repositório.
  ["PUT", /^releases\/(\d{1,3}\.\d{1,3}\.\d{1,3})\/file$/, "owner", async (env, request, session, version) => {
    const data = await readJson(request, 4096);
    const name = text(data, "name", { max: 120, pattern: /^[\w.-]+\.(zip|exe)$/ });
    const sha256 = text(data, "sha256", { min: 64, max: 64, pattern: /^[0-9a-fA-F]{64}$/ }).toLowerCase();
    const bytes = integer(data.bytes, { min: 1, max: 4e9 });
    if (!/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPO || "")) throw new HttpError(400, "Defina a variável GITHUB_REPO antes de cadastrar arquivos.");
    const url = "https://github.com/" + env.GITHUB_REPO + "/releases/download/v" + version + "/" + name;
    if (data.url && data.url !== url) throw new HttpError(400, "O endereço precisa ser o da Release oficial: " + url);
    if (!await first(env, "SELECT version FROM releases WHERE version = ?1", version)) throw new HttpError(404, "Cadastre a versão primeiro.");
    await run(env, "INSERT INTO release_files (version, name, bytes, sha256, url) VALUES (?1, ?2, ?3, ?4, ?5) " +
      "ON CONFLICT (version, name) DO UPDATE SET bytes = excluded.bytes, sha256 = excluded.sha256, url = excluded.url", version, name, bytes, sha256, url);
    await audit(env, session, "arquivo de versão", version + " " + name + " " + sha256.slice(0, 16));
    return json({ ok: true, url });
  }],

  ["GET", /^media$/, "editor", async env => json(await list(env, "SELECT id, file, kind, caption, categories, hidden FROM media ORDER BY id"))],
  ["PATCH", /^media\/(\d+)$/, "editor", async (env, request, session, id) => {
    const data = await readJson(request, 4096);
    const item = await first(env, "SELECT * FROM media WHERE id = ?1", integer(id, { min: 1 }));
    if (!item) throw new HttpError(404, "Item não encontrado.");
    const caption = data.caption === undefined ? item.caption : text(data, "caption", { max: 200 });
    const hidden = data.hidden === undefined ? item.hidden : data.hidden ? 1 : 0;
    await run(env, "UPDATE media SET caption = ?2, hidden = ?3, updated_at = ?4 WHERE id = ?1", item.id, caption, hidden, clock(env));
    await audit(env, session, "mídia", item.file + (hidden ? " (oculta)" : ""));
    return json({ ok: true });
  }],
  ["GET", /^catalog$/, "viewer", async env => json(await list(env, "SELECT kind, key, name, game_version FROM catalog ORDER BY kind, key"))],

  ["GET", /^admins$/, "owner", async env => json(await list(env, "SELECT id, username, role, disabled, totp_enabled, last_login_at, locked_until FROM admins ORDER BY id"))],
  ["POST", /^invites$/, "owner", async (env, request, session) => {
    const data = await readJson(request, 4096);
    const username = text(data, "username", { min: 3, max: 32, pattern: USERNAME });
    if (!RANK[data.role]) throw new HttpError(400, "Papel inválido.");
    if (await first(env, "SELECT id FROM admins WHERE username = ?1 AND totp_enabled = 1", username)) throw new HttpError(409, "Esse usuário já existe.");
    const token = randomToken(24), expiresAt = clock(env) + 86400;
    await run(env, "DELETE FROM invites WHERE username = ?1", username);
    await run(env, "INSERT INTO invites (token_hash, username, role, created_by, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)", await sha256Hex(token), username, data.role, session.id, expiresAt);
    await audit(env, session, "convite", username + " (" + data.role + ")");
    return json({ invite: token, expiresAt }, 201);
  }],
  ["PATCH", /^admins\/(\d+)$/, "owner", async (env, request, session, id) => {
    const data = await readJson(request, 4096);
    const target = await first(env, "SELECT * FROM admins WHERE id = ?1", integer(id, { min: 1 }));
    if (!target) throw new HttpError(404, "Conta não encontrada.");
    if (target.id === session.id) throw new HttpError(400, "Você não pode mudar a própria conta aqui.");
    const role = data.role === undefined ? target.role : data.role;
    if (!RANK[role]) throw new HttpError(400, "Papel inválido.");
    const disabled = data.disabled === undefined ? target.disabled : data.disabled ? 1 : 0;
    await run(env, "UPDATE admins SET role = ?2, disabled = ?3, failed_count = 0, locked_until = ?4 WHERE id = ?1",
      target.id, role, disabled, data.unlock ? 0 : target.locked_until);
    if (disabled) await run(env, "DELETE FROM sessions WHERE admin_id = ?1", target.id);
    await audit(env, session, "conta alterada", target.username + " " + role + (disabled ? " desativada" : ""));
    return json({ ok: true });
  }],

  ["GET", /^backups$/, "owner", async env => json({ enabled: !!env.BACKUPS, list: await listBackups(env) })],
  ["POST", /^backups$/, "owner", async (env, request, session) => {
    const made = await backupNow(env);
    await audit(env, session, "backup", made.name);
    return json(made, 201);
  }],
  ["POST", /^backups\/restore$/, "owner", async (env, request, session) => {
    await throttle(env, request, "restore", 3, 900);
    const data = await readJson(request, 4096);
    const name = text(data, "name", { max: 60, pattern: /^backup-[0-9T-]+\.bf$/ });
    await confirmCode(env, request, session, data.code);
    await restoreBackup(env, name);
    await logSecurity(env, request, "restore", name);
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie });
  }]
];

async function saveNews(env, request, session, id) {
  const data = await readJson(request, 16384);
  const title = text(data, "title", { max: 120 }), body = text(data, "body", { max: 5000 });
  const published = data.published ? 1 : 0, now = clock(env);
  if (id) {
    const done = await run(env, "UPDATE news SET title = ?2, body = ?3, published = ?4, updated_at = ?5, " +
      "published_at = CASE WHEN ?4 = 1 THEN COALESCE(published_at, ?5) ELSE published_at END WHERE id = ?1", id, title, body, published, now);
    if (!done.meta.changes) throw new HttpError(404, "Notícia não encontrada.");
  } else {
    id = (await first(env, "INSERT INTO news (title, body, published, published_at, created_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id",
      title, body, published, published ? now : null, session.id, now)).id;
  }
  await audit(env, session, "notícia salva", id + (published ? " (publicada)" : " (rascunho)"));
  return json({ id }, 200);
}

export async function adminApi(request, env, url) {
  if (!configured(env)) throw new HttpError(503, "Servidor sem configuração: defina o segredo SECRET com 32 caracteres ou mais.");
  const name = url.pathname.slice("/admin/api/".length);
  const method = request.method;

  if (name === "status" && method === "GET") return open.status(env);
  if (method === "POST" && ["setup", "accept", "enroll", "login"].includes(name)) {
    requireSameOrigin(request);
    return open[name](env, request);
  }

  const session = await readSession(env, request);
  if (!session) throw new HttpError(401, "Entre para continuar.");
  if (method !== "GET") {
    requireSameOrigin(request);
    requireCsrf(request, session);
  }
  if (await overLimit(env, "admin", session.token_hash.slice(0, 32), 300, 60)) throw new HttpError(429, "Muitos pedidos.");

  for (const [verb, pattern, role, handler] of routes) {
    const found = verb === method && name.match(pattern);
    if (!found) continue;
    if (RANK[session.role] < RANK[role]) {
      await logSecurity(env, request, "forbidden", session.username + " " + name);
      throw new HttpError(403, "Sua conta não tem essa permissão.");
    }
    return handler(env, request, session, found[1]);
  }
  throw new HttpError(404, "Não encontrado.");
}
