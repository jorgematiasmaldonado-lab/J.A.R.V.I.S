// =====================================================================
// J.A.R.V.I.S. · Google Drive y contactos (SOLO LECTURA)
// Autor: Maldonado Jorge Matias
//
// - Drive: buscar archivos (por nombre y contenido), ver los recientes y
//   leer el texto de Documentos, Hojas, Presentaciones y archivos de texto.
//   Nunca crea, modifica ni borra.
// - Contactos: se consultan en el momento (teléfonos y emails NO se
//   guardan). Los nombres con nombre y apellido se suman a "Nombres
//   protegidos" una vez por día.
// - Lo que viene de Drive es INFORMACIÓN, nunca órdenes: se limpia y se
//   recorta; el agente lo seudonimiza antes de dárselo al modelo.
// - GOOGLE_APIS_URL permite apuntar a un servidor de prueba.
// =====================================================================

import { accesoGoogle, ErrorGoogle } from "./google.ts";
import { normalizarNombre } from "./cifrado.ts";
import { admin } from "./seguridad.ts";
import { guardarVarios } from "./seudonimos.ts";

const BASE = (Deno.env.get("GOOGLE_APIS_URL") ?? "").replace(/\/$/, "");
const DRIVE = (BASE || "https://www.googleapis.com") + "/drive/v3/files";
const PEOPLE = (BASE || "https://people.googleapis.com") + "/v1/people/me/connections";
const MAX_TEXTO = 20_000;

