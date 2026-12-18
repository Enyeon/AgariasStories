-- AgSt 2.60 · Construcción, fase 4: carretas y barcos.
--
-- Un PJ hace un vehículo en Oficios › Construcción: vive en su ficha
-- (character.oficios.estado.construccion.vehiculos) como un inventario suyo.
-- En una campaña lo puede ENTREGAR (vacío y terminado) a su grupo o a su
-- Alianza: sale de la ficha y se convierte en un inventario compartido
-- (kind «carreta» o «barco»), con las casillas de su tipo y su calidad. Vacío,
-- quien tenga permiso de retirar lo RECUPERA: vuelve a los vehículos de su
-- ficha (como mucho 6).
--
-- Las casillas son las de data/oficios/construccion.json (vehiculos.tipos y
-- vehiculos.calidad): si se cambian allí, hay que cambiarlas aquí (lo
-- comprueba tests/agst-260.test.js).

alter table agarias.shared_containers drop constraint if exists shared_containers_kind_check;
alter table agarias.shared_containers add constraint shared_containers_kind_check
  check (kind in ('sede','casa','carreta','almacen','granero','herreria','otro','mueble','barco'));

/** Tipos de vehículo: { tipo: [clase, objetos, armas] }. */
create or replace function agarias.vehicle_kinds()
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select '{"carretilla":["tierra",12,2],"carreta":["tierra",40,6],"carro":["tierra",80,12],"bote":["agua",20,2],"balandro":["agua",100,14],"galeon":["agua",220,30]}'::jsonb
$$;

/** Casillas de un vehículo con su calidad (0 y 0 si el tipo no existe). */
create or replace function agarias.vehicle_slots(tipo text, calidad text, out items int, out weapons int)
language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  k jsonb := agarias.vehicle_kinds()->tipo;
  m numeric := case calidad when 'precaria' then 0.75 when 'buena' then 1.25 when 'excelente' then 1.5 else 1 end;
begin
  if k is null then items := 0; weapons := 0; return; end if;
  items := round((k->>1)::int * m);
  weapons := round((k->>2)::int * m);
end $$;

/** Los vehículos de una ficha (array, aunque falte el camino). */
create or replace function agarias.doc_vehicles(doc jsonb)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select case when jsonb_typeof(doc->'character'->'oficios'->'estado'->'construccion'->'vehiculos') = 'array'
              then doc->'character'->'oficios'->'estado'->'construccion'->'vehiculos' else '[]'::jsonb end
$$;

/** La ficha con otra lista de vehículos (crea el camino si falta). */
create or replace function agarias.doc_set_vehicles(doc jsonb, list jsonb)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
begin
  if jsonb_typeof(doc->'character'->'oficios') is distinct from 'object' then
    doc := jsonb_set(doc, '{character,oficios}', '{}'::jsonb, true);
  end if;
  if jsonb_typeof(doc->'character'->'oficios'->'estado') is distinct from 'object' then
    doc := jsonb_set(doc, '{character,oficios,estado}', '{}'::jsonb, true);
  end if;
  if jsonb_typeof(doc->'character'->'oficios'->'estado'->'construccion') is distinct from 'object' then
    doc := jsonb_set(doc, '{character,oficios,estado,construccion}', '{}'::jsonb, true);
  end if;
  return jsonb_set(doc, '{character,oficios,estado,construccion,vehiculos}', list, true);
end $$;

/**
 * Entrega un vehículo de la ficha (vacío y terminado) al grupo o a la Alianza
 * del PJ: pasa a ser un inventario compartido. Hace falta el permiso de
 * depositar. Mismo request_id → mismo resultado.
 */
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
  k := agarias.vehicle_kinds()->(v->>'tipo');
  if k is null then perform agarias.fail('not_vehicle'); end if;
  if jsonb_typeof(v->'contents') = 'array' and jsonb_array_length(v->'contents') > 0 then perform agarias.fail('not_empty'); end if;
  if jsonb_typeof(v->'obra') = 'object' then
    if coalesce((v->'obra'->>'ends')::int, 0) > coalesce(agarias.world_day(campaign_id), 0) then perform agarias.fail('vehicle_busy'); end if;
    cal := coalesce(v->'obra'->>'quality', v->>'calidad', 'comun');
  else
    cal := coalesce(v->>'calidad', 'comun');
  end if;
  if cal not in ('precaria','comun','buena','excelente') then cal := 'comun'; end if;
  select * into slots from agarias.vehicle_slots(v->>'tipo', cal);

  insert into agarias.shared_containers (campaign_id, container_id, alliance_id, group_id, kind, name, slots_items, slots_weapons, accepts, mueble)
  values (campaign_id, agarias.short_id(), fake.alliance_id, fake.group_id,
          case when k->>0 = 'agua' then 'barco' else 'carreta' end,
          left(coalesce(nullif(btrim(v->>'nombre'), ''), 'Vehículo'), 60), slots.items, slots.weapons, null,
          jsonb_build_object('vehiculo', jsonb_build_object('uid', v->>'uid', 'tipo', v->>'tipo', 'nombre', left(coalesce(nullif(btrim(v->>'nombre'), ''), 'Vehículo'), 60), 'calidad', cal)))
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

/**
 * Recupera un vehículo (vacío) a la ficha de un PJ: vuelve a sus vehículos de
 * la Construcción. Necesita el permiso de retirar en ese inventario.
 */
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
                          'calidad', coalesce(v->>'calidad', 'comun'), 'contents', '[]'::jsonb);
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
  execute 'revoke all on function agarias.vehicle_kinds() from public';
  execute 'revoke all on function agarias.vehicle_slots(text,text) from public';
  execute 'revoke all on function agarias.doc_vehicles(jsonb) from public';
  execute 'revoke all on function agarias.doc_set_vehicles(jsonb,jsonb) from public';
  execute 'revoke all on function public.vehicle_give(text,text,text,text,text,text,text) from public';
  execute 'revoke all on function public.vehicle_take(text,text,text,text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.vehicle_give(text,text,text,text,text,text,text) to anon, authenticated';
    execute 'grant execute on function public.vehicle_take(text,text,text,text,text) to anon, authenticated';
  end if;
end $$;
