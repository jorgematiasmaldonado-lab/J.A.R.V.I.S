// =====================================================================
// J.A.R.V.I.S. · Guardián (Fase 6A-2): el barrido de las apps
// Autor: Maldonado Jorge Matias
//
// Cada 15 minutos el reloj visita cada app como un visitante cualquiera
// (sin claves ni cookies) y revisa:
//   - si responde y cuánto tarda (lenta desde 3 segundos);
//   - si la página cambió respecto de la versión aprobada (huella SHA-256);
//   - si carga scripts de un sitio que antes no estaba (señal de intrusión);
//   - si redirige a otro dominio.
// Reglas fijas: Gemini no interviene. Avisa por Telegram después de 2
// barridos seguidos con el mismo problema (el cambio, al primero), un solo
// aviso por problema y otro cuando se normaliza. Lo grave (caída, scripts,
// redirección) a cualquier hora; lo leve (lentitud, cambio) de 8 a 22.
// El mismo problema de la misma app no se vuelve a avisar dentro de la
// espera (24 h lo leve, 3 h lo grave), aunque vaya y venga. Todos los
// avisos de un barrido salen juntos, en un solo mensaje.
// Un cambio se acepta solo si el repositorio tiene una publicación del dueño
// (commit o Pages) posterior a la última versión aprobada, salvo que traiga
// scripts nuevos.
// Seguridad: cada dirección y cada redirección se vuelven a validar; las
// redirecciones a otro dominio NO se siguen; 10 s y 2 MB como máximo.
// =====================================================================

import { sha256Hex } from "./google.ts";
import { githubConfigurado, ultimaPublicacion, ultimosCommits } from "./github.ts";
import { normalizarUrl } from "./guardian.ts";
import { admin, registrarActividad } from "./seguridad.ts";
import { enviar } from "./telegram.ts";
import { utcALocal } from "./tiempo.ts";

export const LENTO_MS = 3000;
export const MAX_BYTES_PAGINA = 2 * 1024 * 1024;
const TIEMPO_MAXIMO_MS = 10_000;
const MAX_REDIRECCIONES = 5;
const VENTANA_PUBLICACION_MS = 60 * 60e3;
const EN_PARALELO = 5;

export type Problema = "caida" | "lento" | "cambio" | "scripts" | "redirige";
const GRAVES = new Set<Problema>(["caida", "scripts", "redirige"]);
/** Barridos seguidos que hacen falta para avisar. */
const UMBRAL: Record<Problema, number> = { caida: 2, lento: 2, cambio: 1, scripts: 2, redirige: 2 };
/** Tiempo en que no se repite el aviso del mismo problema en la misma app. */
export const ESPERA_AVISO_MS = { leve: 24 * 3600e3, grave: 3 * 3600e3 };

// ---------------------------------------------------------------------
// Piezas puras (con pruebas)
// ---------------------------------------------------------------------

/** Mismo sitio: igual dominio o uno es subdominio del otro (miapp.com ↔ www.miapp.com). */
export function mismoSitio(a: string, b: string): boolean {
  return a === b || a.endsWith("." + b) || b.endsWith("." + a);
}

/** Dominios de los scripts externos que carga la página (ordenados, sin repetir). */
export function scriptsExternos(html: string, base: string): string[] {
  const propio = new URL(base).hostname;
  const hosts = new Set<string>();
  for (const m of html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const src = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    try {
      const u = new URL(src, base);
      if (!/^https?:$/.test(u.protocol)) continue;
      const h = u.hostname.toLowerCase();
      if (!mismoSitio(h, propio)) hosts.add(h);
    } catch { /* dirección rota: no es un script que se cargue */ }
    if (hosts.size >= 50) break;
  }
  return [...hosts].sort();
}

/** Huella de la página: espacios normalizados, para no saltar por un salto de línea. */
export async function huellaDe(html: string): Promise<string> {
  return await sha256Hex(html.replace(/\s+/g, " ").trim());
}

