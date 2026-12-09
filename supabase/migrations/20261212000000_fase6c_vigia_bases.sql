-- =====================================================================
-- J.A.R.V.I.S. · Fase 6C · Vigía de las bases (prueba desde afuera)
-- Autor: Maldonado Jorge Matias
--
-- Cada hora el reloj entra a la base de cada app vigilada COMO UN
-- DESCONOCIDO: con la clave pública que la propia página ya publica y sin
-- iniciar sesión. Pide solo la CANTIDAD de filas que ve (nunca su
-- contenido) y nunca escribe. Si alguna tabla o colección se puede leer
-- así, avisa. Acá se guardan cantidades y nombres de tablas, nunca datos.
-- La clave pública queda solo en el servidor: la web no puede leer esa
-- columna (permisos por columna). La web solo LEE (RLS).
-- =====================================================================

create table if not exists public.vigia_bases (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  sitio_id bigint not null references public.vigia_sitios (id) on delete cascade,
  -- Qué base encontró en la página ('ninguna' si no usa Supabase ni Firebase)
  motor text not null default 'ninguna' check (motor in ('supabase', 'firebase', 'ninguna')),
  proyecto text check (proyecto ~ '^[a-z0-9-]{4,40}$'),
  -- Clave PÚBLICA de la página (anon/publishable de Supabase o apiKey web de Firebase). Solo el servidor la lee.
  clave_publica text check (char_length(clave_publica) <= 400),
  -- Tablas o colecciones a probar (las de la lista de Supabase y las que nombra el código de la página)
  objetos text[] not null default '{}' check (cardinality(objetos) <= 60),
  -- Resultado: las que se pueden leer sin sesión [{nombre, filas}], y cuántas están protegidas o vacías
  expuestas jsonb not null default '[]'::jsonb,
  protegidas integer not null default 0 check (protegidas >= 0),
  vacias integer not null default 0 check (vacias >= 0),
  errores integer not null default 0 check (errores >= 0),
  -- La página publica una clave de SERVICIO (grave): nunca se guarda su valor
  clave_servicio boolean not null default false,
  estado text not null default 'sin_datos' check (estado in ('ok', 'aviso', 'alerta', 'sin_datos')),
  detalle text check (char_length(detalle) <= 300),
  avisados text[] not null default '{}' check (cardinality(avisados) <= 100),
  descubierto timestamptz,
  revisado timestamptz not null default now(),
  unique (user_id, sitio_id)
);
create index if not exists vigia_bases_user_idx on public.vigia_bases (user_id);

alter table public.vigia_bases enable row level security;
revoke all on public.vigia_bases from public, anon, authenticated;
-- La web lee todo MENOS clave_publica
grant select (id, user_id, sitio_id, motor, proyecto, objetos, expuestas, protegidas, vacias, errores,
              clave_servicio, estado, detalle, descubierto, revisado) on public.vigia_bases to authenticated;
grant select, insert, update, delete on public.vigia_bases to service_role;

drop policy if exists vigia_bases_select on public.vigia_bases;
create policy vigia_bases_select on public.vigia_bases for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));

-- Última revisión de las bases (la toma el reloj con un candado)
alter table public.config_privada add column if not exists bases_ultimo timestamptz;

create or replace function public.hay_trabajo_reloj()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.recordatorios r
            where r.estado in ('pendiente', 'avisado') and r.proximo_aviso <= now())
    or exists (select 1 from public.ajustes a
               where a.resumen_activo and a.telegram_chat_id is not null
                 and (now() at time zone a.zona_horaria)::time >= a.resumen_hora
                 and (now() at time zone a.zona_horaria)::time < a.resumen_hora + interval '3 hours'
                 and (a.ultimo_resumen is null or a.ultimo_resumen < (now() at time zone a.zona_horaria)::date))
    or exists (select 1 from public.ajustes a, public.config_privada c
               where a.google_conectado and a.avisar_eventos
                 and (c.ultima_sync is null or c.ultima_sync < now() - interval '15 minutes'))
    or exists (select 1 from public.ajustes a
               where a.google_conectado
                 and 'https://www.googleapis.com/auth/contacts.readonly' = any (a.google_alcances)
                 and (a.contactos_sincronizado is null or a.contactos_sincronizado < (now() at time zone a.zona_horaria)::date))
    or exists (select 1 from public.ajustes a
               where a.etac_conectado
                 and (a.etac_sincronizado is null or a.etac_sincronizado < (now() at time zone a.zona_horaria)::date))
    -- Vigilancia diaria, desde las 08:00 hora local
    or exists (select 1 from public.ajustes a join public.dueno d on d.user_id = a.user_id, public.config_privada c
               where (now() at time zone a.zona_horaria)::time >= time '08:00'
                 and (c.vigilancia_fecha is null or c.vigilancia_fecha < (now() at time zone a.zona_horaria)::date))
    -- Guardián (Fase 6A-2): barrido de las apps vigiladas cada 15 minutos
    or (exists (select 1 from public.vigia_sitios v where v.activo)
        and exists (select 1 from public.config_privada c
                    where c.guardian_ultimo is null or c.guardian_ultimo < now() - interval '15 minutes'))
    -- Problema visto una sola vez: se confirma a los 2 minutos, sin esperar 15
    or (exists (select 1 from public.vigia_sitios v where v.activo and v.problema is not null and v.problema <> 'cambio' and v.seguidos = 1)
        and exists (select 1 from public.config_privada c where c.guardian_ultimo < now() - interval '2 minutes'))
    -- Vigía del código (Fase 6B): avisos de GitHub cada hora
    or exists (select 1 from public.config_privada c
               where c.codigo_ultimo is null or c.codigo_ultimo < now() - interval '60 minutes')
    -- Vigía de las bases (Fase 6C): prueba desde afuera, cada hora
    or (exists (select 1 from public.vigia_sitios v where v.activo)
        and exists (select 1 from public.config_privada c
                    where c.bases_ultimo is null or c.bases_ultimo < now() - interval '60 minutes'));
$$;
revoke all on function public.hay_trabajo_reloj() from public, anon, authenticated;
grant execute on function public.hay_trabajo_reloj() to service_role;
