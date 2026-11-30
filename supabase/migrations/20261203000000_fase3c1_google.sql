-- =====================================================================
-- J.A.R.V.I.S. · Fase 3C-1 · Google Drive y contactos (solo lectura)
-- Autor: Maldonado Jorge Matias
--
-- - Se registra qué permisos de Google otorgó el dueño (Calendar, Drive,
--   contactos): Google deja elegirlos uno por uno.
-- - Los nombres de los contactos (solo los que tienen nombre y apellido)
--   se suman a "Nombres protegidos", cifrados, con origen 'contactos'.
--   Teléfonos y emails NO se guardan: se consultan a Google al pedirlos.
-- - El reloj sincroniza los contactos una vez por día.
-- =====================================================================

alter table public.seudonimos drop constraint if exists seudonimos_origen_check;
alter table public.seudonimos add constraint seudonimos_origen_check check (origen in ('manual', 'cronograma', 'contactos'));

-- Solo el servidor escribe estas columnas (la app no tiene permiso de escritura sobre ellas)
alter table public.ajustes
  add column google_alcances text[] not null default '{}',
  add column contactos_sincronizado date;

-- El reloj: además de lo anterior, sincronizar los contactos una vez por día
create or replace function public.hay_trabajo_reloj()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    -- Recordatorios que toca avisar
    exists (select 1 from public.recordatorios r
            where r.estado in ('pendiente', 'avisado') and r.proximo_aviso <= now())
    -- Resumen matutino que toca enviar
    or exists (select 1 from public.ajustes a
               where a.resumen_activo and a.telegram_chat_id is not null
                 and (now() at time zone a.zona_horaria)::time >= a.resumen_hora
                 and (now() at time zone a.zona_horaria)::time < a.resumen_hora + interval '3 hours'
                 and (a.ultimo_resumen is null or a.ultimo_resumen < (now() at time zone a.zona_horaria)::date))
    -- Sincronizar el calendario cada 15 minutos
    or exists (select 1 from public.ajustes a, public.config_privada c
               where a.google_conectado and a.avisar_eventos
                 and (c.ultima_sync is null or c.ultima_sync < now() - interval '15 minutes'))
    -- Sincronizar los nombres de los contactos una vez por día
    or exists (select 1 from public.ajustes a
               where a.google_conectado
                 and 'https://www.googleapis.com/auth/contacts.readonly' = any (a.google_alcances)
                 and (a.contactos_sincronizado is null or a.contactos_sincronizado < (now() at time zone a.zona_horaria)::date));
$$;
