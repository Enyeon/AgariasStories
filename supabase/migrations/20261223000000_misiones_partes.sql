-- AgSt 2.69 · Partes de los capítulos, borrar sesiones terminadas y Misiones.
--
-- 1. PARTES: un nivel entre el capítulo y la sesión («Capítulo 1 → Parte 4»).
--    La numeración es de cada capítulo (UNIQUE por capítulo) y la edita el DM.
--    Borrar una parte deja sus sesiones en el capítulo, sin parte.
-- 2. BORRAR SESIONES: sólo las terminadas (nunca la que está en curso). Lo que
--    se anotó en el registro durante la sesión se conserva (queda sin sesión).
-- 3. MISIONES: personales (a PJ), grupales (a grupos), gremiales (a Alianzas) y
--    generales. La privacidad se decide AQUÍ, no en la app: missions_list sólo
--    devuelve a cada jugador las misiones que le tocan según sus PJ ACTUALES
--    (los que controla, el grupo en el que están y las Alianzas de las que son
--    miembros sin haber salido). Las ocultas y las notas del DM nunca salen
--    para un jugador. Las tablas no tienen políticas RLS: nadie las lee directo.

-- ─────────────────────────── 1. Partes ───────────────────────────

create table if not exists agarias.campaign_parts (
  campaign_id text not null,
  part_id int not null,
  chapter_id int not null,
  number int not null check (number between 1 and 999),
  title text not null check (char_length(title) between 1 and 120),
  summary text not null default '' check (char_length(summary) <= 2000),
  created_at timestamptz not null default now(),
  primary key (campaign_id, part_id),
  unique (campaign_id, chapter_id, number),
  foreign key (campaign_id, chapter_id) references agarias.campaign_chapters(campaign_id, chapter_id) on delete cascade
);
alter table agarias.campaign_parts enable row level security;

alter table agarias.campaign_sessions add column if not exists part_id int;
do $$ begin
  alter table agarias.campaign_sessions add constraint campaign_sessions_part_fk
    foreign key (campaign_id, part_id) references agarias.campaign_parts(campaign_id, part_id) on delete set null (part_id);
exception when duplicate_object then null; end $$;

/** Capítulos, partes y sesiones (las notas del DM sólo para el DM). */
create or replace function public.sessions_list(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  chapters jsonb;
  parts jsonb;
  sessions jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('chapterId', c.chapter_id, 'title', c.title, 'summary', c.summary, 'createdAt', c.created_at)
           order by c.chapter_id), '[]'::jsonb) into chapters
    from agarias.campaign_chapters c where c.campaign_id = sessions_list.campaign_id;
  select coalesce(jsonb_agg(jsonb_build_object('partId', p.part_id, 'chapterId', p.chapter_id, 'number', p.number, 'title', p.title, 'summary', p.summary)
           order by p.chapter_id, p.number), '[]'::jsonb) into parts
    from agarias.campaign_parts p where p.campaign_id = sessions_list.campaign_id;
  select coalesce(jsonb_agg(jsonb_build_object('sessionId', s.session_id, 'title', s.title, 'chapterId', s.chapter_id, 'partId', s.part_id,
           'summary', s.summary, 'dmNotes', case when is_dm then s.dm_notes end, 'startedAt', s.started_at, 'endedAt', s.ended_at,
           'events', (select count(*) from agarias.campaign_events e where e.campaign_id = s.campaign_id and e.session_id = s.session_id
                       and (is_dm or e.visibility = 'publico')))
           order by s.session_id), '[]'::jsonb) into sessions
    from agarias.campaign_sessions s where s.campaign_id = sessions_list.campaign_id;
  return jsonb_build_object('chapters', chapters, 'parts', parts, 'sessions', sessions, 'current', agarias.open_session(campaign_id));
end $$;

/** Crea (part_id null) o edita una parte. El capítulo no cambia al editar. */
create or replace function public.part_upsert(campaign_id text, dm_key text, part_id int default null, chapter_id int default null,
                                               number int default null, title text default '', summary text default '')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  pid int := part_id;
  ch int := chapter_id;
  n int := number;
  clean text := btrim(coalesce(title, ''));
