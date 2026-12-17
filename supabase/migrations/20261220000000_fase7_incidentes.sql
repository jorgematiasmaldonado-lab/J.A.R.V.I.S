-- =====================================================================
-- J.A.R.V.I.S. · Fase 7 · Agentes Analista y Respuesta
-- Autor: Maldonado Jorge Matias
--
-- 1. incidentes: el Analista junta las señales de los vigías (Guardián,
--    código, bases, sensores, registro y accesos) por app o repositorio,
--    les pone una gravedad de 0 a 100 y guarda la explicación.
--    Un solo incidente abierto (o descartado) por activo. Lo escribe
--    solo el servidor; el dueño lo lee. Con los pasos del manual y las
--    medidas del catálogo que puede confirmar (agente de Respuesta).
-- 2. vigia_sitios.silenciado_hasta: la medida «silenciar los avisos de
--    esta app por 24 horas» (siempre con Confirmar).
-- =====================================================================

create table if not exists public.incidentes (
  id                  bigint generated always as identity primary key,
  user_id             uuid not null references auth.users (id) on delete cascade,
  activo              text not null check (char_length(activo) between 1 and 220),     -- "sitio:12", "repo:dueño/app", "jarvis"
  nombre              text not null check (char_length(nombre) between 1 and 200),     -- para la pantalla (nunca va a Gemini)
  sitio_id            bigint references public.vigia_sitios (id) on delete set null,
  tipos               text[] not null default '{}' check (cardinality(tipos) <= 20),
  senales             jsonb not null default '[]' check (jsonb_typeof(senales) = 'array'),
  gravedad            integer not null check (gravedad between 0 and 100),
  estado              text not null default 'abierto' check (estado in ('abierto', 'descartado', 'resuelto')),
  explicacion         text check (char_length(explicacion) <= 1500),
  explicada_con_ia    boolean not null default false,
  explicado_gravedad  integer,
  pasos               text[] not null default '{}' check (cardinality(pasos) <= 10),   -- manual fijo (Fase 7B)
  medidas             text[] not null default '{}' check (medidas <@ array['cerrar_sesiones', 'aprobar_version', 'silenciar_app']),
  avisado_gravedad    integer,
  ausente             integer not null default 0 check (ausente >= 0),
  creado              timestamptz not null default now(),
  actualizado         timestamptz not null default now(),
  resuelto            timestamptz
);
create unique index if not exists incidentes_uno_por_activo on public.incidentes (user_id, activo) where estado in ('abierto', 'descartado');
create index if not exists incidentes_usuario_idx on public.incidentes (user_id, creado desc);

alter table public.incidentes enable row level security;
revoke all on public.incidentes from anon, authenticated;
grant select on public.incidentes to authenticated;
grant select, insert, update, delete on public.incidentes to service_role;

drop policy if exists incidentes_select on public.incidentes;
create policy incidentes_select on public.incidentes for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));

alter table public.vigia_sitios add column if not exists silenciado_hasta timestamptz;
