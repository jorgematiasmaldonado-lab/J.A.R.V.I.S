-- =====================================================================
-- J.A.R.V.I.S. · Fase 3A · Información: proyectos (GitHub) y noticias
-- Autor: Maldonado Jorge Matias
--
-- No hay tablas nuevas: los proyectos ya tienen repo y apodos (Fase 2) y
-- los datos de GitHub y de los medios se leen en el momento, sin guardarse.
-- Solo se agrega el ajuste de temas de noticias.
-- =====================================================================

alter table public.ajustes
  add column temas_noticias text[] not null
    default '{cordoba,argentina,ia,tecnologia,ciberseguridad}'
    check (
      cardinality(temas_noticias) <= 10
      and temas_noticias <@ array['cordoba','argentina','ia','tecnologia','ciberseguridad','emergencias']::text[]
    );

-- La app puede elegir sus temas (permiso por columna, como el resto de los ajustes)
grant insert (temas_noticias) on public.ajustes to authenticated;
grant update (temas_noticias) on public.ajustes to authenticated;
