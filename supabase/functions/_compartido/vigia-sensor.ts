// =====================================================================
// J.A.R.V.I.S. · Sensor de las bases (Fase 6C parte 2)
// Autor: Maldonado Jorge Matias
//
// Una función chiquita que el dueño instala en la base de Supabase de
// cada app (pega el SQL que genera Jarvis). Cada hora Jarvis la llama con
// la clave pública de la app y una contraseña propia del sensor, y recibe
// SOLO cantidades y nombres de tablas:
//   - tablas sin RLS (las vea o no la página);
//   - políticas abiertas a cualquiera y funciones privilegiadas que un
//     desconocido puede ejecutar;
//   - cuántos usuarios hay, cuántos nuevos en 24 h y cuántos entraron en
//     la última hora.
// Nunca devuelve correos, nombres ni filas. La contraseña queda cifrada en
// Jarvis; en la app queda solo su huella (SHA-256).
// Lo que no puede ver: intentos fallidos de entrar (Supabase no los deja
// contar desde la base).
// =====================================================================

import { cifrar, descifrar } from "./cifrado.ts";
import { leerLimitado } from "./guardian-barrido.ts";
import { admin } from "./seguridad.ts";
import { claves } from "./seudonimos.ts";

const TIEMPO_MS = 10_000;
const VERSION_SENSOR = 1;

// ---------------------------------------------------------------------
// El SQL que se pega en la app (con pruebas sobre un Postgres real)
// ---------------------------------------------------------------------

/** SQL del sensor con la huella de su contraseña. No lleva ninguna clave. */
export function sqlSensor(huellaHex: string): string {
  if (!/^[0-9a-f]{64}$/.test(huellaHex)) throw new Error("huella inválida");
  return `-- =====================================================================
-- Sensor de J.A.R.V.I.S. · versión ${VERSION_SENSOR}
-- Pegar completo en Supabase → SQL Editor de ESTA app y tocar Run.
-- Devuelve a Jarvis solo cantidades y nombres de tablas: nunca correos,
-- nombres de personas ni filas. Solo responde con la contraseña de Jarvis,
-- de la que acá queda únicamente la huella. Para quitarlo:
--   drop function public.sensor_jarvis(text); drop table public.jarvis_sensor_llave;
-- =====================================================================
create table if not exists public.jarvis_sensor_llave (
  id integer primary key check (id = 1),
  huella text not null check (huella ~ '^[0-9a-f]{64}$')
);
alter table public.jarvis_sensor_llave enable row level security;
revoke all on public.jarvis_sensor_llave from public, anon, authenticated;
insert into public.jarvis_sensor_llave (id, huella) values (1, '${huellaHex}')
  on conflict (id) do update set huella = excluded.huella;

create or replace function public.sensor_jarvis(token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $sensor$
declare
  esperada text;
  sin_rls text[];
  abiertas text[];
  funciones text[];
  usuarios integer := null;
  nuevos integer := null;
  ingresos integer := null;
begin
  select huella into esperada from public.jarvis_sensor_llave where id = 1;
  if esperada is null or token is null
     or encode(pg_catalog.sha256(convert_to(token, 'UTF8')), 'hex') <> esperada then
    perform pg_catalog.pg_sleep(1);
    raise exception 'no autorizado' using errcode = '42501';
  end if;

  -- Tablas del esquema público sin RLS
  select coalesce(array_agg(c.relname::text order by c.relname), '{}') into sin_rls
  from (select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
        order by c.relname limit 60) c;

  -- Políticas abiertas a cualquiera (anon o public con condición "true")
  select coalesce(array_agg(distinct p.tablename::text), '{}') into abiertas
  from pg_catalog.pg_policies p
  where p.schemaname = 'public'
    and (p.roles && array['anon', 'public']::name[])
    and (coalesce(p.qual, '') in ('true', '(true)') or coalesce(p.with_check, '') in ('true', '(true)'));
  abiertas := abiertas[1:60];

  -- Funciones privilegiadas (security definer) que un desconocido puede ejecutar
  select coalesce(array_agg(f.proname::text order by f.proname), '{}') into funciones
  from (select distinct p.proname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and p.proname <> 'sensor_jarvis'
          and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
        order by p.proname limit 60) f;

  -- Usuarios: solo cantidades
  if to_regclass('auth.users') is not null then
    execute 'select count(*)::int,
                    (count(*) filter (where created_at > now() - interval ''24 hours''))::int,
                    (count(*) filter (where last_sign_in_at > now() - interval ''1 hour''))::int
             from auth.users'
      into usuarios, nuevos, ingresos;
  end if;

  return jsonb_build_object(
    'version', ${VERSION_SENSOR},
    'sin_rls', to_jsonb(sin_rls),
    'politicas_abiertas', to_jsonb(abiertas),
    'funciones_anon', to_jsonb(funciones),
    'usuarios', usuarios,
    'nuevos_24h', nuevos,
    'ingresos_1h', ingresos
  );
end;
$sensor$;

revoke all on function public.sensor_jarvis(text) from public;
grant execute on function public.sensor_jarvis(text) to anon, authenticated;
-- Que la API vea la función nueva enseguida
notify pgrst, 'reload schema';
`;
}

