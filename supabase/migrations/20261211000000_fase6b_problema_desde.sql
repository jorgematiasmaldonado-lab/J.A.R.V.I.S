-- =====================================================================
-- J.A.R.V.I.S. · Fase 6B · Guardián: hora en que se detectó el problema
-- Autor: Maldonado Jorge Matias
--
-- La tarjeta de alerta mostraba la hora del último barrido. Con esta
-- columna muestra cuándo apareció el problema por primera vez.
-- =====================================================================

alter table public.vigia_sitios add column if not exists problema_desde timestamptz;