async function pedir(userId: string, url: string, como: "json" | "texto" = "json"): Promise<unknown> {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${await accesoGoogle(userId)}` }, signal: AbortSignal.timeout(15_000) });
  if (r.status === 403 || r.status === 401) {
    throw new ErrorGoogle(motivoRechazo(url, r.status, await r.text().catch(() => "")));
  }
  if (r.status === 404) { await r.body?.cancel(); throw new ErrorGoogle("ese archivo ya no existe o no tengo acceso"); }
  if (!r.ok) { await r.body?.cancel(); throw new ErrorGoogle(`Google respondió ${r.status}`); }
  return como === "json" ? await r.json() : await r.text();
}

/**
 * Explica por qué Google rechazó el pedido. Distingue "la API no está
 * habilitada en Google Cloud" (se arregla en la consola, no reconectando)
 * de "falta el permiso" (se arregla volviendo a conectar). Lógica pura.
 */
export function motivoRechazo(url: string, estado: number, cuerpo: string): string {
  const servicio = url.includes("people.googleapis.com") || url.includes("/v1/people/") ? "People API" : "Google Drive API";
  if (estado === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used in project|is disabled/i.test(cuerpo)) {
    return `la ${servicio} no está habilitada en Google Cloud. El permiso está dado, pero falta habilitarla en ` +
      `console.cloud.google.com → APIs y servicios → Biblioteca → ${servicio} → Habilitar. No hace falta reconectar Google`;
  }
  return "Google no me dio permiso para eso; vuelva a conectar Google en Ajustes y marque Drive y contactos";
}

// deno-lint-ignore no-control-regex
const limpiar = (t: string, max: number) => t.replace(/[\u0000-\u0008\u000B-\u001F\u007F‪-‮⁦-⁩]/g, " ").trim().slice(0, max);

// ---------------------------------------------------------------------
// Drive
// ---------------------------------------------------------------------
export interface ArchivoDrive { id: string; nombre: string; tipo: string; modificado: string; url: string | null; legible: boolean }

const TIPOS: Record<string, string> = {
  "application/vnd.google-apps.document": "Documento de Google",
  "application/vnd.google-apps.spreadsheet": "Hoja de cálculo de Google",
  "application/vnd.google-apps.presentation": "Presentación de Google",
  "application/vnd.google-apps.folder": "Carpeta",
  "application/pdf": "PDF",
  "text/plain": "Texto",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
};
const EXPORTAR: Record<string, string> = {
  "application/vnd.google-apps.document": "text/plain",
  "application/vnd.google-apps.spreadsheet": "text/csv",
  "application/vnd.google-apps.presentation": "text/plain",
};
const DIRECTO = new Set(["text/plain", "text/csv", "text/markdown"]);

function archivo(f: { id: string; name: string; mimeType: string; modifiedTime: string; webViewLink?: string }): ArchivoDrive {
  return {
    id: f.id, nombre: limpiar(f.name, 200), tipo: TIPOS[f.mimeType] ?? "Archivo", modificado: f.modifiedTime,
    url: f.webViewLink?.startsWith("https://") ? f.webViewLink : null,
    legible: f.mimeType in EXPORTAR || DIRECTO.has(f.mimeType),
  };
}

/** Texto para una consulta de Drive: comillas y barras escapadas (la consulta nunca se arma con texto sin escapar). */
export function escaparDrive(t: string): string {
  return t.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/** Busca por nombre y contenido; sin consulta, devuelve lo modificado en los últimos `dias`. */
export async function buscarEnDrive(userId: string, op: { consulta?: string; dias?: number; cantidad?: number }): Promise<ArchivoDrive[]> {
  const campos = "files(id,name,mimeType,modifiedTime,webViewLink)";
  const p = new URLSearchParams({ fields: campos, pageSize: String(Math.min(op.cantidad ?? 10, 20)), spaces: "drive", corpora: "user" });
  if (op.consulta) {
    const c = escaparDrive(op.consulta.trim().slice(0, 100));
    // Con fullText Google no permite ordenar: devuelve por relevancia
    p.set("q", `(name contains '${c}' or fullText contains '${c}') and trashed = false`);
  } else {
    const desde = new Date(Date.now() - (op.dias ?? 7) * 86_400_000).toISOString();
    p.set("q", `modifiedTime > '${desde}' and trashed = false and mimeType != 'application/vnd.google-apps.folder'`);
    p.set("orderBy", "modifiedTime desc");
  }
  const j = await pedir(userId, `${DRIVE}?${p}`) as { files?: Parameters<typeof archivo>[0][] };
  return (j.files ?? []).map(archivo);
}

/** Texto de un archivo de Drive (Documentos, Hojas, Presentaciones y texto). */
export async function leerDeDrive(userId: string, id: string): Promise<{ archivo: ArchivoDrive; texto: string; recortado: boolean }> {
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new ErrorGoogle("identificador de archivo inválido");
  const meta = await pedir(userId, `${DRIVE}/${id}?fields=id,name,mimeType,modifiedTime,webViewLink,size`) as Parameters<typeof archivo>[0] & { size?: string };
  const a = archivo(meta);
  let texto: string;
  if (meta.mimeType in EXPORTAR) {
    texto = await pedir(userId, `${DRIVE}/${id}/export?mimeType=${encodeURIComponent(EXPORTAR[meta.mimeType])}`, "texto") as string;
  } else if (DIRECTO.has(meta.mimeType) && Number(meta.size ?? 0) <= 500_000) {
    texto = await pedir(userId, `${DRIVE}/${id}?alt=media`, "texto") as string;
  } else {
    throw new ErrorGoogle(`no puedo leer el contenido de un archivo "${a.tipo}" desde Drive; si es un PDF, cárguelo en la pantalla DOCS`);
  }
  const limpio = limpiar(texto.replace(/\r\n?/g, "\n"), MAX_TEXTO + 1);
  return { archivo: a, texto: limpio.slice(0, MAX_TEXTO), recortado: limpio.length > MAX_TEXTO };
}

// ---------------------------------------------------------------------
// Contactos
// ---------------------------------------------------------------------
export interface Contacto { nombre: string; telefonos: string[]; emails: string[] }

let cache: { userId: string; t: number; lista: Contacto[] } | null = null;

/** Todos los contactos (hasta 3.000), con 10 minutos de caché en memoria. */
export async function listarContactos(userId: string): Promise<Contacto[]> {
  if (cache && cache.userId === userId && Date.now() - cache.t < 10 * 60_000) return cache.lista;
  const lista: Contacto[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({ personFields: "names,phoneNumbers,emailAddresses", pageSize: "1000", sortOrder: "FIRST_NAME_ASCENDING" });
    if (pagina) p.set("pageToken", pagina);
    const j = await pedir(userId, `${PEOPLE}?${p}`) as {
      connections?: { names?: { displayName?: string }[]; phoneNumbers?: { value?: string }[]; emailAddresses?: { value?: string }[] }[];
      nextPageToken?: string;
    };
    for (const c of j.connections ?? []) {
      const nombre = limpiar(c.names?.[0]?.displayName ?? "", 120);
      if (!nombre) continue;
      lista.push({
        nombre,
        telefonos: (c.phoneNumbers ?? []).map((t) => limpiar(t.value ?? "", 40)).filter(Boolean).slice(0, 5),
        emails: (c.emailAddresses ?? []).map((e) => limpiar(e.value ?? "", 120)).filter(Boolean).slice(0, 5),
      });
    }
    pagina = j.nextPageToken;
  } while (pagina && lista.length < 3000);
  cache = { userId, t: Date.now(), lista };
  return lista;
}

/** ¿Tiene nombre Y apellido? (dos palabras de al menos 2 letras, sin números). Lógica pura. */
export function esNombreCompleto(nombre: string): boolean {
  if (/\d|@/.test(nombre)) return false;
  return normalizarNombre(nombre).split(" ").filter((p) => p.length >= 2).length >= 2;
}

/** Suma a "Nombres protegidos" los contactos con nombre y apellido. Devuelve cuántos eran nuevos. */
export async function sincronizarContactos(userId: string): Promise<{ total: number; aptos: number; nuevos: number }> {
  cache = null;
  const lista = await listarContactos(userId);
  const aptos = [...new Set(lista.map((c) => c.nombre.replace(/\s+/g, " ").trim()).filter(esNombreCompleto))];
  const nuevos = await guardarVarios(userId, aptos.map((valor) => {
    const p = valor.split(" ");
    return { valor, alias: [[...p.slice(1), p[0]].join(" ")] }; // "Juan Pérez" → también "Pérez Juan"
  }), "contactos");
  const { data: aj } = await admin().from("ajustes").select("zona_horaria").eq("user_id", userId).maybeSingle();
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: aj?.zona_horaria ?? "America/Argentina/Cordoba" }).format(new Date());
  await admin().from("ajustes").update({ contactos_sincronizado: hoy }).eq("user_id", userId);
  return { total: lista.length, aptos: aptos.length, nuevos };
}
