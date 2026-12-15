-- Stories of Agarias · Alianzas: integridad de los PJ, materiales de oficios y Día Fantasma (AgSt 2.43).
--
-- Requiere 20261209000000_alianzas_casos.sql. Idempotente.
--
-- 1. PJ fantasma en las Alianzas (bug).
--    Causa: alliance_members.pc_id no tenía clave foránea. Al QUITAR un PJ de la
--    campaña (pc_remove) o al eliminar a un jugador con PJ pendientes
--    (member_update 'eliminar'), su fila de campaign_characters se borraba y
--    el miembro quedaba en la Alianza sin nombre. Y no se podía quitar:
--    alliance_member_set exige que el PJ exista (not_found).
--    Arreglo:
--      · limpieza única de lo que ya quedó huérfano (con una línea en el registro);
--      · antes de borrar cualquier PJ (trigger): sale de sus Alianzas (con su
--        línea en el registro), deja de ser editor del mapa, se cancelan sus
--        propuestas abiertas y sus votos en las abiertas;
--      · clave foránea alliance_members → campaign_characters (on delete cascade):
--        ya no puede volver a quedar un miembro sin PJ.
--    Desvincular un PJ NO lo borra: sigue en la Alianza (puede volver a
--    vincularse) y el resumen ahora dice su estado (pcStatus).
--
-- 2. Materiales de oficios: una sola pila por material.
--    La pila se identificaba por el objeto entero; el mismo material entraba en
--    dos pilas según viniera de la bolsa ({name, ref, cat}) o del inventario
--    (con notas y peso). Ahora los materiales de oficio («oficio-<oficio>-<recurso>-<calidad>»)
--    se identifican por su referencia, y las pilas repetidas se juntan (se suman).
--    Al retirarlos se suman a la línea del inventario con la misma referencia,
--    que es como los reconocen los Oficios.
--
-- 3. Día Fantasma: alliance_ghost_deliver. Sólo el DM. Ingresa en un inventario
--    de una Alianza los materiales que simuló la app (las mismas jornadas
--    rápidas de los Oficios) y deja el registro. Una sola transacción, con
--    request_id: repetir la llamada no duplica nada.

-- ─────────────────────────── 1. integridad de los PJ ───────────────────────────

/** Antes de borrar un PJ de la campaña: lo saca de todo lo de las Alianzas. */
create or replace function agarias.pc_purge()
returns trigger language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  m record;
  who text;
begin
  -- Si se borra la campaña entera (cascada) no hay nada que anotar.
  if not exists (select 1 from agarias.campaigns c where c.id = old.campaign_id) then return old; end if;
  who := agarias.pc_name(old);
  for m in select t.alliance_id from agarias.alliance_members t
            where t.campaign_id = old.campaign_id and t.pc_id = old.pc_id and t.left_at is null loop
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, pc_id, actor, action, text)
    values (old.campaign_id, m.alliance_id, agarias.world_day(old.campaign_id), old.pc_id, 'Sistema', 'miembro_sale',
            left(who || ' ya no está en la campaña y deja la Alianza.', 500));
  end loop;
  update agarias.alliances t set editor_key = null, updated_at = now()
   where t.campaign_id = old.campaign_id and t.editor_key = 'pc:' || old.pc_id;
  update agarias.alliance_proposals p set status = 'cancelada', outcome = 'El personaje ya no está en la campaña.', resolved_at = now()
   where p.campaign_id = old.campaign_id and p.status = 'abierta'
     and (p.author_key = 'pc:' || old.pc_id or p.payload->>'pcId' = old.pc_id);
  delete from agarias.alliance_votes v using agarias.alliance_proposals p
   where v.campaign_id = old.campaign_id and v.voter_key = 'pc:' || old.pc_id
     and p.campaign_id = v.campaign_id and p.proposal_id = v.proposal_id and p.status = 'abierta';
  delete from agarias.alliance_members t where t.campaign_id = old.campaign_id and t.pc_id = old.pc_id;
  return old;
end $$;

drop trigger if exists campaign_characters_purge on agarias.campaign_characters;
create trigger campaign_characters_purge before delete on agarias.campaign_characters
  for each row execute function agarias.pc_purge();

