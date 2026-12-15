-- Stories of Agarias · Habilidades del DM (AgSt 2.42).
--
-- Cambio ADITIVO e idempotente (requiere 20261215000000_enemigos.sql).
-- campaign_enemies acepta un tipo más: 'habilidad' (las habilidades propias
-- del DM, creadas o copiadas de la biblioteca). No toca ninguna fila: sólo
-- amplía la lista de tipos permitidos y el límite por campaña (300 → 500).
-- Siguen siendo sólo del DM.

do $$
declare c text;
begin
  -- La restricción del tipo tiene nombre automático: se busca por su definición.
  for c in
    select con.conname from pg_constraint con
     where con.conrelid = 'agarias.campaign_enemies'::regclass and con.contype = 'c'
       and pg_get_constraintdef(con.oid) like '%kind%'
  loop
    execute format('alter table agarias.campaign_enemies drop constraint %I', c);
  end loop;
  alter table agarias.campaign_enemies add constraint campaign_enemies_kind_check
    check (kind in ('enemigo','encuentro','habilidad'));
end $$;

/** Crea o reemplaza una entrada (hasta 500 por campaña): sólo el DM. */
create or replace function public.enemies_upsert(campaign_id text, key text, entry_id text, kind text, title text,
                                                 summary jsonb default '{}'::jsonb, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  eid text := coalesce(entry_id, agarias.short_id());
  prev agarias.campaign_enemies;
  e agarias.campaign_enemies;
begin
  perform agarias.require_dm(campaign_id, key);
  if kind is null or kind not in ('enemigo','encuentro','habilidad') then perform agarias.fail('invalid'); end if;
  if char_length(btrim(coalesce(title, ''))) = 0 then perform agarias.fail('invalid'); end if;
  if summary is null or jsonb_typeof(summary) <> 'object' then summary := '{}'::jsonb; end if;
  if data is null or jsonb_typeof(data) <> 'object' then perform agarias.fail('invalid'); end if;
  if octet_length(summary::text) > 2000 or octet_length(data::text) > 150000 then perform agarias.fail('payload_too_large'); end if;

  select * into prev from agarias.campaign_enemies t where t.campaign_id = enemies_upsert.campaign_id and t.entry_id = eid for update;
  if found then
    if prev.kind <> enemies_upsert.kind then perform agarias.fail('invalid'); end if;
  elsif (select count(*) from agarias.campaign_enemies t where t.campaign_id = enemies_upsert.campaign_id) >= 500 then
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

do $$
begin
  execute 'revoke all on function public.enemies_upsert(text,text,text,text,text,jsonb,jsonb) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.enemies_upsert(text,text,text,text,text,jsonb,jsonb) to anon, authenticated';
  end if;
end $$;
