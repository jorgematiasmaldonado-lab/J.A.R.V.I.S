-- =====================================================================
-- J.A.R.V.I.S. · Pruebas de la Defensa D1 (cadena del registro de actividad)
-- Autor: Maldonado Jorge Matias
--
-- Corre en una base de PRUEBA vacía, nunca en la de Jarvis:
--   bash scripts/probar-cadena.sh
-- El script prepara lo mínimo de Supabase (roles, auth.users, es_dueno),
-- crea «actividad» tal como la define la migración de la Fase 0, carga
-- filas viejas, aplica la migración de la D1 y después corre esto.
-- Cada prueba que falla corta con un error (ON_ERROR_STOP).
-- =====================================================================
\set ON_ERROR_STOP on
\o /dev/null

create or replace function pg_temp.igual(obtenido anyelement, esperado anyelement, que text)
returns void language plpgsql as $$
begin
  if obtenido is distinct from esperado then
    raise exception 'FALLA: % (esperaba %, obtuve %)', que, esperado, obtenido;
  end if;
  raise notice '✓ %', que;
end $$;

-- 1) Las filas viejas quedaron encadenadas al aplicar la migración
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'ok')::boolean, true, 'filas viejas encadenadas');
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'filas')::int, 3, 'tres filas viejas');
select pg_temp.igual((select string_agg(pos::text, ',' order by id) from public.actividad), '1,2,3', 'eslabones en orden de llegada');

-- 2) Las filas nuevas se enganchan solas (aunque traigan pos y huella inventadas)
insert into public.actividad (user_id, tipo, herramienta, parametros, ok, canal)
values ('00000000-0000-0000-0000-000000000001', 'herramienta', 'crear_tarea', '{"titulo": "Prueba ñandú"}', true, 'web');
insert into public.actividad (user_id, tipo, pos, huella) values (null, 'acceso_denegado', 999, repeat('0', 64));
select pg_temp.igual((select max(pos) from public.actividad), 5::bigint, 'las filas nuevas toman el eslabón siguiente');
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'ok')::boolean, true, 'cadena íntegra con filas nuevas');

-- 3) Nadie puede editar, borrar ni vaciar la tabla (ni siquiera el dueño de la base)
do $$ begin
  update public.actividad set ok = false where pos = 1;
  raise exception 'FALLA: se pudo editar';
exception when insufficient_privilege then raise notice '✓ editar está bloqueado';
end $$;
do $$ begin
  delete from public.actividad where pos = 1;
  raise exception 'FALLA: se pudo borrar';
exception when insufficient_privilege then raise notice '✓ borrar está bloqueado';
end $$;
do $$ begin
  truncate public.actividad;
  raise exception 'FALLA: se pudo vaciar';
exception when insufficient_privilege then raise notice '✓ vaciar está bloqueado';
end $$;

-- 4) El servidor (service_role) agrega y controla; la app no puede controlar
set role service_role;
insert into public.actividad (user_id, tipo, canal) values ('00000000-0000-0000-0000-000000000001', 'chat', 'telegram');
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'filas')::int, 6, 'el servidor agrega y controla');
do $$ begin
  update public.actividad set ok = false where pos = 6;
  raise exception 'FALLA: el servidor pudo editar';
exception when insufficient_privilege then raise notice '✓ el servidor no puede editar';
end $$;
reset role;
set role authenticated;
do $$ begin
  perform public.verificar_cadena_actividad();
  raise exception 'FALLA: la app pudo correr el control';
exception when insufficient_privilege then raise notice '✓ la app no puede correr el control';
end $$;
reset role;

-- Ancla del día: la huella de la última fila
insert into public.actividad_anclas (user_id, pos, huella)
select '00000000-0000-0000-0000-000000000001', pos, huella from public.actividad order by pos desc limit 1;
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'anclas')::int, 1, 'ancla guardada y coincide');

-- 5) Ataques con la llave maestra (apagando los disparadores). Cada uno se deshace al final.
-- 5a) Cambiar una fila
begin;
set local session_replication_role = replica;
update public.actividad set resultado = '{"borrado": "nada"}' where pos = 3;
select pg_temp.igual(public.verificar_cadena_actividad() ->> 'motivo', 'huella', 'cambiar una fila rompe la cadena');
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'roto_pos')::int, 3, 'y marca la fila cambiada');
rollback;

-- 5b) Borrar una fila
begin;
set local session_replication_role = replica;
delete from public.actividad where pos = 2;
select pg_temp.igual(public.verificar_cadena_actividad() ->> 'motivo', 'hueco', 'borrar una fila deja un hueco');
select pg_temp.igual((public.verificar_cadena_actividad() ->> 'roto_pos')::int, 2, 'y marca dónde falta');
rollback;

-- 5c) Borrar la última fila (no deja hueco, pero el ancla la delata)
begin;
set local session_replication_role = replica;
delete from public.actividad where pos = 6;
select pg_temp.igual(public.verificar_cadena_actividad() ->> 'motivo', 'ancla', 'borrar la última fila lo delata el ancla');
rollback;

-- 5d) Borrar una fila y recalcular TODA la cadena (el ataque más completo)
begin;
set local session_replication_role = replica;
delete from public.actividad where pos = 2;
do $$
declare r public.actividad; n bigint := 0; anterior text := null;
begin
  for r in select * from public.actividad order by pos loop
    n := n + 1; r.pos := n; r.huella := public.actividad_huella(anterior, r);
    update public.actividad set pos = r.pos, huella = r.huella where id = r.id;
    anterior := r.huella;
  end loop;
end $$;
select pg_temp.igual(public.verificar_cadena_actividad() ->> 'motivo', 'ancla', 'recalcular toda la cadena lo delata el ancla');
rollback;

select pg_temp.igual((public.verificar_cadena_actividad() ->> 'ok')::boolean, true, 'después de deshacer, la cadena vuelve a estar íntegra');

-- 6) Anclas: solo agregar, y la app solo ve las del dueño
do $$ begin
  delete from public.actividad_anclas;
  raise exception 'FALLA: se pudo borrar un ancla';
exception when insufficient_privilege then raise notice '✓ las anclas no se pueden borrar';
end $$;
select pg_temp.igual(
  (select relrowsecurity from pg_class where oid = 'public.actividad_anclas'::regclass), true, 'anclas con RLS');
select pg_temp.igual(has_table_privilege('anon', 'public.actividad_anclas', 'SELECT'), false, 'anon no ve las anclas');
