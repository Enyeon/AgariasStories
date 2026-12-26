-- AgSt 2.79: misiones principales por piso en las Misiones de la campaña.
--
-- Una misión puede marcarse como «Principal · Piso N». Mientras quede alguna
-- principal de un piso sin completar, la Tienda no deja subir de ese piso (el
-- DM puede forzarlo). Es opcional: las campañas que no la usan no cambian.
--
-- Requiere 20261223000000_misiones_partes.sql.

alter table agarias.campaign_missions
  add column if not exists main_floor int check (main_floor between 1 and 999);

-- ─────────────────────────── lista ───────────────────────────

create or replace function public.missions_list(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  member text := a->>'memberId';
  out jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'missionId', m.mission_id, 'category', m.category, 'kind', m.kind, 'title', m.title, 'summary', m.summary,
           'objectives', m.objectives, 'reward', m.reward, 'status', m.status, 'mainFloor', m.main_floor,
           'hidden', case when is_dm then m.hidden end,
           'dmNotes', case when is_dm then m.dm_notes end,
           'targets', coalesce((select jsonb_agg(agarias.target_json(t)) from agarias.campaign_mission_targets t
                                 where t.campaign_id = m.campaign_id and t.mission_id = m.mission_id
                                   and (is_dm or agarias.target_reaches(t, member))), '[]'::jsonb),
           'createdAt', m.created_at, 'updatedAt', m.updated_at)
           order by case m.status when 'en_curso' then 0 when 'disponible' then 1 else 2 end, m.updated_at desc), '[]'::jsonb)
    into out
    from agarias.campaign_missions m
   where m.campaign_id = missions_list.campaign_id
     and (is_dm or (not m.hidden and (
           m.category = 'general'
           or exists (select 1 from agarias.campaign_mission_targets t
                       where t.campaign_id = m.campaign_id and t.mission_id = m.mission_id and agarias.target_reaches(t, member)))));
  return jsonb_build_object('missions', out);
end $$;

-- ─────────────────────────── guardar ───────────────────────────
-- Cambia la firma (nuevo parámetro main_floor): se borra la anterior.

drop function if exists public.mission_save(text,text,text,text,text,text,jsonb,text,text,boolean,text,jsonb,text);

create or replace function public.mission_save(campaign_id text, dm_key text, mission_id text, category text, title text,
                                                summary text default '', objectives jsonb default '[]'::jsonb, reward text default '',
                                                status text default 'disponible', hidden boolean default false, dm_notes text default '',
                                                targets jsonb default '[]'::jsonb, kind text default 'mision', main_floor int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  mid text := coalesce(nullif(mission_id, ''), agarias.short_id());
  clean text := regexp_replace(btrim(coalesce(title, '')), '\s+', ' ', 'g');
  want text := case category when 'personal' then 'pc' when 'grupal' then 'grupo' when 'gremial' then 'alianza' else null end;
  t jsonb;
  n int := 0;
  o jsonb;
begin
  perform agarias.require_dm(campaign_id, dm_key);
  if category not in ('personal','grupal','gremial','general') or coalesce(kind, 'mision') not in ('mision','objetivo','encargo','evento') or status not in ('disponible','en_curso','completada','fallida') then perform agarias.fail('invalid'); end if;
  if char_length(clean) < 1 or char_length(clean) > 120 or char_length(coalesce(summary, '')) > 4000
     or char_length(coalesce(reward, '')) > 1000 or char_length(coalesce(dm_notes, '')) > 4000 then perform agarias.fail('invalid'); end if;
  if mid !~ '^[a-z0-9]{6,24}$' then perform agarias.fail('invalid'); end if;
  if main_floor is not null and main_floor not between 1 and 999 then perform agarias.fail('invalid'); end if;
  -- Objetivos: [{ id, text, done }], texto de 1 a 200.
  if objectives is null or jsonb_typeof(objectives) <> 'array' or jsonb_array_length(objectives) > 30 then perform agarias.fail('invalid'); end if;
  for o in select * from jsonb_array_elements(objectives) loop
    if jsonb_typeof(o) <> 'object' or char_length(coalesce(o->>'text', '')) not between 1 and 200 then perform agarias.fail('invalid'); end if;
  end loop;
  if targets is null or jsonb_typeof(targets) <> 'array' or jsonb_array_length(targets) > 50 then perform agarias.fail('invalid'); end if;
  if want is null and jsonb_array_length(targets) > 0 then perform agarias.fail('invalid'); end if;
  if want is not null and jsonb_array_length(targets) = 0 then perform agarias.fail('invalid'); end if;
  if not exists (select 1 from agarias.campaign_missions m where m.campaign_id = mission_save.campaign_id and m.mission_id = mid)
     and (select count(*) from agarias.campaign_missions m where m.campaign_id = mission_save.campaign_id) >= 300 then
    perform agarias.fail('payload_too_large');
  end if;
  -- Los destinatarios tienen que existir en ESTA campaña.
  for t in select * from jsonb_array_elements(targets) loop
    if t->>'kind' is distinct from want then perform agarias.fail('invalid'); end if;
    if want = 'pc' and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = mission_save.campaign_id and c.pc_id = t->>'id' and c.status <> 'desvinculado') then perform agarias.fail('not_found'); end if;
    if want = 'grupo' and not exists (select 1 from agarias.campaign_groups g where g.campaign_id = mission_save.campaign_id and g.group_id = t->>'id') then perform agarias.fail('not_found'); end if;
    if want = 'alianza' and not exists (select 1 from agarias.alliances x where x.campaign_id = mission_save.campaign_id and x.alliance_id = t->>'id') then perform agarias.fail('not_found'); end if;
  end loop;
  insert into agarias.campaign_missions as m (campaign_id, mission_id, category, kind, title, summary, objectives, reward, status, hidden, dm_notes, main_floor)
  values (mission_save.campaign_id, mid, category, coalesce(kind, 'mision'), clean, coalesce(summary, ''), objectives, coalesce(reward, ''), status, coalesce(hidden, false), coalesce(dm_notes, ''), main_floor)
  on conflict on constraint campaign_missions_pkey do update set category = excluded.category, kind = excluded.kind, title = excluded.title, summary = excluded.summary,
     objectives = excluded.objectives, reward = excluded.reward, status = excluded.status, hidden = excluded.hidden,
     dm_notes = excluded.dm_notes, main_floor = excluded.main_floor, updated_at = now();
  delete from agarias.campaign_mission_targets x where x.campaign_id = mission_save.campaign_id and x.mission_id = mid;
  insert into agarias.campaign_mission_targets (campaign_id, mission_id, pc_id, group_id, alliance_id)
  select distinct mission_save.campaign_id, mid,
         case when want = 'pc' then e->>'id' end, case when want = 'grupo' then e->>'id' end, case when want = 'alianza' then e->>'id' end
    from jsonb_array_elements(targets) e;
  get diagnostics n = row_count;
  return jsonb_build_object('missionId', mid, 'targets', n);
end $$;

-- ─────────────────────────── permisos ───────────────────────────

do $$
declare f text;
begin
  foreach f in array array['missions_list(text,text)', 'mission_save(text,text,text,text,text,text,jsonb,text,text,boolean,text,jsonb,text,int)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
