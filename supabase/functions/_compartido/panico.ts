// =====================================================================
// J.A.R.V.I.S. · Botón de pánico
// Autor: Maldonado Jorge Matias
//
// Cierra todas las sesiones (incluso las que tienen el token vigente),
// cancela las confirmaciones pendientes y pone Telegram en pausa.
// Lo hace la función public.panico_ejecutar() de la base, en una sola
// transacción. No borra datos ni desconecta Google o GitHub.
// =====================================================================

import { admin, registrarActividad } from "./seguridad.ts";

/** La palabra que hay que escribir para confirmar. */
export const PALABRA_PANICO = "CERRAR";

/** ¿El texto es la palabra de confirmación? (sin importar mayúsculas ni espacios). Lógica pura. */
export function esPalabraPanico(texto: string | null | undefined): boolean {
  return (texto ?? "").trim().toUpperCase() === PALABRA_PANICO;
}

/** Minutos que tiene el dueño para responder CERRAR en Telegram. */
export const MINUTOS_PARA_CONFIRMAR = 2;

/** ¿Hay un /panico pedido hace menos de 2 minutos? Lógica pura. */
export function pedidoVigente(pedido: string | null | undefined, ahora = new Date()): boolean {
  if (!pedido) return false;
  const t = Date.parse(pedido);
  return Number.isFinite(t) && ahora.getTime() - t >= 0 && ahora.getTime() - t < MINUTOS_PARA_CONFIRMAR * 60_000;
}

export interface ResultadoPanico { confirmaciones: number; sesiones: number }

export async function ejecutarPanico(userId: string, canal: "web" | "telegram"): Promise<ResultadoPanico> {
  const { data, error } = await admin().rpc("panico_ejecutar", { p_user: userId });
  if (error) throw new Error("No pude ejecutar el pánico: " + error.message);
  const r = data as ResultadoPanico;
  await registrarActividad(userId, { tipo: "seguridad", herramienta: "panico", canal, resultado: r });
  return r;
}

/** Texto para el dueño. */
export function textoPanico(r: ResultadoPanico): string {
  return "Listo: se cerraron todas las sesiones de Jarvis" +
    (r.confirmaciones ? `, cancelé ${r.confirmaciones} confirmación(es) pendiente(s)` : "") +
    " y Telegram quedó en pausa. Para volver, inicie sesión con su código y la app de autenticación; " +
    "Telegram se reactiva desde Ajustes → Conexiones.";
}
