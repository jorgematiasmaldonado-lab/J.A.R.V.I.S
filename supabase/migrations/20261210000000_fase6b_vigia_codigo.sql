-- =====================================================================
-- J.A.R.V.I.S. · Fase 6B · Vigía del código
-- Autor: Maldonado Jorge Matias
--
-- Cada hora el reloj lee los avisos de seguridad de GitHub de cada
-- repositorio (librerías con fallas, claves expuestas y código riesgoso)
-- y guarda acá SOLO cantidades por repositorio. Nunca se guarda la clave
-- filtrada ni el texto del aviso: solo el tipo y los números de aviso ya
-- informados por Telegram, para no repetir. La web solo LEE (RLS).
-- =====================================================================

create table if not exists public.vigia_codigo (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  repo text not null check (repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' and char_length(repo) <= 200),
  privado boolean not null default false,
  -- Librerías con fallas conocidas (Dependabot), por gravedad
  libs_criticas integer not null default 0 check (libs_criticas >= 0),
  libs_altas integer not null default 0 check (libs_altas >= 0),
  libs_otras integer not null default 0 check (libs_otras >= 0),
  -- Claves expuestas (secret scanning o el revisor diario del repo privado)
  claves integer not null default 0 check (claves >= 0),
  -- Código riesgoso (CodeQL)
  codigo_graves integer not null default 0 check (codigo_graves >= 0),
  codigo_otros integer not null default 0 check (codigo_otros >= 0),
  -- Qué se pudo leer: ok, apagado (no activado en GitHub) o sin_permiso (falta permiso en el token)
  fuentes jsonb not null default '{}'::jsonb,
  estado text not null default 'ok' check (estado in ('ok', 'aviso', 'alerta', 'sin_datos')),
  detalle text check (char_length(detalle) <= 300),
  -- Avisos graves ya mandados por Telegram ("clave:12", "lib:5", "cod:3", "accion:999")
  avisados text[] not null default '{}' check (cardinality(avisados) <= 200),
  revisado timestamptz not null default now(),
  unique (user_id, repo)
);
create index if not exists vigia_codigo_user_idx on public.vigia_codigo (user_id);

alter table public.vigia_codigo enable row level security;
revoke all on public.vigia_codigo from public, anon, authenticated;
grant select on public.vigia_codigo to authenticated;
grant select, insert, update, delete on public.vigia_codigo to service_role;

drop policy if exists vigia_codigo_select on public.vigia_codigo;
create policy vigia_codigo_select on public.vigia_codigo for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));

-- Última revisión de los avisos (la toma el reloj con un candado)
alter table public.config_privada add column if not exists codigo_ultimo timestamptz;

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
               where c.codigo_ultimo is null or c.codigo_ultimo < now() - interval '60 minutes');
$$;
revoke all on function public.hay_trabajo_reloj() from public, anon, authenticated;
grant execute on function public.hay_trabajo_reloj() to service_role;