begin
  perform agarias.require_dm(campaign_id, dm_key);
  if char_length(clean) = 0 or char_length(clean) > 120 or char_length(coalesce(summary, '')) > 2000 then perform agarias.fail('invalid'); end if;
  if n is not null and (n < 1 or n > 999) then perform agarias.fail('invalid'); end if;
  if pid is null then
    if not exists (select 1 from agarias.campaign_chapters c where c.campaign_id = part_upsert.campaign_id and c.chapter_id = ch) then perform agarias.fail('not_found'); end if;
    if (select count(*) from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id) >= 500 then perform agarias.fail('payload_too_large'); end if;
    if n is null then
      select coalesce(max(p.number), 0) + 1 into n from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id and p.chapter_id = ch;
    end if;
    if exists (select 1 from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id and p.chapter_id = ch and p.number = n) then perform agarias.fail('duplicate'); end if;
    select coalesce(max(p.part_id), 0) + 1 into pid from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id;
    insert into agarias.campaign_parts (campaign_id, part_id, chapter_id, number, title, summary)
      values (part_upsert.campaign_id, pid, ch, n, clean, coalesce(summary, ''));
  else
    select p.chapter_id into ch from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id and p.part_id = pid for update;
    if not found then perform agarias.fail('not_found'); end if;
    if n is not null and exists (select 1 from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id and p.chapter_id = ch and p.number = n and p.part_id <> pid) then
      perform agarias.fail('duplicate');
    end if;
    update agarias.campaign_parts p set title = clean, summary = coalesce(part_upsert.summary, ''), number = coalesce(n, p.number)
     where p.campaign_id = part_upsert.campaign_id and p.part_id = pid;
  end if;
  return jsonb_build_object('partId', pid, 'chapterId', ch, 'number', (select p.number from agarias.campaign_parts p where p.campaign_id = part_upsert.campaign_id and p.part_id = pid));
end $$;

/** Borra una parte: sus sesiones siguen en el capítulo, sin parte. */
create or replace function public.part_delete(campaign_id text, dm_key text, part_id int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare moved int;
begin
  perform agarias.require_dm(campaign_id, dm_key);
  select count(*) into moved from agarias.campaign_sessions s where s.campaign_id = part_delete.campaign_id and s.part_id = part_delete.part_id;
  delete from agarias.campaign_parts p where p.campaign_id = part_delete.campaign_id and p.part_id = part_delete.part_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true, 'sessions', moved);
end $$;

/** La parte tiene que ser del capítulo de la sesión (si no, falla). */
create or replace function agarias.check_part(camp_id text, ch int, pid int)
returns void language plpgsql stable set search_path = pg_catalog, agarias as $$
begin
  if pid is null then return; end if;
  if not exists (select 1 from agarias.campaign_parts p where p.campaign_id = camp_id and p.part_id = pid and p.chapter_id is not distinct from ch) then
    perform agarias.fail('not_found');
  end if;
end $$;

