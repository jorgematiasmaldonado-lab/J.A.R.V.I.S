-- =====================================================================
-- J.A.R.V.I.S. · Fase 6A-2 · Guardián: confirmar rápido
-- Autor: Maldonado Jorge Matias
--
-- Cuando el barrido ve un problema por primera vez (caída, lentitud,
-- script nuevo o redirección), el reloj vuelve a barrer a los 2 minutos
-- para confirmarlo, en vez de esperar 15. Así la alerta llega en ~3 min.
-- =====================================================================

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
                    where c.guardian_ultimo is null or c.guardian_ultimo < now() - interval '15 minutes'))
    -- Problema visto una sola vez: se confirma a los 2 minutos, sin esperar 15
    or (exists (select 1 from public.vigia_sitios v where v.activo and v.problema is not null and v.problema <> 'cambio' and v.seguidos = 1)
        and exists (select 1 from public.config_privada c where c.guardian_ultimo < now() - interval '2 minutes'));
$$;
revoke all on function public.hay_trabajo_reloj() from public, anon, authenticated;
grant execute on function public.hay_trabajo_reloj() to service_role;