// ---------------------------------------------------------------------
// Piezas puras (con pruebas)
// ---------------------------------------------------------------------

export interface Lectura {
  sin_rls: string[];
  politicas_abiertas: string[];
  funciones_anon: string[];
  usuarios: number | null;
  nuevos_24h: number | null;
  ingresos_1h: number | null;
}

export type Respuesta = { tipo: "ok"; lectura: Lectura } | { tipo: "sin_instalar" } | { tipo: "no_autorizado" } | { tipo: "error"; motivo: string };

const NOMBRE = /^[A-Za-z_][A-Za-z0-9_$-]{0,62}$/;
const nombres = (v: unknown): string[] => Array.isArray(v) ? v.filter((x) => typeof x === "string" && NOMBRE.test(x)).slice(0, 60) : [];
const numero = (v: unknown): number | null => Number.isInteger(v) && (v as number) >= 0 ? v as number : null;

/** Interpreta la respuesta de la función del sensor. */
export function leerRespuesta(status: number, cuerpo: unknown): Respuesta {
  const codigo = (cuerpo as { code?: string })?.code ?? "";
  if (status === 404 || codigo === "PGRST202") return { tipo: "sin_instalar" };
  if (status === 401 || status === 403 || codigo === "42501") return { tipo: "no_autorizado" };
  if (status !== 200 || !cuerpo || typeof cuerpo !== "object") {
    const c = typeof codigo === "string" && /^[A-Z0-9_]{2,12}$/i.test(codigo) ? ` · ${codigo}` : "";
    return { tipo: "error", motivo: `HTTP ${status}${c}` };
  }
  const c = cuerpo as Record<string, unknown>;
  return {
    tipo: "ok",
    lectura: {
      sin_rls: nombres(c.sin_rls), politicas_abiertas: nombres(c.politicas_abiertas), funciones_anon: nombres(c.funciones_anon),
      usuarios: numero(c.usuarios), nuevos_24h: numero(c.nuevos_24h), ingresos_1h: numero(c.ingresos_1h),
    },
  };
}

