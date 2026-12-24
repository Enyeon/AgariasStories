-- AgSt 2.73 · Homebrew de armas y vehículos.
--
-- 1. El Homebrew de las campañas acepta dos tipos nuevos: «arma» y «vehiculo».
--    (Cambio aditivo: amplía la lista de tipos; no toca datos existentes.)
-- 2. Los vehículos Homebrew que el DM da a un PJ («tipo»: «hb») se pueden
--    entregar al grupo o a la Alianza y recuperar, como los de la Construcción.
--    Sus casillas vienen en la ficha, con un tope (60 de objetos y 20 de armas)
--    para que nadie se fabrique un inventario infinito editando su ficha.

alter table agarias.campaign_content drop constraint if exists campaign_content_type_check;
alter table agarias.campaign_content add constraint campaign_content_type_check
  check (type in ('clase','raza','hechizo','dote','trasfondo','objeto','arma','vehiculo','criatura','rasgo','extension','mercader','region','faccion','evento','otro'));

create or replace function public.content_upsert(campaign_id text, key text, type text, data jsonb, content_id text default null, status text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  r text := agarias.role_for(campaign_id, key);
  rules jsonb;
  cid text := coalesce(content_id, lower(regexp_replace(agarias.token(9), '[^a-zA-Z0-9]', 'x', 'g')));
  existing agarias.campaign_content;
  new_status text;
  row agarias.campaign_content;
begin
  if r = 'observador' then perform agarias.fail('forbidden'); end if;
  if type not in ('clase','raza','hechizo','dote','trasfondo','objeto','arma','vehiculo','criatura','rasgo','extension','mercader','region','faccion','evento','otro') then perform agarias.fail('invalid'); end if;
  if data is null or jsonb_typeof(data) <> 'object' or char_length(coalesce(btrim(data->>'name'), '')) = 0 then perform agarias.fail('invalid'); end if;
  if octet_length(data::text) > 200000 then perform agarias.fail('payload_too_large'); end if;
  if (select count(*) from agarias.campaign_content where campaign_content.campaign_id = content_upsert.campaign_id) >= 1000
     and content_id is null then perform agarias.fail('payload_too_large'); end if;

  select c.rules into rules from agarias.campaigns c where c.id = campaign_id;
  select * into existing from agarias.campaign_content cc where cc.campaign_id = content_upsert.campaign_id and cc.content_id = cid;
  if found and existing.type <> content_upsert.type then perform agarias.fail('invalid'); end if;

  if content_upsert.type in ('mercader','region','faccion','evento') and r <> 'dm' then perform agarias.fail('forbidden'); end if;

  if r = 'dm' then
    new_status := coalesce(status, existing.status, 'borrador');
    if new_status not in ('borrador','propuesto','publicado','oculto','retirado') then perform agarias.fail('invalid'); end if;
  else
    if coalesce(rules->'homebrew'->>type, 'dm') <> 'propuestas' then perform agarias.fail('forbidden'); end if;
    if existing.content_id is not null and not (existing.author = 'jugador' and existing.status = 'propuesto') then
      perform agarias.fail('forbidden');
    end if;
    new_status := 'propuesto';
  end if;

  insert into agarias.campaign_content as t (campaign_id, content_id, type, status, author, data)
  values (content_upsert.campaign_id, cid, content_upsert.type, new_status, case when r = 'dm' then 'dm' else 'jugador' end, content_upsert.data)
  on conflict on constraint campaign_content_pkey do update
     set data = excluded.data,
         status = new_status,
         version = t.version + case when t.data is distinct from excluded.data and new_status in ('publicado','oculto') then 1 else 0 end,
         updated_at = now()
  returning * into row;
  return jsonb_build_object('contentId', row.content_id, 'version', row.version, 'status', row.status);
end $$;

/** Datos de un vehículo Homebrew guardados con el inventario (limpios y acotados). */
create or replace function agarias.vehicle_hb(h jsonb)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select case when jsonb_typeof(h) <> 'object' then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
    'ref', left(h->>'ref', 120),
    'nombre', left(h->>'nombre', 60),
    'icono', left(h->>'icono', 8),
    'medio', case when h->>'medio' in ('tierra','agua','aire','anfibio','caminante','otro') then h->>'medio' else 'tierra' end,
    'objetos', case when h->>'objetos' ~ '^\d{1,4}$' then least(60, (h->>'objetos')::int) else 0 end,
    'armas', case when h->>'armas' ~ '^\d{1,4}$' then least(20, (h->>'armas')::int) else 0 end,
    'descripcion', left(h->>'descripcion', 2000),
    'stats', case when jsonb_typeof(h->'stats') = 'object' and octet_length((h->'stats')::text) <= 20000 then h->'stats' end)) end
