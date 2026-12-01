-- =====================================================================
-- J.A.R.V.I.S. · Fase 3C-2 · Conector de solo lectura a Gestión de Personal ETAC
-- Autor: Maldonado Jorge Matias
--
-- - Jarvis lee los resúmenes que publica ETAC con un usuario de rol
--   "lectura" (credenciales solo en los secrets). Acá no se guardan datos
--   de ETAC: solo los nombres del personal, como nombres protegidos
--   (cifrados, origen 'etac'), una vez por día.
-- - Datos de salud (carpetas médicas, licencias médicas y ART): Jarvis los
--   usa solo si el dueño activa "etac_salud" en Ajustes.
-- =====================================================================

alter table public.seudonimos drop constraint if exists seudonimos_origen_check;
alter table public.seudonimos add constraint seudonimos_origen_check check (origen in ('manual', 'cronograma', 'contactos', 'etac'));

alter table public.ajustes
  add column etac_salud        boolean not null default false,  -- lo elige el dueño
  add column etac_conectado    boolean not null default false,  -- lo marca el servidor al leer ETAC con éxito
  add column etac_sincronizado date;                             -- última copia de nombres
grant insert (etac_salud) on public.ajustes to authenticated;
grant update (etac_salud) on public.ajustes to authenticated;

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
    -- Nombres del personal de ETAC → nombres protegidos, una vez por día
    or exists (select 1 from public.ajustes a
               where a.etac_conectado
                 and (a.etac_sincronizado is null or a.etac_sincronizado < (now() at time zone a.zona_horaria)::date));
$$;
