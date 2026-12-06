// =====================================================================
// J.A.R.V.I.S. · Google Calendar (OAuth 2.0 con PKCE)
// Autor: Maldonado Jorge Matias
//
// - Permisos mínimos:
//     calendar.events     ver y crear eventos
//     drive.readonly      buscar y leer archivos de Drive (Fase 3C-1, sin modificar nada)
//     contacts.readonly   leer los contactos (Fase 3C-1)
//     drive.file          guardar la copia de seguridad cifrada (Fase 5): solo
//                         ve y toca los archivos que Jarvis mismo crea
//   Google deja otorgarlos uno por uno: se guarda cuáles se dieron.
// - El refresh token vive cifrado en Supabase Vault; acá solo se pide un
//   token de acceso de corta duración cada vez que hace falta.
// - Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
// =====================================================================

import { admin } from "./seguridad.ts";

export const ALCANCE = "https://www.googleapis.com/auth/calendar.events";
export const ALCANCE_DRIVE = "https://www.googleapis.com/auth/drive.readonly";
export const ALCANCE_CONTACTOS = "https://www.googleapis.com/auth/contacts.readonly";
export const ALCANCE_COPIAS = "https://www.googleapis.com/auth/drive.file";
const ALCANCES = [ALCANCE, ALCANCE_DRIVE, ALCANCE_CONTACTOS, ALCANCE_COPIAS];
const AUTORIZAR = "https://accounts.google.com/o/oauth2/v2/auth";
// GOOGLE_APIS_URL permite apuntar a un Google de prueba (nunca se usa en producción)
const PRUEBA = (Deno.env.get("GOOGLE_APIS_URL") ?? "").replace(/\/$/, "");
const TOKEN = (PRUEBA || "https://oauth2.googleapis.com") + "/token";
const REVOCAR = (PRUEBA || "https://oauth2.googleapis.com") + "/revoke";
const CALENDARIO = (PRUEBA || "https://www.googleapis.com") + "/calendar/v3/calendars/primary/events";

export class ErrorGoogle extends Error {}

function requerida(nombre: string): string {
  const v = Deno.env.get(nombre);
  if (!v) throw new Error(`Falta configurar el secret ${nombre}`);
  return v;
}

export function urlRetorno(): string {
  return `${requerida("SUPABASE_URL").replace(/\/$/, "")}/functions/v1/jarvis-google`;
}

// ---------------------------------------------------------------------
// Utilidades de seguridad
// ---------------------------------------------------------------------
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function aleatorio(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** PKCE: el verificador queda en el servidor; a Google solo va su hash. */
export async function pkce(): Promise<{ verificador: string; desafio: string }> {
  const verificador = aleatorio(48);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)));
  return { verificador, desafio: base64url(h) };
}

export function urlAutorizacion(op: { clientId: string; redirect: string; estado: string; desafio: string }): string {
  const p = new URLSearchParams({
    client_id: op.clientId,
    redirect_uri: op.redirect,
    response_type: "code",
    scope: ALCANCES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state: op.estado,
    code_challenge: op.desafio,
    code_challenge_method: "S256",
  });
  return `${AUTORIZAR}?${p}`;
}

// ---------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------
async function pedirToken(cuerpo: Record<string, string>): Promise<Record<string, unknown>> {
  const r = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: requerida("GOOGLE_CLIENT_ID"), client_secret: requerida("GOOGLE_CLIENT_SECRET"), ...cuerpo }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new ErrorGoogle(`Google rechazó el pedido de permiso (${(j as { error?: string }).error ?? r.status})`);
    (e as ErrorGoogle & { codigo?: string }).codigo = (j as { error?: string }).error;
    throw e;
  }
  return j;
}

/** Cambia el código de autorización por el refresh token. Devuelve también los permisos otorgados. */
export async function canjearCodigo(codigo: string, verificador: string): Promise<{ refresh: string; alcances: string[] }> {
  const j = await pedirToken({ grant_type: "authorization_code", code: codigo, code_verifier: verificador, redirect_uri: urlRetorno() });
  const refresh = j.refresh_token as string | undefined;
  if (!refresh) throw new ErrorGoogle("Google no entregó un permiso permanente; quite el acceso de Jarvis en su cuenta de Google y vuelva a conectar");
  const alcances = String(j.scope ?? "").split(/\s+/).filter((x) => ALCANCES.includes(x));
  if (!alcances.includes(ALCANCE)) throw new ErrorGoogle("no se otorgó el permiso del calendario");
  return { refresh, alcances };
}

