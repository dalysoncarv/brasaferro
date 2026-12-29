// API pública: contagem anônima e conteúdo publicado. Só leitura, fora a contagem.
import { keyedHash } from "../lib/crypto.js";
import { HttpError, json, empty, readJson } from "../lib/http.js";
import { clock, clientIp, configured, ipHash, localTime, logSecurity, overLimit } from "../lib/security.js";

const PAGES = new Set(["home", "download", "classes", "mundo", "talentos", "segredos", "galeria", "privacidade", "creditos", "404"]);
const ROBOTS = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|scan/i;

function allowedOrigin(env, request) {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const site = String(env.SITE_ORIGIN || "").replace(/\/+$/, "");
  return origin === new URL(request.url).origin || origin === site ? origin : null;
}

const cors = origin => (origin ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : { "Vary": "Origin" });

async function recordEvent(env, request, origin) {
  if (!configured(env)) return empty(204, cors(origin));
  if (!origin) {
    await logSecurity(env, request, "origin", "contagem vinda de outro site");
    throw new HttpError(403, "Origem não permitida.");
  }
  const headers = request.headers;
  if (headers.get("Sec-GPC") === "1" || headers.get("DNT") === "1") return empty(204, cors(origin));
  const ip = clientIp(request);
  if (await overLimit(env, "event", await ipHash(env, ip), 60, 60)) {
    await logSecurity(env, request, "rate", "contagem");
    throw new HttpError(429, "Muitos pedidos.");
  }
  const data = await readJson(request, 1024, ["text/plain", "application/json"]);
  if (data.type !== "view" && data.type !== "download") throw new HttpError(400, "Tipo inválido.");
  if (!PAGES.has(data.page)) throw new HttpError(400, "Página inválida.");
  const agent = headers.get("User-Agent") || "";
  if (!agent || ROBOTS.test(agent)) return empty(204, cors(origin));
  const from = typeof data.from === "string" && /^[a-z0-9.-]{1,80}$/i.test(data.from) && data.from !== new URL(origin).hostname
    ? data.from.toLowerCase() : "";
  const now = clock(env), { day, hour } = localTime(env, now);
  const visitor = (await keyedHash(env.SECRET, "visitor", day + "|" + ip + "|" + agent)).slice(0, 32);
  await env.DB.prepare("INSERT INTO events (at, day, hour, type, page, referrer, visitor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(now, day, hour, data.type, data.page, from, visitor).run();
  return empty(204, cors(origin));
}

const rows = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;

const readers = {
  async releases(env) {
    const releases = await rows(env, "SELECT version, released_on AS date, title, notes FROM releases WHERE published = 1 ORDER BY released_on DESC, version DESC");
    const files = await rows(env, "SELECT f.version, f.name, f.bytes, f.sha256, f.url FROM release_files f JOIN releases r ON r.version = f.version WHERE r.published = 1");
    return releases.map(r => ({ ...r, notes: JSON.parse(r.notes), files: files.filter(f => f.version === r.version) }));
  },
  news: env => rows(env, "SELECT id, title, body, published_at FROM news WHERE published = 1 ORDER BY published_at DESC LIMIT 20"),
  media: env => rows(env, "SELECT file, kind, caption, categories FROM media WHERE hidden = 0 ORDER BY id"),
  async catalog(env, url) {
    const kind = url.searchParams.get("kind") || "";
    if (!["character", "equipment", "map", "boss"].includes(kind)) throw new HttpError(400, "Informe kind=character, equipment, map ou boss.");
    const list = await rows(env, "SELECT key, name, data, game_version FROM catalog WHERE kind = ?1 ORDER BY key", kind);
    return list.map(c => ({ ...c, data: JSON.parse(c.data) }));
  }
};

export async function publicApi(request, env, url) {
  const origin = allowedOrigin(env, request);
  const name = url.pathname.slice("/api/".length);

  if (request.method === "OPTIONS")
    return empty(204, { ...cors(origin), "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });

  if (name === "event") {
    if (request.method !== "POST") throw new HttpError(405, "Use POST.");
    return recordEvent(env, request, origin);
  }
  if (request.method !== "GET") throw new HttpError(405, "Use GET.");

  if (name === "health") {
    let database = false;
    try { database = !!(await env.DB.prepare("SELECT 1 AS ok").first()); } catch { database = false; }
    return json({ ok: database, database }, database ? 200 : 503, cors(origin));
  }
  if (!Object.prototype.hasOwnProperty.call(readers, name)) throw new HttpError(404, "Não encontrado.");
  if (configured(env) && await overLimit(env, "api", await ipHash(env, clientIp(request)), 120, 60)) {
    await logSecurity(env, request, "rate", "api " + name);
    throw new HttpError(429, "Muitos pedidos.");
  }
  return json(await readers[name](env, url), 200, { ...cors(origin), "Cache-Control": "public, max-age=300" });
}