$$;

/** [medio, casillas de objetos, casillas de armas] de un vehículo de la ficha (null si no lo es). */
create or replace function agarias.vehicle_kind_of(v jsonb)
returns jsonb language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare h jsonb;
begin
  if v->>'tipo' = 'hb' then
    if jsonb_typeof(v->'hb') <> 'object' then return null; end if;
    h := agarias.vehicle_hb(v->'hb');
    return jsonb_build_array(case when h->>'medio' = 'agua' then 'agua' else 'tierra' end, (h->>'objetos')::int, (h->>'armas')::int);
  end if;
  return agarias.vehicle_kinds()->(v->>'tipo');
end $$;

create or replace function public.vehicle_give(campaign_id text, key text, request_id text, pc_id text,
                                               vehicle_uid text, alliance_id text default null, group_id text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  fake agarias.shared_containers;
  c agarias.shared_containers;
  doc jsonb;
  list jsonb;
  v jsonb;
  pos int;
  cal text;
  k jsonb;
  slots record;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or vehicle_uid !~ '^[a-z0-9]{4,24}$'
     or ((vehicle_give.alliance_id is null) = (vehicle_give.group_id is null)) then
    perform agarias.fail('invalid');
  end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  fake.campaign_id := campaign_id;
  if vehicle_give.alliance_id is not null then
    if not exists (select 1 from agarias.alliances x where x.campaign_id = vehicle_give.campaign_id and x.alliance_id = vehicle_give.alliance_id) then
      perform agarias.fail('not_found');
    end if;
    fake.alliance_id := vehicle_give.alliance_id;
  else
    if not exists (select 1 from agarias.campaign_groups g where g.campaign_id = vehicle_give.campaign_id and g.group_id = vehicle_give.group_id) then
      perform agarias.fail('not_found');
    end if;
    fake.group_id := vehicle_give.group_id;
  end if;
  if not agarias.can_use(campaign_id, a, pc_id, fake, 'depositar') then perform agarias.fail('forbidden'); end if;

  select * into p from agarias.campaign_characters x where x.campaign_id = vehicle_give.campaign_id and x.pc_id = vehicle_give.pc_id for update;
  doc := p.document;
  who := agarias.pc_name(p);
  list := agarias.doc_vehicles(doc);
  select e.value, e.ordinality - 1 into v, pos from jsonb_array_elements(list) with ordinality e where e.value->>'uid' = vehicle_uid limit 1;
  if v is null then perform agarias.fail('not_vehicle'); end if;
  k := agarias.vehicle_kind_of(v);
  if k is null then perform agarias.fail('not_vehicle'); end if;
  if jsonb_typeof(v->'contents') = 'array' and jsonb_array_length(v->'contents') > 0 then perform agarias.fail('not_empty'); end if;
  if jsonb_typeof(v->'obra') = 'object' then
    if coalesce((v->'obra'->>'ends')::int, 0) > coalesce(agarias.world_day(campaign_id), 0) then perform agarias.fail('vehicle_busy'); end if;
    cal := coalesce(v->'obra'->>'quality', v->>'calidad', 'comun');
  else
    cal := coalesce(v->>'calidad', 'comun');
  end if;
  if cal not in ('precaria','comun','buena','excelente') then cal := 'comun'; end if;
  if v->>'tipo' = 'hb' then
    -- Vehículo Homebrew: sus casillas vienen en la ficha (con tope) y no dependen de la calidad.
    select (k->>1)::int as items, (k->>2)::int as weapons into slots;
  else
    select * into slots from agarias.vehicle_slots(v->>'tipo', cal);
  end if;

  insert into agarias.shared_containers (campaign_id, container_id, alliance_id, group_id, kind, name, slots_items, slots_weapons, accepts, mueble)
  values (campaign_id, agarias.short_id(), fake.alliance_id, fake.group_id,
          case when k->>0 = 'agua' then 'barco' else 'carreta' end,
          left(coalesce(nullif(btrim(v->>'nombre'), ''), 'Vehículo'), 60), slots.items, slots.weapons, null,
          jsonb_build_object('vehiculo', jsonb_build_object('uid', v->>'uid', 'tipo', v->>'tipo', 'nombre', left(coalesce(nullif(btrim(v->>'nombre'), ''), 'Vehículo'), 60), 'calidad', cal)
            || case when v->>'tipo' = 'hb' then jsonb_build_object('hb', agarias.vehicle_hb(v->'hb')) else '{}'::jsonb end))
  returning * into c;

  doc := agarias.doc_set_vehicles(doc, list - pos);
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'vehiculo', c.name, 1, null,
    who || ' entregó «' || c.name || '».');
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'containerId', c.container_id);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

