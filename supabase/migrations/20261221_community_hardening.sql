-- Endurecimiento de la comunidad de equipos (shared_teams) — 2026-12-21
-- Aprobado por Maikel. Objetivos: no abarrotar la BD y evitar manipulación de likes.
-- APLICADO Y VERIFICADO en producción (proyecto MiDex) el 2026-12-21.
-- Reversible: ver el bloque "ROLLBACK" al final. No toca el login (queda para más adelante).

begin;

-- ──────────────────────────────────────────────────────────────────────────────
-- 1) Topes de tamaño con CHECK (anti-payloads enormes).
--    Límites holgados respecto a lo que produce la app (author input maxLength=24),
--    así nada legítimo se rechaza. members: como mucho 6 Pokémon y <16 KB de JSON.
--    OJO: pg_column_size() NO es IMMUTABLE y Postgres lo rechaza en un CHECK; se usa
--    octet_length(members::text), que sí es inmutable.
-- ──────────────────────────────────────────────────────────────────────────────
alter table public.shared_teams
  add constraint shared_teams_name_len   check (char_length(name)   between 1 and 60),
  add constraint shared_teams_author_len check (char_length(author) between 1 and 30),
  add constraint shared_teams_members_count check
    (jsonb_typeof(members) = 'array' and jsonb_array_length(members) between 1 and 6),
  add constraint shared_teams_members_size check (octet_length(members::text) <= 16384);

-- ──────────────────────────────────────────────────────────────────────────────
-- 2) Freno a la inundación (tokens rotados saltan el límite por dispositivo).
--    Trigger extra BEFORE INSERT, independiente de enforce_team_limit() para no
--    tocar esa función. Tope global por minuto + tope total de filas.
--    NOTA (tradeoff aceptado, a revisar): los topes son GLOBALES, así que un abusador
--    podría saturar la Comunidad y bloquear subidas de todos. Aceptable para app de
--    afición; la app distingue el error ('COMMUNITY_SATURATED') con mensaje propio.
-- ──────────────────────────────────────────────────────────────────────────────
create or replace function public.enforce_insert_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.shared_teams
        where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'RATE_GLOBAL';
  end if;
  if (select count(*) from public.shared_teams) >= 5000 then
    raise exception 'DB_FULL';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_insert_rate on public.shared_teams;
create trigger trg_enforce_insert_rate
  before insert on public.shared_teams
  for each row execute function public.enforce_insert_rate();

-- ──────────────────────────────────────────────────────────────────────────────
-- 3) Likes sin duplicados en el servidor.
--    Tabla (team_id, voter_token) con PK y borrado en cascada. RLS activada y SIN
--    políticas, y anon NO tiene GRANT SELECT: no la lee ni escribe directamente; solo
--    la toca la función security definer like_team. voter_token acotado (CHECK <=64).
-- ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.team_likes (
  team_id     uuid not null references public.shared_teams(id) on delete cascade,
  voter_token text not null check (char_length(voter_token) <= 64),
  created_at  timestamptz not null default now(),
  constraint team_likes_pkey primary key (team_id, voter_token)
);
alter table public.team_likes enable row level security;

-- Versión con token: inserta el voto (idempotente) y solo suma si fue nuevo.
-- Los parámetros se copian a variables locales (v_team/v_token) y el ON CONFLICT usa
-- el nombre de la constraint, para evitar que el parámetro team_id (que sigue en scope)
-- choque con la columna team_id ("column reference team_id is ambiguous").
-- Se mantiene la versión de 1 argumento (clientes 1.3.x/1.4.0) por compatibilidad.
create or replace function public.like_team(team_id uuid, token text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team  uuid := team_id;
  v_token text := token;
  affected integer;
  newlikes integer;
begin
  if v_token is null or length(v_token) = 0 then
    return (select st.likes from public.shared_teams st where st.id = v_team);
  end if;
  insert into public.team_likes(team_id, voter_token) values (v_team, v_token)
    on conflict on constraint team_likes_pkey do nothing;
  get diagnostics affected = row_count;
  if affected > 0 then
    update public.shared_teams st set likes = coalesce(st.likes, 0) + 1
      where st.id = v_team returning st.likes into newlikes;
  else
    select st.likes into newlikes from public.shared_teams st where st.id = v_team;
  end if;
  return coalesce(newlikes, 0);
end;
$$;

grant execute on function public.like_team(uuid, text) to anon;

commit;

-- Recargar el schema cache de PostgREST para que la REST API vea tabla/función nuevas.
notify pgrst, 'reload schema';

-- ══════════════════════════════════════════════════════════════════════════════
-- ROLLBACK (ejecutar para revertir):
--
-- begin;
-- drop function if exists public.like_team(uuid, text);
-- drop table if exists public.team_likes;
-- drop trigger if exists trg_enforce_insert_rate on public.shared_teams;
-- drop function if exists public.enforce_insert_rate();
-- alter table public.shared_teams
--   drop constraint if exists shared_teams_name_len,
--   drop constraint if exists shared_teams_author_len,
--   drop constraint if exists shared_teams_members_count,
--   drop constraint if exists shared_teams_members_size;
-- commit;
-- notify pgrst, 'reload schema';
-- ══════════════════════════════════════════════════════════════════════════════
