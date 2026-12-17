// =====================================================================
// J.A.R.V.I.S. · Vigilancia diaria de la salud del sistema
// Autor: Maldonado Jorge Matias
//
// Una vez por día (08:00) el reloj revisa que cada pieza responda:
// modelo, Telegram, Google, GitHub, ETAC, el propio reloj, la copia de
// seguridad (y su copia en Drive) y los errores e intentos de acceso de las últimas 24 h.
// Defensa D1: también recorre la cadena del registro de actividad y guarda
// el ancla del día (el código va en el informe de Telegram).
// Si algo falla, avisa por Telegram con qué pasa y cómo arreglarlo.
// Si todo anda, solo escribe los lunes ("todo en orden").
// Nada de lo que se revisa ni se envía contiene datos personales.
// =====================================================================

import { ALCANCE_COPIAS, accesoGoogle } from "./google.ts";
import { githubConfigurado, revisarToken } from "./github.ts";
import { etacConfigurado, leerEtac } from "./etac.ts";
import { estadoWebhook, nombreDelBot, telegramConfigurado } from "./telegram.ts";
import { admin } from "./seguridad.ts";

export interface Chequeo {
  nombre: string;
  ok: boolean;
  detalle: string;
  arreglo?: string;
  /** Defensa D1: eslabón para guardar como ancla del día (solo si la cadena está íntegra). */
  ancla?: { pos: number; huella: string };
}

/** Resultado de public.verificar_cadena_actividad() (Defensa D1). */
export interface ControlCadena {
  ok: boolean;
  filas: number;
  ultima_pos?: number;
  ultima_huella?: string | null;
  anclas?: number;
  roto_pos?: number;
  motivo?: "hueco" | "huella" | "ancla";
}

const DIA = 86_400_000;
export const DIAS_MAXIMOS_COPIA = 8;

// ---------------------------------------------------------------------
// Lógica pura (con pruebas)
// ---------------------------------------------------------------------

/** Revisa la antigüedad de la última copia de seguridad. */
export function chequeoCopia(ultima: string | null, ahora = new Date()): Chequeo {
  if (!ultima) {
    return { nombre: "Copia de seguridad", ok: false, detalle: "todavía no se hizo ninguna",
      arreglo: "Siga los pasos de «Copia de seguridad» en el README y apruebe la primera copia en GitHub." };
  }
  const dias = Math.floor((ahora.getTime() - Date.parse(ultima)) / DIA);
  return dias > DIAS_MAXIMOS_COPIA
    ? { nombre: "Copia de seguridad", ok: false, detalle: `la última tiene ${dias} días`,
      arreglo: "En GitHub → Actions → «Copia de seguridad», revise si falló o si GitHub pausó la tarea programada." }
    : { nombre: "Copia de seguridad", ok: true, detalle: dias === 0 ? "de hoy" : `de hace ${dias} día(s)` };
}

/**
 * ¿La última copia llegó también al Drive? (Fase 5) Si Google no está
 * conectado no se exige; si está conectado sin el permiso, se pide darlo.
 */
export function chequeoCopiaDrive(op: { googleConectado: boolean; permisoCopias: boolean; copiaUltima: string | null; driveUltima: string | null }): Chequeo {
  const nombre = "Copia en Drive";
  if (!op.googleConectado) return { nombre, ok: true, detalle: "Google no conectado" };
  if (!op.permisoCopias) {
    return { nombre, ok: false, detalle: "falta el permiso para guardar copias en Drive",
      arreglo: "Ajustes → Conexiones → «Dar permisos» y marque la opción de Drive para las copias." };
  }
  if (!op.copiaUltima) return { nombre, ok: true, detalle: "todavía no hay copias" };
  // La subida a Drive ocurre después de anotar la copia: si es más vieja que la copia, no llegó
  if (!op.driveUltima || Date.parse(op.driveUltima) < Date.parse(op.copiaUltima) - 6 * 3_600_000) {
    return { nombre, ok: false, detalle: "la última copia no llegó al Drive",
      arreglo: "Mire en Actividad el motivo (copia_drive) o en GitHub → Actions → «Copia de seguridad»." };
  }
  return { nombre, ok: true, detalle: "la última copia está en su Drive" };
}

