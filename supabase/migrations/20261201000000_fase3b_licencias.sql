-- =====================================================================
-- J.A.R.V.I.S. · Fase 3B · Cronograma de licencias y nombres cifrados
-- Autor: Maldonado Jorge Matias
--
-- 1. Nombres protegidos CIFRADOS (datos de terceros, Ley 25.326):
--    - La clave se genera acá y vive en Supabase Vault; solo el servidor
--      (service_role) puede leerla. Nunca llega al navegador.
--    - `valor` y `alias` guardan texto cifrado (AES-GCM, lo hace el
--      servidor). `huella` (HMAC) evita repetidos sin revelar el nombre.
--    - Las filas viejas se cifran solas la primera vez que el servidor las lee.
--    - La app ya no escribe esta tabla directamente: pasa por jarvis-acciones.
-- 2. Cronograma de licencias por versiones: documento → personas → franjas.
--    Solo lectura para la app; escribe únicamente el servidor.
-- 3. Ajuste: mínimo de personal por guardia (0 = sin alerta).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Clave de cifrado en Vault
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'jarvis_clave_datos') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'base64'),
      'jarvis_clave_datos',
      'Clave de cifrado de los datos de terceros de J.A.R.V.I.S. (no borrar: sin ella los nombres no se pueden leer)'
    );
  end if;
end $$;

create or replace function public.clave_datos()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'jarvis_clave_datos';
$$;
revoke all on function public.clave_datos() from public, anon, authenticated;
grant execute on function public.clave_datos() to service_role;

-- ---------------------------------------------------------------------
-- Nombres protegidos: preparados para guardar texto cifrado
-- ---------------------------------------------------------------------
alter table public.seudonimos drop constraint if exists seudonimos_user_id_tipo_valor_key;
alter table public.seudonimos drop constraint if exists seudonimos_valor_check;
alter table public.seudonimos
  add column cifrado boolean not null default false,
  add column huella  text check (huella ~ '^[0-9a-f]{64}$'),
  add column origen  text not null default 'manual' check (origen in ('manual', 'cronograma'));
alter table public.seudonimos add constraint seudonimos_valor_largo check (char_length(valor) between 2 and 1000);
create unique index seudonimos_huella_unica on public.seudonimos (user_id, tipo, huella) where huella is not null;

-- La app solo puede LEER (para contar); crear, editar y borrar pasa por el servidor
revoke insert, update, delete on public.seudonimos from authenticated;
drop policy if exists seudonimos_insert on public.seudonimos;
drop policy if exists seudonimos_update on public.seudonimos;
drop policy if exists seudonimos_delete on public.seudonimos;
grant select, insert, update, delete on public.seudonimos to service_role;

-- ---------------------------------------------------------------------
-- 2. Cronograma de licencias
-- ---------------------------------------------------------------------
create table public.licencias_documentos (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users (id) on delete cascade,
  nombre    text not null check (char_length(nombre) between 1 and 120),
  periodo   text check (char_length(periodo) <= 20),
  version   integer not null check (version > 0),
  activo    boolean not null default true,
  personas  integer not null default 0,
  franjas   integer not null default 0,
  creado    timestamptz not null default now()
);
create unique index licencias_documentos_un_activo on public.licencias_documentos (user_id) where activo;
alter table public.licencias_documentos enable row level security;

create table public.licencias (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  documento_id     bigint not null references public.licencias_documentos (id) on delete cascade,
  -- La persona es un nombre protegido (cifrado): acá nunca se guarda el nombre
  persona_id       bigint not null references public.seudonimos (id) on delete restrict,
  guardia          text not null check (guardia ~ '^[A-Z0-9]{1,3}$'),
  dias_disponibles smallint check (dias_disponibles between 0 and 400),
  dias_usados      smallint check (dias_usados between 0 and 400),
  dias_restantes   smallint check (dias_restantes between -400 and 400),
  unique (documento_id, persona_id)
);
create index licencias_documento_idx on public.licencias (documento_id);
alter table public.licencias enable row level security;

create table public.licencias_franjas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  licencia_id bigint not null references public.licencias (id) on delete cascade,
  desde       date not null,
  hasta       date not null,
  check (hasta >= desde and hasta - desde <= 366)
);
create index licencias_franjas_fechas_idx on public.licencias_franjas (user_id, desde, hasta);
create index licencias_franjas_licencia_idx on public.licencias_franjas (licencia_id);
alter table public.licencias_franjas enable row level security;

