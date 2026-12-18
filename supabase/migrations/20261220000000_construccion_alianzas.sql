-- AgSt 2.57 · Construcción, fase 2: trabajar en las obras de las Alianzas y mejorar sus edificios.
--
--   agarias.upgrade_rules()       los números de construccion.json (mejoras y límites de trabajo);
--                                 un test comprueba que coinciden.
--   public.alliance_site_work     un PJ miembro trabaja una jornada en una obra (o mejora) de su Alianza:
--                                 la adelanta (como mucho la mitad de los días entre todos y 2 por PJ y
--                                 día) y cada 3 jornadas buenas sube su calidad.
--   public.alliance_building_upgrade  sube un edificio de nivel (con inventario o que aloja gente):
--                                 cuesta la mitad del edificio (nivel 2) o el edificio entero (nivel 3) del
--                                 Tesoro y dura la mitad. El edificio sigue funcionando mientras tanto.
--                                 Como construir: Líder o administración en modo Líder; en Mesa redonda, se vota.
--   agarias.site_settle           (redefinida) termina las mejoras y agranda los inventarios (+25 % por nivel).
--   agarias.people_capacity       (redefinida) +2 de población por nivel en los edificios que alojan gente.
--   agarias.proposal_finish       (redefinida) ejecuta la propuesta «mejorar».

create or replace function agarias.upgrade_rules()
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select '{"max":3,"coste":[0.5,1],"dias":0.5,"contenedor":0.25,"poblacion":2,"xpNivel":[120,800],"tope":0.5,"porPjDia":2,"porJornada":3,"calidadCada":3}'::jsonb
$$;

/** ¿Tiene el PJ rango en Construcción para encargar el nivel `nivel`? (XP del documento; el cliente pide el rango exacto). */
create or replace function agarias.upgrade_rank_ok(p agarias.campaign_characters, nivel int)
returns boolean language sql stable set search_path = pg_catalog, agarias as $$
  select coalesce((p.document->'character'->'oficios'->'maestria'->'construccion'->>'xp')::int, 0)
         >= (agarias.upgrade_rules()->'xpNivel'->>(least(3, greatest(2, nivel)) - 2))::int
$$;

create or replace function agarias.people_capacity(camp text, ally text)
returns int language sql stable set search_path = pg_catalog, agarias as $$
  select coalesce(sum(coalesce((d->>'poblacion')::int, 0)
           + case when coalesce((d->>'poblacion')::int, 0) > 0
                  then (agarias.upgrade_rules()->>'poblacion')::int * (least(3, greatest(1, coalesce((e->>'nivel')::int, 1))) - 1)
                  else 0 end), 0)::int
    from agarias.alliance_sites s, jsonb_array_elements(s.layout->'buildings') e,
         lateral (select agarias.building_def(e->>'id') d) q
   where s.campaign_id = camp and s.alliance_id = ally and e->>'state' = 'operativa'
$$;

/**
 * Termina las obras cuyo día llegó (día del mundo de la Tienda) y crea el inventario de
 * los edificios que lo tienen. También agranda los inventarios de Sede si la Alianza subió de nivel.
 * 2.57: termina las mejoras y agranda los inventarios según el nivel del edificio.
 */
create or replace function agarias.site_settle(camp text, plot_key text)
returns agarias.alliance_sites language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites := agarias.site_ensure(camp, plot_key);
  ally agarias.alliances;
  today int := coalesce(agarias.world_day(camp), 0);
  list jsonb := '[]'::jsonb;
  b jsonb;
  def jsonb;
  kind text;
  cap record;
  cid text;
  changed boolean := false;
  pname text;
  cname text;
  n int;
  lvl int;
  fac numeric;
