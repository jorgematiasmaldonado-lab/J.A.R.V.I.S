-- =====================================================================
-- J.A.R.V.I.S. · Defensa D2 · Cierre de permisos que Supabase abre solo
-- Autor: Maldonado Jorge Matias
--
-- Lo encontró la prueba de ataques (supabase/tests/ataques.sql):
--   · Supabase da, por defecto, permiso sobre TODA secuencia nueva de
--     «public» a los roles anon y authenticated. Con eso no se leen
--     datos (la API no publica las secuencias), pero no hace falta:
--     solo el servidor agrega filas. Se quita.
--   · Para lo que se cree de acá en adelante, se quitan los permisos
--     por defecto a anon (tablas, secuencias y funciones) y a
--     authenticated (secuencias y funciones). Cada migración ya da a
--     mano los permisos que necesita.
-- =====================================================================

revoke all on all sequences in schema public from anon, authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
