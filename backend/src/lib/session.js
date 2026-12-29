// Sessões do administrador: cookie só de HTTPS, ilegível por script, que vence parado ou com o tempo.
import { randomToken, sha256Hex, sameText } from "./crypto.js";
import { HttpError, cookies } from "./http.js";
import { clock } from "./security.js";

export const COOKIE = "__Host-bf_admin";
export const IDLE_SECONDS = 30 * 60;
export const MAX_SECONDS = 8 * 60 * 60;

const attributes = "Path=/; Secure; HttpOnly; SameSite=Strict";
export const clearCookie = COOKIE + "=; " + attributes + "; Max-Age=0";

export async function createSession(env, adminId) {
  const token = randomToken(32), csrf = randomToken(24), now = clock(env);
  await env.DB.prepare("INSERT INTO sessions (token_hash, admin_id, csrf, created_at, last_seen_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?4, ?5)")
    .bind(await sha256Hex(token), adminId, csrf, now, now + MAX_SECONDS).run();
  return { cookie: COOKIE + "=" + token + "; " + attributes + "; Max-Age=" + MAX_SECONDS, csrf, expiresAt: now + MAX_SECONDS };
}

export async function readSession(env, request) {
  const token = cookies(request)[COOKIE];
  if (!token) return null;
  const hash = await sha256Hex(token), now = clock(env);
  const row = await env.DB.prepare(
    "SELECT s.token_hash, s.csrf, s.last_seen_at, s.expires_at, a.id, a.username, a.role, a.disabled " +
    "FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ?1").bind(hash).first();
  if (!row) return null;
  if (row.disabled || row.expires_at <= now || now - row.last_seen_at > IDLE_SECONDS) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(hash).run();
    return null;
  }
  await env.DB.prepare("UPDATE sessions SET last_seen_at = ?2 WHERE token_hash = ?1").bind(hash, now).run();
  return row;
}

// Contra pedidos forjados por outro site: a origem tem de ser a nossa...
export function requireSameOrigin(request) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) throw new HttpError(403, "Origem não permitida.");
}

// ...e, com sessão aberta, o pedido leva um código que só a nossa página conhece.
export function requireCsrf(request, session) {
  if (!sameText(request.headers.get("X-CSRF-Token") || "", session.csrf)) throw new HttpError(403, "Código de segurança inválido.");
}
