-- =====================================================================
-- J.A.R.V.I.S. · Fase 3B-2 · Reglamentos y manuales con citas
-- Autor: Maldonado Jorge Matias
--
-- - El PDF se lee en el navegador; acá se guardan solo sus fragmentos
--   (texto CIFRADO por el servidor + número de página) y el vector de
--   significado de cada uno, para buscar por tema y citar la página.
-- - El documento queda "cargando" hasta que están todos sus fragmentos;
--   si el cupo de vectores se corta, la carga sigue después.
-- - La app solo lee la lista de documentos; todo lo demás pasa por el
--   servidor (jarvis-acciones).
-- =====================================================================

create table public.documentos (
  id                 bigint generated always as identity primary key,
  user_id            uuid not null references auth.users (id) on delete cascade,
  titulo             text not null check (char_length(titulo) between 2 and 120),
  tipo               text not null default 'otro' check (tipo in ('reglamento', 'manual', 'protocolo', 'otro')),
  archivo            text check (char_length(archivo) <= 120),
  paginas            integer not null check (paginas between 1 and 300),
  fragmentos_total   integer not null check (fragmentos_total between 1 and 3000),
  fragmentos_listos  integer not null default 0,
  estado             text not null default 'cargando' check (estado in ('cargando', 'listo')),
  reemplaza_a        bigint references public.documentos (id) on delete set null,
  creado             timestamptz not null default now(),
  actualizado        timestamptz not null default now()
);
create index documentos_usuario_idx on public.documentos (user_id, estado);
alter table public.documentos enable row level security;

create table public.documentos_fragmentos (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  documento_id bigint not null references public.documentos (id) on delete cascade,
  orden        integer not null check (orden >= 0),
  pagina       integer not null check (pagina between 1 and 300),
  texto        text not null check (char_length(texto) <= 6000),   -- cifrado: "v1.<iv>.<datos>"
  embedding    extensions.vector(768) not null,
  unique (documento_id, orden)
);
create index documentos_fragmentos_embedding_idx on public.documentos_fragmentos
  using hnsw (embedding extensions.vector_cosine_ops);
create index documentos_fragmentos_documento_idx on public.documentos_fragmentos (documento_id);
alter table public.documentos_fragmentos enable row level security;

-- Permisos: la app ve la lista de documentos; los fragmentos solo el servidor
revoke all on public.documentos, public.documentos_fragmentos from anon, authenticated;
grant select on public.documentos to authenticated;
create policy documentos_select on public.documentos for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));
grant select, insert, update, delete on public.documentos, public.documentos_fragmentos to service_role;

-- Búsqueda por significado en los documentos terminados de cargar
create or replace function public.buscar_fragmentos(
  p_user      uuid,
  p_embedding extensions.vector(768),
  p_limite    integer default 5,
  p_umbral    double precision default 0.55,
  p_documento bigint default null
)
returns table (id bigint, documento_id bigint, titulo text, tipo text, pagina integer, texto text, similitud double precision)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, d.id, d.titulo, d.tipo, f.pagina, f.texto,
         1 - (f.embedding operator(extensions.<=>) p_embedding) as similitud
  from public.documentos_fragmentos f
  join public.documentos d on d.id = f.documento_id and d.estado = 'listo'
  where f.user_id = p_user
    and (p_documento is null or d.id = p_documento)
    and 1 - (f.embedding operator(extensions.<=>) p_embedding) >= p_umbral
  order by f.embedding operator(extensions.<=>) p_embedding
  limit least(greatest(p_limite, 1), 10);
$$;
revoke all on function public.buscar_fragmentos(uuid, extensions.vector, integer, double precision, bigint) from public, anon, authenticated;
grant execute on function public.buscar_fragmentos(uuid, extensions.vector, integer, double precision, bigint) to service_role;
