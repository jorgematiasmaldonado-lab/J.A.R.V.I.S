// =====================================================================
// J.A.R.V.I.S. · Vigía de las bases (Fase 6C)
// Autor: Maldonado Jorge Matias
//
// Prueba cada base de datos de las apps vigiladas DESDE AFUERA, como lo
// haría un desconocido: con la clave pública que la propia página ya
// publica y sin iniciar sesión.
//   1. Descubrir (una vez por día): lee la página y sus scripts del mismo
//      sitio y anota qué base usa (Supabase o Firebase), su clave pública y
//      qué tablas o colecciones nombra el código.
//   2. Probar (cada hora): por cada tabla pide SOLO la cantidad de filas
//      que ve un desconocido. Nunca pide el contenido y nunca escribe.
// Grave (aviso inmediato por Telegram, una sola vez): una tabla que se
// puede leer sin sesión y tiene filas, o una clave de SERVICIO publicada
// en la página (esa clave nunca se guarda: solo se marca).
// A Gemini y a la auditoría llegan solo cantidades.
// =====================================================================

import { leerLimitado, mismoSitio, revisarDns } from "./guardian-barrido.ts";
import { normalizarUrl } from "./guardian.ts";
import { admin, registrarActividad } from "./seguridad.ts";
import { enviar } from "./telegram.ts";
import { consultarSensor, evaluarSensor, textoAvisoSensor } from "./vigia-sensor.ts";

const TIEMPO_MS = 10_000;
const MAX_ARCHIVOS = 20;
const MAX_BYTES_SCRIPT = 3 * 1024 * 1024;
const MAX_OBJETOS = 60;
const MAX_REDIRECCIONES = 5;
const DESCUBRIR_CADA_MS = 24 * 3600e3;
const EN_PARALELO = 4;
const AGENTE = "Jarvis-Vigia/1.0 (revision del propio dueño)";

export type Motor = "supabase" | "firebase" | "ninguna";

export interface Descubrimiento {
  motor: Motor;
  proyecto: string | null;
  clave: string | null;
  objetos: string[];
  /** La página publica una clave de servicio (nunca se guarda su valor). */
  servicio: boolean;
}

// ---------------------------------------------------------------------
// Piezas puras (con pruebas)
// ---------------------------------------------------------------------

const NOMBRE_OBJETO = /^[A-Za-z_][A-Za-z0-9_-]{0,62}$/;

/** Lee el "payload" de un JWT sin validarlo (solo para saber su rol). */
export function datosJwt(jwt: string): { role?: string; ref?: string } | null {
  try {
    const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - p.length % 4) % 4)));
  } catch {
    return null;
  }
}