begin
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = s.alliance_id;
  select left(split_part(coalesce(l.plot->>'name', plot_key), ' · ', 1), 30) into pname from agarias.land_claims l where l.campaign_id = camp and l.plot_id = plot_key;
  for b in select e from jsonb_array_elements(coalesce(s.layout->'buildings', '[]')) e loop
    def := agarias.building_def(b->>'id');
    kind := def->>'contenedor';
    if b->>'state' = 'obra' and coalesce((b->>'ends')::int, 0) <= today then
      b := (b - 'repair' - 'especial') || jsonb_build_object('state', 'operativa', 'done', today);
      changed := true;
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, text, data)
      values (camp, s.alliance_id, today, 'Alianza', 'obra_fin', left('Terminó la obra: ' || coalesce(def->>'label', b->>'id') || ' en «' || pname || '».', 500),
              jsonb_build_object('plotId', plot_key, 'uid', b->>'uid'));
    end if;
    -- 2.57: termina una mejora (Construcción): el edificio sube de nivel sin dejar de funcionar.
    if b->>'state' = 'operativa' and jsonb_typeof(b->'mejora') = 'object' and coalesce((b->'mejora'->>'ends')::int, 0) <= today then
      b := (b - 'mejora') || jsonb_build_object('nivel', least(3, greatest(1, coalesce((b->'mejora'->>'nivel')::int, 2))));
      changed := true;
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, text, data)
      values (camp, s.alliance_id, today, 'Alianza', 'obra_fin', left('Terminó la mejora: ' || coalesce(def->>'label', b->>'id') || ' sube a nivel ' || (b->>'nivel') || ' en «' || pname || '».', 500),
              jsonb_build_object('plotId', plot_key, 'uid', b->>'uid', 'nivel', (b->>'nivel')::int));
    end if;
    if b->>'state' = 'operativa' and kind is not null then
      cap := agarias.site_capacity(kind, ally.level);
      -- 2.57: cada nivel por encima del 1 suma un 25 % de casillas.
      lvl := least(3, greatest(1, coalesce((b->>'nivel')::int, 1)));
      fac := 1 + (agarias.upgrade_rules()->>'contenedor')::numeric * (lvl - 1);
      cap.items := ceil(cap.items * fac)::int;
      cap.weapons := ceil(cap.weapons * fac)::int;
      cid := b->>'containerId';
      if cid is null or not exists (select 1 from agarias.shared_containers c where c.campaign_id = camp and c.container_id = cid) then
        cid := agarias.short_id();
        cname := coalesce(def->>'label', kind) || ' · ' || pname;
        -- Si ya hay otro igual en la Alianza, se numera («Casa familiar · Molino 2»).
        n := (select count(*) from agarias.shared_containers c where c.campaign_id = camp and c.alliance_id = s.alliance_id
               and (c.name = cname or c.name like cname || ' %'));
        insert into agarias.shared_containers (campaign_id, container_id, alliance_id, kind, name, slots_items, slots_weapons, accepts)
        values (camp, cid, s.alliance_id, kind, left(cname || case when n > 0 then ' ' || (n + 1) else '' end, 60), cap.items, cap.weapons,
                (select array_agg(x) from jsonb_array_elements_text(agarias.building_catalog()->'contenedores'->kind->'acepta') x));
        b := b || jsonb_build_object('containerId', cid);
        changed := true;
      elsif (agarias.building_catalog()->'contenedores'->kind->>'porNivel')::boolean or lvl > 1 then
        update agarias.shared_containers c set slots_items = greatest(c.slots_items, cap.items), slots_weapons = greatest(c.slots_weapons, cap.weapons)
         where c.campaign_id = camp and c.container_id = cid and (c.slots_items < cap.items or c.slots_weapons < cap.weapons);
      end if;
    end if;
    list := list || jsonb_build_array(b);
  end loop;
  if changed then
    update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', list), revision = t.revision + 1, updated_at = now()
     where t.campaign_id = camp and t.plot_id = plot_key returning * into s;
  end if;
  return s;
end $$;


