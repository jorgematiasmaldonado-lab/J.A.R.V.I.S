// =====================================================================
// J.A.R.V.I.S. · Cifrado de datos de terceros (nombres del personal)
// Autor: Maldonado Jorge Matias
//
// - AES-256-GCM (WebCrypto). Cada valor lleva su propio IV aleatorio.
//   Formato guardado: "v1.<iv>.<texto cifrado>" (base64url).
// - Huella: HMAC-SHA256 del nombre normalizado (sin acentos ni
//   mayúsculas). Sirve para no repetir nombres sin poder leerlos.
// - La clave maestra vive en Supabase Vault (función clave_datos(), solo
//   para el servidor). De ella salen dos claves con HKDF: una para cifrar
//   y otra para la huella. Nunca sale del servidor.
// =====================================================================

const enc = new TextEncoder(), dec = new TextDecoder();

export class ErrorCifrado extends Error {}

function b64url(b: Uint8Array): string {
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function desdeB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
function desdeB64(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export interface Claves { cifrar: CryptoKey; huella: CryptoKey }

/** Deriva las dos claves a partir de la clave maestra (32 bytes en base64). */
export async function derivarClaves(maestraB64: string): Promise<Claves> {
  const maestra = desdeB64(maestraB64.trim());
  if (maestra.length < 32) throw new ErrorCifrado("la clave de cifrado es demasiado corta");
  const base = await crypto.subtle.importKey("raw", maestra, "HKDF", false, ["deriveKey"]);
  const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("jarvis-datos-v1"), info: enc.encode(info) });
  return {
    cifrar: await crypto.subtle.deriveKey(hkdf("cifrar"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    huella: await crypto.subtle.deriveKey(hkdf("huella"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
  };
}

export function estaCifrado(v: string): boolean {
  return /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(v);
}

export async function cifrar(c: Claves, texto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, c.cifrar, enc.encode(texto)));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

export async function descifrar(c: Claves, guardado: string): Promise<string> {
  if (!estaCifrado(guardado)) throw new ErrorCifrado("dato con formato desconocido");
  const [, iv, ct] = guardado.split(".");
  try {
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: desdeB64url(iv) }, c.cifrar, desdeB64url(ct)));
  } catch {
    throw new ErrorCifrado("no se pudo descifrar un dato (¿cambió la clave?)");
  }
}

/** "José  PÉREZ", "jose perez" y "PEREZ JOSE" dan la misma huella (sin acentos, sin mayúsculas, sin importar el orden). */
export function normalizarNombre(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export async function huella(c: Claves, tipo: string, valor: string): Promise<string> {
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", c.huella, enc.encode(`${tipo}:${normalizarNombre(valor).split(" ").sort().join(" ")}`)));
  return [...firma].map((b) => b.toString(16).padStart(2, "0")).join("");
}
