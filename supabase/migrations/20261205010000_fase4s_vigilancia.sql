-- =====================================================================
-- J.A.R.V.I.S. · Fase 4S · Vigilancia diaria y registro de copias
-- Autor: Maldonado Jorge Matias
--
-- - Todos los días a las 08:00 (hora local) el reloj llama a jarvis-cron
--   para revisar la salud del sistema; si algo falla, avisa por Telegram.
-- - config_privada guarda cuándo se revisó, el resultado (para Ajustes) y
--   cuándo se hizo la última copia de seguridad (lo anota el workflow de
--   GitHub al terminar la copia).
-- =====================================================================

alter table public.config_privada
  add column if not exists vigilancia_fecha     date,          -- último día revisado (hora local)
  add column if not exists vigilancia_resultado jsonb,         -- [{ nombre, ok, detalle, arreglo }]
  add column if not exists vigilancia_hora      timestamptz,   -- cuándo se revisó
  add column if not exists copia_ultima         timestamptz,   -- última copia de seguridad cifrada
  add column if not exists copia_bytes          bigint;

-- ---------------------------------------------------------------------
-- Fallas del reloj en las últimas 24 h (pg_cron y llamadas a jarvis-cron).
-- Si esta base no tiene esas tablas, devuelve -1 (no se puede saber).
-- ---------------------------------------------------------------------
create or replace function public.reloj_fallas_24h()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cron integer := 0;
  v_red  integer := 0;
begin
  begin
    execute $q$select count(*) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
               where j.jobname = 'jarvis-reloj' and d.status = 'failed' and d.start_time > now() - interval '24 hours'$q$
      into v_cron;
  exception when others then
    return -1;
  end;
  begin
    -- pg_net guarda las respuestas unas horas: cuenta las que no fueron 200
    execute $q$select count(*) from net._http_response
               where created > now() - interval '24 hours' and (status_code is null or status_code <> 200)$q$
      into v_red;
  exception when others then
    v_red := 0;
  end;
  return v_cron + v_red;
end;
$$;
revoke all on function public.reloj_fallas_24h() from public, anon, authenticated;
grant execute on function public.reloj_fallas_24h() to service_role;

-- ---------------------------------------------------------------------
-- ¿Hay trabajo para el reloj? (se suma la vigilancia de las 08:00)
-- ---------------------------------------------------------------------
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
                 and (c.vigilancia_fecha is null or c.vigilancia_fecha < (now() at time zone a.zona_horaria)::date));
$$;
revoke all on function public.hay_trabajo_reloj() from public, anon, authenticated;
grant execute on function public.hay_trabajo_reloj() to service_role;
