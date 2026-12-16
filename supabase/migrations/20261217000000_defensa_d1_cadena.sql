-- =====================================================================
-- J.A.R.V.I.S. · Defensa D1: registro de actividad a prueba de alteraciones
-- Autor: Maldonado Jorge Matias
--
-- Cada fila de «actividad» lleva una huella SHA-256 que mezcla sus datos
-- con la huella de la fila anterior (una cadena). Si alguien borra o cambia
-- una fila, se rompen todos los eslabones que siguen.
--   · pos     número de eslabón (1, 2, 3…), sin huecos.
--   · huella  sha256(huella anterior | datos de la fila), en hexadecimal.
-- La calcula la base con un disparador: ningún código del servidor puede
-- saltearlo. Las escrituras se ponen en fila con un candado, así la cadena
-- nunca se bifurca.
--
-- Anclas: cada día la vigilancia guarda la huella de la última fila en
-- «actividad_anclas» y la manda por Telegram. Si alguien con la llave
-- maestra de la base recalculara toda la cadena, las anclas viejas dejarían
-- de coincidir (y el código que quedó en Telegram no se puede cambiar).
--
-- Las filas que ya existían se encadenan una sola vez, al aplicar esto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Columnas nuevas
-- ---------------------------------------------------------------------
alter table public.actividad add column if not exists pos bigint;
alter table public.actividad add column if not exists huella text;

-- ---------------------------------------------------------------------
-- Huella de una fila: sha256(anterior | pos | id | usuario | tipo | ... | fecha UTC)
-- jsonb::text es determinista; la fecha se escribe en UTC para no depender
-- de la zona horaria de la sesión.
-- ---------------------------------------------------------------------
create or replace function public.actividad_huella(anterior text, a public.actividad)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(concat_ws('|',
    coalesce(anterior, ''),
    a.pos::text,
    a.id::text,
    coalesce(a.user_id::text, ''),
    a.tipo,
    coalesce(a.herramienta, ''),
    coalesce(a.parametros::text, ''),
    coalesce(a.resultado::text, ''),
    a.ok::text,
    coalesce(a.canal, ''),
    to_char(a.creado at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
  ), 'UTF8')), 'hex');
$$;
revoke all on function public.actividad_huella(text, public.actividad) from public, anon, authenticated;
grant execute on function public.actividad_huella(text, public.actividad) to service_role;

-- ---------------------------------------------------------------------
-- Encadenar las filas que ya existen (una sola vez, en orden de llegada)
-- ---------------------------------------------------------------------
do $$
declare
  r public.actividad;
  n bigint := 0;
  anterior text := null;
begin
  for r in select * from public.actividad where pos is null order by id loop
    n := n + 1;
    r.pos := n;
    r.huella := public.actividad_huella(anterior, r);
    update public.actividad set pos = r.pos, huella = r.huella where id = r.id;
    anterior := r.huella;
  end loop;
end $$;

alter table public.actividad alter column pos set not null;
alter table public.actividad alter column huella set not null;
create unique index if not exists actividad_pos_idx on public.actividad (pos);

-- ---------------------------------------------------------------------
-- Disparador: cada fila nueva se engancha a la anterior
-- ---------------------------------------------------------------------
create or replace function public.actividad_encadenar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ultima record;
begin
  -- Candado de la transacción: dos escrituras a la vez nunca toman el mismo eslabón
  perform pg_advisory_xact_lock(hashtext('jarvis_actividad_cadena'));
  select a.pos, a.huella into ultima from public.actividad a order by a.pos desc limit 1;
  new.pos := coalesce(ultima.pos, 0) + 1;
  new.huella := public.actividad_huella(ultima.huella, new);
  return new;
end;
$$;
revoke all on function public.actividad_encadenar() from public, anon, authenticated;

drop trigger if exists actividad_encadenar on public.actividad;
create trigger actividad_encadenar
  before insert on public.actividad
  for each row execute function public.actividad_encadenar();

