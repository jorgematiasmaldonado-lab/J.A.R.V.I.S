-- =====================================================================
-- J.A.R.V.I.S. · Fase 6A-2 · Guardián: barrido real cada 15 minutos
-- Autor: Maldonado Jorge Matias
--
-- 1. vigia_sitios suma lo que necesita el barrido: la versión buena
--    (huella y scripts aprobados), el problema actual, cuántos barridos
--    seguidos lo vieron, qué se avisó y el repositorio de GitHub
--    (opcional) para aceptar sola una publicación del dueño.
-- 2. El reloj llama a jarvis-cron cuando pasaron 15 minutos del último
--    barrido. Lo hace el servidor: Gemini no interviene.
-- =====================================================================

alter table public.vigia_sitios
  add column if not exists repo text check (repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' and char_length(repo) <= 140),
  add column if not exists scripts text[] check (cardinality(scripts) <= 50),
  add column if not exists scripts_buenos text[] check (cardinality(scripts_buenos) <= 50),
  add column if not exists huella_buena text check (huella_buena ~ '^[0-9a-f]{64}$'),
  add column if not exists problema text check (problema in ('caida', 'lento', 'cambio', 'scripts', 'redirige')),
  add column if not exists seguidos integer not null default 0 check (seguidos >= 0),
  add column if not exists avisado text check (avisado in ('caida', 'lento', 'cambio', 'scripts', 'redirige')),
  add column if not exists aprobado timestamptz;

alter table public.config_privada
  add column if not exists guardian_ultimo timestamptz,
  add column if not exists guardian_barridos bigint not null default 0;

-- ¿Tiene el reloj algo para hacer? (misma función de la Fase 4S + el Guardián)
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
                    where c.guardian_ultimo is null or c.guardian_ultimo < now() - interval '15 minutes'));
$$;
revoke all on function public.hay_trabajo_reloj() from public, anon, authenticated;
grant execute on function public.hay_trabajo_reloj() to service_role;