export interface EvaluacionSensor {
  estado: "ok" | "aviso" | "alerta" | "sin_instalar" | "error";
  detalle: string;
  graves: { clave: string; texto: string }[];
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Decide el estado de una app según su sensor. `dia` = fecha local, para avisar usuarios nuevos una vez por día. */
export function evaluarSensor(r: Respuesta, registroAbierto: boolean, dia: string): EvaluacionSensor {
  if (r.tipo === "sin_instalar") return { estado: "sin_instalar", detalle: "Sensor sin instalar: pegue el SQL en esa app.", graves: [] };
  if (r.tipo === "no_autorizado") {
    return { estado: "error", detalle: "El sensor no reconoce la contraseña: genere el SQL de nuevo y vuelva a pegarlo.", graves: [] };
  }
  if (r.tipo === "error") return { estado: "error", detalle: `No pude consultar el sensor (${r.motivo}).`, graves: [] };
  const l = r.lectura;
  const graves: EvaluacionSensor["graves"] = l.sin_rls.map((t) => ({
    clave: `sinrls:${t}`, texto: `La tabla "${t}" no tiene RLS: cualquiera con la clave pública puede leerla y cambiarla.`,
  }));
  if (!registroAbierto && (l.nuevos_24h ?? 0) > 0) {
    graves.push({
      clave: `nuevos:${dia}`,
      texto: `${plural(l.nuevos_24h!, "usuario nuevo", "usuarios nuevos")} en 24 horas, en una app donde nadie se registra solo.`,
    });
  }
  const partes: string[] = [];
  if (l.sin_rls.length) partes.push(plural(l.sin_rls.length, "tabla sin RLS", "tablas sin RLS"));
  if (!registroAbierto && (l.nuevos_24h ?? 0) > 0) partes.push(plural(l.nuevos_24h!, "usuario nuevo", "usuarios nuevos"));
  if (l.politicas_abiertas.length) partes.push(plural(l.politicas_abiertas.length, "tabla con política abierta", "tablas con política abierta"));
  if (l.funciones_anon.length) partes.push(plural(l.funciones_anon.length, "función abierta a anónimos", "funciones abiertas a anónimos"));
  const usuarios = l.usuarios == null ? "" : ` · ${plural(l.usuarios, "usuario", "usuarios")}`;
  if (graves.length) return { estado: "alerta", detalle: (partes.join(", ") + usuarios).slice(0, 300), graves };
  if (partes.length) return { estado: "aviso", detalle: (partes.join(", ") + " (conviene confirmar que sea a propósito)" + usuarios).slice(0, 300), graves };
  return { estado: "ok", detalle: ("Todo con RLS y sin permisos abiertos" + usuarios + ".").slice(0, 300), graves };
}

/** Huella hexadecimal SHA-256 de la contraseña del sensor (lo único que queda en la app). */
export async function huellaToken(token: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function tokenNuevo(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------------------------------------------------------------------
// Con la base
// ---------------------------------------------------------------------

export class ErrorSensor extends Error {
  constructor(public codigo: "no_existe" | "sin_base", mensaje: string) { super(mensaje); }
}

/**
 * Genera (o regenera) la contraseña del sensor de una app y devuelve el SQL
 * para pegar. La contraseña queda cifrada; el SQL lleva solo su huella.
 */
export async function generarSensor(userId: string, sitioId: number): Promise<{ sql: string; proyecto: string }> {
  const db = admin();
  const [{ data: sitio }, { data: base }] = await Promise.all([
    db.from("vigia_sitios").select("id").eq("id", sitioId).eq("user_id", userId).maybeSingle(),
    db.from("vigia_bases").select("motor, proyecto").eq("sitio_id", sitioId).eq("user_id", userId).maybeSingle(),
  ]);
  if (!sitio) throw new ErrorSensor("no_existe", "esa app ya no existe");
  if (base?.motor !== "supabase" || !base.proyecto) {
    throw new ErrorSensor("sin_base", "el sensor es para apps con Supabase: espere la primera prueba de las bases de esa app");
  }
  const token = tokenNuevo();
  const token_cifrado = await cifrar(await claves(), token);
  const { error } = await db.from("vigia_sensores").upsert({
    user_id: userId, sitio_id: sitioId, token_cifrado, instalado: false, estado: "sin_instalar",
    detalle: "Sensor generado. Si ya pegó el SQL en esa app, se confirma en la próxima revisión (cada hora).", avisados: [], revisado: null,
  }, { onConflict: "user_id,sitio_id" });
  if (error) throw new Error("guardar sensor: " + error.message);
  return { sql: sqlSensor(await huellaToken(token)), proyecto: base.proyecto };
}

/** Llama a la función del sensor de una app. Nunca lanza. */
export async function consultarSensor(proyecto: string, clavePublica: string, tokenCifrado: string, pedir: typeof fetch = fetch): Promise<Respuesta> {
  let token: string;
  try { token = await descifrar(await claves(), tokenCifrado); } catch { return { tipo: "error", motivo: "no pude descifrar la contraseña" }; }
  const h: Record<string, string> = { apikey: clavePublica, "Content-Type": "application/json", "User-Agent": "Jarvis-Vigia/1.0" };
  if (clavePublica.startsWith("eyJ")) h.Authorization = `Bearer ${clavePublica}`;
  try {
    const r = await pedir(`https://${proyecto}.supabase.co/rest/v1/rpc/sensor_jarvis`, {
      method: "POST", headers: h, body: JSON.stringify({ token }), signal: AbortSignal.timeout(TIEMPO_MS),
    });
    let cuerpo: unknown = null;
    try { cuerpo = JSON.parse(await leerLimitado(r, 256 * 1024)); } catch { /* sin cuerpo legible */ }
    return leerRespuesta(r.status, cuerpo);
  } catch (e) {
    return { tipo: "error", motivo: (e as Error).name === "TimeoutError" ? "no respondió en 10 s" : "sin conexión" };
  }
}

/** Texto del aviso por Telegram (solo para el dueño, no va a Gemini). */
export function textoAvisoSensor(app: string, graves: EvaluacionSensor["graves"]): string {
  const lineas = graves.slice(0, 5).map((g) => "• " + g.texto);
  if (graves.length > 5) lineas.push(`• y ${graves.length - 5} más.`);
  const usuarios = graves.some((g) => g.clave.startsWith("nuevos:"))
    ? "\nSi no reconoce esos usuarios: Supabase → Authentication → Users, revíselos y desactive el registro libre (Sign In / Providers)."
    : "";
  const rls = graves.some((g) => g.clave.startsWith("sinrls:")) ? "\nPara las tablas: active RLS con políticas por usuario (Table Editor → RLS)." : "";
  return `🔴 Sensor de la base: ${app}\n${lineas.join("\n")}\n\nQué hacer:${rls}${usuarios}\nPuede pedírselo a Claude Code en ese repositorio.`;
}