/** Direcciones de scripts del mismo sitio que carga un HTML o que importa un módulo. */
export function enlacesScripts(texto: string, base: string, esHtml: boolean): string[] {
  const propio = new URL(base).hostname;
  const crudos: string[] = [];
  if (esHtml) {
    for (const m of texto.matchAll(/<script\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) crudos.push(m[1] ?? m[2] ?? m[3] ?? "");
    for (const m of texto.matchAll(/<link\b[^>]*?\brel\s*=\s*["']?modulepreload["']?[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)) crudos.push(m[1]);
  }
  // Módulos: import ... from "x", import "x", import("x"), export ... from "x"
  for (const m of texto.matchAll(/\b(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g)) {
    crudos.push(m[1] ?? m[2] ?? "");
  }
  const salida = new Set<string>();
  for (const c of crudos) {
    const s = c.trim();
    if (!s || (!esHtml && !/^(\.{1,2}\/|\/)/.test(s))) continue; // en un módulo, solo rutas relativas o absolutas del sitio
    try {
      const u = new URL(s, base);
      if (u.protocol !== "https:" || !mismoSitio(u.hostname.toLowerCase(), propio)) continue;
      u.hash = "";
      salida.add(u.toString());
    } catch { /* dirección rota */ }
  }
  return [...salida];
}

/** Busca en el texto de la página y sus scripts qué base usa y cómo se entra. */
export function descubrir(textos: string[]): Descubrimiento {
  const todo = textos.join("\n");
  let servicio = /\bsb_secret_[A-Za-z0-9_-]{10,}/.test(todo);
  const refs = new Map<string, number>();
  for (const m of todo.matchAll(/https:\/\/([a-z0-9]{20})\.supabase\.co\b/g)) refs.set(m[1], (refs.get(m[1]) ?? 0) + 1);

  // Claves de Supabase: las nuevas (sb_publishable_) y las viejas (JWT con rol anon)
  let publicable: string | null = null;
  const anonPorRef = new Map<string, string>();
  for (const m of todo.matchAll(/\bsb_publishable_[A-Za-z0-9_-]{10,}/g)) publicable ??= m[0];
  for (const m of todo.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    const d = datosJwt(m[0]);
    if (d?.role === "service_role") servicio = true;
    else if (d?.role === "anon" && d.ref) {
      anonPorRef.set(d.ref, m[0]);
      refs.set(d.ref, (refs.get(d.ref) ?? 0) + 1);
    }
  }
  if (refs.size) {
    // El proyecto más nombrado; a igualdad, el que tiene clave anon propia
    const proyecto = [...refs.entries()].sort((a, b) => b[1] - a[1] || Number(anonPorRef.has(b[0])) - Number(anonPorRef.has(a[0])))[0][0];
    const tablas = new Set<string>();
    for (const m of todo.matchAll(/(?<!storage\s*)\.from\(\s*["'`]([A-Za-z0-9_-]{1,63})["'`]\s*\)/g)) tablas.add(m[1]);
    for (const m of todo.matchAll(/\/rest\/v1\/([A-Za-z_][A-Za-z0-9_]{0,62})\b/g)) tablas.add(m[1]);
    return {
      motor: "supabase", proyecto, clave: anonPorRef.get(proyecto) ?? publicable,
      objetos: [...tablas].filter((t) => NOMBRE_OBJETO.test(t)).sort().slice(0, MAX_OBJETOS), servicio,
    };
  }

  const apiKey = todo.match(/\bapiKey\s*:\s*["'](AIza[0-9A-Za-z_-]{35})["']/)?.[1] ?? null;
  const projectId = todo.match(/\bprojectId\s*:\s*["']([a-z0-9-]{4,40})["']/)?.[1] ?? null;
  if (apiKey && projectId) {
    const col = new Set<string>();
    for (const m of todo.matchAll(/\b(?:collection|doc|collectionGroup)\(\s*[A-Za-z_$][\w$.]*\s*,\s*["'`]([^"'`/\s]{1,60})["'`]/g)) col.add(m[1]);
    for (const m of todo.matchAll(/\.collection\(\s*["'`]([^"'`/\s]{1,60})["'`]/g)) col.add(m[1]);
    return { motor: "firebase", proyecto: projectId, clave: apiKey, objetos: [...col].filter((t) => NOMBRE_OBJETO.test(t)).sort().slice(0, MAX_OBJETOS), servicio };
  }
  return { motor: "ninguna", proyecto: null, clave: null, objetos: [], servicio };
}

/** Tablas que la lista pública de Supabase (OpenAPI) declara. */
export function tablasOpenApi(doc: unknown): string[] {
  const paths = (doc as { paths?: Record<string, unknown> })?.paths ?? {};
  return Object.keys(paths)
    .map((p) => p.replace(/^\//, ""))
    .filter((p) => p && !p.startsWith("rpc/") && NOMBRE_OBJETO.test(p));
}

export type Resultado = { tipo: "expuesta"; filas: number } | { tipo: "vacia" } | { tipo: "protegida" } | { tipo: "no_existe" } | { tipo: "error"; motivo: string };

/** Interpreta la respuesta de Supabase a un pedido HEAD con "count=exact". */
export function leerSupabase(status: number, contentRange: string | null, codigo = ""): Resultado {
  if (status === 401 || status === 403) return { tipo: "protegida" };
  if (status === 404) return { tipo: "no_existe" };
  if (status === 200 || status === 206) {
    const n = Number((contentRange ?? "").split("/")[1]);
    if (!Number.isFinite(n)) return { tipo: "error", motivo: "sin cantidad" };
    return n > 0 ? { tipo: "expuesta", filas: n } : { tipo: "vacia" };
  }
  return { tipo: "error", motivo: `HTTP ${status}${codigo ? ` · ${codigo}` : ""}` };
}

/** Solo el código de error de PostgREST/Postgres (p. ej. "PGRST301", "42P17"): nunca el mensaje. */
export function codigoError(cuerpo: unknown): string {
  const c = (cuerpo as { code?: unknown })?.code;
  return typeof c === "string" && /^[A-Z0-9_]{2,12}$/i.test(c) ? c : "";
}

/** Interpreta la respuesta de Firestore a un conteo. */
export function leerFirestore(status: number, cuerpo: unknown): Resultado {
  if (status === 200) {
    const fila = Array.isArray(cuerpo) ? cuerpo.find((x) => x?.result) : null;
    const v = fila?.result?.aggregateFields?.n?.integerValue;
    if (v === undefined) return { tipo: "error", motivo: "sin cantidad" };
    const n = Number(v);
    return n > 0 ? { tipo: "expuesta", filas: n } : { tipo: "vacia" };
  }
  const e = (Array.isArray(cuerpo) ? cuerpo[0] : cuerpo) as { error?: { status?: string; message?: string } } | null;
  // Reglas de Firestore que niegan la lectura: protegida. Otros 403 (clave restringida, API apagada): no se sabe.
  if (status === 403 && e?.error?.status === "PERMISSION_DENIED" && !/api key|api_key|has not been used|disabled/i.test(e.error.message ?? "")) {
    return { tipo: "protegida" };
  }
  if (status === 404) return { tipo: "no_existe" };
  return { tipo: "error", motivo: `HTTP ${status}` };
}

/** Datos públicos a propósito (por el nombre): se informan como aviso, no como alerta. */
export function publicaAProposito(nombre: string): boolean {
  return /(^|[_-])(public|publico|publica|catalogo|catalog|config|ajustes_publicos)([_-]|$)/i.test(nombre);
}

export interface Evaluacion {
  expuestas: { nombre: string; filas: number }[];
  protegidas: number;
  vacias: number;
  errores: number;
  estado: "ok" | "aviso" | "alerta" | "sin_datos";
  detalle: string;
  graves: { clave: string; texto: string }[];
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Junta los resultados de una app y decide su estado. */
export function evaluar(d: Descubrimiento, resultados: Map<string, Resultado>): Evaluacion {
  const expuestas: Evaluacion["expuestas"] = [];
  let protegidas = 0, vacias = 0, errores = 0;
  const motivos = new Map<string, number>();
  for (const [nombre, r] of resultados) {
    if (r.tipo === "expuesta") expuestas.push({ nombre, filas: r.filas });
    else if (r.tipo === "protegida") protegidas++;
    else if (r.tipo === "vacia") vacias++;
    else if (r.tipo === "error") { errores++; motivos.set(r.motivo, (motivos.get(r.motivo) ?? 0) + 1); }
  }
  expuestas.sort((a, b) => b.filas - a.filas || a.nombre.localeCompare(b.nombre));
  const graves: Evaluacion["graves"] = [];
  if (d.servicio) graves.push({ clave: "servicio", texto: "La página publica una clave de SERVICIO: con ella cualquiera puede leer, cambiar y borrar todo." });
  for (const x of expuestas.filter((x) => !publicaAProposito(x.nombre))) {
    graves.push({ clave: `tabla:${x.nombre}`, texto: `"${x.nombre}" se puede leer sin iniciar sesión (${plural(x.filas, "fila", "filas")}).` });
  }
  const publicas = expuestas.filter((x) => publicaAProposito(x.nombre));

  // El motivo más común de los errores (sin direcciones ni claves), para saber qué arreglar
  const porQue = [...motivos.entries()].sort((x, y) => y[1] - x[1]).map(([m]) => m).slice(0, 2).join(", ");
  let estado: Evaluacion["estado"], detalle: string;
  if (graves.length) {
    estado = "alerta";
    const partes = [];
    if (d.servicio) partes.push("clave de servicio publicada");
    const n = expuestas.length - publicas.length;
    if (n) partes.push(plural(n, "tabla abierta a cualquiera", "tablas abiertas a cualquiera"));
    detalle = partes.join(" y ");
  } else if (d.motor === "ninguna") {
    estado = "ok";
    detalle = "La página no usa una base de datos desde el navegador.";
  } else if (!d.clave) {
    estado = "sin_datos";
    detalle = "Encontré la base pero no su clave pública.";
  } else if (!resultados.size) {
    estado = "sin_datos";
    detalle = "No encontré tablas para probar.";
  } else if (errores === resultados.size) {
    estado = "sin_datos";
    detalle = `No pude probar ninguna tabla (${porQue}).`;
  } else if (publicas.length) {
    estado = "aviso";
    detalle = `${plural(publicas.length, "tabla pública", "tablas públicas")} a propósito (por el nombre); conviene confirmarlo.`;
  } else {
    estado = "ok";
    detalle = `${plural(protegidas + vacias, "tabla cerrada", "tablas cerradas")} para un desconocido.`;
  }
  if (errores && estado !== "sin_datos") detalle += ` ${plural(errores, "no se pudo probar", "no se pudieron probar")} (${porQue}).`;
  return { expuestas: expuestas.slice(0, MAX_OBJETOS), protegidas, vacias, errores, estado, detalle: detalle.slice(0, 300), graves };
}

/** Texto del aviso urgente por Telegram (lo lee solo el dueño, no Gemini). */
export function textoAviso(app: string, motor: Motor, graves: Evaluacion["graves"]): string {
  const lineas = graves.slice(0, 5).map((g) => "• " + g.texto);
  if (graves.length > 5) lineas.push(`• y ${graves.length - 5} más.`);
  const arreglo = motor === "firebase"
    ? "Revise las reglas de Firestore (Firebase → Firestore → Reglas) para que exijan sesión."
    : "Active RLS en esas tablas con políticas por usuario (Supabase → Table Editor → RLS).";
  const servicio = graves.some((g) => g.clave === "servicio") ? "\nLa clave de servicio hay que rotarla YA en Supabase → Settings → API keys." : "";
  return `🔴 Vigía de las bases: ${app}\n${lineas.join("\n")}\n\nQué hacer: ${arreglo}${servicio}\nPuede pedírselo a Claude Code en ese repositorio.`;
}

/** Frase del sensor para el resumen de las 8: SOLO cantidades. */
export function fraseSensores(filas: { estado: string; sin_rls: unknown; nuevos_24h: number | null }[]): string | null {
  const mal = filas.filter((f) => f.estado === "alerta");
  const avisos = filas.filter((f) => f.estado === "aviso").length;
  const error = filas.filter((f) => f.estado === "error").length;
  const partes: string[] = [];
  if (mal.length) {
    const tablas = mal.reduce((t, f) => t + (Array.isArray(f.sin_rls) ? f.sin_rls.length : 0), 0);
    const nuevos = mal.reduce((t, f) => t + (f.nuevos_24h ?? 0), 0);
    const det = [tablas ? plural(tablas, "tabla sin RLS", "tablas sin RLS") : "", nuevos ? plural(nuevos, "usuario nuevo", "usuarios nuevos") : ""].filter(Boolean).join(", ");
    partes.push(`Sensor de las bases: ${plural(mal.length, "app con alerta", "apps con alerta")}${det ? ` (${det})` : ""}.`);
  }
  if (avisos) partes.push(`${plural(avisos, "app tiene", "apps tienen")} permisos abiertos para confirmar.`);
  if (error) partes.push(`${plural(error, "sensor no responde", "sensores no responden")}.`);
  return partes.length ? partes.join(" ") + " El detalle está en Guardián." : null;
}

/** Frase para el resumen de las 8: SOLO cantidades, sin nombres (va a Gemini). */
export function fraseResumen(filas: { estado: string; expuestas: unknown; clave_servicio: boolean }[]): string | null {
  const alertas = filas.filter((f) => f.estado === "alerta");
  const avisos = filas.filter((f) => f.estado === "aviso").length;
  if (!alertas.length && !avisos) return null;
  const tablas = alertas.reduce((t, f) => t + (Array.isArray(f.expuestas) ? f.expuestas.length : 0), 0);
  const servicio = alertas.filter((f) => f.clave_servicio).length;
  const partes: string[] = [];
  if (alertas.length) {
    const det = [tablas ? plural(tablas, "tabla abierta", "tablas abiertas") : "", servicio ? plural(servicio, "clave de servicio publicada", "claves de servicio publicadas") : ""]
      .filter(Boolean).join(", ");
    partes.push(`Vigía de las bases: ${plural(alertas.length, "app con la base expuesta", "apps con la base expuesta")} (${det}).`);
  }
  if (avisos) partes.push(`${plural(avisos, "app tiene", "apps tienen")} tablas públicas para confirmar.`);
  return partes.join(" ") + " El detalle está en Guardián.";
}

// ---------------------------------------------------------------------
// Lectura de la página (mismas defensas que el Guardián)
// ---------------------------------------------------------------------

async function leerSeguro(url: string, pedir: typeof fetch, max: number): Promise<{ texto: string; url: string; html: boolean } | null> {
  const original = new URL(url).hostname;
  let actual = url;
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    actual = normalizarUrl(actual);
    await revisarDns(new URL(actual).hostname);
    const r = await pedir(actual, {
      method: "GET", redirect: "manual", signal: AbortSignal.timeout(TIEMPO_MS), credentials: "omit",
      headers: { "User-Agent": AGENTE, Accept: "text/html,application/javascript,*/*;q=0.5" },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      await r.body?.cancel();
      const destino = new URL(r.headers.get("location")!, actual);
      if (!mismoSitio(destino.hostname.toLowerCase(), original)) return null;
      actual = destino.toString();
      continue;
    }
    if (!r.ok) { await r.body?.cancel(); return null; }
    const tipo = r.headers.get("content-type") ?? "";
    return { texto: await leerLimitado(r, max), url: actual, html: /html/i.test(tipo) };
  }
  return null;
}

/** Lee la página y hasta 20 scripts del mismo sitio, y descubre la base. */
export async function descubrirApp(url: string, pedir: typeof fetch = fetch): Promise<Descubrimiento> {
  const pagina = await leerSeguro(url, pedir, MAX_BYTES_SCRIPT);
  if (!pagina) throw new Error("no pude leer la página");
  const textos = [pagina.texto];
  const vistos = new Set<string>([pagina.url]);
  let cola = enlacesScripts(pagina.texto, pagina.url, true);
  while (cola.length && vistos.size <= MAX_ARCHIVOS) {
    const siguiente: string[] = [];
    for (const u of cola) {
      if (vistos.has(u) || vistos.size > MAX_ARCHIVOS) continue;
      vistos.add(u);
      try {
        const s = await leerSeguro(u, pedir, MAX_BYTES_SCRIPT);
        if (!s) continue;
        textos.push(s.texto);
        siguiente.push(...enlacesScripts(s.texto, s.url, s.html));
      } catch { /* un script que no se puede leer no frena el resto */ }
    }
    cola = siguiente;
  }
  return descubrir(textos);
}

// ---------------------------------------------------------------------
// Pruebas desde afuera (solo cantidades, nunca contenido)
// ---------------------------------------------------------------------

/** Motivo de un error de red, sin el mensaje (podría traer la dirección con la clave). */
export function motivoRed(e: unknown): string {
  const n = (e as Error)?.name ?? "";
  if (n === "TimeoutError" || n === "AbortError") return "no respondió en 10 s";
  const m = String((e as Error)?.message ?? "");
  if (/dns|lookup|resolve/i.test(m)) return "no se encontró el servidor";
  if (/certificate|tls|ssl/i.test(m)) return "falla del certificado";
  if (/refused|reset|closed/i.test(m)) return "conexión rechazada";
  return "sin conexión" + (n && n !== "Error" ? ` (${n})` : "");
}

function encabezadosSupabase(clave: string): Record<string, string> {
  const h: Record<string, string> = { apikey: clave, "User-Agent": AGENTE };
  if (clave.startsWith("eyJ")) h.Authorization = `Bearer ${clave}`;
  return h;
}

/** Suma las tablas que publica la lista de Supabase (si el proyecto la deja ver). */
export async function listarTablasSupabase(proyecto: string, clave: string, pedir: typeof fetch = fetch): Promise<string[]> {
  try {
    const r = await pedir(`https://${proyecto}.supabase.co/rest/v1/`, {
      headers: { ...encabezadosSupabase(clave), Accept: "application/openapi+json" }, signal: AbortSignal.timeout(TIEMPO_MS),
    });
    if (!r.ok) { await r.body?.cancel(); return []; }
    return tablasOpenApi(JSON.parse(await leerLimitado(r, MAX_BYTES_SCRIPT)));
  } catch {
    return [];
  }
}

export async function probarSupabase(proyecto: string, clave: string, tabla: string, pedir: typeof fetch = fetch): Promise<Resultado> {
  try {
    // GET con limit=0: nunca trae filas (solo la cantidad en content-range) y, si falla,
    // deja leer el código del error. Con HEAD algunos proyectos devolvían 500 sin explicación.
    const r = await pedir(`https://${proyecto}.supabase.co/rest/v1/${encodeURIComponent(tabla)}?select=*&limit=0`, {
      method: "GET", headers: { ...encabezadosSupabase(clave), Prefer: "count=exact", Accept: "application/json" }, signal: AbortSignal.timeout(TIEMPO_MS),
    });
    let codigo = "";
    if (r.ok) await r.body?.cancel();
    else { try { codigo = codigoError(JSON.parse(await leerLimitado(r, 16 * 1024))); } catch { /* sin cuerpo legible */ } }
    return leerSupabase(r.status, r.headers.get("content-range"), codigo);
  } catch (e) {
    return { tipo: "error", motivo: motivoRed(e) };
  }
}

export async function probarFirestore(proyecto: string, clave: string, coleccion: string, referer: string, pedir: typeof fetch = fetch): Promise<Resultado> {
  try {
    const r = await pedir(
      `https://firestore.googleapis.com/v1/projects/${proyecto}/databases/(default)/documents:runAggregationQuery?key=${encodeURIComponent(clave)}`,
      {
        method: "POST", signal: AbortSignal.timeout(TIEMPO_MS),
        // El Referer de la propia app: un desconocido también puede mandarlo
        headers: { "Content-Type": "application/json", Referer: referer, "User-Agent": AGENTE },
        body: JSON.stringify({
          structuredAggregationQuery: {
            structuredQuery: { from: [{ collectionId: coleccion }] },
            aggregations: [{ alias: "n", count: { upTo: "100000" } }],
          },
        }),
      },
    );
    let cuerpo: unknown = null;
    try { cuerpo = JSON.parse(await leerLimitado(r, 64 * 1024)); } catch { /* sin cuerpo legible */ }
    return leerFirestore(r.status, cuerpo);
  } catch (e) {
    return { tipo: "error", motivo: motivoRed(e) };
  }
}

// ---------------------------------------------------------------------
// La revisión completa
// ---------------------------------------------------------------------

export interface ResumenBases { apps: number; ok: number; avisos: number; alertas: number; sin_datos: number; enviados: number; errores: number; sensores_alerta: number }

interface Sitio { id: number; nombre: string; url: string; registro_abierto?: boolean }
interface Sensor { sitio_id: number; token_cifrado: string; avisados: string[] }
interface Previa {
  sitio_id: number; motor: Motor; proyecto: string | null; clave_publica: string | null; objetos: string[];
  clave_servicio: boolean; avisados: string[]; descubierto: string | null;
}

export async function barrerBases(userId: string, op: { chatId: number | null; ahora?: Date; pedir?: typeof fetch }): Promise<ResumenBases> {
  const db = admin();
  const ahora = op.ahora ?? new Date();
  const pedir = op.pedir ?? fetch;
  const [{ data: sitios, error: e1 }, { data: previas, error: e2 }] = await Promise.all([
    db.from("vigia_sitios").select("id, nombre, url, registro_abierto").eq("user_id", userId).eq("activo", true).limit(50),
    db.from("vigia_bases").select("sitio_id, motor, proyecto, clave_publica, objetos, clave_servicio, avisados, descubierto").eq("user_id", userId),
  ]);
  if (e1 || e2) throw new Error("leer vigía de las bases: " + (e1 ?? e2)!.message);
  const previaDe = new Map(((previas ?? []) as Previa[]).map((p) => [p.sitio_id, p]));
  // Sensores instalados por el dueño (Fase 6C parte 2). Si la tabla todavía no existe, se sigue sin ellos.
  const { data: sensores } = await db.from("vigia_sensores").select("sitio_id, token_cifrado, avisados").eq("user_id", userId);
  const sensorDe = new Map(((sensores ?? []) as Sensor[]).map((x) => [x.sitio_id, x]));
  const lista = (sitios ?? []) as Sitio[];
  const resumen: ResumenBases = { apps: lista.length, ok: 0, avisos: 0, alertas: 0, sin_datos: 0, enviados: 0, errores: 0, sensores_alerta: 0 };

  const una = async (s: Sitio) => {
    const p = previaDe.get(s.id);
    let d: Descubrimiento;
    let descubierto = p?.descubierto ?? null;
    const vencido = !p || !descubierto || ahora.getTime() - new Date(descubierto).getTime() >= DESCUBRIR_CADA_MS;
    if (vencido) {
      try {
        d = await descubrirApp(s.url, pedir);
        if (d.motor === "supabase" && d.clave && d.proyecto) {
          const extra = await listarTablasSupabase(d.proyecto, d.clave, pedir);
          d.objetos = [...new Set([...d.objetos, ...extra])].sort().slice(0, MAX_OBJETOS);
        }
        descubierto = ahora.toISOString();
      } catch {
        if (!p) { resumen.errores++; return; }
        d = { motor: p.motor, proyecto: p.proyecto, clave: p.clave_publica, objetos: p.objetos ?? [], servicio: p.clave_servicio };
      }
    } else {
      d = { motor: p!.motor, proyecto: p!.proyecto, clave: p!.clave_publica, objetos: p!.objetos ?? [], servicio: p!.clave_servicio };
    }

    const resultados = new Map<string, Resultado>();
    if (d.clave && d.proyecto) {
      for (let i = 0; i < d.objetos.length; i += EN_PARALELO) {
        const tanda = d.objetos.slice(i, i + EN_PARALELO);
        const rs = await Promise.all(tanda.map((o) =>
          d.motor === "firebase" ? probarFirestore(d.proyecto!, d.clave!, o, s.url, pedir) : probarSupabase(d.proyecto!, d.clave!, o, pedir)
        ));
        tanda.forEach((o, k) => { if (rs[k].tipo !== "no_existe") resultados.set(o, rs[k]); });
      }
    }
    const ev = evaluar(d, resultados);

    const previos = p?.avisados ?? [];
    const nuevos = ev.graves.filter((g) => !previos.includes(g.clave));
    let enviados = nuevos;
    if (nuevos.length && op.chatId) {
      try { await enviar(op.chatId, textoAviso(s.nombre, d.motor, nuevos)); resumen.enviados++; } catch (x) {
        console.error("vigía de las bases: aviso no enviado:", (x as Error).message);
        enviados = [];
      }
    } else if (!op.chatId) enviados = [];
    const vigentes = new Set(ev.graves.map((g) => g.clave));
    const avisados = [...new Set([...previos.filter((k) => vigentes.has(k)), ...enviados.map((g) => g.clave)])].slice(0, 100);

    const { error } = await db.from("vigia_bases").upsert({
      user_id: userId, sitio_id: s.id, motor: d.motor, proyecto: d.proyecto,
      // La clave de servicio nunca llega acá: descubrir() solo la marca
      clave_publica: d.clave, objetos: d.objetos, expuestas: ev.expuestas, protegidas: ev.protegidas, vacias: ev.vacias,
      errores: ev.errores, clave_servicio: d.servicio, estado: ev.estado, detalle: ev.detalle, avisados, descubierto,
      revisado: ahora.toISOString(),
    }, { onConflict: "user_id,sitio_id" });
    if (error) throw new Error("guardar vigía de las bases: " + error.message);

    // Sensor de adentro (si el dueño lo instaló en esa app)
    const sensor = sensorDe.get(s.id);
    if (sensor && d.motor === "supabase" && d.proyecto && d.clave) {
      const r = await consultarSensor(d.proyecto, d.clave, sensor.token_cifrado, pedir);
      const es = evaluarSensor(r, !!s.registro_abierto, ahora.toISOString().slice(0, 10));
      const prev = sensor.avisados ?? [];
      const nuevosS = es.graves.filter((g) => !prev.includes(g.clave));
      let enviadosS = nuevosS;
      if (nuevosS.length && op.chatId) {
        try { await enviar(op.chatId, textoAvisoSensor(s.nombre, nuevosS)); resumen.enviados++; } catch (x) {
          console.error("sensor: aviso no enviado:", (x as Error).message);
          enviadosS = [];
        }
      } else if (!op.chatId) enviadosS = [];
      const vigS = new Set(es.graves.map((g) => g.clave));
      const l = r.tipo === "ok" ? r.lectura : null;
      await db.from("vigia_sensores").update({
        instalado: r.tipo === "ok" || r.tipo === "no_autorizado", estado: es.estado, detalle: es.detalle,
        ...(l ? { sin_rls: l.sin_rls, politicas_abiertas: l.politicas_abiertas, funciones_anon: l.funciones_anon, usuarios: l.usuarios, nuevos_24h: l.nuevos_24h, ingresos_1h: l.ingresos_1h } : {}),
        avisados: [...new Set([...prev.filter((k) => vigS.has(k)), ...enviadosS.map((g) => g.clave)])].slice(0, 100),
        revisado: ahora.toISOString(),
      }).eq("user_id", userId).eq("sitio_id", s.id);
      if (es.estado === "alerta") resumen.sensores_alerta++;
    }
    if (ev.estado === "ok") resumen.ok++;
    else if (ev.estado === "alerta") resumen.alertas++;
    else if (ev.estado === "aviso") resumen.avisos++;
    else resumen.sin_datos++;
  };
  for (let i = 0; i < lista.length; i += 2) {
    await Promise.all(lista.slice(i, i + 2).map(una));
  }

  // Sin nombres de apps en la auditoría: solo cantidades
  await registrarActividad(userId, { tipo: "vigia_bases", herramienta: "revision", canal: "reloj", ok: resumen.alertas === 0 && resumen.sensores_alerta === 0 && !resumen.errores, resultado: resumen });
  return resumen;
}