-- Vista del cronograma vigente (respeta las políticas de las tablas)
create view public.licencias_vigentes with (security_invoker = true) as
  select l.id as licencia_id, l.user_id, l.documento_id, l.persona_id, l.guardia,
         l.dias_disponibles, l.dias_usados, l.dias_restantes, f.desde, f.hasta
  from public.licencias l
  join public.licencias_documentos d on d.id = l.documento_id and d.activo
  left join public.licencias_franjas f on f.licencia_id = l.id;

-- Permisos: la app solo lee lo suyo; escribe únicamente el servidor
revoke all on public.licencias_documentos, public.licencias, public.licencias_franjas, public.licencias_vigentes from anon, authenticated;
grant select on public.licencias_documentos, public.licencias, public.licencias_franjas, public.licencias_vigentes to authenticated;
grant select, insert, update, delete on public.licencias_documentos, public.licencias, public.licencias_franjas to service_role;
grant select on public.licencias_vigentes to service_role;

create policy licencias_documentos_select on public.licencias_documentos for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));
create policy licencias_select on public.licencias for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));
create policy licencias_franjas_select on public.licencias_franjas for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));

-- Guardar una versión nueva del cronograma, todo junto (o nada).
-- p_filas: [{ "persona_id": 7, "guardia": "A", "disp": 20, "usados": 10, "rest": 10,
--             "franjas": [{ "desde": "2027-01-03", "hasta": "2027-01-12" }] }]
create or replace function public.guardar_cronograma(p_user uuid, p_nombre text, p_periodo text, p_filas jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc bigint;
  v_lic bigint;
  v_fila jsonb;
  v_franja jsonb;
  v_version integer;
  v_personas integer := 0;
  v_franjas integer := 0;
begin
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 or jsonb_array_length(p_filas) > 500 then
    raise exception 'cronograma vacío o demasiado grande';
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.licencias_documentos where user_id = p_user;
  update public.licencias_documentos set activo = false where user_id = p_user and activo;
  insert into public.licencias_documentos (user_id, nombre, periodo, version)
    values (p_user, p_nombre, p_periodo, v_version) returning id into v_doc;

  for v_fila in select * from jsonb_array_elements(p_filas) loop
    -- La persona tiene que ser un nombre protegido del mismo dueño
    if not exists (select 1 from public.seudonimos s where s.id = (v_fila ->> 'persona_id')::bigint and s.user_id = p_user) then
      raise exception 'persona inválida';
    end if;
    insert into public.licencias (user_id, documento_id, persona_id, guardia, dias_disponibles, dias_usados, dias_restantes)
      values (p_user, v_doc, (v_fila ->> 'persona_id')::bigint, v_fila ->> 'guardia',
              (v_fila ->> 'disp')::smallint, (v_fila ->> 'usados')::smallint, (v_fila ->> 'rest')::smallint)
      returning id into v_lic;
    v_personas := v_personas + 1;
    for v_franja in select * from jsonb_array_elements(coalesce(v_fila -> 'franjas', '[]'::jsonb)) loop
      insert into public.licencias_franjas (user_id, licencia_id, desde, hasta)
        values (p_user, v_lic, (v_franja ->> 'desde')::date, (v_franja ->> 'hasta')::date);
      v_franjas := v_franjas + 1;
    end loop;
  end loop;

  update public.licencias_documentos set personas = v_personas, franjas = v_franjas where id = v_doc;
  return v_doc;
end;
$$;

-- Borrar una versión (y todo lo extraído de ella). Si era la vigente,
-- vuelve a quedar vigente la versión anterior más reciente.
create or replace function public.borrar_cronograma(p_user uuid, p_documento bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activo boolean;
begin
  delete from public.licencias_documentos where id = p_documento and user_id = p_user returning activo into v_activo;
  if v_activo is null then return false; end if;
  if v_activo then
    update public.licencias_documentos set activo = true
      where id = (select id from public.licencias_documentos where user_id = p_user order by version desc limit 1);
  end if;
  return true;
end;
$$;

revoke all on function public.guardar_cronograma(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.borrar_cronograma(uuid, bigint) from public, anon, authenticated;
grant execute on function public.guardar_cronograma(uuid, text, text, jsonb) to service_role;
grant execute on function public.borrar_cronograma(uuid, bigint) to service_role;

-- ---------------------------------------------------------------------
-- 3. Ajuste: mínimo de personal por guardia (0 = sin alerta)
-- ---------------------------------------------------------------------
alter table public.ajustes
  add column licencias_minimo smallint not null default 0 check (licencias_minimo between 0 and 99);
grant insert (licencias_minimo) on public.ajustes to authenticated;
grant update (licencias_minimo) on public.ajustes to authenticated;
