-- =====================================================================
-- J.A.R.V.I.S. · Guardián · varias versiones aprobadas y qué cambió
-- Autor: Maldonado Jorge Matias
--
-- 1. huellas_buenas: las últimas 5 versiones que aprobó el dueño. Si el
--    servidor de la página alterna entre dos copias, aprobar cada una una
--    vez alcanza: ya no vuelve a avisar.
-- 2. partes_buenas / partes_vistas: huellas cortas de cada trozo de la
--    página (la aprobada y la última distinta). Sirven para mostrar en el
--    aviso QUÉ parte cambió. Son públicas (la página ya lo es).
-- =====================================================================

alter table public.vigia_sitios
  add column if not exists huellas_buenas text[] not null default '{}' check (cardinality(huellas_buenas) <= 5),
  add column if not exists partes_buenas  text[] check (cardinality(partes_buenas) <= 20000),
  add column if not exists partes_vistas  text[] check (cardinality(partes_vistas) <= 20000);

-- La versión aprobada actual pasa a la lista
update public.vigia_sitios set huellas_buenas = array[huella_buena]
 where huella_buena is not null and cardinality(huellas_buenas) = 0;
