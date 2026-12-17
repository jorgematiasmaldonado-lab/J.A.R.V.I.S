// =====================================================================
// J.A.R.V.I.S. · Edge Function "jarvis-cron" (el reloj)
// Autor: Maldonado Jorge Matias
//
// La llama pg_cron (función tick_jarvis) SOLO cuando hay algo para hacer:
//   1. Sincronizar el calendario (cada 15 min) y programar avisos.
//   2. Enviar recordatorios vencidos e insistir.
//   3. Enviar el resumen matutino.
//   4-5. Copiar nombres de contactos y de ETAC a "Nombres protegidos".
//   6. Vigilancia diaria de la salud del sistema (08:00, Fase 4S).
//   7. Guardián: barrido de las apps vigiladas cada 15 min (Fase 6A-2).
//   8. Vigía del código: avisos de seguridad de GitHub cada hora (Fase 6B).
//   9. Vigía de las bases: prueba desde afuera cada hora (Fase 6C).
//  10. Analista: después de cada barrido del Guardián, junta las señales en
//      incidentes y los explica (Fase 7A).
// Además, con el encabezado x-jarvis-tarea: copia_drive, recibe la copia de
// seguridad YA CIFRADA desde el workflow y la sube al Drive (Fase 5).
// Autenticación: encabezado x-jarvis-reloj con un secreto generado dentro
// de la base (config_privada). No acepta llamadas de navegadores.
// =====================================================================

import type { Horarios } from "../_compartido/avisos.ts";
import { AJUSTES_POR_DEFECTO, type Ajustes, COLUMNAS_AJUSTES } from "../_compartido/herramientas/tipos.ts";
import { sincronizarCalendario } from "../_compartido/programacion.ts";
import { procesarRecordatorios } from "../_compartido/reloj.ts";
import { generarResumen } from "../_compartido/resumen.ts";
import { ALCANCE_CONTACTOS } from "../_compartido/google.ts";
import { sincronizarContactos } from "../_compartido/google-datos.ts";
import { etacConfigurado, sincronizarNombresEtac } from "../_compartido/etac.ts";
import { admin, registrarActividad } from "../_compartido/seguridad.ts";
import { MAX_BYTES_COPIA, subirCopiaDrive } from "../_compartido/copia-drive.ts";
import { compararSeguro, enviar } from "../_compartido/telegram.ts";
import { armarInforme, codigoRegistro, revisarSalud } from "../_compartido/vigilancia.ts";
import { hoyLocal, utcALocal } from "../_compartido/tiempo.ts";
import { barrer } from "../_compartido/guardian-barrido.ts";
import { barrerCodigo } from "../_compartido/vigia-codigo.ts";
import { barrerBases } from "../_compartido/vigia-bases.ts";
import { analizar } from "../_compartido/analista.ts";

const SYNC_CADA_MINUTOS = 14;
const GUARDIAN_CADA_MINUTOS = 15;
const GUARDIAN_CONFIRMAR_MINUTOS = 2;
const CODIGO_CADA_MINUTOS = 60;
const BASES_CADA_MINUTOS = 60;

function json(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch (e) {
    console.error("jarvis-cron:", (e as Error).message);
    return json(500, { error: "error_interno" });
  }
});