-- Limpieza única de lo que ya quedó huérfano.
do $$
declare r record;
begin
  for r in select m.campaign_id, m.alliance_id, m.pc_id from agarias.alliance_members m
            where m.pc_id is not null
              and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = m.campaign_id and c.pc_id = m.pc_id) loop
    if r.pc_id is not null then
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, pc_id, actor, action, text)
      values (r.campaign_id, r.alliance_id, agarias.world_day(r.campaign_id), r.pc_id, 'Sistema', 'miembro_sale',
              'Un PJ que ya no estaba en la campaña deja la Alianza (limpieza automática).');
    end if;
  end loop;
  delete from agarias.alliance_members m
   where m.pc_id is not null
     and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = m.campaign_id and c.pc_id = m.pc_id);
  update agarias.alliances a set editor_key = null, updated_at = now()
   where a.editor_key like 'pc:%'
     and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = a.campaign_id and c.pc_id = substr(a.editor_key, 4));
  update agarias.alliance_proposals p set status = 'cancelada', outcome = 'El personaje ya no está en la campaña.', resolved_at = now()
   where p.status = 'abierta'
     and ((p.author_key like 'pc:%' and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = p.campaign_id and c.pc_id = substr(p.author_key, 4)))
       or (p.payload ? 'pcId' and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = p.campaign_id and c.pc_id = p.payload->>'pcId')));
  delete from agarias.alliance_votes v using agarias.alliance_proposals p
   where p.campaign_id = v.campaign_id and p.proposal_id = v.proposal_id and p.status = 'abierta'
     and v.voter_key like 'pc:%'
     and not exists (select 1 from agarias.campaign_characters c where c.campaign_id = v.campaign_id and c.pc_id = substr(v.voter_key, 4));
end $$;

-- Ya no puede volver a quedar un miembro sin PJ (los PNJ tienen pc_id nulo y no se comprueban).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'alliance_members_pc_fk' and conrelid = 'agarias.alliance_members'::regclass) then
    alter table agarias.alliance_members add constraint alliance_members_pc_fk
      foreign key (campaign_id, pc_id) references agarias.campaign_characters(campaign_id, pc_id) on delete cascade;
  end if;
end $$;

-- ─────────────────────────── 2. una pila por material ───────────────────────────

/** Lo que identifica una pila. Los materiales de oficio, por su referencia. */
create or replace function agarias.stack_key(item jsonb)
returns text language sql immutable set search_path = pg_catalog as $$
  select case when coalesce(item->>'ref', '') ~ '^oficio-[a-z]{2,24}-[a-z0-9-]+$'
              then md5('oficio:' || (item->>'ref'))
              else md5((item - 'quantity' - 'equipped' - 'attuned')::text) end
$$;

-- Junta las pilas repetidas de un mismo material (se suman; no se pierde nada).
do $$
declare r record;
begin
  for r in select s.campaign_id, s.container_id, s.item->>'ref' as ref,
                  array_agg(s.stack_id order by s.stack_id) as ids, sum(s.qty) as total, max(s.unit_cp) as ucp
             from agarias.shared_stacks s
            where coalesce(s.item->>'ref', '') ~ '^oficio-[a-z]{2,24}-[a-z0-9-]+$'
            group by 1, 2, 3 loop
    if array_length(r.ids, 1) > 1 then
      delete from agarias.shared_stacks s where s.stack_id = any (r.ids[2:]);
    end if;
    update agarias.shared_stacks s
       set qty = least(1000000, r.total), unit_cp = r.ucp, stack_key = md5('oficio:' || r.ref), cat = 'material', updated_at = now()
     where s.stack_id = r.ids[1];
  end loop;
end $$;

-- ─────────────────────────── resumen: estado del PJ de cada miembro ───────────────────────────

