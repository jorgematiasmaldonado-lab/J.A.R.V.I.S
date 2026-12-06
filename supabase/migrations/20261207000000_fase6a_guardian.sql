-- =====================================================================
-- J.A.R.V.I.S. · Fase 6A-1 · Guardián: apps vigiladas
-- Autor: Maldonado Jorge Matias
--
-- Lista de las apps del dueño que Jarvis vigila. En la 6A-1 solo se
-- cargan y se muestran; las columnas de estado las llena el barrido de
-- la 6A-2. Los nombres quedan solo acá: nunca van al repositorio ni al
-- modelo. La web solo LEE (RLS); altas y bajas van por jarvis-acciones,
-- que valida la dirección (https, dominio público).
-- =====================================================================

create table if not exists public.vigia_sitios (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  nombre text not null check (char_length(nombre) between 2 and 40),
  categoria text not null default 'otra'
    check (categoria in ('gestion', 'ventas', 'stock', 'tesoreria', 'flota', 'personal', 'app', 'web', 'otra')),
  url text not null check (url ~ '^https://[a-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$' and char_length(url) <= 300),
  activo boolean not null default true,
  creado timestamptz not null default now(),
  -- Estado del último barrido (Fase 6A-2). Nulo = "esperando primer barrido".
  estado text check (estado in ('ok', 'aviso', 'alerta')),
  ms integer check (ms >= 0),
  ultima_revision timestamptz,
  detalle text check (char_length(detalle) <= 300),
  huella text check (huella ~ '^[0-9a-f]{64}$'),
  unique (user_id, url)
);
create index if not exists vigia_sitios_user_idx on public.vigia_sitios (user_id);

alter table public.vigia_sitios enable row level security;
revoke all on public.vigia_sitios from public, anon, authenticated;
grant select on public.vigia_sitios to authenticated;
grant select, insert, update, delete on public.vigia_sitios to service_role;

create policy vigia_sitios_select on public.vigia_sitios for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));
