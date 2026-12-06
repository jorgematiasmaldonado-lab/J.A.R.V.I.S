-- =====================================================================
-- J.A.R.V.I.S. · Simulacro de restauración: conteo para comparar
-- Autor: Maldonado Jorge Matias
--
-- Correr en el SQL Editor de Supabase en los DOS proyectos (el real y el
-- de prueba) y comparar los resultados: tienen que dar lo mismo.
-- No muestra ningún dato personal: solo cantidades y una huella corta
-- de las claves (12 letras del SHA-256), que sirve para ver que son la
-- misma clave sin mostrarla.
-- =====================================================================
with tablas(nombre) as (
  values ('mensajes'), ('memorias'), ('perfil'), ('seudonimos'), ('proyectos'), ('tareas'),
         ('recordatorios'), ('documentos'), ('documentos_fragmentos'), ('licencias'), ('actividad')
)
select 'tabla ' || nombre as que,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', nombre), false, true, '')))[1]::text as resultado
  from tablas
union all
select 'usuarios', count(*)::text from auth.users
union all
select 'verificación en dos pasos', count(*)::text from auth.mfa_factors where status = 'verified'
union all
select 'huella ' || name, left(encode(extensions.digest(decrypted_secret, 'sha256'), 'hex'), 12)
  from vault.decrypted_secrets
 where name in ('jarvis_clave_datos', 'jarvis_firma_android');
