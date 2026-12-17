// =====================================================================
// J.A.R.V.I.S. · Guardián (Fase 6A): apps del dueño que Jarvis vigila
// Autor: Maldonado Jorge Matias
//
// 6A-1: alta, edición y baja de apps. La dirección se valida estricto
// (https, dominio público, sin usuario ni contraseña) porque en la 6A-2
// el servidor la va a consultar: así no se puede apuntar a la red interna.
// Los nombres de las apps no salen nunca hacia el modelo.
// =====================================================================

import { datosRepo, ErrorGitHub, githubConfigurado, REPO_VALIDO } from "./github.ts";
import { admin } from "./seguridad.ts";
import { partesDe, sumarAprobada, visitar } from "./guardian-barrido.ts";

export const CATEGORIAS_GUARDIAN = ["gestion", "ventas", "stock", "tesoreria", "flota", "personal", "app", "web", "otra"] as const;
export type CategoriaGuardian = typeof CATEGORIAS_GUARDIAN[number];
export const MAX_SITIOS = 30;

export class ErrorGuardian extends Error {
  constructor(public codigo: "url_invalida" | "duplicado" | "limite" | "no_existe", mensaje: string) {
    super(mensaje);
  }
}

/** Dominios que nunca se vigilan: son internos o de prueba. */
const SUFIJOS_INTERNOS = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".test", ".invalid", ".example", ".onion", ".arpa"];

/**
 * Normaliza y valida la dirección de una app.
 * Devuelve la URL limpia (sin #fragmento) o lanza ErrorGuardian("url_invalida").
 */
export function normalizarUrl(texto: string): string {
  const malo = (m: string): never => {
    throw new ErrorGuardian("url_invalida", m);
  };
  let u: URL;
  try {
    u = new URL(texto.trim());
  } catch {
    return malo("la dirección no es válida");
  }
  if (u.protocol !== "https:") malo("la dirección tiene que empezar con https://");
  if (u.username || u.password) malo("la dirección no puede llevar usuario ni contraseña");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".")) malo("use el dominio completo (por ejemplo, miapp.github.io)");
  if (/^[0-9.]+$/.test(host) || host.startsWith("[")) malo("use un dominio, no una dirección IP");
  if (host === "localhost" || SUFIJOS_INTERNOS.some((s) => host.endsWith(s))) malo("ese dominio es interno: no se puede vigilar");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || host.split(".").some((p) => !p || p.startsWith("-") || p.endsWith("-"))) {
    malo("el dominio tiene caracteres no permitidos");
  }
  if (!/^[a-z]{2,}$|^xn--[a-z0-9-]+$/.test(host.split(".").pop()!)) malo("el dominio no termina en una extensión válida");
  if (u.port && u.port !== "443") malo("solo se vigila el puerto normal de https");
  u.hash = "";
  u.hostname = host;
  const limpia = u.toString();
  if (limpia.length > 300) malo("la dirección es demasiado larga");
  return limpia;
}

export interface DatosSitio { nombre: string; categoria: CategoriaGuardian; url: string; activo?: boolean; repo?: string | null; registro_abierto?: boolean }

/** Columnas del barrido: se borran cuando cambia la dirección (es otra app). */
const SIN_BARRIDO = {
  estado: null, ms: null, ultima_revision: null, detalle: null, huella: null, scripts: null,
  huella_buena: null, scripts_buenos: null, problema: null, problema_desde: null, seguidos: 0, avisado: null, aprobado: null,
  aviso_tipo: null, aviso_en: null, huellas_buenas: [], partes_buenas: null, partes_vistas: null,
};

