// =====================================================================
// J.A.R.V.I.S. · Copia de seguridad en Google Drive (Fase 5)
// Autor: Maldonado Jorge Matias
//
// El workflow "Copia de seguridad" le pasa al reloj (jarvis-cron) la copia
// YA CIFRADA con la llave pública del dueño, y acá se sube a una carpeta
// "Jarvis · Copias" de su Drive. Así, si se pierde GitHub, las copias
// siguen existiendo. Google no puede leerlas: no tiene la llave privada.
//
// - Usa el permiso drive.file: Jarvis solo ve y toca los archivos que él
//   mismo crea. No ve el resto del Drive.
// - Nunca borra copias viejas: pesan poco y borrar es una acción sensible.
// =====================================================================

import { ALCANCE_COPIAS, accesoGoogle, ErrorGoogle } from "./google.ts";
import { admin } from "./seguridad.ts";

// GOOGLE_APIS_URL permite apuntar a un Google de prueba (nunca se usa en producción)
const PRUEBA = (Deno.env.get("GOOGLE_APIS_URL") ?? "").replace(/\/$/, "");
const ARCHIVOS = (PRUEBA || "https://www.googleapis.com") + "/drive/v3/files";
const SUBIR = (PRUEBA || "https://www.googleapis.com") + "/upload/drive/v3/files?uploadType=multipart&fields=id";

export const CARPETA_COPIAS = "Jarvis · Copias";
export const MAX_BYTES_COPIA = 40 * 1024 * 1024;
const CARPETA_MIME = "application/vnd.google-apps.folder";

/** ¿El nombre es el de una copia de Jarvis? (copia-jarvis-AAAA-MM-DD.cms) */
export function nombreCopiaValido(nombre: string | null | undefined): nombre is string {
  return typeof nombre === "string" && /^copia-jarvis-\d{4}-\d{2}-\d{2}\.cms$/.test(nombre);
}

/**
 * ¿Es un archivo CMS cifrado? (estructura DER: empieza con 0x30, SEQUENCE).
 * Una barrera más para no subir nunca una copia sin cifrar.
 */
export function pareceCifrado(bytes: Uint8Array): boolean {
  return bytes.length > 64 && bytes[0] === 0x30;
}

/** Arma el cuerpo multipart (metadatos JSON + archivo) que pide la API de Drive. */
export function cuerpoMultipart(metadatos: Record<string, unknown>, bytes: Uint8Array, limite: string): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const cabeza = enc.encode(
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadatos)}\r\n` +
      `--${limite}\r\nContent-Type: application/octet-stream\r\n\r\n`,
  );
  const cola = enc.encode(`\r\n--${limite}--\r\n`);
  const todo = new Uint8Array(cabeza.length + bytes.length + cola.length);
  todo.set(cabeza, 0);
  todo.set(bytes, cabeza.length);
  todo.set(cola, cabeza.length + bytes.length);
  return todo;
}

async function pedir(url: string, token: string, init: RequestInit = {}): Promise<Record<string, unknown> | null> {
  const r = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(60_000),
  });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j as { error?: { message?: string } }).error?.message ?? `HTTP ${r.status}`;
    throw new ErrorGoogle(`Drive rechazó el pedido (${msg})`);
  }
  return j as Record<string, unknown>;
}

/** Devuelve el id de la carpeta de copias; la crea si no existe o si se borró. */
async function carpetaCopias(token: string): Promise<string> {
  const db = admin();
  const { data } = await db.from("config_privada").select("drive_carpeta_copias").eq("id", 1).maybeSingle();
  const guardada = data?.drive_carpeta_copias as string | null | undefined;
  if (guardada) {
    const f = await pedir(`${ARCHIVOS}/${encodeURIComponent(guardada)}?fields=id,trashed`, token);
    if (f && f.trashed !== true) return guardada;
  }
  const nueva = await pedir(`${ARCHIVOS}?fields=id`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: CARPETA_COPIAS, mimeType: CARPETA_MIME, description: "Copias de seguridad CIFRADAS de J.A.R.V.I.S. Solo se abren con su llave privada." }),
  });
  const id = String(nueva?.id ?? "");
  if (!id) throw new ErrorGoogle("Drive no devolvió la carpeta de copias");
  await db.from("config_privada").update({ drive_carpeta_copias: id }).eq("id", 1);
  return id;
}

export type ResultadoCopiaDrive = { subida: true; bytes: number } | { subida: false; motivo: string };

/** Sube una copia cifrada a la carpeta de copias del Drive del dueño. */
export async function subirCopiaDrive(userId: string, nombre: string, bytes: Uint8Array): Promise<ResultadoCopiaDrive> {
  if (!nombreCopiaValido(nombre)) return { subida: false, motivo: "nombre de copia no válido" };
  if (bytes.length > MAX_BYTES_COPIA) return { subida: false, motivo: "la copia es demasiado grande para subirla por el reloj" };
  if (!pareceCifrado(bytes)) return { subida: false, motivo: "el archivo no parece cifrado: no se sube" };

  const { data: aj } = await admin().from("ajustes").select("google_conectado, google_alcances").eq("user_id", userId).maybeSingle();
  if (!aj?.google_conectado) return { subida: false, motivo: "Google no está conectado" };
  if (!((aj.google_alcances ?? []) as string[]).includes(ALCANCE_COPIAS)) {
    return { subida: false, motivo: "falta el permiso de copias en Drive (Ajustes → Conexiones → Dar permisos)" };
  }

  const token = await accesoGoogle(userId);
  const carpeta = await carpetaCopias(token);
  const limite = "jarvis" + crypto.randomUUID().replaceAll("-", "");
  await pedir(SUBIR, token, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${limite}` },
    body: cuerpoMultipart({ name: nombre, parents: [carpeta], mimeType: "application/octet-stream" }, bytes, limite),
  });
  await admin().from("config_privada").update({ copia_drive_ultima: new Date().toISOString() }).eq("id", 1);
  return { subida: true, bytes: bytes.length };
}
