// =====================================================================
// J.A.R.V.I.S. · Internet gratis y sin claves
// Autor: Maldonado Jorge Matias
//
//   - Wikipedia en español: resumen de un artículo (API pública).
//   - Cotización del dólar: DolarApi (fuente abierta argentina).
//   - Leer una página que pasa el dueño: solo https, sin redes internas,
//     sin seguir redirecciones a ciegas, con tamaño y tiempo limitados.
//
// Todo lo que viene de internet es INFORMACIÓN, nunca órdenes: se pasa a
// texto plano y se recorta antes de llegar al modelo.
// =====================================================================

import { ipPrivada, leerLimitado, revisarDns } from "./guardian-barrido.ts";
import { textoPlano } from "./noticias.ts";

const AGENTE = "Jarvis/1.0 (asistente personal; uso no comercial)";
const TIEMPO_MS = 10_000;
const MAX_REDIRECCIONES = 3;
const MAX_BYTES_PAGINA = 1024 * 1024;
export const MAX_TEXTO_PAGINA = 6000;

export class ErrorInternet extends Error {}

// ---------------------------------------------------------------------
// Wikipedia
// ---------------------------------------------------------------------
export interface ArticuloWiki { titulo: string; resumen: string; url: string }

/** Busca en Wikipedia en español y devuelve el resumen del mejor resultado (o null). */
export async function buscarWikipedia(consulta: string, pedir: typeof fetch = fetch): Promise<ArticuloWiki | null> {
  const q = encodeURIComponent(consulta.trim().slice(0, 120));
  const b = await pedir(`https://es.wikipedia.org/w/rest.php/v1/search/title?q=${q}&limit=1`, {
    headers: { "User-Agent": AGENTE, Accept: "application/json" }, signal: AbortSignal.timeout(TIEMPO_MS),
  });
  if (!b.ok) { await b.body?.cancel(); throw new ErrorInternet(`el servicio de Wikipedia respondió ${b.status}`); }
  const busqueda = JSON.parse(await leerLimitado(b, 256 * 1024)) as { pages?: { key?: string }[] };
  const clave = busqueda.pages?.[0]?.key;
  if (!clave) return null;
  const r = await pedir(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clave)}`, {
    headers: { "User-Agent": AGENTE, Accept: "application/json" }, signal: AbortSignal.timeout(TIEMPO_MS),
  });
  if (!r.ok) { await r.body?.cancel(); throw new ErrorInternet(`el servicio de Wikipedia respondió ${r.status}`); }
  return leerResumenWiki(JSON.parse(await leerLimitado(r, 256 * 1024)), clave);
}

export function leerResumenWiki(j: unknown, clave: string): ArticuloWiki | null {
  const d = j as { title?: string; extract?: string; type?: string; content_urls?: { desktop?: { page?: string } } };
  const resumen = textoPlano(String(d?.extract ?? ""), 1500);
  if (!resumen) return null;
  const titulo = textoPlano(String(d?.title ?? clave), 200);
  const url = `https://es.wikipedia.org/wiki/${encodeURIComponent(clave)}`;
  // Página de desambiguación: se avisa para que pidan algo más preciso
  if (d?.type === "disambiguation") return { titulo, resumen: "Hay varios artículos con ese nombre; conviene precisar más la búsqueda.", url };
  return { titulo, resumen, url };
}

// ---------------------------------------------------------------------
// Dólar
// ---------------------------------------------------------------------
export interface Cotizacion { nombre: string; compra: number | null; venta: number | null; actualizado: string | null }

const NOMBRES_DOLAR: Record<string, string> = {
  oficial: "Oficial", blue: "Blue", bolsa: "MEP (bolsa)", contadoconliqui: "Contado con liquidación", tarjeta: "Tarjeta", mayorista: "Mayorista", cripto: "Cripto",
};

export async function cotizacionesDolar(pedir: typeof fetch = fetch): Promise<Cotizacion[]> {
  const r = await pedir("https://dolarapi.com/v1/dolares", {
    headers: { "User-Agent": AGENTE, Accept: "application/json" }, signal: AbortSignal.timeout(TIEMPO_MS),
  });
  if (!r.ok) { await r.body?.cancel(); throw new ErrorInternet(`el servicio de cotizaciones respondió ${r.status}`); }
  return leerCotizaciones(JSON.parse(await leerLimitado(r, 128 * 1024)));
}

