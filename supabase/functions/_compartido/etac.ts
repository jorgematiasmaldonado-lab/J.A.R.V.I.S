// =====================================================================
// J.A.R.V.I.S. · Conector de SOLO LECTURA a Gestión de Personal ETAC
// Autor: Maldonado Jorge Matias
//
// - ETAC publica, al sincronizar, un resumen por persona calculado con
//   sus propias funciones (horas, francos, licencia anual) y, aparte,
//   la salud (carpetas médicas, licencias médicas y ART, sin diagnósticos).
// - Jarvis entra con un usuario de ETAC de rol "lectura" (secrets
//   ETAC_EMAIL / ETAC_CLAVE) y lee SOLO esos resúmenes. Las reglas de la
//   base de ETAC impiden que ese usuario modifique nada; además, acá se
//   verifica que el rol sea "lectura" y si no, no se lee nada.
// - Los datos de ETAC no se guardan en Jarvis (caché de 5 minutos en
//   memoria). Solo los nombres pasan a "Nombres protegidos", cifrados.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { normalizarNombre } from "./cifrado.ts";
import { nombrePropio } from "./licencias.ts";
import { admin } from "./seguridad.ts";
import { cargarSeudonimos, guardarVarios } from "./seudonimos.ts";
import type { Seudonimizador } from "./seudonimizar.ts";

export class ErrorEtac extends Error {}

/** Secret sin espacios ni saltos de línea de más (pasa al copiar y pegar). */
const secreto = (k: string) => (Deno.env.get(k) ?? "").trim();

export function etacConfigurado(): boolean {
  return ["ETAC_SUPABASE_URL", "ETAC_CLAVE_PUBLICA", "ETAC_EMAIL", "ETAC_CLAVE"].every((k) => !!secreto(k));
}

/** Traduce el motivo del rechazo al entrar (sin mostrar nunca las credenciales). */
export function motivoIngreso(e: { code?: string; message?: string; status?: number } | null): string {
  const c = (e?.code ?? "").toLowerCase(), m = (e?.message ?? "").toLowerCase();
  if (c === "email_not_confirmed" || m.includes("not confirmed")) {
    return "el correo del usuario de Jarvis en ETAC todavía no está confirmado: abra el mail de confirmación que mandó ETAC (revise Spam y Promociones) y toque el enlace";
  }
  if (c === "invalid_credentials" || m.includes("invalid login")) {
    return "ETAC rechazó el correo o la contraseña: revise que ETAC_EMAIL y ETAC_CLAVE sean exactamente los de la cuenta creada en ETAC (pruebe entrar con ellos en ETAC)";
  }
  if (c === "user_banned") return "el usuario de Jarvis está bloqueado en ETAC";
  if (c === "over_request_rate_limit" || e?.status === 429) return "ETAC pidió esperar unos minutos por demasiados intentos";
  if (e?.status === 401 || m.includes("api key") || m.includes("apikey")) return "la clave pública de ETAC no es válida: revise ETAC_CLAVE_PUBLICA";
  return "no pude entrar a Gestión de Personal ETAC con el usuario de Jarvis (" + (c || e?.status || "sin respuesta") + "); revise ETAC_SUPABASE_URL, ETAC_EMAIL y ETAC_CLAVE";
}

export interface PersonaEtac {
  id: string;
  nombre: string;
  guardia: string;
  cargo: string;
  horas_min: number;
  francos: { disponibles: number; vencidos: number; tomados: number; obtenidos: number; proximo_a_vencer: { tipo: string; vence: string } | null };
  licencia_anual: { periodo: string; disponibles: number; usados: number; restantes: number; franjas: { desde: string; hasta: string }[] } | null;
  salud: {
    episodios: { tipo: string; desde: string; hasta: string; dias: number; certificado_presentado: boolean; homologacion: string | null }[];
    dias_carrera: number;
    tope_carrera: number;
  } | null;
}