/** Revisa el vencimiento del token de GitHub. */
export function chequeoGithub(r: { ok: boolean; vence: string | null; error?: string }, ahora = new Date()): Chequeo {
  if (!r.ok) return { nombre: "GitHub", ok: false, detalle: r.error ?? "no responde", arreglo: "Revise el token GITHUB_TOKEN en Supabase → Edge Functions → Secrets." };
  if (!r.vence) return { nombre: "GitHub", ok: true, detalle: "responde" };
  const dias = Math.ceil((Date.parse(r.vence) - ahora.getTime()) / DIA);
  return dias <= 30
    ? { nombre: "GitHub", ok: false, detalle: `el token vence en ${dias} día(s)`, arreglo: "Cree un token nuevo de solo lectura en GitHub y reemplace GITHUB_TOKEN en Supabase." }
    : { nombre: "GitHub", ok: true, detalle: `token vigente por ${dias} días` };
}

/** Errores e intentos de acceso de las últimas 24 h. */
export function chequeosActividad(errores: number, accesosDenegados: number): Chequeo[] {
  return [
    errores >= 3
      ? { nombre: "Errores", ok: false, detalle: `${errores} error(es) en las últimas 24 h`, arreglo: "Mire la pestaña Actividad para ver cuáles fueron." }
      : { nombre: "Errores", ok: true, detalle: errores ? `${errores} error(es) aislado(s)` : "ninguno" },
    accesosDenegados >= 5
      ? { nombre: "Accesos", ok: false, detalle: `${accesosDenegados} intento(s) de acceso rechazados en 24 h`,
        arreglo: "Si no fue usted, considere el botón de pánico y cambie la contraseña de su correo." }
      : { nombre: "Accesos", ok: true, detalle: accesosDenegados ? `${accesosDenegados} intento(s) rechazado(s)` : "sin intentos rechazados" },
  ];
}

/** Código corto del registro para comparar a ojo: fila y los primeros 12 caracteres de la huella. */
export function codigoRegistro(a: { pos: number; huella: string }): string {
  return `fila ${a.pos} · ${a.huella.slice(0, 12)}`;
}

/** Defensa D1: ¿la cadena del registro de actividad sigue íntegra? */
export function chequeoRegistro(r: ControlCadena): Chequeo {
  const nombre = "Registro de actividad";
  if (r.ok) {
    const ancla = r.ultima_pos && r.ultima_huella && /^[0-9a-f]{64}$/.test(r.ultima_huella)
      ? { pos: r.ultima_pos, huella: r.ultima_huella }
      : undefined;
    return { nombre, ok: true, detalle: `íntegro · ${r.filas} fila(s)${ancla ? ` · código ${codigoRegistro(ancla)}` : ""}`, ancla };
  }
  const n = r.roto_pos ?? "?";
  const detalle = r.motivo === "hueco" ? `falta la fila ${n}: alguien borró filas del registro`
    : r.motivo === "huella" ? `la fila ${n} fue modificada después de escrita`
    : r.motivo === "ancla" ? `la cadena ya no coincide con el código guardado de la fila ${n}: alguien la recalculó`
    : "la cadena está rota";
  return {
    nombre, ok: false, detalle,
    arreglo: "No borre nada. Compare con los códigos del registro que le llegaron por Telegram y avísele a Claude Code. " +
      "Si no fue usted, use el botón de pánico y cambie la contraseña de la base en Supabase.",
  };
}

/** Fase 7A: incidentes abiertos del Analista (los leves no cuentan como problema). */
export function chequeoIncidentes(abiertos: { nombre: string; gravedad: number }[]): Chequeo {
  const nombre = "Incidentes";
  if (!abiertos.length) return { nombre, ok: true, detalle: "ninguno abierto" };
  const peor = abiertos.reduce((a, b) => (b.gravedad > a.gravedad ? b : a));
  const detalle = `${abiertos.length} abierto(s), el más grave: ${peor.nombre} (${peor.gravedad}/100)`;
  return peor.gravedad >= 70
    ? { nombre, ok: false, detalle, arreglo: "Abra la pestaña Guardián: ahí están la explicación y los pasos sugeridos." }
    : { nombre, ok: true, detalle };
}