create or replace function public.vehicle_take(campaign_id text, key text, request_id text, pc_id text, container_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  c agarias.shared_containers;
  doc jsonb;
  list jsonb;
  v jsonb;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  select * into c from agarias.shared_containers x where x.campaign_id = vehicle_take.campaign_id and x.container_id = vehicle_take.container_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if c.mueble is null or jsonb_typeof(c.mueble->'vehiculo') <> 'object' then perform agarias.fail('not_vehicle'); end if;
  if not agarias.can_use(campaign_id, a, pc_id, c, 'retirar') then perform agarias.fail('forbidden'); end if;
  if exists (select 1 from agarias.shared_stacks s where s.campaign_id = c.campaign_id and s.container_id = c.container_id) then
    perform agarias.fail('not_empty');
  end if;
  select * into p from agarias.campaign_characters x where x.campaign_id = vehicle_take.campaign_id and x.pc_id = vehicle_take.pc_id for update;
  doc := p.document;
  who := agarias.pc_name(p);
  list := agarias.doc_vehicles(doc);
  if jsonb_array_length(list) >= 6 then perform agarias.fail('vehicle_limit'); end if;
  v := c.mueble->'vehiculo';
  -- El uid no puede repetirse en la ficha.
  if exists (select 1 from jsonb_array_elements(list) e where e->>'uid' = v->>'uid') then
    v := jsonb_set(v, '{uid}', to_jsonb(agarias.short_id()));
  end if;
  v := jsonb_build_object('uid', v->>'uid', 'tipo', v->>'tipo', 'nombre', left(coalesce(c.name, v->>'nombre'), 60),
                          'calidad', coalesce(v->>'calidad', 'comun'), 'contents', '[]'::jsonb)
       || case when v->>'tipo' = 'hb' and jsonb_typeof(v->'hb') = 'object' then jsonb_build_object('hb', agarias.vehicle_hb(v->'hb')) else '{}'::jsonb end;
  doc := agarias.doc_set_vehicles(doc, list || jsonb_build_array(v));
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'vehiculo', c.name, 1, null,
    who || ' recuperó «' || c.name || '».');
  delete from agarias.shared_containers x where x.campaign_id = c.campaign_id and x.container_id = c.container_id;
  res := jsonb_build_object('revision', p.revision, 'document', p.document);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

do $$
begin
  execute 'revoke all on function agarias.vehicle_hb(jsonb) from public';
  execute 'revoke all on function agarias.vehicle_kind_of(jsonb) from public';
  execute 'revoke all on function public.vehicle_give(text,text,text,text,text,text,text) from public';
  execute 'revoke all on function public.vehicle_take(text,text,text,text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.vehicle_give(text,text,text,text,text,text,text) to anon, authenticated';
    execute 'grant execute on function public.vehicle_take(text,text,text,text,text) to anon, authenticated';
  end if;
end $$;
