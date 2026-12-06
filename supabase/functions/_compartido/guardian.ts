// =====================================================================
// J.A.R.V.I.S. · Guardián (Fase 6A): apps del dueño que Jarvis vigila
// Autor: Maldonado Jorge Matias
//
// 6A-1: alta, edición y baja de apps. La dirección se valida estricto
// (https, dominio público, sin usuario ni contraseña) porque en la 6A-2
// el servidor la va a consultar: así no se puede apuntar a la red interna.
// Los nombres de las apps no salen nunca hacia el modelo.
// =====================================================================

import { admin } from "./seguridad.ts";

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

export interface DatosSitio { nombre: string; categoria: CategoriaGuardian; url: string; activo?: boolean }

/** Crea (sin id) o edita (con id) una app vigilada. Devuelve su id. */
export async function guardarSitio(userId: string, datos: DatosSitio, id?: number): Promise<number> {
  const url = normalizarUrl(datos.url);
  const fila = { nombre: datos.nombre.trim(), categoria: datos.categoria, url, activo: datos.activo ?? true };
  const db = admin();
  if (id) {
    const { data, error } = await db.from("vigia_sitios").update(fila).eq("id", id).eq("user_id", userId).select("id");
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