export interface DatosEtac { personas: PersonaEtac[]; actualizado: string | null }

let cache: { t: number; datos: DatosEtac } | null = null;
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
// deno-lint-ignore no-control-regex
const txt = (x: unknown, max = 120) => String(x ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);

/** Arma las personas a partir de las filas de ETAC (lógica pura, para probar sin red). */
export function armarPersonas(filas: { coleccion: string; persona_id: string; guardia: string | null; data: Record<string, unknown>; updated_at: string }[]): DatosEtac {
  const porId = new Map<string, PersonaEtac>();
  let actualizado: string | null = null;
  for (const f of filas) {
    if (!f.persona_id) continue;
    if (!actualizado || f.updated_at > actualizado) actualizado = f.updated_at;
    const d = f.data ?? {};
    let p = porId.get(f.persona_id);
    if (!p) {
      p = { id: f.persona_id, nombre: nombrePropio(txt(d.nombre)), guardia: txt(d.guardia ?? f.guardia, 3).toUpperCase(), cargo: "", horas_min: 0,
        francos: { disponibles: 0, vencidos: 0, tomados: 0, obtenidos: 0, proximo_a_vencer: null }, licencia_anual: null, salud: null };
      porId.set(f.persona_id, p);
    }
    if (f.coleccion === "jarvis_resumen") {
      const fr = (d.francos ?? {}) as Record<string, unknown>;
      const prox = fr.proximo_a_vencer as { tipo?: string; vence?: string } | null;
      const la = d.licencia_anual as Record<string, unknown> | null;
      p.cargo = txt(d.cargo, 60);
      p.horas_min = num(d.horas_min);
      p.francos = {
        disponibles: num(fr.disponibles), vencidos: num(fr.vencidos), tomados: num(fr.tomados), obtenidos: num(fr.obtenidos),
        proximo_a_vencer: prox?.vence ? { tipo: txt(prox.tipo, 40), vence: txt(prox.vence, 10) } : null,
      };
      p.licencia_anual = la ? {
        periodo: txt(la.periodo, 20), disponibles: num(la.disponibles), usados: num(la.usados), restantes: num(la.restantes),
        franjas: (Array.isArray(la.franjas) ? la.franjas : []).slice(0, 6).map((x: { desde?: string; hasta?: string }) => ({ desde: txt(x.desde, 10), hasta: txt(x.hasta, 10) })),
      } : null;
    } else if (f.coleccion === "jarvis_salud") {
      p.salud = {
        episodios: (Array.isArray(d.episodios) ? d.episodios : []).slice(0, 20).map((e: Record<string, unknown>) => ({
          tipo: txt(e.tipo, 40), desde: txt(e.desde, 10), hasta: txt(e.hasta, 10), dias: num(e.dias),
          certificado_presentado: !!e.certificado_presentado, homologacion: e.homologacion ? txt(e.homologacion, 30) : null,
        })),
        dias_carrera: num(d.dias_carrera), tope_carrera: num(d.tope_carrera),
      };
    }
  }
  return { personas: [...porId.values()].filter((p) => p.nombre).sort((a, b) => a.guardia.localeCompare(b.guardia) || a.nombre.localeCompare(b.nombre)), actualizado };
}

