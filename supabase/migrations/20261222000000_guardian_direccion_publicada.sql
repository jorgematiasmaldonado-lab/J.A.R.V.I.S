-- =====================================================================
-- J.A.R.V.I.S. · Guardián · dirección publicada en vez del repositorio
-- Autor: Maldonado Jorge Matias
--
-- Algunas apps quedaron cargadas con la página del repositorio
-- (github.com/dueño/repo). Esa página la cambia GitHub varias veces por
-- día, y el Guardián avisaba «cambió» sin parar. Se pasan a la dirección
-- de la app publicada (dueño.github.io/repo/), se completa el repositorio
-- si faltaba y se borra lo del barrido: la primera visita sana vuelve a
-- ser la versión buena. Desde ahora el servidor hace este cambio solo.
-- =====================================================================

with propuestas as (
  select id, user_id,
         'https://' || lower(m[1]) || '.github.io/' || regexp_replace(m[2], '\.git$', '', 'i') || '/' as nueva,
         m[1] || '/' || regexp_replace(m[2], '\.git$', '', 'i') as repo_nuevo
    from public.vigia_sitios,
         regexp_match(url, '^https://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)') as m
   where m is not null  -- solo las direcciones de repositorio; las demás no se tocan
)
update public.vigia_sitios s set
  url = p.nueva,
  repo = coalesce(s.repo, p.repo_nuevo),
  estado = null, ms = null, ultima_revision = null, detalle = null, huella = null, scripts = null,
  huella_buena = null, scripts_buenos = null, problema = null, problema_desde = null, seguidos = 0,
  avisado = null, aprobado = null, aviso_tipo = null, aviso_en = null,
  huellas_buenas = '{}', partes_buenas = null, partes_vistas = null
from propuestas p
where s.id = p.id
  -- Si esa dirección ya está cargada como otra app, no se toca (evita el duplicado)
  and not exists (select 1 from public.vigia_sitios o where o.user_id = p.user_id and o.url = p.nueva);