/** "dueño/repo", o también la dirección https://github.com/dueño/repo. Vacío = sin repositorio. */
export function normalizarRepo(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim().replace(/^https:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  if (!t) return null;
  if (!REPO_VALIDO.test(t) || t.length > 140) throw new ErrorGuardian("url_invalida", "el repositorio va como dueño/nombre (por ejemplo, usuario/mi-app)");
  return t;
}

/**
 * Nombre exacto del repositorio según GitHub (mayúsculas, dueño y nombre nuevo si se renombró).
 * Si no existe, lo dice; si GitHub no responde o no está configurado, queda como se escribió.
 */
export async function repoCanonico(repo: string | null, leer = datosRepo): Promise<string | null> {
  if (!repo || !githubConfigurado()) return repo;
  try {
    const d = await leer(repo);
    if (!d) throw new ErrorGuardian("url_invalida", `no encuentro el repositorio ${repo} en GitHub: revise el dueño y el nombre`);
    return d.repo;
  } catch (e) {
    if (e instanceof ErrorGitHub) return repo;
    throw e;
  }
}

/**
 * Si se pegó la dirección del REPOSITORIO (github.com/dueño/repo), la cambia
 * por la de la app publicada en GitHub Pages (dueño.github.io/repo/).
 * Vigilar github.com no sirve: GitHub cambia su propia página varias veces por día.
 * Devuelve también el repositorio, para aprobar solo los cambios que publique el dueño.
 */
export function direccionPublicada(url: string): { url: string; repo: string | null } {
  const u = new URL(url);
  if (u.hostname !== "github.com" && u.hostname !== "www.github.com") return { url, repo: null };
  const [dueno, repo] = u.pathname.split("/").filter(Boolean);
  if (!dueno || !repo || !REPO_VALIDO.test(`${dueno}/${repo}`)) {
    throw new ErrorGuardian("url_invalida", "esa es una página de GitHub: ponga la dirección donde está publicada la app (por ejemplo, usuario.github.io/mi-app/)");
  }
  const nombre = repo.replace(/\.git$/i, "");
  return { url: `https://${dueno.toLowerCase()}.github.io/${nombre}/`, repo: `${dueno}/${nombre}` };
}

/** Crea (sin id) o edita (con id) una app vigilada. Devuelve su id. */
export async function guardarSitio(userId: string, datos: DatosSitio, id?: number): Promise<number> {
  const publicada = direccionPublicada(normalizarUrl(datos.url));
  const url = publicada.url;
  const repo = await repoCanonico(normalizarRepo(datos.repo) ?? publicada.repo);
  const fila = {
    nombre: datos.nombre.trim(), categoria: datos.categoria, url, activo: datos.activo ?? true, repo,
    ...(datos.registro_abierto === undefined ? {} : { registro_abierto: datos.registro_abierto }),
  };
  const db = admin();
  if (id) {
    const { data: antes } = await db.from("vigia_sitios").select("url").eq("id", id).eq("user_id", userId).maybeSingle();
    if (!antes) throw new ErrorGuardian("no_existe", "esa app ya no existe");
    const { data, error } = await db.from("vigia_sitios").update(antes.url === url ? fila : { ...fila, ...SIN_BARRIDO })
      .eq("id", id).eq("user_id", userId).select("id");
    if (error?.code === "23505") throw new ErrorGuardian("duplicado", "esa dirección ya está vigilada");
    if (error) throw new Error("editar sitio: " + error.message);
    if (!data?.length) throw new ErrorGuardian("no_existe", "esa app ya no existe");
    return id;
  }
  const { count, error: e1 } = await db.from("vigia_sitios").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (e1) throw new Error("contar sitios: " + e1.message);
  if ((count ?? 0) >= MAX_SITIOS) throw new ErrorGuardian("limite", `se pueden vigilar hasta ${MAX_SITIOS} apps`);
  const { data, error } = await db.from("vigia_sitios").insert({ ...fila, user_id: userId }).select("id").single();
  if (error?.code === "23505") throw new ErrorGuardian("duplicado", "esa dirección ya está vigilada");
  if (error) throw new Error("crear sitio: " + error.message);
  return data.id as number;
}

export async function borrarSitio(userId: string, id: number): Promise<boolean> {
  const { data, error } = await admin().from("vigia_sitios").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw new Error("borrar sitio: " + error.message);
  return !!data?.length;
}

/** "Aprobar esta versión": lo que se ve ahora pasa a ser la versión buena. */
export async function aprobarSitio(userId: string, id: number): Promise<boolean> {
  const db = admin();
  const { data: f } = await db.from("vigia_sitios")
    .select("url, huella, scripts, problema, huella_buena, huellas_buenas, partes_vistas").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!f) throw new ErrorGuardian("no_existe", "esa app ya no existe");
  if (!f.huella) return false; // todavía no hay una visita sana para aprobar
  // Los trozos de la versión aprobada (para mostrar qué cambia la próxima vez).
  // Si no se guardaron en el barrido, se lee la página ahora y se usan solo si es la misma versión.
  let partes = (f.partes_vistas as string[] | null) ?? null;
  if (!partes?.length) {
    const r = await visitar(f.url).catch(() => null);
    partes = r?.html && r.huella === f.huella ? partesDe(r.html) : null;
  }
  const { error } = await db.from("vigia_sitios").update({
    huella_buena: f.huella, scripts_buenos: f.scripts ?? [], aprobado: new Date().toISOString(),
    huellas_buenas: sumarAprobada(sumarAprobada(f.huellas_buenas, f.huella_buena), f.huella),
    partes_vistas: null, ...(partes?.length ? { partes_buenas: partes } : {}),
    ...(["cambio", "scripts"].includes(f.problema) ? { problema: null, problema_desde: null, seguidos: 0, estado: "ok", detalle: null, avisado: null } : {}),
  }).eq("id", id).eq("user_id", userId);
  if (error) throw new Error("aprobar sitio: " + error.message);
  return true;
}