/** Versiones aprobadas que se recuerdan (por si la página alterna entre copias). */
export const MAX_HUELLAS_BUENAS = 5;
const MAX_TROZOS = 20_000;

/** Trozos de la página: se corta antes de cada etiqueta. */
export function trozosDe(html: string): string[] {
  return html.replace(/\s+/g, " ").trim().split(/(?=<)/).slice(0, MAX_TROZOS);
}
/** Huella corta (FNV-1a de 32 bits): solo para comparar trozos, no es de seguridad. */
export function huellaCorta(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
/** Huellas cortas distintas de los trozos de la página (para guardar). */
export function partesDe(html: string): string[] {
  return [...new Set(trozosDe(html).map(huellaCorta))].slice(0, MAX_TROZOS);
}
/** Qué cambió respecto de la versión aprobada, en una frase corta. Sin datos de la aprobada: null. */
export function muestraCambio(html: string, partesBuenas: string[] | null | undefined): string | null {
  if (!partesBuenas?.length) return null;
  const buenas = new Set(partesBuenas);
  const trozos = trozosDe(html);
  const nuevos = trozos.filter((t) => !buenas.has(huellaCorta(t)));
  if (nuevos.length) return `${nuevos.length} parte(s) distinta(s); la primera: «${nuevos[0].trim().slice(0, 140)}»`;
  const ahora = new Set(trozos.map(huellaCorta));
  const quitadas = partesBuenas.filter((p) => !ahora.has(p)).length;
  return quitadas ? `se quitaron ${quitadas} parte(s), sin partes nuevas` : "mismas partes, en otro orden";
}
/** ¿Esa huella es una de las versiones aprobadas? */
export function esAprobada(f: Pick<Fila, "huella_buena" | "huellas_buenas">, huella: string | null): boolean {
  return !!huella && (huella === f.huella_buena || (f.huellas_buenas ?? []).includes(huella));
}
/** Suma una versión aprobada al principio de la lista (sin repetir, máx. 5). */
export function sumarAprobada(lista: string[] | null | undefined, huella: string | null | undefined): string[] {
  const l = lista ?? [];
  return huella ? [huella, ...l.filter((h) => h !== huella)].slice(0, MAX_HUELLAS_BUENAS) : l.slice(0, MAX_HUELLAS_BUENAS);
}

/** ¿Es una IP de red privada, local o reservada? (bloquea apuntar adentro por DNS) */
export function ipPrivada(ip: string): boolean {
  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return ipPrivada(x.slice(7));
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80") || x.startsWith("ff");
}

export interface Resultado {
  ok: boolean;
  http: number | null;
  ms: number;
  huella: string | null;
  scripts: string[];
  /** Dominio ajeno al que manda la página, si redirige afuera. */
  redirige: string | null;
  error: string | null;
  /** El HTML leído (no se guarda): para saber qué parte cambió. */
  html?: string;
}

export interface Fila {
  id: number;
  nombre: string;
  url: string;
  repo: string | null;
  estado: string | null;
  problema: Problema | null;
  seguidos: number;
  avisado: Problema | null;
  huella_buena: string | null;
  scripts_buenos: string[] | null;
  /** Últimas versiones aprobadas (la primera es la más nueva). */
  huellas_buenas?: string[] | null;
  /** Huella de la última visita. */
  huella?: string | null;
  /** Cuándo se aprobó la versión buena (ISO). */
  aprobado?: string | null;
  /** Último problema que se avisó de verdad por Telegram, y cuándo. */
  aviso_tipo?: Problema | null;
  aviso_en?: string | null;
  /** Fase 7B: el dueño silenció los avisos de esta app hasta esta hora (con Confirmar). */
  silenciado_hasta?: string | null;
}

export interface Evaluacion {
  cambios: Record<string, unknown>;
  aviso: { texto: string; grave: boolean } | null;
  autoAprobado: boolean;
}

/** Decide el estado nuevo y si hay que avisar. `dia` = entre 08:00 y 22:00. */
export function evaluar(f: Fila, r: Resultado, op: { publicoReciente: boolean; dia: boolean; ahora: Date }): Evaluacion {
  const cambios: Record<string, unknown> = {
    ms: r.ok ? r.ms : null, ultima_revision: op.ahora.toISOString(), huella: r.huella, scripts: r.scripts,
  };
  let huellaBuena = f.huella_buena, scriptsBuenos = f.scripts_buenos ?? [];
  let autoAprobado = false;
  // Primera visita sana: esa es la versión buena
  if (r.ok && !r.redirige && r.huella && !huellaBuena) {
    huellaBuena = r.huella; scriptsBuenos = r.scripts;
    Object.assign(cambios, {
      huella_buena: huellaBuena, scripts_buenos: scriptsBuenos, aprobado: op.ahora.toISOString(),
      huellas_buenas: sumarAprobada([], r.huella), ...(r.html ? { partes_buenas: partesDe(r.html) } : {}),
    });
  }
  const nuevos = r.scripts.filter((s) => !scriptsBuenos.includes(s));

  let problema: Problema | null = null;
  if (r.redirige) problema = "redirige";
  else if (!r.ok) problema = "caida";
  else if (nuevos.length) problema = "scripts";
  else if (r.huella !== huellaBuena && !esAprobada(f, r.huella)) {
    if (op.publicoReciente) {
      autoAprobado = true;
      Object.assign(cambios, {
        huella_buena: r.huella, scripts_buenos: r.scripts, aprobado: op.ahora.toISOString(),
        huellas_buenas: sumarAprobada(sumarAprobada(f.huellas_buenas, f.huella_buena), r.huella),
        ...(r.html ? { partes_buenas: partesDe(r.html), partes_vistas: null } : {}),
      });
    } else problema = "cambio";
  }
  if (!problema && r.ms >= LENTO_MS) problema = "lento";

  const seguidos = problema ? (problema === f.problema ? f.seguidos + 1 : 1) : 0;
  const grave = !!problema && GRAVES.has(problema);
  const estado = !problema ? "ok" : grave && seguidos >= 2 ? "alerta" : "aviso";
  Object.assign(cambios, { problema, seguidos, estado, detalle: detalle(problema, r, nuevos, seguidos) });
  // Hora en que apareció el problema (se conserva mientras siga el mismo)
  if (!problema) cambios.problema_desde = null;
  else if (problema !== f.problema) cambios.problema_desde = op.ahora.toISOString();

  let aviso: Evaluacion["aviso"] = null;
  if (problema && seguidos >= UMBRAL[problema] && f.avisado !== problema && (grave || op.dia)) {
    cambios.avisado = problema;
    if (!yaAvisadoHace(f, problema, op.ahora)) {
      aviso = { texto: textoAviso(f.nombre, problema, r, nuevos), grave };
      Object.assign(cambios, { aviso_tipo: problema, aviso_en: op.ahora.toISOString() });
    }
  } else if (!problema && f.avisado) {
    // Volvió a la normalidad: se avisa si lo que se había avisado era grave o si es de día
    if (GRAVES.has(f.avisado) || op.dia) aviso = { texto: `✅ ${f.nombre} volvió a la normalidad.`, grave: false };
    cambios.avisado = null;
  }
  return { cambios, aviso, autoAprobado };
}

/** ¿Ya se avisó este mismo problema de esta app dentro de la espera? */
export function yaAvisadoHace(f: Pick<Fila, "aviso_tipo" | "aviso_en">, p: Problema, ahora: Date): boolean {
  if (f.aviso_tipo !== p || !f.aviso_en) return false;
  const pasado = ahora.getTime() - new Date(f.aviso_en).getTime();
  return pasado >= 0 && pasado < (GRAVES.has(p) ? ESPERA_AVISO_MS.grave : ESPERA_AVISO_MS.leve);
}

/**
 * ¿Hay una publicación posterior a la versión aprobada? Sin fecha de aprobación,
 * vale la de la última hora. Fechas futuras o rotas no cuentan.
 */
export function publicadoDespues(fechas: (string | null | undefined)[], aprobado: string | null | undefined, ahora: Date): boolean {
  const desde = aprobado ? new Date(aprobado).getTime() : ahora.getTime() - VENTANA_PUBLICACION_MS;
  return fechas.some((f) => {
    const t = f ? new Date(f).getTime() : NaN;
    return Number.isFinite(t) && t > desde && t <= ahora.getTime() + 60e3;
  });
}

/** Junta los avisos de un barrido en mensajes que entren en Telegram (máx. 3900 caracteres). */
export function juntarAvisos(textos: string[], max = 3900): string[] {
  const mensajes: string[] = [];
  let actual = "";
  for (const t of textos) {
    const parte = t.slice(0, max);
    if (actual && actual.length + 2 + parte.length > max) { mensajes.push(actual); actual = ""; }
    actual = actual ? actual + "\n\n" + parte : parte;
  }
  if (actual) mensajes.push(actual);
  return mensajes;
}

function detalle(p: Problema | null, r: Resultado, nuevos: string[], seguidos: number): string | null {
  const verificando = seguidos < 2 && p !== "cambio" ? " (verificando)" : "";
  switch (p) {
    case "caida": return `no responde: ${r.error ?? "sin respuesta"}${verificando}`.slice(0, 300);
    case "redirige": return `redirige a otro sitio: ${r.redirige}${verificando}`.slice(0, 300);
    case "scripts": return `script de un sitio nuevo: ${nuevos.join(", ")}${verificando}`.slice(0, 300);
    case "cambio": return "la página cambió sin una publicación suya";
    case "lento": return `responde lento: ${r.ms} ms${verificando}`;
    default: return null;
  }
}

function textoAviso(nombre: string, p: Problema, r: Resultado, nuevos: string[]): string {
  switch (p) {
    case "caida":
      return `🔴 Guardián: ${nombre} no responde (${r.error ?? "sin respuesta"}).\n` +
        "Qué hacer: abra la dirección. Si está en GitHub Pages, revise la pestaña Actions del repositorio y el estado de GitHub.";
    case "redirige":
      return `🔴 Guardián: ${nombre} manda a otro sitio: ${r.redirige}.\n` +
        "Qué hacer: si no lo configuró usted, revise el último cambio del repositorio y cambie la contraseña de GitHub.";
    case "scripts":
      return `🔴 Guardián: ${nombre} carga un script de un sitio nuevo: ${nuevos.join(", ")}.\n` +
        "Qué hacer: revise el último cambio del repositorio. Si no fue usted, cambie la contraseña de GitHub y revierta el cambio. " +
        "Si fue usted, toque «Aprobar esta versión» en Guardián.";
    case "cambio":
      return `🟡 Guardián: ${nombre} cambió y no encontré una publicación suya en GitHub.\n` +
        "Qué hacer: mírela. Si está bien, toque «Aprobar esta versión» en Guardián.";
    case "lento":
      return `🟡 Guardián: ${nombre} responde lento (${r.ms} ms).\n` +
        "Suele ser pasajero. Si sigue así, revise el servicio donde está publicada.";
  }
}

// ---------------------------------------------------------------------
// La visita
// ---------------------------------------------------------------------

/** Si el entorno permite consultar el DNS, rechaza dominios que apunten a la red interna. */
export async function revisarDns(host: string): Promise<void> {
  const resolver = (Deno as unknown as { resolveDns?: (h: string, t: string) => Promise<string[]> }).resolveDns;
  if (!resolver) return;
  for (const tipo of ["A", "AAAA"]) {
    let ips: string[] = [];
    try { ips = await resolver(host, tipo); } catch { /* sin registros o sin permiso: decide el pedido */ }
    if (ips.some(ipPrivada)) throw new Error("el dominio apunta a una red interna");
  }
}

export async function leerLimitado(r: Response, max = MAX_BYTES_PAGINA): Promise<string> {
  const lector = r.body?.getReader();
  if (!lector) return "";
  const partes: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > max) { await lector.cancel(); throw new Error(`la página pesa más de ${Math.round(max / 1048576)} MB`); }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { todo.set(p, i); i += p.length; }
  return new TextDecoder().decode(todo);
}

