// Brasaferro — servidor opcional do site (Cloudflare Workers + D1).
import { adminApi } from "./api/admin.js";
import { publicApi } from "./api/public.js";
import { adminAsset } from "./admin-ui.js";
import { runMaintenance } from "./jobs/maintenance.js";
import { HttpError, json, respond } from "./lib/http.js";
import { clock, configured, logSecurity } from "./lib/security.js";

// Caminhos que só robôs de ataque procuram.
const SCANS = /\.(env|git|php|asp|aspx|cgi)(\/|$)|wp-(login|admin|content)|phpmyadmin|\/\.ht/i;

async function route(request, env, url) {
  const path = url.pathname;
  if (SCANS.test(path)) {
    if (configured(env)) await logSecurity(env, request, "scan", path.slice(0, 80));
    throw new HttpError(404, "Não encontrado.");
  }
  if (path.startsWith("/api/")) return publicApi(request, env, url);
  if (path === "/admin") return respond(null, 301, { Location: "/admin/" });
  if (path.startsWith("/admin/api/")) return adminApi(request, env, url);
  if (path.startsWith("/admin/")) {
    const asset = adminAsset(path);
    if (asset) return asset;
    throw new HttpError(404, "Não encontrado.");
  }
  return staticFile(request, env, url);
}

// Arquivos do site. O que não existe recebe a página 404 do próprio site.
async function staticFile(request, env, url) {
  if (!env.ASSETS) throw new HttpError(404, "Não encontrado.");
  const file = await env.ASSETS.fetch(request);
  if (file.status !== 404) return file;
  let page = await env.ASSETS.fetch(new URL("/404", url));                          // a Cloudflare serve 404.html em /404
  if (page.status >= 300) page = await env.ASSETS.fetch(new URL("/404.html", url));
  return respond(page.body, 404, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      return await route(request, env, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("erro em " + url.pathname + ": " + (error && error.message));
      try {
        await env.DB.prepare("INSERT INTO errors (at, route, message) VALUES (?1, ?2, ?3)")
          .bind(clock(env), (request.method + " " + url.pathname).slice(0, 100), String((error && error.message) || error).slice(0, 300)).run();
      } catch { /* sem banco: fica só o registro do console */ }
      return json({ error: "Erro interno." }, 500);       // nada de detalhes para quem pediu
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runMaintenance(env));
  }
};