/**
 * Arma el mensaje para Telegram. Devuelve null si no hay que escribir
 * (todo bien y no es lunes).
 */
export function armarInforme(chequeos: Chequeo[], op: { nombre: string; esLunes: boolean }): string | null {
  const malos = chequeos.filter((c) => !c.ok);
  // Defensa D1: el código del registro queda en Telegram, fuera del alcance de la base
  const ancla = chequeos.find((c) => c.ancla)?.ancla;
  const pie = ancla ? `\n\n🔗 Código del registro: ${codigoRegistro(ancla)}` : "";
  if (!malos.length) {
    if (!op.esLunes) return null;
    return `🛡️ Revisión semanal, ${op.nombre}: todo en orden.\n` + chequeos.map((c) => `✓ ${c.nombre}: ${c.detalle}`).join("\n") + pie;
  }
  return `⚠️ ${op.nombre}, encontré ${malos.length} problema(s) en la revisión diaria:\n\n` +
    malos.map((c) => `✗ ${c.nombre}: ${c.detalle}.${c.arreglo ? `\n   → ${c.arreglo}` : ""}`).join("\n\n") +
    `\n\nLo demás anda bien (${chequeos.length - malos.length} de ${chequeos.length}).` + pie;
}

// ---------------------------------------------------------------------
// Revisión (con red)
// ---------------------------------------------------------------------

async function intentar(nombre: string, f: () => Promise<Chequeo>, arreglo: string): Promise<Chequeo> {
  try {
    return await f();
  } catch (e) {
    return { nombre, ok: false, detalle: (e as Error).message.slice(0, 160), arreglo };
  }
}

