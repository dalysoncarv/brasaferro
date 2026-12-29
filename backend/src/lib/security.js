// Endereços reduzidos, limite de pedidos e registro de segurança.
import { keyedHash } from "./crypto.js";

export const clock = env => (env.NOW ? env.NOW() : Math.floor(Date.now() / 1000));   // NOW só existe nos testes

export const clientIp = request => request.headers.get("CF-Connecting-IP") || "0.0.0.0";

// IPv4 perde o último número; IPv6 fica só com os três primeiros blocos.
export function reduceIp(ip) {
  if (ip.includes(":")) return ip.split(":").slice(0, 3).join(":") + "::";
  const parts = ip.split(".");
  return parts.length === 4 ? parts.slice(0, 3).join(".") + ".0" : "?";
}

export const ipHash = async (env, ip) => (await keyedHash(env.SECRET, "ip", ip)).slice(0, 32);

export const configured = env => typeof env.SECRET === "string" && env.SECRET.length >= 32;

// Janela fixa no banco. Devolve true quando passou do limite.
export async function overLimit(env, name, key, limit, windowSeconds) {
  const start = Math.floor(clock(env) / windowSeconds) * windowSeconds;
  const row = await env.DB.prepare(
    "INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1) " +
    "ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count"
  ).bind(name + ":" + key, start).first();
  return row.count > limit;
}

export async function logSecurity(env, request, kind, detail = "") {
  const ip = clientIp(request);
  const hash = await ipHash(env, ip);
  // Um ataque não pode encher o banco: no máximo 30 linhas por endereço por hora.
  if (await overLimit(env, "log", hash, 30, 3600)) return;
  await env.DB.prepare("INSERT INTO security_log (at, kind, ip, ip_hash, detail) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(clock(env), kind, reduceIp(ip), hash, String(detail).slice(0, 160)).run();
}

// Data e hora no fuso do projeto (padrão: Brasília).
export function localTime(env, now) {
  const shifted = new Date((now + Number(env.TZ_OFFSET_MINUTES || -180) * 60) * 1000);
  return { day: shifted.toISOString().slice(0, 10), hour: shifted.getUTCHours() };
}
