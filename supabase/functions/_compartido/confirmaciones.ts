// =====================================================================
// J.A.R.V.I.S. · Confirmación de acciones sensibles
// Autor: Maldonado Jorge Matias
//
// Una acción sensible (borrar, enviar mensajes, gastar créditos) NUNCA
// la ejecuta el modelo. El modelo solo PROPONE: se guarda en
// `acciones_pendientes` exactamente qué se va a hacer, y la app muestra
// una tarjeta Confirmar / Cancelar. Solo el dueño, con su sesión aal2,
// puede confirmarla (Edge Function jarvis-acciones). Así, ni una página
// web ni un archivo ni un mensaje pueden disparar la acción.
// =====================================================================

import { admin, registrarActividad } from "./seguridad.ts";
import { borrarMemorias, motivoProhibido } from "./memoria.ts";
import { enlaceWhatsapp } from "./whatsapp.ts";
import { aprobarSitio } from "./guardian.ts";
import { ejecutarPanico } from "./panico.ts";
import { HORAS_SILENCIO, validarMedida } from "./respuesta.ts";

export interface Propuesta {
  tipo: string;
  resumen: string;
  detalle: string[];
  datos: Record<string, unknown>;
}

export interface AccionPendiente {
  id: string;
  tipo: string;
  resumen: string;
  detalle: string[];
  vence: string;
}

function idsDe(datos: Record<string, unknown>): number[] {
  return (Array.isArray(datos.ids) ? datos.ids : []).filter((x): x is number => Number.isInteger(x)).slice(0, 20);
}

type Ejecutor = (datos: Record<string, unknown>, userId: string) => Promise<Record<string, unknown>>;

/** Lo que hace cada tipo de acción al confirmarse. Agregar acá las nuevas. */
const EJECUTORES: Record<string, Ejecutor> = {
  olvidar_memorias: async (datos, userId) => ({ borrados: await borrarMemorias(userId, idsDe(datos)) }),
  borrar_tareas: async (datos, userId) => {
    const { data, error } = await admin().from("tareas").delete().eq("user_id", userId).in("id", idsDe(datos)).select("id");
    if (error) throw new Error("borrar tareas: " + error.message);
    return { borrados: data?.length ?? 0 };
  },
  cancelar_recordatorios: async (datos, userId) => {
    const { data, error } = await admin().from("recordatorios").update({ estado: "cancelado" })
      .eq("user_id", userId).in("id", idsDe(datos)).in("estado", ["pendiente", "avisado"]).select("id");
    if (error) throw new Error("cancelar recordatorios: " + error.message);
    return { cancelados: data?.length ?? 0 };
  },
  // No envía nada: devuelve el enlace oficial para que la app abra WhatsApp
  // con el texto escrito. El envío lo hace el dueño, con su dedo.
  enviar_whatsapp: (datos) => {
    const numero = String(datos.numero ?? ""), mensaje = String(datos.mensaje ?? "");
    if (!mensaje.trim() || mensaje.length > 1000 || motivoProhibido(mensaje)) throw new Error("mensaje de WhatsApp inválido");
    return Promise.resolve({ abrir: enlaceWhatsapp(numero, mensaje) });
  },
  // Fase 7B: medidas del catálogo cerrado del agente de Respuesta. Se vuelve
  // a validar contra la base: el incidente sigue abierto y la medida le corresponde.
  medida_incidente: async (datos, userId) => {
    const { inc, medida } = await validarMedida(userId, datos.incidente, datos.medida);
    if (medida === "cerrar_sesiones") {
      const r = await ejecutarPanico(userId, "web");
      return { medida, sesion_cerrada: true, confirmaciones: r.confirmaciones };
    }
    if (inc.sitio_id == null) throw new Error("ese incidente no es de una app");
    if (medida === "aprobar_version") return { medida, aprobada: await aprobarSitio(userId, inc.sitio_id) };
    const hasta = new Date(Date.now() + HORAS_SILENCIO * 3_600_000).toISOString();
    const { error } = await admin().from("vigia_sitios").update({ silenciado_hasta: hasta }).eq("id", inc.sitio_id).eq("user_id", userId);
    if (error) throw new Error("silenciar app: " + error.message);
    return { medida, silenciada_hasta: hasta };
  },
};

/** Lo que va a la auditoría: sin enlaces (llevan el número y el texto del mensaje). */
function paraAuditoria(r: Record<string, unknown>): Record<string, unknown> {
  const { abrir, ...resto } = r;
  return abrir ? { ...resto, enlace_abierto: true } : resto;
}

export async function proponer(userId: string, p: Propuesta, canal: string): Promise<AccionPendiente> {
  if (!EJECUTORES[p.tipo]) throw new Error(`tipo de acción desconocido: ${p.tipo}`);
  const { data, error } = await admin().from("acciones_pendientes")
    .insert({ user_id: userId, tipo: p.tipo, resumen: p.resumen.slice(0, 300), detalle: p.detalle.slice(0, 20), datos: p.datos, canal })
    .select("id, tipo, resumen, detalle, vence").single();
  if (error) throw new Error("no pude registrar la acción pendiente: " + error.message);
  await registrarActividad(userId, { tipo: "propuesta", herramienta: p.tipo, canal, parametros: { resumen: p.resumen } });
  return data as AccionPendiente;
}

export class ErrorConfirmacion extends Error {}

/** Confirma o cancela. Atómico: una acción no puede ejecutarse dos veces. */
export async function resolver(
  userId: string, id: string, confirmar: boolean, canal: string,
): Promise<{ estado: string; resultado?: Record<string, unknown> }> {
  const { data: fila } = await admin().from("acciones_pendientes")
    .select("id, tipo, datos, estado, vence").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!fila) throw new ErrorConfirmacion("esa acción no existe");
  if (fila.estado !== "pendiente") throw new ErrorConfirmacion(`esa acción ya estaba ${fila.estado}`);

  const ahora = new Date().toISOString();
  if (new Date(fila.vence) < new Date()) {
    await admin().from("acciones_pendientes").update({ estado: "vencida", resuelto: ahora }).eq("id", id).eq("estado", "pendiente");
    throw new ErrorConfirmacion("la acción venció; pídamela de nuevo");
  }

  // Se "toma" la acción cambiando el estado solo si sigue pendiente
  const nuevo = confirmar ? "confirmada" : "cancelada";
  const { data: tomada } = await admin().from("acciones_pendientes")
    .update({ estado: nuevo, resuelto: ahora }).eq("id", id).eq("user_id", userId).eq("estado", "pendiente").select("id");
  if (!tomada?.length) throw new ErrorConfirmacion("esa acción ya fue resuelta");

  if (!confirmar) {
    await registrarActividad(userId, { tipo: "confirmacion", herramienta: fila.tipo, canal, resultado: { estado: "cancelada" } });
    return { estado: "cancelada" };
  }
  try {
    const resultado = await EJECUTORES[fila.tipo](fila.datos ?? {}, userId);
    await registrarActividad(userId, { tipo: "confirmacion", herramienta: fila.tipo, canal, resultado: { estado: "confirmada", ...paraAuditoria(resultado) } });
    return { estado: "confirmada", resultado };
  } catch (e) {
    await admin().from("acciones_pendientes").update({ estado: "fallida" }).eq("id", id);
    await registrarActividad(userId, { tipo: "confirmacion", herramienta: fila.tipo, canal, ok: false, resultado: { error: (e as Error).message } });
    throw e;
  }
}
