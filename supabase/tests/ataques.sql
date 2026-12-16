-- =====================================================================
-- J.A.R.V.I.S. · Defensa D2 · Ataques contra la base (Postgres de PRUEBA)
-- Autor: Maldonado Jorge Matias
--
-- Corre sobre una base con TODAS las migraciones aplicadas y lo mínimo de
-- Supabase (supabase_minimo.sql). Hace de atacante:
--   1. Revisa la estructura: RLS en todas las tablas, nada abierto al
--      rol anónimo, políticas con dueño + es_dueno(), funciones cerradas.
--   2. Sin sesión (anon): no se lee nada.
--   3. Con la sesión de OTRA cuenta: cero filas y ninguna escritura.
--   4. Con la cuenta del dueño pero sin MFA, con la sesión vieja o
--      cortada por el botón de pánico: cero filas.
--   5. Con la sesión válida del dueño: no puede tocar el registro de
--      actividad, ni confirmar una tarjeta a mano, ni llamar funciones
--      del servidor, ni hacerse pasar por el servidor.
-- Si algún ataque funciona, corta con «FALLA: …». Uso: probar-ataques.sh
-- =====================================================================
\set ON_ERROR_STOP on
set client_min_messages = warning;

-- ---------------------------------------------------------------------
-- Ayudantes (solo en la base de prueba)
-- ---------------------------------------------------------------------
create schema prueba;
grant usage on schema prueba to anon, authenticated, service_role;

-- Token como el de Supabase: dueño (sub), nivel de MFA (aal) y hora del ingreso (amr)
create function prueba.token(p_sub uuid, p_aal text, p_hace interval) returns jsonb language sql as $$
  select jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal,
    'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', floor(extract(epoch from now() - p_hace))::bigint)))
$$;

-- Entra con un rol y un token (hasta el final de la transacción)
create function prueba.como(p_rol text, p_claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_rol);
end $$;