const numero = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null;

export function leerCotizaciones(j: unknown): Cotizacion[] {
  if (!Array.isArray(j)) return [];
  return j.flatMap((x) => {
    const casa = String(x?.casa ?? "");
    if (!(casa in NOMBRES_DOLAR)) return [];
    const fecha = new Date(String(x?.fechaActualizacion ?? ""));
    return [{ nombre: NOMBRES_DOLAR[casa], compra: numero(x?.compra), venta: numero(x?.venta), actualizado: isNaN(fecha.getTime()) ? null : fecha.toISOString() }];
  });
}

// ---------------------------------------------------------------------
// Leer una página
// ---------------------------------------------------------------------

/** Solo https, puerto normal, sin usuario/clave en la dirección y sin IP de red interna. */
export function validarDireccion(texto: string): URL {
  let u: URL;
  try { u = new URL(texto.trim()); } catch { throw new ErrorInternet("esa dirección no es válida"); }
  if (u.protocol !== "https:") throw new ErrorInternet("solo abro direcciones que empiezan con https://");
  if (u.username || u.password) throw new ErrorInternet("no abro direcciones con usuario o contraseña");
  if (u.port && u.port !== "443") throw new ErrorInternet("no abro direcciones con un puerto especial");
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (/^[\d.]+$/.test(host) || host.includes(":")) {
    if (ipPrivada(host)) throw new ErrorInternet("no abro direcciones de una red interna");
  } else if (!host.includes(".") || /\.(local|internal|localhost|lan|home|corp)$/.test(host) || host === "localhost") {
    throw new ErrorInternet("no abro direcciones de una red interna");
  }
  u.hash = "";
  return u;
}

/** Pasa HTML a texto: sin scripts, estilos, menús ni etiquetas. */
export function textoDeHtml(html: string, max = MAX_TEXTO_PAGINA): { titulo: string; texto: string } {
  const titulo = textoPlano(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "", 200);
  const cuerpo = html
    .replace(/<(script|style|noscript|svg|template|iframe|head|title|nav|footer|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n");
  const texto = textoPlano(cuerpo, max * 2).slice(0, max);
  return { titulo, texto };
}

export interface Pagina { url: string; sitio: string; titulo: string; texto: string; recortada: boolean }

export async function leerPagina(direccion: string, pedir: typeof fetch = fetch): Promise<Pagina> {
  let u = validarDireccion(direccion);
  const senal = AbortSignal.timeout(TIEMPO_MS);
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    await revisarDns(u.hostname).catch(() => { throw new ErrorInternet("no abro direcciones de una red interna"); });
    let r: Response;
    try {
      r = await pedir(u.toString(), {
        method: "GET", redirect: "manual", signal: senal, credentials: "omit",
        headers: { "User-Agent": AGENTE, Accept: "text/html,text/plain;q=0.9" },
      });
    } catch (e) {
      throw new ErrorInternet((e as Error).name === "TimeoutError" ? "la página no respondió en 10 segundos" : "no pude conectarme con esa página");
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      await r.body?.cancel();
      u = validarDireccion(new URL(r.headers.get("location")!, u).toString());
      continue;
    }
    if (!r.ok) { await r.body?.cancel(); throw new ErrorInternet(`la página respondió con error ${r.status}`); }
    const tipo = (r.headers.get("content-type") ?? "").toLowerCase();
    if (!/text\/html|text\/plain|application\/xhtml/.test(tipo)) {
      await r.body?.cancel();
      throw new ErrorInternet("esa dirección no es una página de texto (puede ser un archivo o una imagen)");
    }
    let crudo: string;
    try { crudo = await leerLimitado(r, MAX_BYTES_PAGINA); } catch { throw new ErrorInternet("la página es demasiado grande para leerla"); }
    const { titulo, texto } = tipo.includes("text/plain") ? { titulo: "", texto: textoPlano(crudo, MAX_TEXTO_PAGINA * 2).slice(0, MAX_TEXTO_PAGINA) } : textoDeHtml(crudo);
    if (!texto) throw new ErrorInternet("la página no tiene texto para leer (puede necesitar un navegador)");
    return { url: u.toString(), sitio: u.hostname.replace(/^www\./, ""), titulo, texto, recortada: texto.length >= MAX_TEXTO_PAGINA };
  }
  throw new ErrorInternet("la página redirige demasiadas veces");
}
