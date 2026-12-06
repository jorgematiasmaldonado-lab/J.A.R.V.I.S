-- =====================================================================
-- J.A.R.V.I.S. · Fase 5 · Blindaje
-- Autor: Maldonado Jorge Matias
--
-- 1. Las sesiones vencen a los 7 días: es_dueno() exige que la última
--    verificación (claim "amr", que NO se renueva al refrescar el token)
--    sea de los últimos 7 días. Misma regla que sesionDentroDePlazo().
-- 2. Copia en Google Drive: se anota la carpeta y la última subida.
-- 3. Telegram: un solo registro por hora por remitente desconocido.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. ¿Quien consulta es el dueño, con MFA, con una sesión posterior al
--    último pánico y verificada hace menos de 7 días?
-- ---------------------------------------------------------------------
create or replace function public.es_dueno()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select coalesce((select max((x ->> 'timestamp')::bigint)
                       from jsonb_array_elements(
                              case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
                                   then (select auth.jwt()) -> 'amr' else '[]'::jsonb end) x), 0) as ultima
  )
  select exists (
    select 1 from public.dueno d, v
     where d.user_id = (select auth.uid())
       and (d.sesiones_desde is null or v.ultima >= floor(extract(epoch from d.sesiones_desde)))
       and v.ultima >= floor(extract(epoch from now())) - 7 * 86400
  ) and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;
revoke all on function public.es_dueno() from public, anon;
grant execute on function public.es_dueno() to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Copia en Google Drive
-- ---------------------------------------------------------------------
alter table public.config_privada
  add column if not exists drive_carpeta_copias text,   -- id de la carpeta "Jarvis · Copias"
  add column if not exists copia_drive_ultima timestamptz;

-- ---------------------------------------------------------------------
-- 3. Telegram: remitentes desconocidos. Solo se guarda una huella
--    (SHA-256 del id, no el id) y la hora; se olvida al día.
-- ---------------------------------------------------------------------
create table if not exists public.telegram_desconocidos (
  remitente text primary key check (remitente ~ '^[0-9a-f]{64}$'),
  ultimo_registro timestamptz not null default now()
);
alter table public.telegram_desconocidos enable row level security;
revoke all on public.telegram_desconocidos from public, anon, authenticated;
-- Sin políticas para usuarios: solo la usa el servidor (service_role).

-- ¿Hay que registrar este mensaje? Sí la primera vez y después una vez por hora.
create or replace function public.telegram_registrar_desconocido(p_remitente text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  insert into public.telegram_desconocidos as t (remitente, ultimo_registro)
  values (p_remitente, now())
  on conflict (remitente) do update set ultimo_registro = now()
   where t.ultimo_registro < now() - interval '1 hour'
  returning true into v_ok;
  -- Limpieza: no hace falta recordar remitentes de hace más de un día
  delete from public.telegram_desconocidos where ultimo_registro < now() - interval '1 day';
  return coalesce(v_ok, false);
end;
$$;
revoke all on function public.telegram_registrar_desconocido(text) from public, anon, authenticated;
grant execute on function public.telegram_registrar_desconocido(text) to service_role;