-- ---------------------------------------------------------------------
-- Nada de editar ni borrar (además de los permisos, que ya lo impedían).
-- Quien tenga la llave maestra puede apagar esto, pero la cadena lo delata.
-- ---------------------------------------------------------------------
create or replace function public.solo_agregar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La tabla % solo admite agregar filas (Defensa D1).', tg_table_name
    using errcode = '42501';
end;
$$;
revoke all on function public.solo_agregar() from public, anon, authenticated;

drop trigger if exists actividad_solo_agregar on public.actividad;
create trigger actividad_solo_agregar
  before update or delete on public.actividad
  for each row execute function public.solo_agregar();
drop trigger if exists actividad_sin_vaciar on public.actividad;
create trigger actividad_sin_vaciar
  before truncate on public.actividad
  for each statement execute function public.solo_agregar();

-- ---------------------------------------------------------------------
-- Anclas: la huella de la última fila, guardada una vez por día
-- ---------------------------------------------------------------------
create table if not exists public.actividad_anclas (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  pos     bigint not null check (pos > 0),
  huella  text not null check (huella ~ '^[0-9a-f]{64}$'),
  creado  timestamptz not null default now()
);
create index if not exists actividad_anclas_pos_idx on public.actividad_anclas (pos);
alter table public.actividad_anclas enable row level security;

revoke all on public.actividad_anclas from anon, authenticated;
grant select on public.actividad_anclas to authenticated;
grant select, insert on public.actividad_anclas to service_role;

drop policy if exists actividad_anclas_select on public.actividad_anclas;
create policy actividad_anclas_select on public.actividad_anclas for select to authenticated
  using (user_id = (select auth.uid()) and (select public.es_dueno()));

drop trigger if exists actividad_anclas_solo_agregar on public.actividad_anclas;
create trigger actividad_anclas_solo_agregar
  before update or delete on public.actividad_anclas
  for each row execute function public.solo_agregar();
drop trigger if exists actividad_anclas_sin_vaciar on public.actividad_anclas;
create trigger actividad_anclas_sin_vaciar
  before truncate on public.actividad_anclas
  for each statement execute function public.solo_agregar();

-- ---------------------------------------------------------------------
-- Control: recorre toda la cadena y las anclas.
-- Devuelve { ok, filas, ultima_pos, ultima_huella, anclas, roto_pos, motivo }.
--   motivo: "hueco" (falta un eslabón: borraron filas), "huella" (una fila
--   cambió) o "ancla" (la cadena se recalculó entera).
-- ---------------------------------------------------------------------
create or replace function public.verificar_cadena_actividad()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.actividad;
  esperado bigint := 0;
  anterior text := null;
  n_anclas int := 0;
  mala record;
begin
  for r in select * from public.actividad order by pos loop
    esperado := esperado + 1;
    if r.pos <> esperado then
      return jsonb_build_object('ok', false, 'filas', esperado - 1, 'roto_pos', esperado, 'motivo', 'hueco');
    end if;
    if r.huella is distinct from public.actividad_huella(anterior, r) then
      return jsonb_build_object('ok', false, 'filas', esperado - 1, 'roto_pos', r.pos, 'motivo', 'huella');
    end if;
    anterior := r.huella;
  end loop;

  -- Cada ancla vieja tiene que seguir coincidiendo con su fila
  select x.pos into mala
    from public.actividad_anclas x
    left join public.actividad a on a.pos = x.pos
   where a.huella is distinct from x.huella
   order by x.pos
   limit 1;
  if found then
    return jsonb_build_object('ok', false, 'filas', esperado, 'roto_pos', mala.pos, 'motivo', 'ancla');
  end if;
  select count(*) into n_anclas from public.actividad_anclas;

  return jsonb_build_object('ok', true, 'filas', esperado, 'ultima_pos', esperado,
    'ultima_huella', anterior, 'anclas', n_anclas);
end;
$$;
revoke all on function public.verificar_cadena_actividad() from public, anon, authenticated;
grant execute on function public.verificar_cadena_actividad() to service_role;
