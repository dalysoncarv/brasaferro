// Respostas com cabeçalhos de segurança e leitura de pedidos com limites.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
};

export function respond(body, status, headers) {
  return new Response(body, { status, headers: { ...SECURITY_HEADERS, "Cache-Control": "no-store", ...headers } });
}

export function json(data, status = 200, headers = {}) {
  return respond(JSON.stringify(data), status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    ...headers
  });
}

export const empty = (status = 204, headers = {}) => respond(null, status, headers);

export async function readBody(request, maxBytes) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) throw new HttpError(413, "Pedido grande demais.");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > maxBytes) throw new HttpError(413, "Pedido grande demais.");
  return new TextDecoder().decode(bytes);
}

export async function readJson(request, maxBytes, types = ["application/json"]) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (!types.includes(type)) throw new HttpError(415, "Tipo de conteúdo não aceito.");
  const text = await readBody(request, maxBytes);
  let data;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, "JSON inválido."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "JSON inválido.");
  return data;
}

// Campos conferidos no servidor: tipo, tamanho e formato.
export function text(data, field, { min = 1, max = 200, pattern = null, optional = false } = {}) {
  const value = data[field];
  if (value === undefined || value === null || value === "") {
    if (optional) return "";
    throw new HttpError(400, "Falta o campo " + field + ".");
  }
  if (typeof value !== "string" || value.length < min || value.length > max || (pattern && !pattern.test(value)))
    throw new HttpError(400, "Campo inválido: " + field + ".");
  return value;
}

export function integer(value, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new HttpError(400, "Número inválido.");
  return number;
}

export function cookies(request) {
  const out = {};
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}
