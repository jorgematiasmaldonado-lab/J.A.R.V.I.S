-- =====================================================================
-- J.A.R.V.I.S. · Fase 6C parte 2 · Sensor de las bases
-- Autor: Maldonado Jorge Matias
--
-- En cada base de Supabase de una app se instala una función "sensor"
-- (el dueño pega el SQL que genera Jarvis). Cada hora Jarvis le pregunta
-- y recibe SOLO cantidades y nombres de tablas: tablas sin RLS, permisos
-- abiertos a anónimos y cuántos usuarios hay, nuevos o que entraron.
-- La contraseña del sensor queda CIFRADA acá y la web no puede leerla
-- (permisos por columna). En la app queda solo su huella (SHA-256).
-- =====================================================================

-- En apps donde nadie se registra solo, un usuario nuevo es una alerta
alter table public.vigia_sitios add column if not exists registro_abierto boolean not null default false;

create table if not exists public.vigia_sensores (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  sitio_id bigint not null references public.vigia_sitios (id) on delete cascade,
  token_cifrado text not null check (token_cifrado ~ '^v1\.'),
  instalado boolean not null default false,
  estado text not null default 'sin_instalar' check (estado in ('ok', 'aviso', 'alerta', 'sin_instalar', 'error')),
  detalle text check (char_length(detalle) <= 300),
  sin_rls text[] not null default '{}' check (cardinality(sin_rls) <= 60),
  politicas_abiertas text[] not null default '{}' check (cardinality(politicas_abiertas) <= 60),
  funciones_anon text[] not null default '{}' check (cardinality(funciones_anon) <= 60),
  usuarios integer check (usuarios >= 0),
  nuevos_24h integer check (nuevos_24h >= 0),
  ingresos_1h integer check (ingresos_1h >= 0),
  avisados text[] not null default '{}' check (cardinality(avisados) <= 100),
  creado timestamptz not null default now(),
  revisado timestamptz,
  unique (user_id, sitio_id)
);
create index if not exists vigia_sensores_user_idx on public.vigia_sensores (user_id);

alter table public.vigia_sensores enable row level security;
revoke all on public.vigia_sensores from public, anon, authenticated;
-- La web lee todo MENOS token_cifrado
grant select (id, user_id, sitio_id, instalado, estado, detalle, sin_rls, politicas_abiertas, funciones_anon,
              usuarios, nuevos_24h, ingresos_1h, creado, revisado) on public.vigia_sensores to authenticated;
grant select, insert, update, delete on public.vigia_sensores to service_role;

drop policy if exists vigia_sensores_select on public.vigia_sensores;
create policy vigia_sensores_select on public.vigia_sensores for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));
