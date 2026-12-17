// =====================================================================
// J.A.R.V.I.S. · Herramienta: incidentes del Analista (Fase 7A)
// Autor: Maldonado Jorge Matias
//
// estado_incidentes (lectura): "Jarvis, ¿qué está pasando?".
// proponer_medida (sensible, Fase 7B): solo arma la tarjeta Confirmar.
// Al modelo le llegan la CATEGORÍA de la app, los tipos de señal con sus
// textos fijos, la gravedad y la urgencia: nunca el nombre, la dirección,
// el repositorio ni la explicación guardada (que sí tiene el nombre real).
// =====================================================================

import { admin } from "../seguridad.ts";
import { SENALES, type TipoSenal, urgencia } from "../analista.ts";
import { armarPropuestaMedida, ErrorMedida, MEDIDAS } from "../respuesta.ts";
import { CATEGORIA } from "./guardian.ts";
import type { Herramienta } from "./tipos.ts";

export interface FilaIncidente { id: number; activo: string; sitio_id: number | null; tipos: string[]; gravedad: number; creado: string }

/** Etiqueta sin datos identificatorios: categoría de la app, "CÓDIGO" o "JARVIS". */
function etiquetaDe(f: FilaIncidente, categorias: Map<number, string>): string {
  if (f.activo === "jarvis") return "JARVIS";
  if (f.activo.startsWith("repo:")) return "CÓDIGO";
  const c = f.sitio_id != null ? categorias.get(f.sitio_id) : undefined;
  return CATEGORIA[c ?? "otra"] ?? "OTRA";
}

export function informeIncidentes(filas: FilaIncidente[], categorias: Map<number, string>, ahora = new Date()): Record<string, unknown> {
  const incidentes = filas.map((f) => ({
    incidente: f.id,
    app: etiquetaDe(f, categorias),
    gravedad: f.gravedad,
    urgencia: urgencia(f.gravedad),
    senales: f.tipos.filter((t): t is TipoSenal => t in SENALES).map((t) => SENALES[t].texto),
    abierto_hace_horas: Math.max(0, Math.round((ahora.getTime() - new Date(f.creado).getTime()) / 36e5)),
  }));
  return {
    abiertos: incidentes.length,
    incidentes,
    nota: incidentes.length
      ? "El nombre real de cada app, la explicación y los pasos sugeridos están en la pestaña Guardián. Hable de ellas por su categoría."
      : "No hay incidentes abiertos: los vigías no ven señales juntas ni graves.",
  };
}

export const estadoIncidentes: Herramienta = {
  nombre: "estado_incidentes",
  descripcion:
    "Incidentes de seguridad abiertos que detectó el Analista de Jarvis al cruzar las señales de todos los vigías " +
    "(apps, código, bases, sensores y el propio Jarvis), con su gravedad. Usar cuando pregunte qué está pasando, " +
    "si hay algún problema de seguridad o algo urgente en sus sistemas.",
  nivel: "lectura",
  estado: "CONSULTANDO AL ANALISTA",
  parametros: { type: "object", properties: {} },
  async ejecutar(_a, ctx) {
    const db = admin();
    const { data, error } = await db.from("incidentes")
      .select("id, activo, sitio_id, tipos, gravedad, creado").eq("user_id", ctx.userId).eq("estado", "abierto")
      .order("gravedad", { ascending: false }).limit(20);
    if (error) throw new Error("no pude leer los incidentes");
    const filas = (data ?? []) as FilaIncidente[];
    const ids = [...new Set(filas.map((f) => f.sitio_id).filter((x): x is number => x != null))];
    const categorias = new Map<number, string>();
    if (ids.length) {
      const { data: s } = await db.from("vigia_sitios").select("id, categoria").eq("user_id", ctx.userId).in("id", ids);
      for (const x of (s ?? []) as { id: number; categoria: string }[]) categorias.set(x.id, x.categoria);
    }
    return informeIncidentes(filas, categorias);
  },
};

/**
 * Fase 7B · SENSIBLE: el modelo solo PROPONE una medida del catálogo cerrado
 * para un incidente. Se arma la tarjeta Confirmar; nada se ejecuta acá.
 * Al modelo vuelve una etiqueta genérica, nunca el nombre real de la app.
 */
export const proponerMedida: Herramienta = {
  nombre: "proponer_medida",
  descripcion:
    "Propone una medida para un incidente abierto del Analista (número de estado_incidentes). NO la ejecuta: deja una " +
    "tarjeta para que el usuario confirme. Medidas: cerrar_sesiones (registro alterado o accesos rechazados), " +
    "aprobar_version (la app cambió o carga un script nuevo y el cambio es del usuario), silenciar_app (24 h sin avisos de esa app).",
  nivel: "sensible",
  estado: "PREPARANDO MEDIDA",
  parametros: {
    type: "object",
    properties: {
      incidente: { type: "integer", minimum: 1, description: "Número del incidente (campo «incidente» de estado_incidentes)." },
      medida: { type: "string", enum: Object.keys(MEDIDAS), description: "Medida del catálogo." },
    },
    required: ["incidente", "medida"],
  },
  async proponer(a, ctx) {
    try {
      return await armarPropuestaMedida(ctx.userId, a.incidente, a.medida, { etiqueta: `la app del incidente ${a.incidente}` });
    } catch (e) {
      if (e instanceof ErrorMedida) return { nada: `No propongo esa medida: ${e.message}.` };
      throw e;
    }
  },
};