// ---------------------------------------------------------------------
// Token de acceso (compartido por Calendar, Drive y contactos)
// ---------------------------------------------------------------------
/** Pide un token de acceso de corta duración con el refresh token guardado en Vault. */
export async function accesoGoogle(userId: string): Promise<string> {
  const { data: refresh, error } = await admin().rpc("leer_token_google", { p_user: userId });
  if (error) throw new Error("leer_token_google: " + error.message);
  if (!refresh) throw new ErrorGoogle("Google no está conectado; conéctelo en Ajustes");
  try {
    const j = await pedirToken({ grant_type: "refresh_token", refresh_token: refresh as string });
    return j.access_token as string;
  } catch (e) {
    // invalid_grant = el permiso fue revocado o venció: se marca como desconectado
    if ((e as { codigo?: string }).codigo === "invalid_grant") {
      await admin().from("ajustes").update({ google_conectado: false, google_alcances: [] }).eq("user_id", userId);
      await admin().rpc("borrar_token_google", { p_user: userId });
      throw new ErrorGoogle("perdí el permiso de Google; vuelva a conectarlo en Ajustes");
    }
    throw e;
  }
}

/** ¿Qué permisos de Google tiene hoy el dueño? (sin llamar a Google) */
export async function permisosGoogle(userId: string): Promise<{ conectado: boolean; drive: boolean; contactos: boolean; copias: boolean }> {
  const { data } = await admin().from("ajustes").select("google_conectado, google_alcances").eq("user_id", userId).maybeSingle();
  const a: string[] = data?.google_alcances ?? [];
  const con = !!data?.google_conectado;
  return { conectado: con, drive: con && a.includes(ALCANCE_DRIVE), contactos: con && a.includes(ALCANCE_CONTACTOS), copias: con && a.includes(ALCANCE_COPIAS) };
}

export async function revocar(token: string): Promise<void> {
  await fetch(`${REVOCAR}?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => {});
}

// ---------------------------------------------------------------------
// Calendario
// ---------------------------------------------------------------------
export interface Evento {
  id: string;
  titulo: string;
  inicio: string; // ISO con zona, o AAAA-MM-DD si es de todo el día
  fin: string;
  todoElDia: boolean;
  lugar: string | null;
}

interface EventoGoogle {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

function convertir(e: EventoGoogle): Evento {
  return {
    id: e.id,
    titulo: e.summary?.trim() || "(sin título)",
    inicio: e.start?.dateTime ?? e.start?.date ?? "",
    fin: e.end?.dateTime ?? e.end?.date ?? "",
    todoElDia: !e.start?.dateTime,
    lugar: e.location?.trim() || null,
  };
}

export class Calendario {
  private acceso: string | null = null;
  constructor(private userId: string) {}

  private async token(): Promise<string> {
    if (!this.acceso) this.acceso = await accesoGoogle(this.userId);
    return this.acceso;
  }

  private async pedir(url: string, init: RequestInit = {}): Promise<unknown> {
    const r = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new ErrorGoogle(`Google Calendar respondió ${r.status}`);
    return r.json();
  }

  async listar(desde: Date, hasta: Date): Promise<Evento[]> {
    const p = new URLSearchParams({
      timeMin: desde.toISOString(), timeMax: hasta.toISOString(),
      singleEvents: "true", orderBy: "startTime", maxResults: "50",
    });
    const j = await this.pedir(`${CALENDARIO}?${p}`) as { items?: EventoGoogle[] };
    return (j.items ?? []).filter((e) => e.status !== "cancelled").map(convertir);
  }

  async crear(op: { titulo: string; inicio: Date; fin: Date; zona: string; lugar?: string; descripcion?: string }): Promise<Evento> {
    const cuerpo = {
      summary: op.titulo,
      location: op.lugar || undefined,
      description: op.descripcion || undefined,
      start: { dateTime: op.inicio.toISOString(), timeZone: op.zona },
      end: { dateTime: op.fin.toISOString(), timeZone: op.zona },
    };
    return convertir(await this.pedir(CALENDARIO, { method: "POST", body: JSON.stringify(cuerpo) }) as EventoGoogle);
  }
}

/** ¿Hay calendario conectado? (sin llamar a Google) */
export async function googleConectado(userId: string): Promise<boolean> {
  const { data } = await admin().from("ajustes").select("google_conectado").eq("user_id", userId).maybeSingle();
  return !!data?.google_conectado;
}