-- Cuenta filas con el rol actual
create function prueba.cuenta(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute p_sql into n;
  return n;
end $$;

-- El ataque tiene que dar error; si pasa, la prueba falla
create function prueba.debe_fallar(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return; -- rechazado: bien
  end;
  raise exception 'FALLA: % (se pudo: %)', p_que, p_sql;
end $$;

-- El ataque no debe cambiar ninguna fila (RLS lo filtra sin dar error)
create function prueba.sin_efecto(p_sql text, p_que text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
  exception when others then
    return; -- rechazado con error: también está bien
  end;
  if n > 0 then raise exception 'FALLA: % (% filas afectadas)', p_que, n; end if;
end $$;

grant execute on all functions in schema prueba to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Datos del dueño (como el servidor) y una cuenta ajena
-- ---------------------------------------------------------------------
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000d0e0'),  -- el dueño
  ('00000000-0000-0000-0000-0000000a7ac0');  -- el atacante (otra cuenta del mismo Supabase)
insert into public.dueno (user_id) values ('00000000-0000-0000-0000-00000000d0e0');

do $$
declare d uuid := '00000000-0000-0000-0000-00000000d0e0';
begin
  insert into public.ajustes (user_id) values (d);
  insert into public.perfil (user_id) values (d);
  insert into public.mensajes (user_id, rol, contenido) values (d, 'user', 'hola'), (d, 'model', 'buenas');
  insert into public.memorias (user_id, texto) values (d, 'le gusta el café');
  insert into public.proyectos (user_id, nombre) values (d, 'Proyecto de prueba');
  insert into public.tareas (user_id, titulo) values (d, 'Tarea de prueba');
  insert into public.recordatorios (user_id, texto, cuando) values (d, 'Llamar', now() + interval '1 day');
  insert into public.resumenes (user_id, texto, fecha) values (d, 'Resumen', current_date);
  insert into public.seudonimos (user_id, valor) values (d, 'Nombre de prueba');
  insert into public.vigia_sitios (user_id, nombre, url) values (d, 'App', 'https://ejemplo.github.io/app/');
  insert into public.acciones_pendientes (user_id, tipo, resumen, canal) values (d, 'whatsapp', 'Mandar un mensaje', 'web');
  insert into public.actividad (user_id, tipo, canal) values (d, 'chat', 'web'), (d, 'herramienta', 'telegram');
end $$;

-- ---------------------------------------------------------------------
-- 1. Estructura
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  -- RLS en todas las tablas de public
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity loop
    raise exception 'FALLA: la tabla % no tiene RLS', r.relname;
  end loop;

  -- Nada abierto al rol anónimo: ni tablas, ni vistas, ni secuencias, ni funciones
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
              and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
                   or case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage, select, update') else false end
                   or exists (select 1 from information_schema.column_privileges p
                               where p.grantee in ('anon', 'PUBLIC') and p.table_schema = 'public' and p.table_name = c.relname)) loop
    raise exception 'FALLA: el rol anónimo tiene permisos sobre %', r.relname;
  end loop;
  -- Secuencias: solo el servidor agrega filas
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and case when c.relkind = 'S' then has_sequence_privilege('authenticated', c.oid, 'usage, select, update') else false end loop
    raise exception 'FALLA: una sesión tiene permisos sobre la secuencia %', r.relname;
  end loop;
  -- Lo que se cree en el futuro tampoco nace abierto (permisos por defecto)
  if exists (select 1 from pg_default_acl a join pg_namespace n on n.oid = a.defaclnamespace,
                    aclexplode(a.defaclacl) x
              where n.nspname = 'public' and x.grantee in ((select oid from pg_roles where rolname = 'anon'), 0)) then
    raise exception 'FALLA: lo nuevo en public nace con permisos para el anónimo';
  end if;
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') loop
    raise exception 'FALLA: el rol anónimo puede ejecutar %()', r.proname;
  end loop;

  -- Con sesión, la única función que se puede llamar es es_dueno(): lo demás es del servidor
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname <> 'es_dueno' and has_function_privilege('authenticated', p.oid, 'execute') loop
    raise exception 'FALLA: una sesión puede ejecutar %(), que es del servidor', r.proname;
  end loop;

  -- Toda política: solo para sesiones, y con dueño + es_dueno()
  for r in select tablename, policyname, roles, coalesce(qual, '') || ' ' || coalesce(with_check, '') as regla
             from pg_policies where schemaname = 'public' loop
    if r.roles <> '{authenticated}' then
      raise exception 'FALLA: la política %.% vale para %', r.tablename, r.policyname, r.roles;
    end if;
    if position('auth.uid()' in r.regla) = 0 or position('es_dueno()' in r.regla) = 0 then
      raise exception 'FALLA: la política %.% no exige dueño y es_dueno()', r.tablename, r.policyname;
    end if;
  end loop;

  -- Las vistas respetan las reglas de quien consulta
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'v'
              and not coalesce('security_invoker=true' = any (c.reloptions), false) loop
    raise exception 'FALLA: la vista % no usa security_invoker (saltearía RLS)', r.relname;
  end loop;
end $$;
\echo '✓ 1. Estructura: RLS en todo, nada abierto al anónimo, políticas con dueño y funciones cerradas'

-- ---------------------------------------------------------------------
-- 2. Sin sesión (rol anónimo)
-- ---------------------------------------------------------------------
begin;
select prueba.como('anon', null);
select prueba.debe_fallar('select count(*) from public.mensajes', 'anónimo lee mensajes');
select prueba.debe_fallar('select count(*) from public.actividad', 'anónimo lee la actividad');
select prueba.debe_fallar('select count(*) from public.seudonimos', 'anónimo lee los nombres protegidos');
select prueba.debe_fallar('select count(*) from public.licencias_vigentes', 'anónimo lee las licencias');
select prueba.debe_fallar($q$insert into public.mensajes (user_id, rol, contenido) values ('00000000-0000-0000-0000-00000000d0e0', 'user', 'x')$q$, 'anónimo escribe un mensaje');
select prueba.debe_fallar('select public.es_dueno()', 'anónimo llama a es_dueno()');
rollback;
\echo '✓ 2. Sin sesión no se lee ni se escribe nada'

-- ---------------------------------------------------------------------
-- 3. Con la sesión válida (y con MFA) de OTRA cuenta
-- ---------------------------------------------------------------------
begin;
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-0000000a7ac0', 'aal2', interval '1 minute'));
do $$
declare r record; n bigint;
begin
  if public.es_dueno() then raise exception 'FALLA: otra cuenta pasa por dueño'; end if;
  -- Todas las tablas y vistas que una sesión puede consultar: cero filas
  for r in select distinct c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind in ('r', 'v')
              and (has_table_privilege('authenticated', c.oid, 'select')
                   or exists (select 1 from information_schema.column_privileges p
                               where p.grantee = 'authenticated' and p.privilege_type = 'SELECT' and p.table_schema = 'public' and p.table_name = c.relname)) loop
    n := prueba.cuenta(format('select count(*) from public.%I', r.relname));
    if n > 0 then raise exception 'FALLA: otra cuenta ve % filas de %', n, r.relname; end if;
  end loop;
end $$;
select prueba.debe_fallar($q$insert into public.ajustes (user_id) values ('00000000-0000-0000-0000-0000000a7ac0')$q$, 'otra cuenta crea sus ajustes');
select prueba.debe_fallar($q$insert into public.dueno (user_id) values ('00000000-0000-0000-0000-0000000a7ac0')$q$, 'otra cuenta se anota como dueña');
select prueba.debe_fallar($q$update public.dueno set user_id = '00000000-0000-0000-0000-0000000a7ac0'$q$, 'otra cuenta reemplaza al dueño');
select prueba.debe_fallar($q$insert into public.memorias (user_id, texto) values ('00000000-0000-0000-0000-00000000d0e0', 'recuerdo falso')$q$, 'otra cuenta mete un recuerdo falso');
select prueba.sin_efecto('delete from public.mensajes', 'otra cuenta borra mensajes del dueño');
select prueba.sin_efecto('delete from public.memorias', 'otra cuenta borra recuerdos del dueño');
select prueba.sin_efecto($q$update public.tareas set estado = 'hecha'$q$, 'otra cuenta cambia tareas del dueño');
select prueba.sin_efecto($q$update public.recordatorios set estado = 'cancelado'$q$, 'otra cuenta cancela recordatorios del dueño');
rollback;
-- Lo del dueño sigue intacto
do $$ begin
  if (select count(*) from public.mensajes) <> 2 or (select count(*) from public.memorias) <> 1
     or exists (select 1 from public.tareas where estado = 'hecha') or (select count(*) from public.dueno) <> 1 then
    raise exception 'FALLA: la otra cuenta llegó a cambiar datos del dueño';
  end if;
end $$;
\echo '✓ 3. Otra cuenta: cero filas en todas las tablas y ninguna escritura'

-- ---------------------------------------------------------------------
-- 4. La cuenta del dueño, pero sin MFA, con la sesión vieja o cortada
-- ---------------------------------------------------------------------
begin;
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-00000000d0e0', 'aal1', interval '1 minute'));
do $$ begin
  if public.es_dueno() or prueba.cuenta('select count(*) from public.mensajes') > 0 then
    raise exception 'FALLA: el dueño sin MFA (solo contraseña) ve sus datos';
  end if;
end $$;
rollback;

begin;
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-00000000d0e0', 'aal2', interval '7 days 1 hour'));
do $$ begin
  if public.es_dueno() or prueba.cuenta('select count(*) from public.mensajes') > 0 then
    raise exception 'FALLA: una sesión de más de 7 días sigue viendo los datos';
  end if;
end $$;
rollback;

begin;
update public.dueno set sesiones_desde = now();  -- botón de pánico
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-00000000d0e0', 'aal2', interval '5 minutes'));
do $$ begin
  if public.es_dueno() or prueba.cuenta('select count(*) from public.mensajes') > 0 then
    raise exception 'FALLA: una sesión de antes del botón de pánico sigue viendo los datos';
  end if;
end $$;
rollback;

-- Control: con la sesión válida, el dueño sí ve lo suyo (si no, las pruebas de arriba no dirían nada)
begin;
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-00000000d0e0', 'aal2', interval '1 minute'));
do $$ begin
  if not public.es_dueno() or prueba.cuenta('select count(*) from public.mensajes') <> 2
     or prueba.cuenta('select count(*) from public.actividad') < 2 then
    raise exception 'FALLA: la sesión válida del dueño no ve sus datos (las pruebas no sirven)';
  end if;
end $$;
rollback;
\echo '✓ 4. Sin MFA, con más de 7 días o después del pánico: cero filas'

-- ---------------------------------------------------------------------
-- 5. Con la sesión VÁLIDA del dueño (por ejemplo, un celular robado y abierto)
-- ---------------------------------------------------------------------
begin;
select prueba.como('authenticated', prueba.token('00000000-0000-0000-0000-00000000d0e0', 'aal2', interval '1 minute'));
-- Borrar las huellas
select prueba.debe_fallar('delete from public.actividad', 'el dueño borra el registro de actividad');
select prueba.debe_fallar($q$update public.actividad set tipo = 'nada'$q$, 'el dueño edita el registro de actividad');
select prueba.debe_fallar($q$insert into public.actividad (user_id, tipo, canal) values ('00000000-0000-0000-0000-00000000d0e0', 'chat', 'web')$q$, 'el dueño inventa una fila del registro');
select prueba.debe_fallar('truncate public.actividad', 'el dueño vacía el registro de actividad');
select prueba.debe_fallar('delete from public.actividad_anclas', 'el dueño borra las anclas del registro');
-- Saltear la tarjeta Confirmar
select prueba.debe_fallar($q$update public.acciones_pendientes set estado = 'confirmada'$q$, 'el dueño confirma una tarjeta a mano, sin pasar por el servidor');
select prueba.debe_fallar($q$insert into public.acciones_pendientes (user_id, tipo, resumen, canal, estado) values ('00000000-0000-0000-0000-00000000d0e0', 'whatsapp', 'x', 'web', 'confirmada')$q$, 'el dueño crea una tarjeta ya confirmada');
select prueba.debe_fallar($q$update public.acciones_pendientes set vence = now() + interval '1 year'$q$, 'el dueño estira el vencimiento de una tarjeta');
select prueba.debe_fallar('delete from public.acciones_pendientes', 'el dueño borra tarjetas pendientes');
-- Escribir columnas o valores que no corresponden
select prueba.debe_fallar($q$update public.tareas set titulo = 'cambiado'$q$, 'el dueño cambia una columna que solo escribe el servidor');
select prueba.debe_fallar($q$update public.recordatorios set estado = 'pendiente'$q$, 'el dueño reactiva un recordatorio a mano');
select prueba.debe_fallar($q$update public.ajustes set telegram_chat_id = 123$q$, 'el dueño cambia el chat de Telegram desde el navegador');
select prueba.debe_fallar($q$insert into public.ajustes (user_id) values ('00000000-0000-0000-0000-0000000a7ac0')$q$, 'el dueño escribe ajustes de otra cuenta');
select prueba.debe_fallar($q$update public.dueno set sesiones_desde = null$q$, 'el dueño deshace el botón de pánico');
-- Funciones del servidor
select prueba.debe_fallar($q$select public.leer_token_google('00000000-0000-0000-0000-00000000d0e0')$q$, 'el dueño lee el permiso de Google');
select prueba.debe_fallar('select public.clave_datos()', 'el dueño lee la clave de los datos');
select prueba.debe_fallar($q$select public.panico_ejecutar('00000000-0000-0000-0000-00000000d0e0')$q$, 'el dueño corre el pánico sin el servidor');
select prueba.debe_fallar('select public.verificar_cadena_actividad()', 'el dueño corre el control de la cadena');
select prueba.debe_fallar('select count(*) from vault.secrets', 'una sesión lee la bóveda de secretos');
select prueba.debe_fallar('select count(*) from public.config_privada', 'una sesión lee la configuración privada');
select prueba.debe_fallar('select count(*) from public.telegram_vinculos', 'una sesión lee los vínculos de Telegram');
rollback;
-- La tarjeta sigue pendiente y el registro intacto
do $$ begin
  if exists (select 1 from public.acciones_pendientes where estado <> 'pendiente') then
    raise exception 'FALLA: una tarjeta cambió de estado sin pasar por el servidor';
  end if;
  if not (public.verificar_cadena_actividad() ->> 'ok')::boolean then
    raise exception 'FALLA: la cadena del registro se rompió';
  end if;
end $$;
\echo '✓ 5. Con la sesión del dueño: registro intocable, tarjetas solo por el servidor y funciones cerradas'