/** Lee los resúmenes de ETAC con el usuario de solo lectura (caché de 5 minutos). */
export async function leerEtac(): Promise<DatosEtac> {
  if (cache && Date.now() - cache.t < 5 * 60_000) return cache.datos;
  if (!etacConfigurado()) throw new ErrorEtac("Gestión de Personal ETAC todavía no está conectada: faltan los datos del usuario de solo lectura en Supabase");
  const url = secreto("ETAC_SUPABASE_URL").replace(/\/(rest|auth)\/v1.*$/, "").replace(/\/$/, "");
  if (!/^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(url)) throw new ErrorEtac("ETAC_SUPABASE_URL no es una dirección válida (debe ser como https://xxxx.supabase.co)");
  const sb = createClient(url, secreto("ETAC_CLAVE_PUBLICA"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let ses, e1;
  try {
    ({ data: ses, error: e1 } = await sb.auth.signInWithPassword({ email: secreto("ETAC_EMAIL").toLowerCase(), password: secreto("ETAC_CLAVE") }));
  } catch {
    throw new ErrorEtac("no pude comunicarme con ETAC: revise ETAC_SUPABASE_URL");
  }
  if (e1 || !ses?.user) {
    console.error("ETAC rechazó el ingreso:", e1?.code ?? "", e1?.status ?? "");
    throw new ErrorEtac(motivoIngreso(e1 as { code?: string; message?: string; status?: number } | null));
  }
  try {
    // Defensa extra: Jarvis solo trabaja con un usuario de rol "lectura"
    const { data: perfil } = await sb.from("perfiles").select("rol, activo").eq("user_id", ses.user.id).maybeSingle();
    if (!perfil) {
      throw new ErrorEtac("la cuenta de Jarvis entró a ETAC pero todavía no tiene permiso: entre una vez a la app de ETAC con ese correo para que tome el permiso «Solo lectura», o revise que el correo autorizado sea el mismo");
    }
    if (perfil.rol !== "lectura" || perfil.activo === false) {
      throw new ErrorEtac("el usuario de Jarvis en ETAC tiene que tener el rol «Solo lectura» (por seguridad no leo nada con otro rol)");
    }
    const { data, error } = await sb.from("registros").select("coleccion, persona_id, guardia, data, updated_at")
      .in("coleccion", ["jarvis_resumen", "jarvis_salud"]).eq("borrado", false).limit(5000);
    if (error) throw new ErrorEtac("ETAC no respondió: " + error.message);
    const datos = armarPersonas(data ?? []);
    if (!datos.personas.length) throw new ErrorEtac("ETAC todavía no publicó el resumen: hay que abrir la app con el usuario administrador y sincronizar una vez");
    cache = { t: Date.now(), datos };
    return datos;
  } finally {
    await sb.auth.signOut().catch(() => {});
  }
}

/** Solo para pruebas. */
export function limpiarCacheEtac(): void {
  cache = null;
}

/**
 * Protege los nombres de ETAC: los guarda (cifrados) en Nombres protegidos y, si se
 * pasa un seudonimizador, se los enseña en el momento (antes de que algo llegue al modelo).
 */
export async function protegerNombres(userId: string, personas: PersonaEtac[], seud?: Seudonimizador): Promise<number> {
  const todos = personas.map((p) => p.nombre);
  const nuevos = await guardarVarios(userId, personas.map((p) => {
    const t = p.nombre.split(" ");
    const alias = [[...t.slice(1), t[0]].join(" ")];
    const apellido = normalizarNombre(t[0]);
    if (apellido.length >= 4 && todos.filter((n) => normalizarNombre(n.split(" ")[0]) === apellido).length === 1) alias.push(t[0]);
    return { valor: p.nombre, alias };
  }), "etac");
  if (seud) seud.agregar(await cargarSeudonimos(userId));
  return nuevos;
}

/** Marca que la conexión funciona (para que el reloj copie los nombres una vez por día). */
export async function marcarConectado(userId: string): Promise<void> {
  await admin().from("ajustes").update({ etac_conectado: true }).eq("user_id", userId).eq("etac_conectado", false);
}

export async function sincronizarNombresEtac(userId: string, zona: string): Promise<{ personas: number; nuevos: number }> {
  limpiarCacheEtac();
  const d = await leerEtac();
  const nuevos = await protegerNombres(userId, d.personas);
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(new Date());
  await admin().from("ajustes").update({ etac_sincronizado: hoy }).eq("user_id", userId);
  return { personas: d.personas.length, nuevos };
}
