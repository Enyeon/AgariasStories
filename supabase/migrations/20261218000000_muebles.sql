-- AgSt 2.52 · Muebles de la Carpintería en la base de una Alianza.
--
-- Un PJ coloca un mueble de su ficha en la base de su Alianza: el mueble sale
-- de la ficha y se convierte en un inventario aparte (kind «mueble»), al lado
-- de los de la Alianza. Los de guardar tienen casillas propias (más con más
-- calidad); los demás sólo muestran su efecto. Recogerlo (vacío) lo devuelve
-- a la ficha. La ficha anota qué muebles colocó (oficios.muebles): el banco de
-- trabajo y el escritorio le dan +1 a unos oficios.
--
-- Las casillas son las de data/oficios/carpinteria.json (patrones cap/armas y
-- muebles.extra): si se cambian allí, hay que cambiarlas aquí.

alter table agarias.shared_containers drop constraint if exists shared_containers_kind_check;
alter table agarias.shared_containers add constraint shared_containers_kind_check
  check (kind in ('sede','casa','carreta','almacen','granero','herreria','otro','mueble'));
alter table agarias.shared_containers add column if not exists mueble jsonb
  check (mueble is null or (jsonb_typeof(mueble) = 'object' and octet_length(mueble::text) <= 20000));

/** Muebles que se pueden colocar (patrones de la Carpintería con «mueble»). */
create or replace function agarias.furniture_kinds()
returns text[] language sql immutable set search_path = pg_catalog as $$
  select array['taburete','silla','banco','mesa','cofre','estanteria','baul','armario','cama','banco-tal','escritorio','sillon']
$$;

/** Casillas de un mueble de guardar con su calidad (0 y 0 si no guarda). */
create or replace function agarias.furniture_slots(patron text, calidad text, out items int, out weapons int)
language plpgsql immutable set search_path = pg_catalog as $$
declare extra int := case calidad when 'buena' then 2 when 'excelente' then 4 when 'maestra' then 6 else 0 end;
begin
  case patron
    when 'cofre' then items := 10 + extra; weapons := 2;
    when 'estanteria' then items := 12 + extra; weapons := 0;
    when 'baul' then items := 20 + extra; weapons := 4;
    when 'armario' then items := 25 + extra; weapons := 4;
    else items := 0; weapons := 0;
  end case;
end $$;

/**
 * Coloca un mueble de la ficha en la base de una Alianza. Quien lo coloca
 * necesita el permiso de depositar en la Alianza. Mismo request_id → mismo resultado.
 */
create or replace function public.furniture_place(campaign_id text, key text, request_id text, pc_id text,
                                                  alliance_id text, item_index int, item_name text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  ally agarias.alliances;
  fake agarias.shared_containers;
  c agarias.shared_containers;
  doc jsonb;
  t record;
  pat text;
  cal text;
  slots record;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or item_index is null or item_index < 0 then perform agarias.fail('invalid'); end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  select * into ally from agarias.alliances x where x.campaign_id = furniture_place.campaign_id and x.alliance_id = furniture_place.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  fake.campaign_id := campaign_id;
  fake.alliance_id := ally.alliance_id;
  if not agarias.can_use(campaign_id, a, pc_id, fake, 'depositar') then perform agarias.fail('forbidden'); end if;
  if (select count(*) from agarias.shared_containers x where x.campaign_id = furniture_place.campaign_id
        and x.alliance_id = ally.alliance_id and x.kind = 'mueble') >= 30 then
    perform agarias.fail('furniture_limit');
  end if;
  select * into p from agarias.campaign_characters x where x.campaign_id = furniture_place.campaign_id and x.pc_id = furniture_place.pc_id for update;
  doc := p.document;
  who := agarias.pc_name(p);
  select * into t from agarias.doc_take(doc, jsonb_build_object('index', item_index, 'name', item_name, 'qty', 1));
  pat := t.item->'carpinteria'->>'patron';
  cal := coalesce(t.item->'carpinteria'->>'calidad', 'comun');
  if pat is null or not pat = any (agarias.furniture_kinds()) then perform agarias.fail('not_furniture'); end if;
  doc := t.doc_out;
  select * into slots from agarias.furniture_slots(pat, cal);
  insert into agarias.shared_containers (campaign_id, container_id, alliance_id, kind, name, slots_items, slots_weapons, accepts, mueble)
  values (campaign_id, agarias.short_id(), ally.alliance_id, 'mueble', left(coalesce(nullif(btrim(t.label), ''), 'Mueble'), 60),
          slots.items, slots.weapons, null, t.item || jsonb_build_object('quantity', 1))
  returning * into c;
  -- La ficha anota el mueble colocado (el banco de trabajo y el escritorio dan su bono).
  if jsonb_typeof(doc->'character'->'oficios') is distinct from 'object' then
    doc := jsonb_set(doc, '{character,oficios}', '{}'::jsonb, true);
  end if;
  doc := jsonb_set(doc, '{character,oficios,muebles}',
    (case when jsonb_typeof(doc->'character'->'oficios'->'muebles') = 'array' then doc->'character'->'oficios'->'muebles' else '[]'::jsonb end)
      || jsonb_build_array(jsonb_build_object('patron', pat, 'calidad', cal, 'containerId', c.container_id, 'allianceId', ally.alliance_id)), true);
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'mueble', c.name, 1, null,
    who || ' colocó «' || c.name || '» en la base.');
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'containerId', c.container_id);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