drop function if exists public.session_update(text, text, int, text, text, text, int);
create or replace function public.session_update(campaign_id text, dm_key text, session_id int, title text, summary text default '',
                                                  dm_notes text default '', chapter_id int default null, part_id int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if char_length(coalesce(title, '')) > 120 or char_length(coalesce(summary, '')) > 4000 or char_length(coalesce(dm_notes, '')) > 4000 then perform agarias.fail('invalid'); end if;
  if chapter_id is not null and not exists (select 1 from agarias.campaign_chapters c where c.campaign_id = session_update.campaign_id and c.chapter_id = session_update.chapter_id) then
    perform agarias.fail('not_found');
  end if;
  perform agarias.check_part(campaign_id, chapter_id, part_id);
  update agarias.campaign_sessions s set title = btrim(coalesce(session_update.title, '')), summary = coalesce(session_update.summary, ''),
         dm_notes = coalesce(session_update.dm_notes, ''), chapter_id = session_update.chapter_id, part_id = session_update.part_id
   where s.campaign_id = session_update.campaign_id and s.session_id = session_update.session_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('sessionId', session_id);
end $$;

-- Empezar sesión: en el último capítulo (o el indicado) y, si se elige, en una parte suya.
drop function if exists public.session_start(text, text, text);
drop function if exists public.session_start(text, text, text, int);
create or replace function public.session_start(campaign_id text, dm_key text, title text default '', chapter_id int default null, part_id int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  n int;
  ch int := chapter_id;
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if char_length(coalesce(title, '')) > 120 then perform agarias.fail('invalid'); end if;
  if ch is null then select max(c.chapter_id) into ch from agarias.campaign_chapters c where c.campaign_id = session_start.campaign_id; end if;
  perform agarias.check_part(campaign_id, ch, part_id);
  update agarias.campaign_sessions s set ended_at = now() where s.campaign_id = session_start.campaign_id and s.ended_at is null;
  select coalesce(max(s.session_id), 0) + 1 into n from agarias.campaign_sessions s where s.campaign_id = session_start.campaign_id;
  insert into agarias.campaign_sessions (campaign_id, session_id, title, chapter_id, part_id) values (session_start.campaign_id, n, btrim(coalesce(title, '')), ch, part_id);
  perform agarias.log_event(session_start.campaign_id, null, null, 'sistema', 'sesion',
    'Empieza la sesión ' || n || coalesce(nullif(': ' || btrim(coalesce(title, '')), ': '), '') || '.', '{}'::jsonb, 'publico');
  return jsonb_build_object('session', n, 'chapterId', ch, 'partId', part_id);
end $$;

-- ─────────────────────────── 2. Borrar sesiones terminadas ───────────────────────────

/** Borra una sesión TERMINADA. Su registro se conserva (sin sesión); capítulos y partes no se tocan. */
create or replace function public.session_delete(campaign_id text, dm_key text, session_id int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare s agarias.campaign_sessions;
begin
  perform agarias.require_dm(campaign_id, dm_key);
  select * into s from agarias.campaign_sessions t where t.campaign_id = session_delete.campaign_id and t.session_id = session_delete.session_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if s.ended_at is null then perform agarias.fail('in_progress'); end if;
  update agarias.campaign_events e set session_id = null where e.campaign_id = session_delete.campaign_id and e.session_id = session_delete.session_id;
  delete from agarias.campaign_sessions t where t.campaign_id = session_delete.campaign_id and t.session_id = session_delete.session_id;
  return jsonb_build_object('ok', true);
end $$;

-- ─────────────────────────── 3. Misiones ───────────────────────────

create table if not exists agarias.campaign_missions (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  mission_id text not null check (mission_id ~ '^[a-z0-9]{6,24}$'),
  category text not null check (category in ('personal','grupal','gremial','general')),
  -- Qué es: misión, objetivo secreto, encargo especial o evento exclusivo.
  kind text not null default 'mision' check (kind in ('mision','objetivo','encargo','evento')),
  title text not null check (char_length(title) between 1 and 120),
  summary text not null default '' check (char_length(summary) <= 4000),
  objectives jsonb not null default '[]'::jsonb check (jsonb_typeof(objectives) = 'array' and jsonb_array_length(objectives) <= 30 and octet_length(objectives::text) <= 8000),
  reward text not null default '' check (char_length(reward) <= 1000),
  status text not null default 'disponible' check (status in ('disponible','en_curso','completada','fallida')),
  hidden boolean not null default false,
  dm_notes text not null default '' check (char_length(dm_notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, mission_id)
);
alter table agarias.campaign_missions enable row level security;

-- Destinatarios: un PJ, un grupo o una Alianza por fila. Si el destinatario se
-- borra, su fila se va con él (FK en cascada) y la misión queda sin él.
create table if not exists agarias.campaign_mission_targets (
  campaign_id text not null,
  mission_id text not null,
  pc_id text,
  group_id text,
  alliance_id text,
  foreign key (campaign_id, mission_id) references agarias.campaign_missions(campaign_id, mission_id) on delete cascade,
  foreign key (campaign_id, pc_id) references agarias.campaign_characters(campaign_id, pc_id) on delete cascade,
  foreign key (campaign_id, group_id) references agarias.campaign_groups(campaign_id, group_id) on delete cascade,
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade,
  check (num_nonnulls(pc_id, group_id, alliance_id) = 1)
);
alter table agarias.campaign_mission_targets enable row level security;
create unique index if not exists campaign_mission_targets_uq
  on agarias.campaign_mission_targets (campaign_id, mission_id, coalesce(pc_id, ''), coalesce(group_id, ''), coalesce(alliance_id, ''));
create index if not exists campaign_mission_targets_pc on agarias.campaign_mission_targets (campaign_id, pc_id) where pc_id is not null;
create index if not exists campaign_mission_targets_group on agarias.campaign_mission_targets (campaign_id, group_id) where group_id is not null;
create index if not exists campaign_mission_targets_alliance on agarias.campaign_mission_targets (campaign_id, alliance_id) where alliance_id is not null;

/** PJ que controla ahora un miembro (no desvinculados). */
create or replace function agarias.member_pcs(camp_id text, member text)
returns setof text language sql stable set search_path = pg_catalog, agarias as $$
  select c.pc_id from agarias.campaign_characters c
   where c.campaign_id = camp_id and member is not null and c.member_id = member and c.status <> 'desvinculado'
$$;

/** ¿Este destinatario incluye a alguno de los PJ del miembro? (según grupos y Alianzas de AHORA) */
create or replace function agarias.target_reaches(t agarias.campaign_mission_targets, member text)
returns boolean language sql stable set search_path = pg_catalog, agarias as $$
  select case
    when t.pc_id is not null then t.pc_id in (select agarias.member_pcs(t.campaign_id, member))
    when t.group_id is not null then exists (
      select 1 from agarias.campaign_group_pcs g
       where g.campaign_id = t.campaign_id and g.group_id = t.group_id and g.pc_id in (select agarias.member_pcs(t.campaign_id, member)))
    when t.alliance_id is not null then exists (
      select 1 from agarias.alliance_members m
       where m.campaign_id = t.campaign_id and m.alliance_id = t.alliance_id and m.left_at is null
         and m.pc_id in (select agarias.member_pcs(t.campaign_id, member)))
    else false end
$$;

/** Nombre legible de un destinatario. */
create or replace function agarias.target_json(t agarias.campaign_mission_targets)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select case
    when t.pc_id is not null then jsonb_build_object('kind', 'pc', 'id', t.pc_id,
      'name', coalesce((select c.summary->>'name' from agarias.campaign_characters c where c.campaign_id = t.campaign_id and c.pc_id = t.pc_id), 'PJ'))
    when t.group_id is not null then jsonb_build_object('kind', 'grupo', 'id', t.group_id,
      'name', coalesce((select g.name from agarias.campaign_groups g where g.campaign_id = t.campaign_id and g.group_id = t.group_id), 'Grupo'))
    else jsonb_build_object('kind', 'alianza', 'id', t.alliance_id,
      'name', coalesce((select a.name from agarias.alliances a where a.campaign_id = t.campaign_id and a.alliance_id = t.alliance_id), 'Alianza'))
  end
$$;

/**
 * Misiones que puede ver quien llama. El DM: todas, con destinatarios y notas.
 * Un jugador: las generales y las que alcanzan a alguno de sus PJ de ahora,
 * nunca las ocultas; de los destinatarios sólo ve los que lo incluyen a él.
 */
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
           'objectives', m.objectives, 'reward', m.reward, 'status', m.status,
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

/** Crea o edita una misión (sólo el DM). targets: [{ kind: 'pc'|'grupo'|'alianza', id }] según la categoría. */
create or replace function public.mission_save(campaign_id text, dm_key text, mission_id text, category text, title text,
                                                summary text default '', objectives jsonb default '[]'::jsonb, reward text default '',
                                                status text default 'disponible', hidden boolean default false, dm_notes text default '',
                                                targets jsonb default '[]'::jsonb, kind text default 'mision')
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
  insert into agarias.campaign_missions as m (campaign_id, mission_id, category, kind, title, summary, objectives, reward, status, hidden, dm_notes)
  values (mission_save.campaign_id, mid, category, coalesce(kind, 'mision'), clean, coalesce(summary, ''), objectives, coalesce(reward, ''), status, coalesce(hidden, false), coalesce(dm_notes, ''))
  on conflict on constraint campaign_missions_pkey do update set category = excluded.category, kind = excluded.kind, title = excluded.title, summary = excluded.summary,
     objectives = excluded.objectives, reward = excluded.reward, status = excluded.status, hidden = excluded.hidden,
     dm_notes = excluded.dm_notes, updated_at = now();
  delete from agarias.campaign_mission_targets x where x.campaign_id = mission_save.campaign_id and x.mission_id = mid;
  insert into agarias.campaign_mission_targets (campaign_id, mission_id, pc_id, group_id, alliance_id)
  select distinct mission_save.campaign_id, mid,
         case when want = 'pc' then e->>'id' end, case when want = 'grupo' then e->>'id' end, case when want = 'alianza' then e->>'id' end
    from jsonb_array_elements(targets) e;
  get diagnostics n = row_count;
  return jsonb_build_object('missionId', mid, 'targets', n);
end $$;

/** Borra una misión (sólo el DM); sus destinatarios se van con ella. */
create or replace function public.mission_delete(campaign_id text, dm_key text, mission_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.require_dm(campaign_id, dm_key);
  delete from agarias.campaign_missions m where m.campaign_id = mission_delete.campaign_id and m.mission_id = mission_delete.mission_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ─────────────────────────── permisos ───────────────────────────

do $$
declare f text;
begin
  foreach f in array array['agarias.check_part(text,int,int)', 'agarias.member_pcs(text,text)',
                           'agarias.target_reaches(agarias.campaign_mission_targets,text)', 'agarias.target_json(agarias.campaign_mission_targets)'] loop
    execute format('revoke all on function %s from public', f);
  end loop;
  foreach f in array array[
    'sessions_list(text,text)',
    'part_upsert(text,text,int,int,int,text,text)', 'part_delete(text,text,int)',
    'session_update(text,text,int,text,text,text,int,int)', 'session_start(text,text,text,int,int)', 'session_delete(text,text,int)',
    'missions_list(text,text)', 'mission_save(text,text,text,text,text,text,jsonb,text,text,boolean,text,jsonb,text)', 'mission_delete(text,text,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