/** Visita una app. Nunca lanza: los problemas vuelven en el resultado. */
export async function visitar(url: string, pedir: typeof fetch = fetch): Promise<Resultado> {
  const inicio = performance.now();
  const ms = () => Math.round(performance.now() - inicio);
  const original = new URL(url).hostname;
  const senal = AbortSignal.timeout(TIEMPO_MAXIMO_MS);
  let actual = url;
  try {
    for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
      actual = normalizarUrl(actual);
      await revisarDns(new URL(actual).hostname);
      const r = await pedir(actual, {
        method: "GET", redirect: "manual", signal: senal, credentials: "omit",
        headers: { "User-Agent": "Jarvis-Guardian/1.0 (vigilancia del propio dueño)", Accept: "text/html,*/*;q=0.5" },
      });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        await r.body?.cancel();
        const destino = new URL(r.headers.get("location")!, actual);
        if (!mismoSitio(destino.hostname.toLowerCase(), original)) {
          return { ok: false, http: r.status, ms: ms(), huella: null, scripts: [], redirige: destino.hostname.toLowerCase(), error: null };
        }
        actual = destino.toString();
        continue;
      }
      if (!r.ok) {
        await r.body?.cancel();
        return { ok: false, http: r.status, ms: ms(), huella: null, scripts: [], redirige: null, error: `HTTP ${r.status}` };
      }
      const html = await leerLimitado(r);
      return { ok: true, http: r.status, ms: ms(), huella: await huellaDe(html), scripts: scriptsExternos(html, actual), redirige: null, error: null, html };
    }
    return { ok: false, http: null, ms: ms(), huella: null, scripts: [], redirige: null, error: "demasiadas redirecciones" };
  } catch (e) {
    const m = (e as Error).name === "TimeoutError" ? "no respondió en 10 segundos" : (e as Error).message.slice(0, 120);
    return { ok: false, http: null, ms: ms(), huella: null, scripts: [], redirige: null, error: m };
  }
}

