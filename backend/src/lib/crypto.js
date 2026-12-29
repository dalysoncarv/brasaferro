// Criptografia só com a Web Crypto do próprio ambiente (sem bibliotecas).
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const utf8 = text => encoder.encode(text);
export const fromUtf8 = bytes => decoder.decode(bytes);

export function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export function toBase64(bytes) {
  const view = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode.apply(null, view.subarray(i, i + 0x8000));
  return btoa(text);
}

export const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export const randomToken = (length = 32) => toBase64(randomBytes(length)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest("SHA-256", utf8(text)));
}

// Compara sem vazar pelo tempo em que posição as duas diferem.
export function sameText(a, b) {
  const x = utf8(String(a)), y = utf8(String(b));
  let difference = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ (y[i % (y.length || 1)] || 0);
  return difference === 0;
}

// Uma chave diferente para cada uso, todas derivadas do segredo do servidor.
async function derive(secret, label) {
  const base = await crypto.subtle.importKey("raw", utf8(secret), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: utf8("brasaferro"), info: utf8(label) }, base, 256);
  return new Uint8Array(bits);
}

async function hmacRaw(keyBytes, data, hash = "SHA-256") {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}

export async function keyedHash(secret, label, message) {
  return toHex(await hmacRaw(await derive(secret, label), utf8(message)));
}

// ---------- senhas ----------
// PBKDF2-SHA256 com sal por usuário e "pimenta" do servidor: o banco sozinho não basta para testar senhas.
export const MAX_ITERATIONS = 100000;     // limite do ambiente Workers

async function stretch(password, secret, salt, iterations) {
  const peppered = await hmacRaw(await derive(secret, "pepper"), utf8(password));
  const key = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

export async function hashPassword(password, secret, iterations = MAX_ITERATIONS) {
  const salt = randomBytes(16);
  const hash = await stretch(password, secret, salt, iterations);
  return ["pbkdf2", iterations, toBase64(salt), toBase64(hash)].join("$");
}

export async function verifyPassword(password, stored, secret) {
  const [scheme, iterations, salt, hash] = String(stored).split("$");
  if (scheme !== "pbkdf2") return false;
  const actual = await stretch(password, secret, fromBase64(salt), Number(iterations));
  return sameText(toBase64(actual), hash);
}

// ---------- cifra ----------
export async function encrypt(secret, label, bytes) {
  const key = await crypto.subtle.importKey("raw", await derive(secret, label), "AES-GCM", false, ["encrypt"]);
  const iv = randomBytes(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return out;
}

export async function decrypt(secret, label, data) {
  const bytes = new Uint8Array(data);
  const key = await crypto.subtle.importKey("raw", await derive(secret, label), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)));
}

// ---------- segundo fator (TOTP, RFC 6238) ----------
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(bytes) {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffffff;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(text) {
  let bits = 0, value = 0;
  const out = [];
  for (const c of text.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = ((value << 5) | ALPHABET.indexOf(c)) & 0xffffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export async function totpCode(secretBytes, step, digits = 6) {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setUint32(4, step >>> 0);
  new DataView(counter.buffer).setUint32(0, Math.floor(step / 0x100000000));
  const mac = await hmacRaw(secretBytes, counter, "SHA-1");
  const at = mac[19] & 15;
  const number = ((mac[at] & 127) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(number % 10 ** digits).padStart(digits, "0");
}

// Aceita o código do intervalo atual e dos vizinhos, mas nunca um já usado. Devolve o intervalo ou 0.
export async function checkTotp(secretBytes, code, now, lastStep = 0) {
  if (!/^\d{6}$/.test(String(code))) return 0;
  const current = Math.floor(now / 30);
  let found = 0;
  for (const step of [current - 1, current, current + 1])
    if (sameText(await totpCode(secretBytes, step), code) && step > lastStep) found = step;
  return found;
}