async function atender(req: Request): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "metodo_no_permitido" });
  const db = admin();
  const { data: c } = await db.from("config_privada").select("secreto_reloj, ultima_sync, vigilancia_fecha, guardian_ultimo, guardian_barridos, codigo_ultimo, bases_ultimo").eq("id", 1).maybeSingle();
  if (!c || !compararSeguro(req.headers.get("x-jarvis-reloj") ?? "", c.secreto_reloj)) return json(401, { error: "no_autorizado" });

  const { data: dueno } = await db.from("dueno").select("user_id").limit(1).maybeSingle();
  if (!dueno) return json(200, { nada: "sin dueño" });
  const userId = dueno.user_id as string;

  // ---------------- Copia de seguridad cifrada → Google Drive (Fase 5) ----------------
  if (req.headers.get("x-jarvis-tarea") === "copia_drive") return await copiaDrive(req, userId);

  const { data: aj } = await db.from("ajustes")
    .select(`${COLUMNAS_AJUSTES}, resumen_activo, resumen_hora, ultimo_resumen, avisar_eventos, google_alcances, contactos_sincronizado, etac_conectado, etac_sincronizado, telegram_pausado_chat`).eq("user_id", userId).maybeSingle();
  const ajustes = { ...AJUSTES_POR_DEFECTO, ...(aj ?? {}) } as Ajustes & {
    resumen_activo: boolean; resumen_hora: string; ultimo_resumen: string | null; avisar_eventos: boolean;
    google_alcances: string[] | null; contactos_sincronizado: string | null; etac_conectado: boolean; etac_sincronizado: string | null;
    telegram_pausado_chat: number | null;
  };
  const h: Horarios = { zona: ajustes.zona_horaria, noMolestarDesde: ajustes.no_molestar_desde, noMolestarHasta: ajustes.no_molestar_hasta };
  const ahora = new Date();
  const informe: Record<string, unknown> = {};

  // 1) Calendario
  const syncVieja = !c.ultima_sync || ahora.getTime() - new Date(c.ultima_sync).getTime() > SYNC_CADA_MINUTOS * 60e3;
  if (ajustes.google_conectado && ajustes.avisar_eventos !== false && syncVieja) {
    await db.from("config_privada").update({ ultima_sync: ahora.toISOString() }).eq("id", 1);
    try {
      informe.calendario = await sincronizarCalendario(userId, h, ahora);
    } catch (e) {
      informe.calendario = { error: (e as Error).message };
      await registrarActividad(userId, { tipo: "reloj", herramienta: "sincronizar_calendario", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
    }
  }

  // 2) Recordatorios
  informe.avisos_enviados = await procesarRecordatorios(userId, ajustes, h, ahora);

  // 3) Resumen matutino (una vez por día, a partir de la hora elegida)
  const hoy = hoyLocal(h.zona, ahora);
  const horaLocal = utcALocal(ahora, h.zona).hora;
  if (
    ajustes.resumen_activo && ajustes.telegram_chat_id && horaLocal >= ajustes.resumen_hora.slice(0, 5) &&
    (!ajustes.ultimo_resumen || ajustes.ultimo_resumen < hoy)
  ) {
    // Se marca antes de generar, para que nunca salga dos veces
    // (condición sobre el valor recién leído: si otra ejecución ya lo marcó, no coincide)
    let q = db.from("ajustes").update({ ultimo_resumen: hoy }).eq("user_id", userId);
    q = ajustes.ultimo_resumen ? q.eq("ultimo_resumen", ajustes.ultimo_resumen) : q.is("ultimo_resumen", null);
    const { data: tomado } = await q.select("user_id");
    if (tomado?.length) {
      try {
        await generarResumen(userId, ajustes, { enviarTelegram: true });
        informe.resumen = "enviado";
      } catch (e) {
        informe.resumen = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "resumen", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }

  // 4) Nombres de los contactos de Google → "Nombres protegidos" (una vez por día)
  if (ajustes.google_conectado && (ajustes.google_alcances ?? []).includes(ALCANCE_CONTACTOS) &&
    (!ajustes.contactos_sincronizado || ajustes.contactos_sincronizado < hoy)) {
    // Se marca antes, con la misma condición, para que dos ejecuciones no lo hagan a la vez
    let q = db.from("ajustes").update({ contactos_sincronizado: hoy }).eq("user_id", userId);
    q = ajustes.contactos_sincronizado ? q.eq("contactos_sincronizado", ajustes.contactos_sincronizado) : q.is("contactos_sincronizado", null);
    const { data: tomado } = await q.select("user_id");
    if (tomado?.length) {
      try {
        informe.contactos = await sincronizarContactos(userId);
        await registrarActividad(userId, { tipo: "reloj", herramienta: "sincronizar_contactos", canal: "reloj", parametros: informe.contactos });
      } catch (e) {
        informe.contactos = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "reloj", herramienta: "sincronizar_contactos", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }

  // 5) Nombres del personal de ETAC → "Nombres protegidos" (una vez por día)
  if (ajustes.etac_conectado && etacConfigurado() && (!ajustes.etac_sincronizado || ajustes.etac_sincronizado < hoy)) {
    let q = db.from("ajustes").update({ etac_sincronizado: hoy }).eq("user_id", userId);
    q = ajustes.etac_sincronizado ? q.eq("etac_sincronizado", ajustes.etac_sincronizado) : q.is("etac_sincronizado", null);
    const { data: tomado } = await q.select("user_id");
    if (tomado?.length) {
      try {
        informe.etac = await sincronizarNombresEtac(userId, h.zona);
        await registrarActividad(userId, { tipo: "reloj", herramienta: "sincronizar_etac", canal: "reloj", parametros: informe.etac });
      } catch (e) {
        informe.etac = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "reloj", herramienta: "sincronizar_etac", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }
  // 6) Vigilancia diaria (desde las 08:00, una vez por día)
  if (horaLocal >= "08:00" && (!c.vigilancia_fecha || c.vigilancia_fecha < hoy)) {
    let q = db.from("config_privada").update({ vigilancia_fecha: hoy }).eq("id", 1);
    q = c.vigilancia_fecha ? q.eq("vigilancia_fecha", c.vigilancia_fecha) : q.is("vigilancia_fecha", null);
    const { data: tomado } = await q.select("id");
    if (tomado?.length) {
      try {
        const chequeos = await revisarSalud(userId, {
          googleConectado: ajustes.google_conectado, etacConectado: ajustes.etac_conectado, telegramPausado: !!ajustes.telegram_pausado_chat,
        });
        await db.from("config_privada").update({ vigilancia_resultado: chequeos, vigilancia_hora: ahora.toISOString() }).eq("id", 1);
        // Defensa D1: ancla del día (solo con la cadena íntegra) y resultado para la pestaña Actividad
        const registro = chequeos.find((x) => x.nombre === "Registro de actividad");
        if (registro?.ancla) {
          const { error } = await db.from("actividad_anclas").insert({ user_id: userId, pos: registro.ancla.pos, huella: registro.ancla.huella });
          if (error) registro.ancla = undefined; // sin ancla guardada, no se manda el código
        }
        if (registro) {
          await registrarActividad(userId, {
            tipo: "reloj", herramienta: "registro", canal: "reloj", ok: registro.ok,
            resultado: { detalle: registro.detalle, ...(registro.ancla ? { codigo: codigoRegistro(registro.ancla) } : {}) },
          });
        }
        const malos = chequeos.filter((x) => !x.ok).length;
        const texto = armarInforme(chequeos, { nombre: ajustes.nombre_trato, esLunes: new Date(`${hoy}T12:00:00Z`).getUTCDay() === 1 });
        if (texto && ajustes.telegram_chat_id) await enviar(ajustes.telegram_chat_id, texto);
        informe.vigilancia = { problemas: malos, avisado: !!(texto && ajustes.telegram_chat_id) };
        await registrarActividad(userId, { tipo: "reloj", herramienta: "vigilancia", canal: "reloj", ok: malos === 0, resultado: informe.vigilancia });
      } catch (e) {
        informe.vigilancia = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "reloj", herramienta: "vigilancia", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }

  // 7) Guardián: barrido de las apps cada 15 minutos; a los 2 si hay un problema por confirmar
  const desdeBarrido = c.guardian_ultimo ? ahora.getTime() - new Date(c.guardian_ultimo).getTime() : Infinity;
  let porConfirmar = false;
  if (desdeBarrido >= GUARDIAN_CONFIRMAR_MINUTOS * 60e3 && desdeBarrido < (GUARDIAN_CADA_MINUTOS - 1) * 60e3) {
    const { count } = await db.from("vigia_sitios").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("activo", true).eq("seguidos", 1).not("problema", "is", null).neq("problema", "cambio");
    porConfirmar = (count ?? 0) > 0;
  }
  if (desdeBarrido >= (GUARDIAN_CADA_MINUTOS - 1) * 60e3 || porConfirmar) {
    let q = db.from("config_privada").update({ guardian_ultimo: ahora.toISOString(), guardian_barridos: (c.guardian_barridos ?? 0) + 1 }).eq("id", 1);
    q = c.guardian_ultimo ? q.eq("guardian_ultimo", c.guardian_ultimo) : q.is("guardian_ultimo", null);
    const { data: tomado } = await q.select("id");
    if (tomado?.length) {
      try {
        informe.guardian = await barrer(userId, { chatId: ajustes.telegram_chat_id ?? null, zona: h.zona, ahora });
      } catch (e) {
        informe.guardian = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "guardian", herramienta: "barrido", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }

  // 8) Vigía del código: avisos de seguridad de GitHub, cada hora
  const desdeCodigo = c.codigo_ultimo ? ahora.getTime() - new Date(c.codigo_ultimo).getTime() : Infinity;
  if (desdeCodigo >= (CODIGO_CADA_MINUTOS - 1) * 60e3) {
    let q = db.from("config_privada").update({ codigo_ultimo: ahora.toISOString() }).eq("id", 1);
    q = c.codigo_ultimo ? q.eq("codigo_ultimo", c.codigo_ultimo) : q.is("codigo_ultimo", null);
    const { data: tomado } = await q.select("id");
    if (tomado?.length) {
      try {
        informe.vigia_codigo = await barrerCodigo(userId, { chatId: ajustes.telegram_chat_id ?? null, ahora });
      } catch (e) {
        informe.vigia_codigo = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "vigia_codigo", herramienta: "revision", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }

  // 9) Vigía de las bases: prueba desde afuera, cada hora (si el paso 8 no corrió ahora, para no pasarse de tiempo)
  const desdeBases = c.bases_ultimo ? ahora.getTime() - new Date(c.bases_ultimo).getTime() : Infinity;
  if (!informe.vigia_codigo && desdeBases >= (BASES_CADA_MINUTOS - 1) * 60e3) {
    let q = db.from("config_privada").update({ bases_ultimo: ahora.toISOString() }).eq("id", 1);
    q = c.bases_ultimo ? q.eq("bases_ultimo", c.bases_ultimo) : q.is("bases_ultimo", null);
    const { data: tomado } = await q.select("id");
    if (tomado?.length) {
      try {
        informe.vigia_bases = await barrerBases(userId, { chatId: ajustes.telegram_chat_id ?? null, ahora });
      } catch (e) {
        informe.vigia_bases = { error: (e as Error).message };
        await registrarActividad(userId, { tipo: "vigia_bases", herramienta: "revision", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
      }
    }
  }
  // 10) Analista: después de cada barrido del Guardián (cada 15 minutos), con lo último de todos los vigías
  if (informe.guardian && !("error" in (informe.guardian as Record<string, unknown>))) {
    try {
      informe.analista = await analizar(userId, { chatId: ajustes.telegram_chat_id ?? null, zona: h.zona, ahora });
    } catch (e) {
      informe.analista = { error: (e as Error).message };
      await registrarActividad(userId, { tipo: "agente", herramienta: "analista", canal: "reloj", ok: false, resultado: { error: (e as Error).message } });
    }
  }
  return json(200, informe);
}

/** Recibe la copia cifrada del workflow y la sube a Drive. Nunca falla en silencio. */
async function copiaDrive(req: Request, userId: string): Promise<Response> {
  const largo = Number(req.headers.get("content-length") ?? "0");
  if (largo > MAX_BYTES_COPIA) return json(413, { subida: false, motivo: "la copia es demasiado grande" });
  const bytes = new Uint8Array(await req.arrayBuffer());
  const nombre = req.headers.get("x-copia-nombre");
  try {
    const r = await subirCopiaDrive(userId, nombre ?? "", bytes);
    await registrarActividad(userId, { tipo: "copia_drive", canal: "reloj", ok: r.subida, resultado: r.subida ? { bytes: r.bytes } : { motivo: r.motivo } });
    return json(200, r);
  } catch (e) {
    const motivo = (e as Error).message;
    console.error("copia_drive:", motivo);
    await registrarActividad(userId, { tipo: "copia_drive", canal: "reloj", ok: false, resultado: { motivo } });
    return json(200, { subida: false, motivo });
  }
}