create or replace function public.shared_overview(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  my_pcs text[];
  my_groups text[];
  my_allies text[];
begin
  select coalesce(array_agg(t.pc_id), '{}') into my_pcs from agarias.campaign_characters t
   where t.campaign_id = shared_overview.campaign_id and t.member_id = a->>'memberId' and t.status = 'activo';
  if is_dm then
    select coalesce(array_agg(g.group_id), '{}') into my_groups from agarias.campaign_groups g where g.campaign_id = shared_overview.campaign_id;
    select coalesce(array_agg(x.alliance_id), '{}') into my_allies from agarias.alliances x where x.campaign_id = shared_overview.campaign_id;
  else
    select coalesce(array_agg(distinct g.group_id), '{}') into my_groups from agarias.campaign_group_pcs g
     where g.campaign_id = shared_overview.campaign_id and g.pc_id = any (my_pcs);
    select coalesce(array_agg(distinct m.alliance_id), '{}') into my_allies from agarias.alliance_members m
     where m.campaign_id = shared_overview.campaign_id and m.pc_id = any (my_pcs) and m.left_at is null;
  end if;
  return jsonb_build_object(
    'isDm', is_dm,
    'day', agarias.world_day(campaign_id),
    'myPcs', to_jsonb(my_pcs),
    'coinSystem', coalesce((select t.document->'character'->'equipment'->'coins'->>'system' from agarias.campaign_characters t
                             where t.campaign_id = shared_overview.campaign_id and t.status = 'activo'
                             order by (t.pc_id = any (my_pcs)) desc, t.created_at limit 1), 'dnd'),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('groupId', g.group_id, 'name', g.name, 'color', g.color, 'treasuryCp', g.treasury_cp,
        'pcs', coalesce((select jsonb_agg(gp.pc_id) from agarias.campaign_group_pcs gp where gp.campaign_id = g.campaign_id and gp.group_id = g.group_id), '[]'::jsonb))
        order by g.name) from agarias.campaign_groups g where g.campaign_id = shared_overview.campaign_id and g.group_id = any (my_groups)), '[]'::jsonb),
    'alliances', coalesce((select jsonb_agg(jsonb_build_object('allianceId', x.alliance_id, 'name', x.name, 'motto', x.motto, 'emblem', x.emblem,
        'level', x.level, 'government', x.government, 'editorKey', x.editor_key, 'approvalCp', x.approval_cp, 'treasuryCp', x.treasury_cp,
        'revision', x.revision,
        'members', coalesce((select jsonb_agg(jsonb_build_object('memberKey', m.member_key, 'pcId', m.pc_id, 'npcName', m.npc_name, 'role', m.role,
            'perms', to_jsonb(m.perms), 'votes', m.votes,
            'name', coalesce(m.npc_name, (select agarias.pc_name(c) from agarias.campaign_characters c where c.campaign_id = m.campaign_id and c.pc_id = m.pc_id), 'PJ sin ficha'),
            'pcStatus', (select c.status from agarias.campaign_characters c where c.campaign_id = m.campaign_id and c.pc_id = m.pc_id)))
            from agarias.alliance_members m where m.campaign_id = x.campaign_id and m.alliance_id = x.alliance_id and m.left_at is null), '[]'::jsonb),
        'lands', coalesce((select jsonb_agg(jsonb_build_object('plotId', l.plot_id, 'priceCp', l.price_cp, 'plot', l.plot, 'claimedAt', l.claimed_at) order by l.claimed_at)
            from agarias.land_claims l where l.campaign_id = x.campaign_id and l.alliance_id = x.alliance_id), '[]'::jsonb),
        'proposals', coalesce((select jsonb_agg(agarias.proposal_json(pr) order by pr.created_at desc) from agarias.alliance_proposals pr
            where pr.campaign_id = x.campaign_id and pr.alliance_id = x.alliance_id and (pr.status = 'abierta' or pr.resolved_at > now() - interval '14 days')), '[]'::jsonb))
        order by x.name) from agarias.alliances x where x.campaign_id = shared_overview.campaign_id and x.alliance_id = any (my_allies)), '[]'::jsonb),
    'containers', coalesce((select jsonb_agg(jsonb_build_object('containerId', c.container_id, 'allianceId', c.alliance_id, 'groupId', c.group_id,
        'kind', c.kind, 'name', c.name, 'slotsItems', c.slots_items, 'slotsWeapons', c.slots_weapons, 'accepts', to_jsonb(c.accepts),
        'used', agarias.slots_used(c.campaign_id, c.container_id),
        'stacks', coalesce((select jsonb_agg(jsonb_build_object('stackId', s.stack_id, 'item', s.item, 'cat', s.cat, 'slot', s.slot,
            'perSlot', s.per_slot, 'qty', s.qty, 'unitCp', s.unit_cp) order by s.cat, s.item->>'name')
            from agarias.shared_stacks s where s.campaign_id = c.campaign_id and s.container_id = c.container_id), '[]'::jsonb))
        order by c.name) from agarias.shared_containers c where c.campaign_id = shared_overview.campaign_id
          and (c.alliance_id = any (my_allies) or c.group_id = any (my_groups))), '[]'::jsonb));
end $$;

