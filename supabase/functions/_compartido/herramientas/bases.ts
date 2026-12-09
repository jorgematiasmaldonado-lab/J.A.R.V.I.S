// =====================================================================
// J.A.R.V.I.S. · Herramienta: estado de las bases (Fase 6C · Vigía de las bases)
// Autor: Maldonado Jorge Matias
//
// "Jarvis, ¿alguna base de datos está expuesta?". Solo lectura. Al modelo
// le llegan categorías y cantidades: la app se nombra por su CATEGORÍA en
// Guardián (VENTAS, STOCK…). Nunca el nombre de la app, del proyecto, de
// las tablas ni la clave.
// =====================================================================

import { admin } from "../seguridad.ts";
import type { Herramienta } from "./tipos.ts";

const CATEGORIA: Record<string, string> = {
  gestion: "GESTIÓN", ventas: "VENTAS", stock: "STOCK", tesoreria: "TESORERÍA", flota: "FLOTA",
  personal: "PERSONAL", app: "APP", web: "WEB", otra: "OTRA",
};

export interface FilaBase {
  sitio_id: number; motor: string; estado: string; expuestas: { nombre: string; filas: number }[] | null;
  protegidas: number; vacias: number; errores: number; clave_servicio: boolean; revisado: string | null;
}

export interface FilaSensor {
  sitio_id: number; estado: string; sin_rls: string[] | null; politicas_abiertas: string[] | null; funciones_anon: string[] | null;
  usuarios: number | null; nuevos_24h: number | null;
}

/** Informe sin datos identificatorios. `categorias`: sitio_id → categoría de la app. */
export function informeBases(filas: FilaBase[], categorias: Map<number, string>, ahora = new Date(), sensores: FilaSensor[] = []): Record<string, unknown> {
  const sensorDe = new Map(sensores.map((x) => [x.sitio_id, x]));
  const total: Record<string, number> = {}, vistos: Record<string, number> = {};
  const base = (f: FilaBase) => CATEGORIA[categorias.get(f.sitio_id) ?? ""] ?? "OTRA";
  for (const f of filas) total[base(f)] = (total[base(f)] ?? 0) + 1;
  const etiqueta = (f: FilaBase) => {
    const b = base(f);
    vistos[b] = (vistos[b] ?? 0) + 1;
    return total[b] > 1 ? `${b} ${vistos[b]}` : b;
  };
  const detalle: Record<string, unknown>[] = [];
  for (const f of filas) {
    const nombre = etiqueta(f);
    const sn = sensorDe.get(f.sitio_id);
    const sensorMal = sn && (sn.estado === "alerta" || sn.estado === "aviso");
    if (f.estado !== "alerta" && f.estado !== "aviso" && !sensorMal) continue;
    const exp = f.expuestas ?? [];
    detalle.push({
      app: nombre,
      estado: f.estado === "alerta" ? "ALERTA" : "aviso",
      base: f.motor === "firebase" ? "Firebase" : "Supabase",
      ...(exp.length ? { tablas_abiertas: exp.length, filas_visibles: exp.reduce((t, x) => t + x.filas, 0) } : {}),
      ...(f.clave_servicio ? { clave_de_servicio_publicada: true } : {}),
      ...(sensorMal ? {
        sensor: {
          estado: sn!.estado === "alerta" ? "ALERTA" : "aviso",
          ...(sn!.sin_rls?.length ? { tablas_sin_rls: sn!.sin_rls.length } : {}),
          ...(sn!.politicas_abiertas?.length ? { politicas_abiertas: sn!.politicas_abiertas.length } : {}),
          ...(sn!.funciones_anon?.length ? { funciones_abiertas: sn!.funciones_anon.length } : {}),
          ...(sn!.nuevos_24h ? { usuarios_nuevos_24h: sn!.nuevos_24h } : {}),
        },
      } : {}),
    });
  }
  const ultima = filas.map((f) => f.revisado).filter(Boolean).sort().at(-1);
  const sinDatos = filas.filter((f) => f.estado === "sin_datos").length;
  return {
    apps: filas.length,
    con_base: filas.filter((f) => f.motor !== "ninguna").length,
    cerradas: filas.filter((f) => f.estado === "ok").length,
    con_alerta: filas.filter((f) => f.estado === "alerta").length,
    con_avisos: filas.filter((f) => f.estado === "aviso").length,
    ...(sinDatos ? { sin_poder_probar: sinDatos } : {}),
    ...(sensores.length ? { con_sensor: sensores.filter((x) => x.estado !== "sin_instalar").length, sensores_con_alerta: sensores.filter((x) => x.estado === "alerta").length } : {}),
    ...(ultima ? { revisado_hace_min: Math.max(0, Math.round((ahora.getTime() - new Date(ultima).getTime()) / 60e3)) } : {}),
    ...(detalle.length ? { detalle } : {}),
    nota: "La prueba se hace desde afuera, como un desconocido sin sesión, y solo cuenta filas: nunca las lee. " +
      "Los nombres de las apps y tablas se ven en la pestaña Guardián. Se arregla activando RLS (Supabase) o las reglas de Firestore.",
  };
}

export const estadoBases: Herramienta = {
  nombre: "estado_bases",
  descripcion:
    "Resultado de la prueba de las bases de datos de las apps del usuario desde afuera (cada hora): si alguna tabla o colección " +
    "se puede leer sin iniciar sesión o si alguna página publica una clave de servicio. Usar cuando pregunte si sus bases, " +
    "sus datos o sus apps están expuestos o protegidos, o si hubo usuarios nuevos raros (sensor instalado en cada base).",
  nivel: "lectura",
  estado: "CONSULTANDO VIGÍA DE LAS BASES",
  parametros: { type: "object", properties: {} },
  async ejecutar(_a, ctx) {
    const db = admin();
    const [{ data, error }, { data: apps }, { data: sens }] = await Promise.all([
      db.from("vigia_bases")
        .select("sitio_id, motor, estado, expuestas, protegidas, vacias, errores, clave_servicio, revisado")
        .eq("user_id", ctx.userId).order("sitio_id").limit(100),
      db.from("vigia_sitios").select("id, categoria").eq("user_id", ctx.userId).limit(50),
      db.from("vigia_sensores").select("sitio_id, estado, sin_rls, politicas_abiertas, funciones_anon, usuarios, nuevos_24h").eq("user_id", ctx.userId).limit(50),
    ]);
    if (error) throw new Error("no pude leer el vigía de las bases");
    if (!data?.length) return { apps: 0, nota: "Todavía no hay una prueba de las bases: se hace cada hora." };
    const categorias = new Map(((apps ?? []) as { id: number; categoria: string }[]).map((a) => [a.id, a.categoria]));
    return informeBases(data as FilaBase[], categorias, new Date(), (sens ?? []) as FilaSensor[]);
  },
};
