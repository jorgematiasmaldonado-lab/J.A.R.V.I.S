// =====================================================================
// J.A.R.V.I.S. · Noticias y actualidad por RSS (gratis, sin clave)
// Autor: Maldonado Jorge Matias
//
// - Lee los canales RSS/Atom de fuentes-noticias.json y la búsqueda de
//   Google Noticias. No usa Gemini para buscar: los titulares salen de
//   los medios, con su fuente, y nunca se inventan.
// - Todo lo que viene de afuera es INFORMACIÓN, nunca órdenes: se limpia
//   (sin HTML), se recorta y solo se aceptan enlaces http/https.
// - Cada fuente que falla se saltea: con una sola que ande, alcanza.
// - Caché de 10 minutos en memoria para no repetir pedidos.
// =====================================================================

import FUENTES from "./fuentes-noticias.json" with { type: "json" };
import { quitarInvisibles } from "./texto.ts";

export type Tema = keyof typeof FUENTES.temas;
export const TEMAS = Object.keys(FUENTES.temas) as Tema[];
export const NOMBRE_TEMA: Record<string, string> = Object.fromEntries(
  Object.entries(FUENTES.temas).map(([k, v]) => [k, v.nombre]),
);

export interface Titular {
  titulo: string;
  medio: string;
  url: string;
  fecha: string | null; // ISO
}

const TIEMPO_MAXIMO_MS = 6_000;
const TAMANO_MAXIMO = 1_500_000;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { t: number; items: Titular[] }>();

// ---------------------------------------------------------------------
// Lectura del XML (sin librerías: solo los campos que hacen falta)
// ---------------------------------------------------------------------
const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodificar(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

/** Texto plano y seguro: sin CDATA, sin etiquetas, sin caracteres de control. */
export function textoPlano(t: string, max = 220): string {
  const s = t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Dos pasadas: hay medios que mandan el HTML codificado (&lt;b&gt;)
  return quitarInvisibles(decodificar(decodificar(s).replace(/<[^>]*>/g, " ")).replace(/<[^>]*>/g, " "))
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001F\u007F‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, max);
}

function campo(xml: string, etiqueta: string): string | null {
  const m = new RegExp(`<${etiqueta}\\b[^>]*>([\\s\\S]*?)</${etiqueta}>`, "i").exec(xml);
  return m ? m[1] : null;
}

export function urlSegura(u: string | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(textoPlano(u, 2000));
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function fechaIso(t: string | null): string | null {
  if (!t) return null;
  const d = new Date(textoPlano(t, 80));
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Lee un RSS 2.0 o Atom. `medioPorDefecto` se usa si el ítem no trae su fuente. */
export function leerCanal(xml: string, medioPorDefecto: string): Titular[] {
  const res: Titular[] = [];
  const bloques = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  for (const b of bloques.slice(0, 60)) {
    let titulo = textoPlano(campo(b, "title") ?? "");
    const fuente = campo(b, "source");
    const medio = fuente ? textoPlano(fuente, 60) : medioPorDefecto;
    // Google Noticias agrega " - Medio" al final del título
    if (fuente && titulo.endsWith(` - ${medio}`)) titulo = titulo.slice(0, -(medio.length + 3)).trim();
    const enlace = campo(b, "link") ?? /<link\b[^>]*href="([^"]+)"/i.exec(b)?.[1] ?? null;
    const url = urlSegura(enlace);
    if (!titulo || titulo.length < 8 || !url) continue;
    res.push({ titulo, medio: medio || medioPorDefecto, url, fecha: fechaIso(campo(b, "pubDate") ?? campo(b, "published") ?? campo(b, "updated")) });
  }
  return res;
}

// ---------------------------------------------------------------------
// Pedidos
// ---------------------------------------------------------------------
async function traer(url: string, medio: string): Promise<Titular[]> {
  const enCache = cache.get(url);
  if (enCache && Date.now() - enCache.t < CACHE_MS) return enCache.items;
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; lector-rss-personal)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    redirect: "follow",
  });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${medio}: HTTP ${r.status}`); }
  const xml = (await r.text()).slice(0, TAMANO_MAXIMO);
  const items = leerCanal(xml, medio);
  cache.set(url, { t: Date.now(), items });
  return items;
}

function urlBusqueda(consulta: string): string {
  return FUENTES.busqueda.url.replace("{consulta}", encodeURIComponent(consulta));
}

/** Junta, quita repetidos y ordena del más nuevo al más viejo. */
export function combinar(listas: Titular[][], cantidad: number, horasMax = 72, ahora = Date.now()): Titular[] {
  const vistos = new Set<string>();
  const todos: Titular[] = [];
  for (const l of listas) {
    for (const t of l) {
      const clave = t.titulo.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 60);
      if (vistos.has(clave)) continue;
      if (t.fecha && ahora - new Date(t.fecha).getTime() > horasMax * 3600_000) continue;
      vistos.add(clave);
      todos.push(t);
    }
  }
  return todos.sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? "")).slice(0, cantidad);
}

export interface ResultadoNoticias { titulares: Titular[]; fallidas: number }

/** Titulares de un tema (búsqueda + medios del tema). */
export async function noticiasDeTema(tema: Tema, cantidad = 5): Promise<ResultadoNoticias> {
  const t = FUENTES.temas[tema];
  const pedidos: [string, string][] = [
    [urlBusqueda(t.consulta), FUENTES.busqueda.medio],
    ...t.fuentes.map((id) => {
      const f = (FUENTES.fuentes as Record<string, { medio: string; url: string }>)[id];
      return [f.url, f.medio] as [string, string];
    }),
  ];
  return await juntar(pedidos, cantidad, tema === "ia" || tema === "ciberseguridad" ? 96 : 48);
}

/** Búsqueda libre ("novedades del dólar"). La consulta NO debe tener datos personales (lo controla la herramienta). */
export async function buscarNoticias(consulta: string, cantidad = 5): Promise<ResultadoNoticias> {
  return await juntar([[urlBusqueda(`${consulta} when:7d`), FUENTES.busqueda.medio]], cantidad, 24 * 7);
}

async function juntar(pedidos: [string, string][], cantidad: number, horasMax: number): Promise<ResultadoNoticias> {
  const r = await Promise.allSettled(pedidos.map(([u, m]) => traer(u, m)));
  const listas = r.map((x) => x.status === "fulfilled" ? x.value : []);
  for (const x of r) if (x.status === "rejected") console.error("Noticias:", (x.reason as Error).message);
  // Medios del tema primero (fuente directa), después la búsqueda
  return { titulares: combinar([...listas.slice(1), listas[0]], cantidad, horasMax), fallidas: r.filter((x) => x.status === "rejected").length };
}

/** Titulares para el resumen matutino: uno o dos por tema, hasta `cantidad`. */
export async function titularesDelDia(temas: string[], cantidad = 5): Promise<{ tema: string; titulo: string; medio: string }[]> {
  const validos = temas.filter((t): t is Tema => t in FUENTES.temas).slice(0, cantidad);
  if (!validos.length) return [];
  const porTema = Math.max(1, Math.floor(cantidad / validos.length));
  const r = await Promise.allSettled(validos.map((t) => noticiasDeTema(t, porTema)));
  const res: { tema: string; titulo: string; medio: string }[] = [];
  r.forEach((x, i) => {
    if (x.status === "fulfilled") for (const t of x.value.titulares) res.push({ tema: NOMBRE_TEMA[validos[i]], titulo: t.titulo, medio: t.medio });
  });
  return res.slice(0, cantidad);
}