-- ─────────────────────────── 3. Día Fantasma ───────────────────────────

/**
 * Ingresa materiales de oficio en un inventario de una Alianza. Sólo el DM.
 *   lines = [{ recurso, calidad, name, qty, unitCp }]  (lo que simuló la app)
 *   detalle = { oficioNombre, actividad, experiencia, horas, semilla, ... } (para el registro)
 * Todo o nada: si no cabe, no entra nada (full). Mismo request_id → mismo resultado.
 */
create or replace function public.alliance_ghost_deliver(campaign_id text, key text, request_id text, container_id text,
                                                         oficio text, dias int, lines jsonb, detalle jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  c agarias.shared_containers;
  line jsonb;
  it jsonb;
  rule record;
  n int;
  total int := 0;
  valor bigint := 0;
  ucp bigint;
  used jsonb;
  res jsonb;
  nombre text;
begin
  if done is not null then return done; end if;
  if a->>'role' <> 'dm' then perform agarias.fail('forbidden'); end if;
  if request_id is null or request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  if oficio is null or oficio !~ '^[a-z]{2,24}$' or dias is null or dias not between 1 and 60 then perform agarias.fail('invalid'); end if;
  if lines is null or jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) not between 1 and 80 then perform agarias.fail('invalid'); end if;
  if detalle is null or jsonb_typeof(detalle) <> 'object' or octet_length(detalle::text) > 4000 then detalle := '{}'::jsonb; end if;

  select * into c from agarias.shared_containers x
   where x.campaign_id = alliance_ghost_deliver.campaign_id and x.container_id = alliance_ghost_deliver.container_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if c.alliance_id is null then perform agarias.fail('invalid'); end if;
  if c.accepts is not null and not 'material' = any (c.accepts) then perform agarias.fail('not_accepted'); end if;

  for line in select l from jsonb_array_elements(lines) l loop
    n := (line->>'qty')::int;
    ucp := greatest(0, least(1000000000, coalesce((line->>'unitCp')::bigint, 0)));
    nombre := left(btrim(coalesce(line->>'name', '')), 120);
    if n is null or n not between 1 and 100000 or nombre = ''
       or coalesce(line->>'recurso', '') !~ '^[a-z0-9-]{1,40}$'
       or coalesce(line->>'calidad', '') not in ('pobre','comun','fina','excepcional') then
      perform agarias.fail('invalid');
    end if;
    it := jsonb_build_object('name', nombre, 'ref', 'oficio-' || oficio || '-' || (line->>'recurso') || '-' || (line->>'calidad'), 'cat', 'material');
    select * into rule from agarias.slot_rule('material', it);
    insert into agarias.shared_stacks as s (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
    values (alliance_ghost_deliver.campaign_id, c.container_id, agarias.stack_key(it), it, 'material', rule.slot, rule.per_slot, n, ucp)
    on conflict on constraint shared_stacks_key do update
      set qty = least(1000000, s.qty + excluded.qty), unit_cp = greatest(s.unit_cp, excluded.unit_cp), updated_at = now();
    total := total + n;
    valor := valor + n * ucp;
  end loop;

  used := agarias.slots_used(campaign_id, c.container_id);
  if (used->>'objeto')::int > c.slots_items or (used->>'arma')::int > c.slots_weapons then perform agarias.fail('full'); end if;

  perform agarias.shared_log(campaign_id, c, null, null, a, null, 'DM', 'dia_fantasma', null, total, valor,
    'Día Fantasma: ' || dias || ' día' || case when dias = 1 then '' else 's' end || ' de '
      || left(coalesce(nullif(detalle->>'oficioNombre', ''), oficio), 40) || ' → ' || total || ' unidades en «' || c.name || '».',
    jsonb_build_object('oficio', oficio, 'dias', dias, 'lines', lines, 'detalle', detalle));
  res := jsonb_build_object('containerId', c.container_id, 'units', total, 'valueCp', valor, 'slots', used);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

do $$
begin
  execute 'revoke all on function agarias.pc_purge() from public';
  execute 'revoke all on function public.alliance_ghost_deliver(text,text,text,text,text,int,jsonb,jsonb) from public';
  execute 'revoke all on function public.shared_overview(text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.alliance_ghost_deliver(text,text,text,text,text,int,jsonb,jsonb) to anon, authenticated';
    execute 'grant execute on function public.shared_overview(text,text) to anon, authenticated';
  end if;
end $$;
