-- =====================================================================
-- J.A.R.V.I.S. · Guardián: avisos sin repetición
-- Autor: Maldonado Jorge Matias
--
-- Guarda qué problema se avisó por última vez y cuándo. Con eso el
-- barrido no repite el mismo aviso de una app dentro de la espera
-- (24 horas lo leve, 3 horas lo grave), aunque el problema vaya y venga.
-- La tabla ya tiene RLS y sus permisos: solo se suman columnas.
-- =====================================================================

alter table public.vigia_sitios
  add column if not exists aviso_tipo text check (aviso_tipo in ('caida', 'lento', 'cambio', 'scripts', 'redirige')),
  add column if not exists aviso_en timestamptz;
