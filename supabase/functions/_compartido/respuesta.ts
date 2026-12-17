// =====================================================================
// J.A.R.V.I.S. · Agente de Respuesta (Fase 7B)
// Autor: Maldonado Jorge Matias
//
// Para cada incidente del Analista:
//   1. MANUALES: pasos fijos por tipo de señal (escritos acá, no por la IA).
//   2. MEDIDAS: un catálogo CERRADO de tres acciones que Jarvis puede
//      proponer. Ninguna se ejecuta sola: se arma una tarjeta Confirmar y
//      recién cuando el dueño la toca corre el ejecutor «medida_incidente»
//      (confirmaciones.ts), que vuelve a validar todo contra la base.
//        cerrar_sesiones  → el botón de pánico (registro alterado o accesos)
//        aprobar_version  → «Aprobar esta versión» (cambio o script nuevo)
//        silenciar_app    → 24 h sin avisos de esa app (incidentes de una app)
// El texto del incidente nunca decide nada: la medida se elige del
// catálogo y se valida con los tipos guardados por el servidor.
// =====================================================================

import type { TipoSenal } from "./analista.ts";
import type { Propuesta } from "./confirmaciones.ts";
import { admin } from "./seguridad.ts";

export const MANUALES: Record<TipoSenal, string[]> = {
  registro_alterado: [
    "No borre nada del registro.",
    "Compare con los códigos del registro que le llegaron por Telegram.",
    "Si no fue usted, cierre todas las sesiones y cambie la contraseña de la base en Supabase.",
  ],
  clave_servicio: [
    "En Supabase, cree una clave de servicio nueva y anule la anterior.",
    "Saque la clave del código de la página y vuelva a publicar.",
    "Revise si alguien cambió o borró datos.",
  ],
  clave_expuesta: [
    "Anule esa clave en el servicio que la dio y cree una nueva.",
    "Guarde la nueva solo en los secretos del servidor, nunca en el código.",
    "Después cierre el aviso en GitHub.",
  ],
  scripts: [
    "Abra la página y fíjese si el script nuevo lo agregó usted.",
    "Si no lo reconoce, vuelva a publicar la última versión buena y cambie la contraseña de GitHub.",
    "Apruebe la versión solo si el cambio es suyo.",
  ],
  redirige: [
    "No entre al sitio de destino.",
    "Revise la configuración del dominio y de la publicación.",
    "Cambie la contraseña de GitHub y active la verificación en dos pasos.",
  ],
  tabla_expuesta: [
    "Active RLS en las tablas abiertas.",
    "Agregue políticas que pidan iniciar sesión.",
    "Toque «⟳ REVISAR» para confirmar que quedó cerrada.",
  ],
  sensor_alerta: [
    "Mire el detalle del sensor en la lista de bases.",
    "Si hay usuarios nuevos que no reconoce, bórrelos en Supabase.",
    "Cierre las tablas o permisos abiertos.",
  ],
  codigo_grave: [
    "Abra el aviso en GitHub, en la pestaña Security, y lea la sugerencia.",
    "Pídale a Claude Code que lo corrija en una rama aparte.",
  ],
  caida: [
    "Abra la app desde el celular para confirmar.",
    "Revise el estado del servicio donde está publicada.",
    "Si sigue caída, mire el último cambio publicado.",
  ],
  lib_critica: [
    "Pídale a Claude Code que actualice la librería en una rama aparte.",
    "Pruebe la vista previa y después pásela a main.",
  ],
  accesos_rechazados: [
    "Si no fue usted, cierre todas las sesiones.",
    "Cambie la contraseña de su correo.",
    "Revise la pestaña Actividad.",
  ],
  lib_alta: ["Programe con Claude Code la actualización de la librería."],
  cambio: [
    "Si publicó algo usted, apruebe la versión.",
    "Si no publicó nada, revise el último cambio en GitHub.",
  ],
  lento: ["Si dura más de un día, revise el servicio donde está publicada."],
};

