// O painel do administrador rodando neste computador: as mesmas páginas e o mesmo código do servidor,
// com o banco no SQLite do Windows. Nada daqui vai para a internet e o banco é apagado a cada recarga.
// Código de instalação deste ambiente: instalacao-de-teste-2026-brasaferro
import worker from "../src/index.js";
import { fromBase32, totpCode } from "../src/lib/crypto.js";
import { createBridgeD1 } from "./d1-bridge.js";
import { BASE, fakeRequest, installFakeResponse, makeEnv } from "./helpers.js";

installFakeResponse();
const env = makeEnv(await createBridgeD1("painel", { seed: true }), { NOW: null });
const native = window.fetch.bind(window);
let cookie = "";

async function call(path, options = {}) {
  const headers = { "CF-Connecting-IP": "127.0.0.1", "User-Agent": navigator.userAgent, ...(options.headers || {}) };
  if (options.method && options.method !== "GET") headers.Origin = BASE;
  if (cookie) headers.Cookie = cookie;
  const response = await worker.fetch(fakeRequest(BASE + path, { method: options.method, headers, body: options.body }), env);
  const set = response.headers.get("Set-Cookie");
  if (set) cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
  return response;
}

// Algumas visitas de exemplo, para o painel ter o que desenhar.
async function sample() {
  const pages = ["home", "download", "classes", "mundo", "talentos", "segredos", "galeria"];
  for (let i = 0; i < 60; i++) {
    const at = Math.floor(Date.now() / 1000) - (i % 20) * 86400 - (i % 11) * 3600;
    const local = new Date((at - 10800) * 1000);
    await env.DB.prepare("INSERT INTO events (at, day, hour, type, page, referrer, visitor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(at, local.toISOString().slice(0, 10), local.getUTCHours(), i % 6 === 0 ? "download" : "view", pages[(i * i) % pages.length],
        i % 4 === 0 ? "github.com" : "", "exemplo" + (i % 23)).run();
  }
}

window.fetch = (url, options) => (String(url).startsWith("/admin/api/") ? call(String(url), options) : native(url, options));
window.devTotp = secret => totpCode(fromBase32(secret.replace(/\s/g, "")), Math.floor(Date.now() / 30000));
window.devEnv = env;

await sample();
const page = new DOMParser().parseFromString(await (await call("/admin/")).text(), "text/html");
page.querySelectorAll("script").forEach(script => script.remove());
const style = document.createElement("style");
style.textContent = await (await call("/admin/style.css")).text();
document.head.append(style);
document.body.replaceChildren(...page.body.childNodes);
new Function(await (await call("/admin/app.js")).text())();