// ---------------------------------------------------------------------
// El barrido completo
// ---------------------------------------------------------------------

/** ¿Hubo un commit o una publicación de Pages después de la versión aprobada? (si no se puede saber: no) */
async function publicoReciente(repo: string | null, aprobado: string | null | undefined, ahora: Date): Promise<boolean> {
  if (!repo || !githubConfigurado()) return false;
  try {
    const [commits, pages] = await Promise.all([ultimosCommits(repo, 1), ultimaPublicacion(repo).catch(() => null)]);
    return publicadoDespues([commits[0]?.fecha, pages?.fecha], aprobado, ahora);
  } catch {
    return false;
  }
}

export interface ResumenBarrido { revisadas: number; ok: number; avisos: number; alertas: number; enviados: number; aprobadas_solas: number }

export async function barrer(
  userId: string, op: { chatId: number | null; zona: string; ahora?: Date; pedir?: typeof fetch },
): Promise<ResumenBarrido> {
  const db = admin();
  const ahora = op.ahora ?? new Date();
  const hora = utcALocal(ahora, op.zona).hora;
  const dia = hora >= "08:00" && hora < "22:00";
  const { data, error } = await db.from("vigia_sitios")
    .select("id, nombre, url, repo, estado, problema, seguidos, avisado, huella, huella_buena, huellas_buenas, scripts_buenos, aprobado, aviso_tipo, aviso_en, silenciado_hasta")
    .eq("user_id", userId).eq("activo", true).order("id").limit(50);
  if (error) throw new Error("leer apps vigiladas: " + error.message);
  const filas = (data ?? []) as Fila[];
  const resumen: ResumenBarrido = { revisadas: filas.length, ok: 0, avisos: 0, alertas: 0, enviados: 0, aprobadas_solas: 0 };

  const pendientes: { f: Fila; texto: string }[] = [];
  const una = async (f: Fila) => {
    const r = await visitar(f.url, op.pedir);
    const cambio = r.ok && !!f.huella_buena && !esAprobada(f, r.huella);
    const ev = evaluar(f, r, { publicoReciente: cambio ? await publicoReciente(f.repo, f.aprobado, ahora) : false, dia, ahora });
    // Qué parte cambió: se compara con los trozos de la versión aprobada y se guardan los de esta,
    // por si el dueño la aprueba
    if (ev.cambios.problema === "cambio" && r.html) {
      const { data: g } = await db.from("vigia_sitios").select("partes_buenas").eq("id", f.id).eq("user_id", userId).maybeSingle();
      const m = muestraCambio(r.html, g?.partes_buenas as string[] | null);
      if (m) ev.cambios.detalle = `la página cambió sin una publicación suya · ${m}`.slice(0, 300);
      if (r.huella !== f.huella) ev.cambios.partes_vistas = partesDe(r.html);
    }
    // Condición sobre la fila leída: si el dueño la editó o aprobó mientras tanto, no se pisa
    let q = db.from("vigia_sitios").update(ev.cambios).eq("id", f.id).eq("user_id", userId).eq("url", f.url);
    q = f.aprobado ? q.eq("aprobado", f.aprobado) : q.is("aprobado", null);
    const { error: e } = await q;
    if (e) throw new Error("guardar barrido: " + e.message);
    const estado = ev.cambios.estado;
    if (estado === "ok") resumen.ok++; else if (estado === "alerta") resumen.alertas++; else resumen.avisos++;
    if (ev.autoAprobado) resumen.aprobadas_solas++;
    // Silenciada por el dueño (Fase 7B): se sigue revisando y anotando, pero no se manda el aviso
    const silenciada = !!f.silenciado_hasta && new Date(f.silenciado_hasta) > ahora;
    if (ev.aviso && op.chatId && !silenciada) pendientes.push({ f, texto: ev.aviso.texto });
  };
  for (let i = 0; i < filas.length; i += EN_PARALELO) await Promise.all(filas.slice(i, i + EN_PARALELO).map(una));

  // Todos los avisos del barrido en un solo mensaje (Telegram frena las ráfagas)
  if (pendientes.length && op.chatId) {
    const mensajes = juntarAvisos(pendientes.map((p) => p.texto));
    let salieron = 0;
    for (const m of mensajes) {
      try { await enviar(op.chatId, m); salieron++; } catch (x) {
        console.error("guardián: aviso no enviado:", (x as Error).message);
        break;
      }
    }
    if (salieron === mensajes.length) resumen.enviados = pendientes.length;
    else {
      // Si no salió todo, se deja como estaba y se vuelve a intentar en el próximo barrido
      // (puede repetirse alguno que ya llegó; es preferible a perder un aviso)
      for (const { f } of pendientes) {
        await db.from("vigia_sitios").update({ avisado: f.avisado ?? null, aviso_tipo: f.aviso_tipo ?? null, aviso_en: f.aviso_en ?? null })
          .eq("id", f.id).eq("user_id", userId);
      }
    }
  }

  // Sin nombres ni direcciones en la auditoría: solo cantidades
  await registrarActividad(userId, {
    tipo: "guardian", herramienta: "barrido", canal: "reloj", ok: resumen.alertas === 0, resultado: resumen,
  });
  return resumen;
}