export const MEDIDAS = {
  cerrar_sesiones: "Cerrar todas las sesiones de Jarvis (botón de pánico)",
  aprobar_version: "Aprobar la versión actual de la app",
  silenciar_app: "Silenciar 24 horas los avisos de esta app",
} as const;
export type Medida = keyof typeof MEDIDAS;
export const HORAS_SILENCIO = 24;
const MAX_PASOS = 6;

const esTipo = (t: string): t is TipoSenal => t in MANUALES;

/** Pasos del manual para los tipos del incidente (de la señal más grave a la más leve), sin repetir. */
export function pasosPara(tipos: string[]): string[] {
  const pasos: string[] = [];
  for (const t of tipos.filter(esTipo)) for (const p of MANUALES[t]) if (!pasos.includes(p)) pasos.push(p);
  return pasos.slice(0, MAX_PASOS);
}

/** Medidas del catálogo que tienen sentido para el incidente. */
export function medidasPara(i: { tipos: string[]; sitio_id: number | null }): Medida[] {
  const m: Medida[] = [];
  if (i.tipos.some((t) => t === "registro_alterado" || t === "accesos_rechazados")) m.push("cerrar_sesiones");
  if (i.sitio_id != null && i.tipos.some((t) => t === "cambio" || t === "scripts")) m.push("aprobar_version");
  if (i.sitio_id != null) m.push("silenciar_app");
  return m;
}

export class ErrorMedida extends Error {}

export interface IncidenteMedida { id: number; nombre: string; activo: string; sitio_id: number | null; tipos: string[]; estado: string }

/** Lee el incidente y comprueba que la medida esté permitida. Lo usan la propuesta y el ejecutor. */
export async function validarMedida(userId: string, incidenteId: unknown, medida: unknown): Promise<{ inc: IncidenteMedida; medida: Medida }> {
  if (!Number.isInteger(incidenteId) || (incidenteId as number) < 1) throw new ErrorMedida("incidente inválido");
  if (typeof medida !== "string" || !(medida in MEDIDAS)) throw new ErrorMedida("esa medida no está en el catálogo");
  const { data, error } = await admin().from("incidentes")
    .select("id, nombre, activo, sitio_id, tipos, estado").eq("id", incidenteId as number).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("leer incidente: " + error.message);
  if (!data) throw new ErrorMedida("ese incidente no existe");
  const inc = data as IncidenteMedida;
  if (inc.estado !== "abierto") throw new ErrorMedida("ese incidente ya no está abierto");
  if (!medidasPara(inc).includes(medida as Medida)) throw new ErrorMedida("esa medida no corresponde a ese incidente");
  return { inc, medida: medida as Medida };
}

/**
 * Arma la tarjeta Confirmar. Con `nombre` (pantalla del dueño) muestra el
 * nombre real; sin él (lo que vuelve al modelo) usa una etiqueta genérica.
 */
export async function armarPropuestaMedida(
  userId: string, incidenteId: unknown, medida: unknown, op: { etiqueta?: string } = {},
): Promise<Propuesta> {
  const v = await validarMedida(userId, incidenteId, medida);
  const app = op.etiqueta ?? v.inc.nombre;
  const detalle: Record<Medida, string[]> = {
    cerrar_sesiones: [
      "Se cierran todas las sesiones, se cancelan las confirmaciones pendientes y Telegram queda en pausa.",
      "Para volver, inicie sesión con su código y la app de autenticación.",
    ],
    aprobar_version: ["Lo que se ve ahora en la página pasa a ser la versión buena.", "Hágalo solo si el cambio lo publicó usted."],
    silenciar_app: [`Durante ${HORAS_SILENCIO} horas no le llegan avisos de esta app por Telegram.`, "El Guardián la sigue revisando igual."],
  };
  return {
    tipo: "medida_incidente",
    resumen: v.medida === "cerrar_sesiones" ? MEDIDAS.cerrar_sesiones : `${MEDIDAS[v.medida]}: ${app}`,
    detalle: [`Incidente ${v.inc.id}.`, ...detalle[v.medida]],
    datos: { incidente: v.inc.id, medida: v.medida },
  };
}
