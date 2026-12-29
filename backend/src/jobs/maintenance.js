// Rotina diária: totais, apagamento no prazo e backup cifrado; e a restauração.
import { decrypt, encrypt, fromUtf8, utf8 } from "../lib/crypto.js";
import { HttpError } from "../lib/http.js";
import { clock, configured, localTime } from "../lib/security.js";
import { IDLE_SECONDS } from "../lib/session.js";

export const RETENTION = { events: 30, security: 90, audit: 365, errors: 30 };   // dias; a mesma da política de privacidade
const DAY = 86400;
const KEEP_BACKUPS = 30;

// Tabelas do backup, na ordem em que podem ser gravadas de volta (quem é referenciado vem antes).
const TABLES = [
  ["admins", ["id", "username", "password_hash", "totp_secret", "totp_enabled", "totp_last_step", "role", "failed_count", "locked_until", "disabled", "created_at", "last_login_at"]],
  ["recovery_codes", ["id", "admin_id", "code_hash", "used_at"]],
  ["releases", ["version", "released_on", "title", "notes", "published", "updated_at"]],
  ["release_files", ["id", "version", "name", "bytes", "sha256", "url"]],
  ["news", ["id", "title", "body", "published", "published_at", "created_by", "updated_at"]],
  ["catalog", ["kind", "key", "name", "data", "game_version"]],
  ["media", ["id", "file", "kind", "caption", "categories", "hidden", "updated_at"]],
  ["daily_stats", ["day", "metric", "key", "value"]],
  ["audit_log", ["id", "at", "admin_id", "username", "action", "detail"]]
];

async function record(env, name, ok, detail) {
  await env.DB.prepare("INSERT INTO jobs (name, last_run_at, ok, detail) VALUES (?1, ?2, ?3, ?4) " +
    "ON CONFLICT (name) DO UPDATE SET last_run_at = excluded.last_run_at, ok = excluded.ok, detail = excluded.detail")
    .bind(name, clock(env), ok ? 1 : 0, String(detail).slice(0, 200)).run();
}

export async function exportData(env) {
  const tables = {};
  for (const [table, columns] of TABLES)
    tables[table] = (await env.DB.prepare("SELECT " + columns.join(", ") + " FROM " + table).all()).results;
  return { schema: 1, createdAt: clock(env), tables };
}

export async function listBackups(env) {
  if (!env.BACKUPS) return [];
  const list = await env.BACKUPS.list({ prefix: "backup-" });
  return list.objects.map(o => ({ name: o.key, bytes: o.size })).sort((a, b) => (a.name < b.name ? 1 : -1));
}

export async function backupNow(env) {
  if (!env.BACKUPS) throw new HttpError(400, "Backups desligados: crie o bucket R2 e ligue BACKUPS no wrangler.toml.");
  const data = await exportData(env);
  const sealed = await encrypt(env.SECRET, "backup", utf8(JSON.stringify(data)));
  const name = "backup-" + new Date(clock(env) * 1000).toISOString().slice(0, 19).replace(/:/g, "-") + ".bf";
  await env.BACKUPS.put(name, sealed);
  // Teste de recuperação a cada vez: reabre o que acabou de gravar e conta as linhas.
  const saved = await readBackup(env, name);
  const rows = Object.values(saved.tables).reduce((total, table) => total + table.length, 0);
  const all = await listBackups(env);
  for (const old of all.slice(KEEP_BACKUPS)) await env.BACKUPS.delete(old.name);
  return { name, bytes: sealed.length, rows };
}

export async function readBackup(env, name) {
  if (!env.BACKUPS) throw new HttpError(400, "Backups desligados.");
  const object = await env.BACKUPS.get(name);
  if (!object) throw new HttpError(404, "Backup não encontrado.");
  try { return JSON.parse(fromUtf8(await decrypt(env.SECRET, "backup", await object.arrayBuffer()))); }
  catch { throw new HttpError(400, "Não foi possível abrir o backup: arquivo alterado ou feito com outro segredo."); }
}

function chunks(rows, limit) {
  const out = [];
  let part = [], size = 2;
  for (const row of rows) {
    const length = JSON.stringify(row).length * 3 + 1;           // folga para acentos
    if (part.length && size + length > limit) { out.push(part); part = []; size = 2; }
    part.push(row);
    size += length;
  }
  if (part.length) out.push(part);
  return out;
}

// Tudo ou nada: apaga e grava de volta em uma única transação.
export async function restoreData(env, data) {
  if (!data || data.schema !== 1 || !data.tables) throw new HttpError(400, "Backup em formato desconhecido.");
  const statements = ["sessions", "enrollments", "invites", ...TABLES.map(t => t[0]).reverse()]
    .map(table => env.DB.prepare("DELETE FROM " + table));
  for (const [table, columns] of TABLES)
    for (const part of chunks(data.tables[table] || [], 1500000))
      statements.push(env.DB.prepare("INSERT INTO " + table + " (" + columns.join(", ") + ") SELECT " +
        columns.map(c => "json_extract(value, '$." + c + "')").join(", ") + " FROM json_each(?1)").bind(JSON.stringify(part)));
  await env.DB.batch(statements);
}

export async function restoreBackup(env, name) {
  await restoreData(env, await readBackup(env, name));
}

export async function runMaintenance(env) {
  const now = clock(env);
  const limit = localTime(env, now - RETENTION.events * DAY).day;
  const total = (metric, key, value, where, group) => env.DB.prepare(
    "INSERT INTO daily_stats (day, metric, key, value) SELECT day, '" + metric + "', " + key + ", " + value +
    " FROM events WHERE day < ?1 AND " + where + " GROUP BY " + group +
    " ON CONFLICT (day, metric, key) DO UPDATE SET value = value + excluded.value").bind(limit);
  const purge = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  await env.DB.batch([
    total("views", "page", "COUNT(*)", "type = 'view'", "day, page"),
    total("visitors", "''", "COUNT(DISTINCT visitor)", "type = 'view'", "day"),
    total("downloads", "''", "COUNT(*)", "type = 'download'", "day"),
    total("hour", "CAST(hour AS TEXT)", "COUNT(*)", "type = 'view'", "day, hour"),
    total("referrer", "referrer", "COUNT(*)", "type = 'view' AND referrer <> ''", "day, referrer"),
    purge("DELETE FROM events WHERE day < ?1", limit),
    purge("DELETE FROM security_log WHERE at < ?1", now - RETENTION.security * DAY),
    purge("DELETE FROM audit_log WHERE at < ?1", now - RETENTION.audit * DAY),
    purge("DELETE FROM errors WHERE at < ?1", now - RETENTION.errors * DAY),
    purge("DELETE FROM sessions WHERE expires_at <= ?1 OR last_seen_at < ?2", now, now - IDLE_SECONDS),
    purge("DELETE FROM enrollments WHERE expires_at <= ?1", now),
    purge("DELETE FROM invites WHERE expires_at <= ?1", now),
    purge("DELETE FROM rate_limits WHERE window_start < ?1", now - DAY)
  ]);
  await record(env, "maintenance", true, "eventos anteriores a " + limit + " viraram totais");
  if (env.BACKUPS && configured(env)) {
    try {
      const made = await backupNow(env);
      await record(env, "backup", true, made.name + " (" + made.bytes + " bytes; reaberto e conferido: " + made.rows + " linhas)");
    } catch (error) {
      await record(env, "backup", false, error.message);
    }
  }
}
