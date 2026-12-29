// Peças de teste: pedidos com qualquer cabeçalho (o navegador bloquearia Origin e Cookie),
// respostas que mostram Set-Cookie, um armazenamento R2 de mentira e um cliente com cookie.
export class FakeResponse {
  constructor(body = null, init = {}) {
    this.body = body;
    this.status = init.status || 200;
    this.headers = new Headers();
    for (const [name, value] of Object.entries(init.headers || {})) this.headers.set(name, value);
  }
  get ok() { return this.status >= 200 && this.status < 300; }
  async text() {
    if (this.body === null || this.body === undefined) return "";
    return typeof this.body === "string" ? this.body : new TextDecoder().decode(this.body);
  }
  async json() { return JSON.parse(await this.text()); }
}

export function installFakeResponse() { globalThis.Response = FakeResponse; }

export function fakeRequest(url, { method = "GET", headers = {}, body } = {}) {
  const map = new Headers();
  for (const [name, value] of Object.entries(headers)) if (value !== undefined) map.set(name, value);
  const bytes = new TextEncoder().encode(body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body));
  return { url, method, headers: map, arrayBuffer: async () => bytes.slice().buffer };
}

export class FakeR2 {
  objects = new Map();
  async put(key, value) { this.objects.set(key, new Uint8Array(value).slice()); }
  async get(key) {
    const value = this.objects.get(key);
    return value ? { arrayBuffer: async () => value.slice().buffer } : null;
  }
  async list({ prefix }) {
    return { objects: [...this.objects].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, size: value.length })) };
  }
  async delete(key) { this.objects.delete(key); }
}

export const fakeAssets = {
  async fetch(target) {
    const { pathname } = new URL(target.url || target);
    if (pathname === "/" || pathname === "/index.html") return new Response("<h1>inicio</h1>", { status: 200 });
    if (pathname === "/404") return new Response("<h1>pagina nao encontrada</h1>", { status: 200 });
    return new Response(null, { status: 404 });
  }
};

export const BASE = "https://brasaferro.exemplo.workers.dev";
export const SITE = "https://exemplo.github.io";

export function makeEnv(db, extra = {}) {
  const clock = { now: Date.parse("2026-12-29T15:00:00Z") / 1000 };
  return {
    DB: db, clock,
    NOW: () => clock.now,
    SECRET: "segredo-somente-para-testes-0123456789abcdef",
    SETUP_TOKEN: "instalacao-de-teste-2026-brasaferro",
    GITHUB_REPO: "exemplo/brasaferro",
    SITE_ORIGIN: SITE,
    PBKDF2_ITERATIONS: "10000",
    ASSETS: fakeAssets,
    BACKUPS: new FakeR2(),
    ...extra
  };
}

export class Client {
  constructor(env, worker, ip = "203.0.113.7") {
    this.env = env;
    this.worker = worker;
    this.ip = ip;
    this.cookie = "";
    this.csrf = "";
    this.setCookie = "";
  }
  async call(method, path, { body, headers = {} } = {}) {
    const all = { "CF-Connecting-IP": this.ip, "User-Agent": "Mozilla/5.0 (teste)" };
    if (method !== "GET") all.Origin = BASE;
    if (body !== undefined) all["Content-Type"] = "application/json";
    if (this.cookie) all.Cookie = this.cookie;
    if (this.csrf && method !== "GET") all["X-CSRF-Token"] = this.csrf;
    Object.assign(all, headers);
    const res = await this.worker.fetch(fakeRequest(BASE + path, { method, headers: all, body }), this.env);
    const set = res.headers.get("Set-Cookie");
    if (set) {
      this.setCookie = set;
      const pair = set.split(";")[0];
      this.cookie = pair.endsWith("=") ? "" : pair;
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    if (data && data.me) this.csrf = data.me.csrf;
    return { status: res.status, data, text, headers: res.headers };
  }
}
