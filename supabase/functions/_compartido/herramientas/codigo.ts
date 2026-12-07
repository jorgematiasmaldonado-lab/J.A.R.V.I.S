// =====================================================================
// J.A.R.V.I.S. · Herramienta: estado del código (Fase 6B · Vigía del código)
// Autor: Maldonado Jorge Matias
//
// "Jarvis, ¿hay algún problema de seguridad en mis repositorios?". Solo
// lectura. Al modelo le llegan categorías y cantidades: el repositorio se
// nombra por la CATEGORÍA de su app en Guardián (VENTAS, STOCK…) o como
// "REPOSITORIO n". Nunca el nombre, el paquete, la regla ni la clave.
// =====================================================================

import { admin } from "../seguridad.ts";
import type { Herramienta } from "./tipos.ts";

const CATEGORIA: Record<string, string> = {
  gestion: "GESTIÓN", ventas: "VENTAS", stock: "STOCK", tesoreria: "TESORERÍA", flota: "FLOTA",
  personal: "PERSONAL", app: "APP", web: "WEB", otra: "OTRA",
};

export interface FilaCodigo {
  repo: string; privado: boolean; estado: string; claves: number; libs_criticas: number; libs_altas: number; libs_otras: number;
  codigo_graves: number; codigo_otros: number; fuentes: Record<string, string> | null; revisado: string | null;
}

/** Informe sin datos identificatorios. `categorias`: repo → categoría de su app en Guardián. */
export function informeCodigo(filas: FilaCodigo[], categorias: Map<string, string>, ahora = new Date()): Record<string, unknown> {
  // Etiqueta por categoría; las repetidas se numeran ("VENTAS 2"); sin app: "REPOSITORIO n"
  const total: Record<string, number> = {}, vistos: Record<string, number> = {};
  const base = (f: FilaCodigo) => categorias.has(f.repo) ? (CATEGORIA[categorias.get(f.repo)!] ?? "OTRA") : "REPOSITORIO";
  for (const f of filas) total[base(f)] = (total[base(f)] ?? 0) + 1;
  const etiqueta = (f: FilaCodigo) => {
    const b = base(f);
    vistos[b] = (vistos[b] ?? 0) + 1;
    return b === "REPOSITORIO" || total[b] > 1 ? `${b} ${vistos[b]}` : b;
  };
  const conProblemas: Record<string, unknown>[] = [];
  for (const f of filas) {
    const nombre = etiqueta(f);
    if (f.estado !== "alerta" && f.estado !== "aviso") continue;
    conProblemas.push({
      repositorio: nombre,
      ...(f.privado ? { privado: true } : {}),
      estado: f.estado === "alerta" ? "ALERTA" : "aviso",
      ...(f.claves ? { claves_expuestas: f.claves } : {}),
      ...(f.libs_criticas + f.libs_altas + f.libs_otras
        ? { librerias_con_fallas: { criticas: f.libs_criticas, altas: f.libs_altas, otras: f.libs_otras } }
        : {}),
      ...(f.codigo_graves + f.codigo_otros ? { avisos_de_codigo: { graves: f.codigo_graves, otros: f.codigo_otros } } : {}),
    });
  }
  const ultima = filas.map((f) => f.revisado).filter(Boolean).sort().at(-1);
  const sinPermiso = filas.some((f) => Object.values(f.fuentes ?? {}).includes("sin_permiso"));
  const sinDatos = filas.filter((f) => f.estado === "sin_datos").length;
  return {
    repositorios: filas.length,
    sin_avisos: filas.filter((f) => f.estado === "ok").length,
    con_alerta: filas.filter((f) => f.estado === "alerta").length,
    con_avisos: filas.filter((f) => f.estado === "aviso").length,
    ...(sinDatos ? { sin_revision_activada: sinDatos } : {}),
    ...(ultima ? { revisado_hace_min: Math.max(0, Math.round((ahora.getTime() - new Date(ultima).getTime()) / 60e3)) } : {}),
    ...(conProblemas.length ? { detalle: conProblemas } : {}),
    ...(sinPermiso ? { falta: "al token de GitHub le faltan permisos de lectura de los avisos de seguridad" } : {}),
    nota: "Los nombres de los repositorios se ven en la pestaña Guardián. Una clave expuesta se revoca en el servicio que la emitió; " +
      "las librerías y el código los arregla el dueño con Claude Code.",
  };
}

export const estadoCodigo: Herramienta = {
  nombre: "estado_codigo",
  descripcion:
    "Avisos de seguridad del código del usuario en GitHub (revisados cada hora): claves expuestas, librerías con fallas " +
    "conocidas y código riesgoso. Usar cuando pregunte si sus repositorios, su código o sus proyectos tienen problemas de seguridad.",
  nivel: "lectura",
  estado: "CONSULTANDO VIGÍA DEL CÓDIGO",
  parametros: { type: "object", properties: {} },
  async ejecutar(_a, ctx) {
    const db = admin();
    const [{ data, error }, { data: apps }] = await Promise.all([
      db.from("vigia_codigo")
        .select("repo, privado, estado, claves, libs_criticas, libs_altas, libs_otras, codigo_graves, codigo_otros, fuentes, revisado")
        .eq("user_id", ctx.userId).order("repo").limit(100),
      db.from("vigia_sitios").select("repo, categoria").eq("user_id", ctx.userId).not("repo", "is", null).limit(50),
    ]);
    if (error) throw new Error("no pude leer el vigía del código");
    if (!data?.length) return { repositorios: 0, nota: "Todavía no hay una revisión del código: se hace cada hora." };
    const categorias = new Map(((apps ?? []) as { repo: string; categoria: string }[]).map((a) => [a.repo, a.categoria]));
    return informeCodigo(data as FilaCodigo[], categorias);
  },
};