/**
 * Recoge un mueble (vacío) y lo devuelve a la ficha de un PJ. Necesita el
 * permiso de retirar en ese inventario.
 */
create or replace function public.furniture_remove(campaign_id text, key text, request_id text, pc_id text, container_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  c agarias.shared_containers;
  doc jsonb;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  select * into c from agarias.shared_containers x where x.campaign_id = furniture_remove.campaign_id and x.container_id = furniture_remove.container_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if c.kind <> 'mueble' or c.mueble is null then perform agarias.fail('not_furniture'); end if;
  if not agarias.can_use(campaign_id, a, pc_id, c, 'retirar') then perform agarias.fail('forbidden'); end if;
  if exists (select 1 from agarias.shared_stacks s where s.campaign_id = c.campaign_id and s.container_id = c.container_id) then
    perform agarias.fail('not_empty');
  end if;
  select * into p from agarias.campaign_characters x where x.campaign_id = furniture_remove.campaign_id and x.pc_id = furniture_remove.pc_id for update;
  who := agarias.pc_name(p);
  doc := agarias.doc_give(p.document, c.mueble - 'quantity', 1);
  -- Ya no está colocado: se quita de la lista de cualquier ficha que lo tenga.
  update agarias.campaign_characters x
     set document = jsonb_set(x.document, '{character,oficios,muebles}',
           coalesce((select jsonb_agg(m) from jsonb_array_elements(x.document->'character'->'oficios'->'muebles') m
                      where m->>'containerId' is distinct from c.container_id), '[]'::jsonb)),
         revision = x.revision + 1, updated_at = now()
   where x.campaign_id = c.campaign_id and x.pc_id <> p.pc_id
     and jsonb_typeof(x.document->'character'->'oficios'->'muebles') = 'array'
     and exists (select 1 from jsonb_array_elements(x.document->'character'->'oficios'->'muebles') m where m->>'containerId' = c.container_id);
  if jsonb_typeof(doc->'character'->'oficios'->'muebles') = 'array' then
    doc := jsonb_set(doc, '{character,oficios,muebles}',
      coalesce((select jsonb_agg(m) from jsonb_array_elements(doc->'character'->'oficios'->'muebles') m
                 where m->>'containerId' is distinct from c.container_id), '[]'::jsonb));
  end if;
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'mueble', c.name, 1, null,
    who || ' recogió «' || c.name || '» de la base.');
  delete from agarias.shared_containers x where x.campaign_id = c.campaign_id and x.container_id = c.container_id;
  res := jsonb_build_object('revision', p.revision, 'document', p.document);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

-- El resumen devuelve también el mueble de cada inventario «mueble».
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
        'kind', c.kind, 'mueble', c.mueble, 'name', c.name, 'slotsItems', c.slots_items, 'slotsWeapons', c.slots_weapons, 'accepts', to_jsonb(c.accepts),
        'used', agarias.slots_used(c.campaign_id, c.container_id),
        'stacks', coalesce((select jsonb_agg(jsonb_build_object('stackId', s.stack_id, 'item', s.item, 'cat', s.cat, 'slot', s.slot,
            'perSlot', s.per_slot, 'qty', s.qty, 'unitCp', s.unit_cp) order by s.cat, s.item->>'name')
            from agarias.shared_stacks s where s.campaign_id = c.campaign_id and s.container_id = c.container_id), '[]'::jsonb))
        order by c.name) from agarias.shared_containers c where c.campaign_id = shared_overview.campaign_id
          and (c.alliance_id = any (my_allies) or c.group_id = any (my_groups))), '[]'::jsonb));
end $$;

do $$
begin
  execute 'revoke all on function agarias.furniture_kinds() from public';
  execute 'revoke all on function agarias.furniture_slots(text,text) from public';
  execute 'revoke all on function public.furniture_place(text,text,text,text,text,int,text) from public';
  execute 'revoke all on function public.furniture_remove(text,text,text,text,text) from public';
  execute 'revoke all on function public.shared_overview(text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.furniture_place(text,text,text,text,text,int,text) to anon, authenticated';
    execute 'grant execute on function public.furniture_remove(text,text,text,text,text) to anon, authenticated';
    execute 'grant execute on function public.shared_overview(text,text) to anon, authenticated';
  end if;
end $$;
