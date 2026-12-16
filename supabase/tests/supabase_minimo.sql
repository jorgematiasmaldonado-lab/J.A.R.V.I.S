-- =====================================================================
-- J.A.R.V.I.S. · Lo mínimo de Supabase para probar en un Postgres común
-- Autor: Maldonado Jorge Matias
--
-- Imita lo que Supabase trae de fábrica y usan las migraciones:
--   · roles anon, authenticated y service_role;
--   · permisos por defecto de Supabase: todo lo nuevo en «public» queda
--     abierto a anon y authenticated (así se prueba que cada migración
--     los quite de verdad);
--   · auth.users, auth.sessions, auth.uid() y auth.jwt(), que leen el
--     token de la variable «request.jwt.claims», igual que en Supabase;
--   · vault (secretos), cron y net de mentira: no hacen nada.
-- SOLO para la base de prueba. Nunca correr en la base de Jarvis.
-- =====================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

-- Permisos por defecto de Supabase en el esquema public
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension if not exists pgcrypto with schema extensions;

-- auth
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, created_at timestamptz default now());
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.sub', true), (select auth.jwt()) ->> 'sub'), '')::uuid
$$;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;

-- vault (sin cifrar: es una base de prueba)
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
create function vault.create_secret(p_secret text, p_name text default null, p_desc text default '') returns uuid language sql as $$
  insert into vault.secrets (name, secret, description) values (p_name, p_secret, p_desc) returning id
$$;
create function vault.update_secret(p_id uuid, p_secret text) returns void language sql as $$
  update vault.secrets set secret = p_secret where id = p_id
$$;

-- cron y net de mentira (las migraciones los crean con «create extension»: el script quita esa línea)
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create table cron.job_run_details (runid bigserial primary key, jobid bigint, status text, start_time timestamptz);
create function cron.schedule(p_nombre text, p_cuando text, p_orden text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_nombre, p_cuando, p_orden)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid
$$;
create function cron.unschedule(p_nombre text) returns boolean language sql as $$
  with b as (delete from cron.job where jobname = p_nombre returning 1) select exists (select 1 from b)
$$;
create schema net;
create table net._http_response (id bigserial primary key, status_code int, created timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ select 0::bigint $$;