/** Gemini: consulta los datos del modelo (no genera texto ni gasta cupo). */
async function chequeoModelo(): Promise<Chequeo> {
  const clave = Deno.env.get("GEMINI_API_KEY");
  const modelo = Deno.env.get("LLM_MODELO") ?? "gemini-flash-lite-latest";
  if (!clave) return { nombre: "Modelo", ok: false, detalle: "falta GEMINI_API_KEY", arreglo: "Cárguela en Supabase → Edge Functions → Secrets." };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}`, {
    headers: { "x-goog-api-key": clave }, signal: AbortSignal.timeout(15_000),
  });
  await r.body?.cancel();
  if (r.ok) return { nombre: "Modelo", ok: true, detalle: `${modelo} responde` };
  if (r.status === 404) return { nombre: "Modelo", ok: false, detalle: `el modelo «${modelo}» ya no existe`, arreglo: "Cambie LLM_MODELO en Supabase por un modelo vigente (aistudio.google.com)." };
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    return { nombre: "Modelo", ok: false, detalle: "Google rechazó la clave de Gemini", arreglo: "Cree una clave nueva en aistudio.google.com y reemplace GEMINI_API_KEY en Supabase." };
  }
  return { nombre: "Modelo", ok: false, detalle: `Gemini respondió ${r.status}`, arreglo: "Suele ser pasajero; si se repite mañana, revise aistudio.google.com." };
}

async function chequeoTelegram(pausado: boolean): Promise<Chequeo> {
  if (!telegramConfigurado()) return { nombre: "Telegram", ok: true, detalle: "no configurado" };
  if (pausado) return { nombre: "Telegram", ok: false, detalle: "en pausa por el botón de pánico", arreglo: "Si ya está todo bien, reactívelo en Ajustes → Conexiones." };
  await nombreDelBot();
  const w = await estadoWebhook();
  if (!w.url) return { nombre: "Telegram", ok: false, detalle: "el bot no tiene webhook", arreglo: "Desvincule y vuelva a vincular Telegram en Ajustes." };
  if (w.fechaError && Date.now() - w.fechaError.getTime() < DIA) {
    return { nombre: "Telegram", ok: false, detalle: `último error al recibir mensajes: ${w.ultimoError ?? "desconocido"}`, arreglo: "Revise los registros de jarvis-telegram en Supabase." };
  }
  return { nombre: "Telegram", ok: true, detalle: "el bot responde" };
}

export async function revisarSalud(userId: string, op: { googleConectado: boolean; etacConectado: boolean; telegramPausado: boolean }): Promise<Chequeo[]> {
  const db = admin();
  const hace24 = new Date(Date.now() - DIA).toISOString();
  const [modelo, telegram, google, github, etac, reloj, copia, copiaDrive, errores, denegados, registro, incidentes] = await Promise.all([
    intentar("Modelo", chequeoModelo, "Revise GEMINI_API_KEY y LLM_MODELO en Supabase."),
    intentar("Telegram", () => chequeoTelegram(op.telegramPausado), "Revise TELEGRAM_BOT_TOKEN en Supabase."),
    op.googleConectado
      ? intentar("Google", async () => { await accesoGoogle(userId); return { nombre: "Google", ok: true, detalle: "el permiso sigue vigente" }; },
        "Vuelva a conectar Google en Ajustes → Conexiones.")
      : Promise.resolve<Chequeo>({ nombre: "Google", ok: true, detalle: "no conectado" }),
    githubConfigurado() ? revisarToken().then((r) => chequeoGithub(r)) : Promise.resolve<Chequeo>({ nombre: "GitHub", ok: true, detalle: "no configurado" }),
    etacConfigurado() && op.etacConectado
      ? intentar("ETAC", async () => { const d = await leerEtac(); return { nombre: "ETAC", ok: true, detalle: `${d.personas.length} persona(s)` }; },
        "Revise el usuario de solo lectura de ETAC (secrets ETAC_* en Supabase).")
      : Promise.resolve<Chequeo>({ nombre: "ETAC", ok: true, detalle: "no conectado" }),
    db.rpc("reloj_fallas_24h").then(({ data, error }): Chequeo => {
      if (error) return { nombre: "Reloj", ok: false, detalle: error.message, arreglo: "Revise el workflow Backend (paso «Configurar el reloj»)." };
      const n = Number(data);
      return n > 0
        ? { nombre: "Reloj", ok: false, detalle: `${n} ejecución(es) fallida(s) en 24 h`, arreglo: "Revise los registros de jarvis-cron en Supabase → Edge Functions." }
        : { nombre: "Reloj", ok: true, detalle: n < 0 ? "funciona (sin historial)" : "sin fallas" };
    }),
    db.from("config_privada").select("copia_ultima").eq("id", 1).maybeSingle().then(({ data }) => chequeoCopia(data?.copia_ultima ?? null)),
    Promise.all([
      db.from("config_privada").select("copia_ultima, copia_drive_ultima").eq("id", 1).maybeSingle(),
      db.from("ajustes").select("google_alcances").eq("user_id", userId).maybeSingle(),
    ]).then(([c, a]) => chequeoCopiaDrive({
      googleConectado: op.googleConectado,
      permisoCopias: ((a.data?.google_alcances ?? []) as string[]).includes(ALCANCE_COPIAS),
      copiaUltima: c.data?.copia_ultima ?? null,
      driveUltima: c.data?.copia_drive_ultima ?? null,
    })),
    db.from("actividad").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("ok", false).neq("tipo", "acceso_denegado").gte("creado", hace24),
    db.from("actividad").select("id", { count: "exact", head: true }).eq("tipo", "acceso_denegado").gte("creado", hace24),
    // Defensa D1: recorre toda la cadena del registro y las anclas
    db.rpc("verificar_cadena_actividad").then(({ data, error }): Chequeo => error
      ? { nombre: "Registro de actividad", ok: false, detalle: error.message.slice(0, 160),
        arreglo: "Revise que se haya aplicado la migración de la Defensa D1 (workflow Backend)." }
      : chequeoRegistro(data as ControlCadena)),
    db.from("incidentes").select("nombre, gravedad").eq("user_id", userId).eq("estado", "abierto").limit(50)
      .then(({ data, error }): Chequeo => error
        ? { nombre: "Incidentes", ok: true, detalle: "sin datos del Analista" }
        : chequeoIncidentes((data ?? []) as { nombre: string; gravedad: number }[])),
  ]);
  return [modelo, telegram, google, github, etac, reloj, copia, copiaDrive, ...chequeosActividad(errores.count ?? 0, denegados.count ?? 0), registro, incidentes];
}