/** Mejorar un edificio (2.57). Sin comprobar quién llama. */
create or replace function agarias.site_upgrade_exec(camp text, ally_id text, plot_key text, target text, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites;
  l agarias.land_claims;
  ally agarias.alliances;
  cat jsonb := agarias.building_catalog();
  r jsonb := agarias.upgrade_rules();
  def jsonb;
  b jsonb;
  lvl int;
  nuevo int;
  mult numeric;
  peligro int;
  total bigint;
  days int;
  today int := coalesce(agarias.world_day(camp), 0);
begin
  select * into l from agarias.land_claims t where t.campaign_id = camp and t.plot_id = plot_key and t.alliance_id = ally_id;
  if not found then perform agarias.fail('not_found'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  s := agarias.site_settle(camp, plot_key);
  select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = target;
  if b is null then perform agarias.fail('not_found'); end if;
  if b->>'state' <> 'operativa' or jsonb_typeof(b->'mejora') = 'object' then perform agarias.fail('invalid'); end if;
  def := agarias.building_def(b->>'id');
  if def is null or (def->>'contenedor' is null and coalesce((def->>'poblacion')::int, 0) = 0) then perform agarias.fail('invalid'); end if;
  lvl := least(3, greatest(1, coalesce((b->>'nivel')::int, 1)));
  if lvl >= (r->>'max')::int then perform agarias.fail('invalid'); end if;
  nuevo := lvl + 1;
  -- Coste y días: igual que presupuestoMejora() en domain/alianzas/mapa.js.
  mult := round(1 + (greatest(1, coalesce((l.plot->>'floor')::int, 1)) - 1)::numeric / (cat->>'pisoMult')::numeric, 2);
  peligro := coalesce((cat->'peligro'->>(l.plot->>'seguridad'))::int, 1);
  total := round((def->>'cost')::numeric * mult * (r->'coste'->>(nuevo - 2))::numeric);
  days := greatest(1, round((def->>'days')::numeric * (r->>'dias')::numeric * (1 + (cat->>'peligroDias')::numeric * peligro)))::int;
  if ally.treasury_cp < total then perform agarias.fail('insufficient'); end if;
  update agarias.alliances t set treasury_cp = t.treasury_cp - total, updated_at = now() where t.campaign_id = camp and t.alliance_id = ally_id;
  update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', (select jsonb_agg(case when e->>'uid' = target
      then e || jsonb_build_object('mejora', jsonb_build_object('nivel', nuevo, 'start', today, 'ends', today + days)) else e end)
      from jsonb_array_elements(t.layout->'buildings') e)), revision = t.revision + 1, updated_at = now()
   where t.campaign_id = camp and t.plot_id = plot_key;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, amount_cp, text, data)
  values (camp, ally_id, today, member, pc, left(actor, 80), 'obra', def->>'label', total,
          left(actor || ' mandó mejorar ' || (def->>'label') || ' a nivel ' || nuevo || ' en «' || coalesce(l.plot->>'name', plot_key) || '» por ' || total || ' pc (' || days || ' días).', 500),
          jsonb_build_object('plotId', plot_key, 'uid', target, 'nivel', nuevo));
  return jsonb_build_object('uid', target, 'costCp', total, 'days', days, 'ends', today + days, 'nivel', nuevo, 'pending', null);
end $$;

