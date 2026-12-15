-- Stories of Agarias · Sistema de enemigos (AgSt 2.41).
--
-- Cambio ADITIVO e idempotente (requiere 20261118000000_campanas_jugadores.sql).
-- No modifica tablas ni datos existentes.
--
-- campaign_enemies: enemigos y encuentros que el DM genera o ajusta en una
-- campaña. SÓLO el DM los lee y escribe: los jugadores no los reciben nunca
-- (a diferencia de campaign_content, que entrega todo lo que no es borrador).
--   kind = 'enemigo'   → un bloque de estadísticas ya resuelto.
--   kind = 'encuentro' → varios enemigos con su evaluación de dificultad.
--   summary: datos cortos para la lista (≤ 2 KB); data: el contenido (≤ 150 KB).

create table if not exists agarias.campaign_enemies (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  entry_id text not null check (entry_id ~ '^[a-z0-9]{6,24}$'),
  kind text not null check (kind in ('enemigo','encuentro')),
  title text not null check (char_length(title) between 1 and 120),
  summary jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 2000),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 150000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, entry_id)
);
alter table agarias.campaign_enemies enable row level security;

/** Falla si quien llama no es el DM activo de la campaña. */
create or replace function agarias.require_dm(camp_id text, key text)
returns void language plpgsql stable set search_path = pg_catalog, agarias as $$
begin
  if agarias.active_actor(camp_id, key)->>'role' <> 'dm' then perform agarias.fail('forbidden'); end if;
end $$;

/** Lista (sin el contenido completo): sólo el DM. */
create or replace function public.enemies_list(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare out jsonb;
begin
  perform agarias.require_dm(campaign_id, key);
  select coalesce(jsonb_agg(jsonb_build_object(
           'entryId', e.entry_id, 'kind', e.kind, 'title', e.title, 'summary', e.summary,
           'createdAt', e.created_at, 'updatedAt', e.updated_at) order by e.updated_at desc), '[]'::jsonb)
    into out
    from agarias.campaign_enemies e
   where e.campaign_id = enemies_list.campaign_id;
  return jsonb_build_object('entries', out);
end $$;

/** Una entrada completa: sólo el DM. */
create or replace function public.enemies_get(campaign_id text, key text, entry_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare e agarias.campaign_enemies;
begin
  perform agarias.require_dm(campaign_id, key);
  select * into e from agarias.campaign_enemies t where t.campaign_id = enemies_get.campaign_id and t.entry_id = enemies_get.entry_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('entryId', e.entry_id, 'kind', e.kind, 'title', e.title, 'summary', e.summary, 'data', e.data,
                            'createdAt', e.created_at, 'updatedAt', e.updated_at);
end $$;

/** Crea o reemplaza una entrada (hasta 300 por campaña): sólo el DM. */
create or replace function public.enemies_upsert(campaign_id text, key text, entry_id text, kind text, title text,
                                                 summary jsonb default '{}'::jsonb, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  eid text := coalesce(entry_id, agarias.short_id());
  prev agarias.campaign_enemies;
  e agarias.campaign_enemies;
begin
  perform agarias.require_dm(campaign_id, key);
  if kind is null or kind not in ('enemigo','encuentro') then perform agarias.fail('invalid'); end if;
  if char_length(btrim(coalesce(title, ''))) = 0 then perform agarias.fail('invalid'); end if;
  if summary is null or jsonb_typeof(summary) <> 'object' then summary := '{}'::jsonb; end if;
  if data is null or jsonb_typeof(data) <> 'object' then perform agarias.fail('invalid'); end if;
  if octet_length(summary::text) > 2000 or octet_length(data::text) > 150000 then perform agarias.fail('payload_too_large'); end if;

  select * into prev from agarias.campaign_enemies t where t.campaign_id = enemies_upsert.campaign_id and t.entry_id = eid for update;
  if found then
    if prev.kind <> enemies_upsert.kind then perform agarias.fail('invalid'); end if;
  elsif (select count(*) from agarias.campaign_enemies t where t.campaign_id = enemies_upsert.campaign_id) >= 300 then
    perform agarias.fail('payload_too_large');
  end if;

  insert into agarias.campaign_enemies as t (campaign_id, entry_id, kind, title, summary, data)
  values (enemies_upsert.campaign_id, eid, enemies_upsert.kind, left(btrim(title), 120), summary, data)
  on conflict on constraint campaign_enemies_pkey do update
     set title = excluded.title, summary = excluded.summary, data = excluded.data, updated_at = now()
  returning * into e;
  return jsonb_build_object('entryId', e.entry_id, 'kind', e.kind, 'title', e.title, 'summary', e.summary,
                            'createdAt', e.created_at, 'updatedAt', e.updated_at);
end $$;

/** Borra una entrada: sólo el DM. */
create or replace function public.enemies_delete(campaign_id text, key text, entry_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.require_dm(campaign_id, key);
  delete from agarias.campaign_enemies t where t.campaign_id = enemies_delete.campaign_id and t.entry_id = enemies_delete.entry_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('entryId', entry_id, 'deleted', true);
end $$;

-- ── Permisos ────────────────────────────────────────────────────────────────

do $$
declare f text;
begin
  execute 'revoke all on function agarias.require_dm(text,text) from public';
  foreach f in array array[
    'enemies_list(text,text)', 'enemies_get(text,text,text)',
    'enemies_upsert(text,text,text,text,text,jsonb,jsonb)', 'enemies_delete(text,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
