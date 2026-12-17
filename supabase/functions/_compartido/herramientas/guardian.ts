// =====================================================================
// J.A.R.V.I.S. · Herramienta: estado del Guardián (Fase 6A-2)
// Autor: Maldonado Jorge Matias
//
// "Jarvis, ¿cómo están mis apps?". Solo lectura. Al modelo le llegan la
// CATEGORÍA de cada app (GESTIÓN, VENTAS…), su estado y hace cuánto se
// revisó: nunca el nombre, la dirección, el repositorio ni el detalle.
// =====================================================================

import { admin } from "../seguridad.ts";
import type { Herramienta } from "./tipos.ts";

export const CATEGORIA: Record<string, string> = {
  gestion: "GESTIÓN", ventas: "VENTAS", stock: "STOCK", tesoreria: "TESORERÍA", flota: "FLOTA",
  personal: "PERSONAL", app: "APP", web: "WEB", otra: "OTRA",
};
const PROBLEMA: Record<string, string> = {
  caida: "no responde", lento: "responde lento", cambio: "cambió sin una publicación del dueño",
  scripts: "carga un script de un sitio nuevo (posible intrusión)", redirige: "redirige a otro sitio (posible intrusión)",
};

interface FilaGuardian { categoria: string; activo: boolean; estado: string | null; problema: string | null; ms: number | null; ultima_revision: string | null }

/** Arma el informe sin datos identificatorios. Las categorías repetidas se numeran: "VENTAS 2". */
export function informeGuardian(filas: FilaGuardian[], ahora = new Date()): Record<string, unknown> {
  const vistos: Record<string, number> = {};
  const total: Record<string, number> = {};
  for (const f of filas) total[f.categoria] = (total[f.categoria] ?? 0) + 1;
  const apps = filas.map((f) => {
    vistos[f.categoria] = (vistos[f.categoria] ?? 0) + 1;
    const etiqueta = (CATEGORIA[f.categoria] ?? "OTRA") + (total[f.categoria] > 1 ? ` ${vistos[f.categoria]}` : "");
    return {
      app: etiqueta,
      estado: !f.activo ? "en pausa" : !f.estado ? "esperando el primer barrido" : f.estado === "ok" ? "en línea" : f.estado === "alerta" ? "ALERTA" : "aviso",
      ...(f.activo && f.problema ? { problema: PROBLEMA[f.problema] ?? f.problema } : {}),
      ...(f.activo && f.estado === "ok" && f.ms != null ? { respuesta_ms: f.ms } : {}),
      ...(f.ultima_revision ? { revisada_hace_min: Math.max(0, Math.round((ahora.getTime() - new Date(f.ultima_revision).getTime()) / 60e3)) } : {}),
    };
  });
  const activas = filas.filter((f) => f.activo);
  return {
    vigiladas: activas.length,
    en_linea: activas.filter((f) => f.estado === "ok").length,
    alertas: activas.filter((f) => f.estado === "alerta").length,
    avisos: activas.filter((f) => f.estado === "aviso").length,
    apps,
    nota: "Los nombres reales de las apps se ven en la pestaña Guardián. Hable de ellas por su categoría.",
  };
}

export const estadoGuardian: Herramienta = {
  nombre: "estado_guardian",
  descripcion:
    "Estado de las apps del usuario que vigila el Guardián de Jarvis (cada 15 minutos): en línea, lentas, caídas o con " +
    "posible intrusión. Usar cuando pregunte cómo están sus apps, sistemas o páginas.",
  nivel: "lectura",
  estado: "CONSULTANDO GUARDIÁN",
  parametros: { type: "object", properties: {} },
  async ejecutar(_a, ctx) {
    const { data, error } = await admin().from("vigia_sitios")
      .select("categoria, activo, estado, problema, ms, ultima_revision").eq("user_id", ctx.userId).order("id").limit(50);
    if (error) throw new Error("no pude leer el Guardián");
    if (!data?.length) return { vigiladas: 0, nota: "Todavía no cargó apps en la pestaña Guardián." };
    return informeGuardian(data as FilaGuardian[]);
  },
};
