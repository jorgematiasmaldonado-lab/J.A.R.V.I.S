-- =====================================================================
-- J.A.R.V.I.S. · Fase 4S · Botón de pánico
-- Autor: Maldonado Jorge Matias
--
-- "Cerrar todo" (desde Ajustes o con /panico en Telegram):
--   1. Toda sesión iniciada ANTES del pánico deja de valer al instante,
--      aunque su token todavía no haya vencido y aunque se renueve:
--      se compara la hora en que se inició sesión (claim "amr" del JWT,
--      que se conserva al renovar) con dueno.sesiones_desde.
--   2. Se borran las sesiones de Supabase Auth (si la base lo permite),
--      así ni siquiera se pueden renovar.
--   3. Se cancelan las tarjetas de Confirmar pendientes.
--   4. Telegram queda en pausa: no responde ni envía avisos hasta que el
--      dueño lo reactive desde Ajustes (con una sesión nueva).
-- No se borra ningún dato ni se desconecta Google o GitHub.
-- =====================================================================

alter table public.dueno add column if not exists sesiones_desde timestamptz;

alter table public.ajustes
  add column if not exists telegram_pausado_chat bigint,   -- chat guardado mientras Telegram está en pausa
  add column if not exists panico_pedido timestamptz;      -- /panico pedido en Telegram, espera la palabra CERRAR

-- ---------------------------------------------------------------------
-- ¿Quien consulta es el dueño, con MFA, y con una sesión posterior al
-- último pánico?
-- ---------------------------------------------------------------------
create or replace function public.es_dueno()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.dueno d
     where d.user_id = (select auth.uid())
       and (d.sesiones_desde is null
            or coalesce((select max((x ->> 'timestamp')::bigint)
                           from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) x), 0)
               >= floor(extract(epoch from d.sesiones_desde)))
  ) and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;
revoke all on function public.es_dueno() from public, anon;
grant execute on function public.es_dueno() to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Ejecutar el pánico (solo el servidor: service_role)
-- ---------------------------------------------------------------------
create or replace function public.panico_ejecutar(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_confirmaciones integer;
  v_sesiones integer := 0;
begin
  if not exists (select 1 from public.dueno where user_id = p_user) then
    raise exception 'no es el dueño';
  end if;

  update public.dueno set sesiones_desde = now() where user_id = p_user;

  update public.acciones_pendientes set estado = 'cancelada'
   where user_id = p_user and estado = 'pendiente';
  get diagnostics v_confirmaciones = row_count;

  update public.ajustes
     set telegram_pausado_chat = coalesce(telegram_chat_id, telegram_pausado_chat),
         telegram_chat_id = null,
         panico_pedido = null
   where user_id = p_user;

  -- Las sesiones de Auth: si esta base no deja borrarlas, el paso 1 ya
  -- las invalida igual (se informa -1).
  begin
    delete from auth.sessions where user_id = p_user;
    get diagnostics v_sesiones = row_count;
  exception when others then
    v_sesiones := -1;
  end;

  return jsonb_build_object('confirmaciones', v_confirmaciones, 'sesiones', v_sesiones);
end;
$$;
revoke all on function public.panico_ejecutar(uuid) from public, anon, authenticated;
grant execute on function public.panico_ejecutar(uuid) to service_role;

-- Reactivar Telegram después del pánico (solo el servidor)
create or replace function public.telegram_reactivar(p_user uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.ajustes
     set telegram_chat_id = telegram_pausado_chat, telegram_pausado_chat = null
   where user_id = p_user and telegram_pausado_chat is not null
  returning true;
$$;
revoke all on function public.telegram_reactivar(uuid) from public, anon, authenticated;
grant execute on function public.telegram_reactivar(uuid) to service_role;