/** Mejorar un edificio de la Alianza: DM o Líder (y administración en modo Líder); en Mesa redonda, se vota. */
create or replace function public.alliance_building_upgrade(campaign_id text, key text, request_id text, pc_id text, alliance_id text, plot_id text, uid text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  act record;
  p agarias.campaign_characters;
  s agarias.alliance_sites;
  b jsonb;
  label text;
  nuevo int;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_building_upgrade.campaign_id and t.alliance_id = alliance_building_upgrade.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if not exists (select 1 from agarias.land_claims t where t.campaign_id = alliance_building_upgrade.campaign_id and t.plot_id = alliance_building_upgrade.plot_id and t.alliance_id = ally.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  s := agarias.site_settle(campaign_id, plot_id);
  select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = alliance_building_upgrade.uid;
  if b is null then perform agarias.fail('not_found'); end if;
  nuevo := least(3, greatest(1, coalesce((b->>'nivel')::int, 1))) + 1;
  -- Quien la encarga tiene que saber de Construcción (el DM, no).
  if act.member_key is not null then
    p := agarias.acting_pc(campaign_id, a, pc_id);
    if not agarias.upgrade_rank_ok(p, nuevo) then perform agarias.fail('rank'); end if;
  end if;
  if act.member_key is not null and ally.government = 'mesa' then
    label := coalesce(agarias.building_def(b->>'id')->>'label', b->>'id');
    pid := agarias.short_id();
    insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
    values (campaign_id, pid, alliance_id, act.member_key, 'obra', left(act.who || ' propone mejorar ' || label || ' a nivel ' || nuevo, 160),
            jsonb_build_object('action', 'mejorar', 'pcId', pc_id, 'plotId', plot_id, 'uid', uid), coalesce(agarias.world_day(campaign_id), 0) + 3);
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, act.who, 'propuesta',
            left(act.who || ' propone mejorar ' || label || ' a nivel ' || nuevo || ' (se vota).', 500), jsonb_build_object('proposalId', pid));
    res := jsonb_build_object('pending', pid);
  elsif act.member_key is null or act.role in ('lider','admin') then
    res := agarias.site_upgrade_exec(campaign_id, alliance_id, plot_id, uid, act.who, pc_id, a->>'memberId');
  else
    perform agarias.fail('forbidden');
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/**
 * Un PJ miembro trabaja una jornada en una obra (o mejora) de su Alianza (oficio de Construcción).
 * La tirada se hace en el oficio; aquí se aplican los límites otra vez.
 * → { ends, quitados, calidad, subio }
 */
create or replace function public.alliance_site_work(campaign_id text, key text, request_id text, pc_id text, alliance_id text, plot_id text,
                                                     uid text, quitar int, exito boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  r jsonb := agarias.upgrade_rules();
  cal text[] := array['precaria','comun','buena','excelente'];
  act record;
  s agarias.alliance_sites;
  b jsonb;
  w jsonb;
  es_mejora boolean;
  today int := coalesce(agarias.world_day(campaign_id), 0);
  dias0 int;
  tope int;
  quitados int;
  hoy int;
  mx int;
  q int;
  exitos int;
  calidad text;
  subio boolean := false;
  label text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or pc_id is null then perform agarias.fail('invalid'); end if;
  if a->>'role' = 'dm' then perform agarias.fail('forbidden'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if not exists (select 1 from agarias.land_claims t where t.campaign_id = alliance_site_work.campaign_id and t.plot_id = alliance_site_work.plot_id
                 and t.alliance_id = alliance_site_work.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  s := agarias.site_settle(campaign_id, plot_id);
  select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = alliance_site_work.uid;
  if b is null then perform agarias.fail('not_found'); end if;
  if b->>'state' = 'obra' then w := b; es_mejora := false;
  elsif b->>'state' = 'operativa' and jsonb_typeof(b->'mejora') = 'object' then w := b->'mejora'; es_mejora := true;
  else perform agarias.fail('invalid');
  end if;
  dias0 := coalesce((w->>'dias0')::int, greatest(1, (w->>'ends')::int - (w->>'start')::int));
  tope := floor(dias0 * (r->>'tope')::numeric)::int;
  quitados := coalesce((w->'ayuda'->>'quitados')::int, 0);
  hoy := case when (w->'ayuda'->'porPj'->pc_id->>'dia')::int = today then coalesce((w->'ayuda'->'porPj'->pc_id->>'n')::int, 0) else 0 end;
  mx := greatest(0, least(tope - quitados, (r->>'porPjDia')::int - hoy, (w->>'ends')::int - (today + 1)));
  q := least(greatest(coalesce(quitar, 0), 0), (r->>'porJornada')::int, mx);
  exitos := coalesce((w->'ayuda'->>'exitos')::int, 0) + case when exito then 1 else 0 end;
  calidad := coalesce(w->>'calidad', 'comun');
  if exito and exitos % (r->>'calidadCada')::int = 0 and calidad <> 'excelente' then
    calidad := cal[least(4, coalesce(array_position(cal, calidad), 2) + 1)];
    subio := true;
  end if;
  w := w || jsonb_build_object('dias0', dias0, 'ends', (w->>'ends')::int - q, 'calidad', calidad,
         'ayuda', jsonb_build_object('quitados', quitados + q, 'exitos', exitos,
           'porPj', coalesce(w->'ayuda'->'porPj', '{}'::jsonb) || jsonb_build_object(pc_id, jsonb_build_object('dia', today, 'n', hoy + q))));
  b := case when es_mejora then b || jsonb_build_object('mejora', w) else w end;
  update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', (select jsonb_agg(case when e->>'uid' = alliance_site_work.uid then b else e end)
      from jsonb_array_elements(t.layout->'buildings') e)), revision = t.revision + 1, updated_at = now()
   where t.campaign_id = alliance_site_work.campaign_id and t.plot_id = alliance_site_work.plot_id;
  if q > 0 or subio then
    label := coalesce(agarias.building_def(b->>'id')->>'label', b->>'id');
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, text, data)
    values (campaign_id, alliance_id, today, a->>'memberId', pc_id, act.who, 'obra_trabajo', label,
            left(act.who || ' trabajó en ' || case when es_mejora then 'la mejora de ' else 'la obra de ' end || label
                 || case when q > 0 then ': termina el día ' || (w->>'ends') else '' end
                 || case when subio then '; sube a calidad ' || calidad else '' end || '.', 500),
            jsonb_build_object('plotId', plot_id, 'uid', uid, 'quitados', q));
  end if;
  res := jsonb_build_object('ends', (w->>'ends')::int, 'quitados', q, 'calidad', calidad, 'subio', subio);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

create or replace function agarias.proposal_finish(pr agarias.alliance_proposals, approved boolean, outcome text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  p agarias.campaign_characters;
  c agarias.shared_containers;
  ally agarias.alliances;
  doc jsonb;
  coins jsonb;
  amount bigint;
  sys jsonb := jsonb_build_object('role', 'sistema');
  final text := case when approved then 'aprobada' else 'rechazada' end;
  note text := outcome;
begin
  if approved and pr.kind in ('retiro','dinero') then
    begin
      select * into p from agarias.campaign_characters t where t.campaign_id = pr.campaign_id and t.pc_id = pr.payload->>'pcId' for update;
      if not found or p.status <> 'activo' then perform agarias.fail('not_found'); end if;
      -- Sigue siendo miembro: si se fue, no se le entrega nada.
      if (agarias.alliance_member(pr.campaign_id, pr.alliance_id, p.pc_id)).member_key is null then perform agarias.fail('forbidden'); end if;
      if pr.kind = 'retiro' then
        select * into c from agarias.shared_containers t where t.campaign_id = pr.campaign_id and t.container_id = pr.payload->>'containerId';
        if not found then perform agarias.fail('not_found'); end if;
        doc := agarias.do_withdraw(pr.campaign_id, c, sys, p.pc_id, agarias.pc_name(p), p.document, pr.payload->'lines', '[]'::jsonb) - '_moved';
      else
        amount := (pr.payload->>'amountCp')::bigint;
        select * into ally from agarias.alliances t where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id for update;
        if ally.treasury_cp < amount then perform agarias.fail('insufficient'); end if;
        update agarias.alliances t set treasury_cp = t.treasury_cp - amount where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id;
        coins := coalesce(p.document->'character'->'equipment'->'coins', '{}'::jsonb);
        doc := jsonb_set(p.document, '{character,equipment,coins}', agarias.coins_from_cp(coins, agarias.coins_cp(coins) + amount), true);
        insert into agarias.shared_ledger (campaign_id, alliance_id, day, pc_id, actor, action, amount_cp, text)
        values (pr.campaign_id, pr.alliance_id, agarias.world_day(pr.campaign_id), p.pc_id, agarias.pc_name(p), 'dinero_sale', amount,
                agarias.pc_name(p) || ' retiró ' || amount || ' pc del Tesoro (aprobado).');
      end if;
      perform agarias.check_document(doc);
      update agarias.campaign_characters t set document = doc, revision = t.revision + 1, updated_at = now()
       where t.campaign_id = p.campaign_id and t.pc_id = p.pc_id;
    exception when others then
      final := 'fallida';
      note := outcome || ' · no se pudo entregar (' || sqlerrm || ')';
    end;
  elsif approved and pr.kind = 'terreno' then
    begin
      perform agarias.land_buy_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', (pr.payload->>'priceCp')::bigint,
                                    coalesce(pr.payload->'plot', '{}'::jsonb), 'Alianza (votación)', pr.payload->>'pcId', null);
    exception when others then
      final := 'fallida';
      note := outcome || ' · no se pudo comprar (' || sqlerrm || ')';
    end;
  elsif approved and pr.kind = 'obra' then
    begin
      if pr.payload->>'action' = 'derribar' then
        perform agarias.site_demolish_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', pr.payload->>'uid', 'Alianza (votación)', pr.payload->>'pcId', null);
      elsif pr.payload->>'action' = 'mejorar' then
        -- 2.57: mejorar un edificio (Construcción).
        perform agarias.site_upgrade_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', pr.payload->>'uid', 'Alianza (votación)', pr.payload->>'pcId', null);
      else
        -- Si el sitio se ocupó mientras se votaba, busca otro hueco.
        perform agarias.site_build_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', pr.payload->>'buildingId',
                                        (pr.payload->>'x')::int, (pr.payload->>'y')::int, coalesce((pr.payload->>'rot')::int, 0),
                                        coalesce((pr.payload->>'useMaterials')::boolean, true), pr.payload->>'repairUid',
                                        'Alianza (votación)', pr.payload->>'pcId', null, true);
      end if;
    exception when others then
      final := 'fallida';
      note := outcome || ' · no se pudo hacer la obra (' || sqlerrm || ')';
    end;
  elsif approved and pr.kind = 'poblacion' then
    begin
      if pr.payload->>'action' = 'despedir' then
        perform agarias.dismiss_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'personId', 'Alianza (votación)', pr.payload->>'pcId', null);
      else
        perform agarias.recruit_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'kind', pr.payload->>'name', pr.payload->>'oficio',
                                     pr.payload->>'exp', 'Alianza (votación)', pr.payload->>'pcId', null);
      end if;
    exception when others then
      final := 'fallida';
      note := outcome || ' · no se pudo (' || sqlerrm || ')';
    end;
  elsif approved and pr.kind = 'editor' then
    update agarias.alliances t set editor_key = pr.payload->>'editorKey', updated_at = now()
     where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id;
  end if;
  update agarias.alliance_proposals t set status = final, outcome = left(note, 300), resolved_at = now()
   where t.campaign_id = pr.campaign_id and t.proposal_id = pr.proposal_id returning * into pr;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, text, data)
  values (pr.campaign_id, pr.alliance_id, agarias.world_day(pr.campaign_id), 'Alianza', 'propuesta_' || final,
          left('«' || pr.title || '»: ' || final || ' (' || note || ')', 500), jsonb_build_object('proposalId', pr.proposal_id));
  return agarias.proposal_json(pr);
end $$;


do $$
begin
  execute 'revoke all on function public.alliance_building_upgrade(text,text,text,text,text,text,text) from public';
  execute 'revoke all on function public.alliance_site_work(text,text,text,text,text,text,text,int,boolean) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.alliance_building_upgrade(text,text,text,text,text,text,text) to anon, authenticated';
    execute 'grant execute on function public.alliance_site_work(text,text,text,text,text,text,text,int,boolean) to anon, authenticated';
  end if;
end $$;
