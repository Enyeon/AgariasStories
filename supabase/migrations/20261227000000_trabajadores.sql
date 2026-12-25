-- AgSt 2.76 · Trabajo diario de Reclutas y Contratados de las Alianzas.
--
--   · alliance_people.jornada (8 o 12 h) y tired_until (cansado: ese día sólo 4 h).
--   · alliances.work_day: hasta qué día del mundo está puesto al día el trabajo.
--   · agarias.people_catalog (redefinida): copia de data/alianzas/poblacion.json. Los recolectores
--     (leñador, cantero, minero, granjero, pescador, cazador) ya no dan dinero al mes; hay oficio
--     «constructor».
--   · agarias.work_catalog: copia de data/alianzas/trabajo.json con los recursos ya resueltos
--     (tests/agst-276.test.js comprueba las dos copias).
--   · agarias.work_settle: cada día que pasó (como mucho 60 de golpe), cada recluta o contratado
--     recolector deja materiales en el almacén de la Alianza (bloques de 4 h; las unidades salen de
--     su salario, como el dinero de antes, con redondeo al azar) y cada constructor trabaja en las obras de la Alianza con
--     las reglas de los PJ (la mitad de los días entre todos, 2 por persona y día, cada 3 aciertos
--     sube la calidad). Tras 12 h puede quedar cansado.
--   · agarias.people_settle (redefinida): primero llama a work_settle.
--   · public.alliance_people (redefinida): devuelve jornada, cansancio y workDay.
--   · public.alliance_person_shift: cambia la jornada (DM, Líder o administración).
-- Se puede aplicar dos veces.

alter table agarias.alliance_people add column if not exists jornada int not null default 8;
alter table agarias.alliance_people add column if not exists tired_until int not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'alliance_people_jornada_check') then
    alter table agarias.alliance_people add constraint alliance_people_jornada_check check (jornada in (8, 12));
  end if;
end $$;
alter table agarias.alliances add column if not exists work_day int;

create or replace function agarias.people_catalog()
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select $cat${"mes":30,"salarios":{"novato":1000,"oficial":2500,"maestro":6000},"contratadoMult":1.5,"produccion":{"min":0.8,"max":1.7},"experiencias":{"novato":"Novato","oficial":"Oficial","maestro":"Maestro"},"oficios":[{"id":"lenador","label":"Leñador","icon":"🪓","produce":false,"recursos":true},{"id":"cantero","label":"Cantero","icon":"🪨","produce":false,"recursos":true},{"id":"minero","label":"Minero","icon":"⛏️","produce":false,"recursos":true},{"id":"herrero","label":"Herrero","icon":"⚒️","produce":true},{"id":"carpintero","label":"Carpintero","icon":"🪚","produce":true},{"id":"granjero","label":"Granjero","icon":"🌾","produce":false,"recursos":true},{"id":"pescador","label":"Pescador","icon":"🎣","produce":false,"recursos":true},{"id":"cazador","label":"Cazador","icon":"🏹","produce":false,"recursos":true},{"id":"alfarero","label":"Alfarero","icon":"🏺","produce":true},{"id":"sastre","label":"Sastre","icon":"🧵","produce":true},{"id":"cocinero","label":"Cocinero","icon":"🍲","produce":true},{"id":"alquimista","label":"Alquimista","icon":"⚗️","produce":true},{"id":"comerciante","label":"Comerciante","icon":"💰","produce":true},{"id":"constructor","label":"Constructor","icon":"🔨","produce":false,"obras":true},{"id":"guardia","label":"Guardia","icon":"🛡️","produce":false},{"id":"sanador","label":"Sanador","icon":"🩹","produce":false},{"id":"escriba","label":"Escriba","icon":"📜","produce":false}],"reputaciones":["hostil","mala","neutral","buena","excelente"],"reputacionLabel":{"hostil":"Hostil","mala":"Mala","neutral":"Neutral","buena":"Buena","excelente":"Excelente"},"llegada":{"minLibre":2,"max":5},"familias":["Pozoclaro","Manoligera","Tresvientos","Piedrafría","Robledal","Caminante","Cardo","Hollín","Barbarroja","Sal","Ventura","Ceniza","Molinero","Del Vado","Altozano","Brezo"],"impuestos":{"porReputacion":{"hostil":0,"mala":0,"neutral":0.5,"buena":0.75,"excelente":1},"techoPo":1},"niveles":{"reclutas":[3,5,8,12,16,22,28,35,45,60],"guardianes":[1,2,3,4,6,8,10,13,16,20]}}$cat$::jsonb
$$;

create or replace function agarias.work_catalog()
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select $cat${"horasBloque":4,"cansancio":0.35,"diasMax":60,"produccion":{"min":0.8,"max":1.7},"obra":{"exito":{"novato":0.55,"oficial":0.7,"maestro":0.85},"porDia":2,"tope":0.5,"calidadCada":3},"recolectores":{"lenador":[{"recurso":"pino","ref":"oficio-lenador-pino-comun","nombre":"Madera de pino (Común)","peso":20,"valorCp":50},{"recurso":"haya","ref":"oficio-lenador-haya-comun","nombre":"Madera de haya (Común)","peso":20,"valorCp":60},{"recurso":"roble","ref":"oficio-lenador-roble-comun","nombre":"Madera de roble (Común)","peso":20,"valorCp":100}],"cantero":[{"recurso":"caliza","ref":"oficio-cantera-caliza-comun","nombre":"Piedra caliza (Común)","peso":40,"valorCp":40},{"recurso":"arenisca","ref":"oficio-cantera-arenisca-comun","nombre":"Arenisca (Común)","peso":40,"valorCp":50},{"recurso":"pizarra","ref":"oficio-cantera-pizarra-comun","nombre":"Pizarra (Común)","peso":40,"valorCp":80}],"minero":[{"recurso":"carbon","ref":"oficio-mineria-carbon-comun","nombre":"Carbón (Común)","peso":22,"valorCp":50},{"recurso":"cobre","ref":"oficio-mineria-cobre-comun","nombre":"Cobre (Común)","peso":22,"valorCp":100},{"recurso":"hierro","ref":"oficio-mineria-hierro-comun","nombre":"Hierro (Común)","peso":22,"valorCp":150}],"granjero":[{"recurso":"trigo","ref":"oficio-agricultura-trigo-comun","nombre":"Trigo (Buena)","peso":3,"valorCp":50},{"recurso":"patata","ref":"oficio-agricultura-patata-comun","nombre":"Patata (Buena)","peso":2,"valorCp":30},{"recurso":"cebada","ref":"oficio-agricultura-cebada-comun","nombre":"Cebada (Buena)","peso":3,"valorCp":40}],"pescador":[{"recurso":"perca","ref":"oficio-pesca-perca-comun","nombre":"Perca (Normal)","peso":1,"valorCp":100},{"recurso":"carpa","ref":"oficio-pesca-carpa-comun","nombre":"Carpa (Normal)","peso":4,"valorCp":150},{"recurso":"trucha","ref":"oficio-pesca-trucha-comun","nombre":"Trucha (Normal)","peso":2,"valorCp":250}],"cazador":[{"recurso":"carne","ref":"oficio-caza-carne-comun","nombre":"Carne de caza (Común)","peso":8,"valorCp":30},{"recurso":"piel","ref":"oficio-caza-piel-comun","nombre":"Piel (Común)","peso":8,"valorCp":100},{"recurso":"cuero","ref":"oficio-caza-cuero-comun","nombre":"Cuero grueso (Común)","peso":8,"valorCp":250}]}}$cat$::jsonb
$$;

/** Número estable en [0, 1) a partir de un texto. */
create or replace function agarias.hash01(t text)
returns numeric language sql immutable set search_path = pg_catalog as $$
  select (((hashtext(t)::bigint % 100000) + 100000) % 100000) / 100000.0
$$;

/** Deja `qty` unidades de un material en los inventarios de la Alianza que lo acepten. Devuelve lo que no cupo. */
create or replace function agarias.work_deposit(camp text, ally_id text, item jsonb, qty int)
returns int language plpgsql set search_path = pg_catalog, agarias as $$
declare
  c agarias.shared_containers;
  skey text := agarias.stack_key(item);
  left_qty int := qty;
  used jsonb;
  have int;
  room int;
  put int;
begin
  for c in select * from agarias.shared_containers t
            where t.campaign_id = camp and t.alliance_id = ally_id and (t.accepts is null or 'material' = any (t.accepts))
            order by array_position(array['almacen','granero','sede','otro','casa','herreria','carreta'], t.kind) nulls last, t.created_at loop
    exit when left_qty <= 0;
    used := agarias.slots_used(camp, c.container_id);
    select coalesce(s.qty, 0) into have from agarias.shared_stacks s where s.campaign_id = camp and s.container_id = c.container_id and s.stack_key = skey;
    have := coalesce(have, 0);
    room := greatest(0, c.slots_items - (used->>'objeto')::int) * 100 + case when have > 0 then (100 - have % 100) % 100 else 0 end;
    put := least(left_qty, room, 1000000 - have);
    if put > 0 then
      insert into agarias.shared_stacks as s (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
      values (camp, c.container_id, skey, item, 'material', 'objeto', 100, put, greatest(0, coalesce((item->>'unitCp')::bigint, 0)))
      on conflict on constraint shared_stacks_key do update set qty = s.qty + excluded.qty, updated_at = now();
      left_qty := left_qty - put;
    end if;
  end loop;
  return left_qty;
end $$;

/**
 * Una jornada (4 h) de un constructor PNJ en la obra o mejora de la Alianza que más pueda adelantar.
 * Devuelve los días quitados (0 o 1).
 */
create or replace function agarias.work_build(camp text, ally_id text, pid text, exp text, d int, block int)
returns int language plpgsql set search_path = pg_catalog, agarias as $$
declare
  wc jsonb := agarias.work_catalog()->'obra';
  cal text[] := array['precaria','comun','buena','excelente'];
  s agarias.alliance_sites;
  b jsonb;
  w jsonb;
  best_plot text;
  best_uid text;
  best_mejora boolean;
  best_ends int;
  es_mejora boolean;
  dias0 int;
  tope int;
  quitados int;
  hoy int;
  mx int;
  exito boolean;
  q int;
  exitos int;
  calidad text;
  key text := 'npc:' || pid;
begin
  for s in select * from agarias.alliance_sites t where t.campaign_id = camp and t.alliance_id = ally_id loop
    for b in select e from jsonb_array_elements(coalesce(s.layout->'buildings', '[]')) e loop
      if b->>'state' = 'obra' then w := b; es_mejora := false;
      elsif b->>'state' = 'operativa' and jsonb_typeof(b->'mejora') = 'object' then w := b->'mejora'; es_mejora := true;
      else continue;
      end if;
      dias0 := coalesce((w->>'dias0')::int, greatest(1, (w->>'ends')::int - (w->>'start')::int));
      tope := floor(dias0 * (wc->>'tope')::numeric)::int;
      quitados := coalesce((w->'ayuda'->>'quitados')::int, 0);
      hoy := case when (w->'ayuda'->'porPj'->key->>'dia')::int = d then coalesce((w->'ayuda'->'porPj'->key->>'n')::int, 0) else 0 end;
      mx := least(tope - quitados, (wc->>'porDia')::int - hoy, (w->>'ends')::int - (d + 1));
      if mx > 0 and (best_ends is null or (w->>'ends')::int < best_ends) then
        best_plot := s.plot_id; best_uid := b->>'uid'; best_mejora := es_mejora; best_ends := (w->>'ends')::int;
      end if;
    end loop;
  end loop;
  if best_plot is null then return 0; end if;
  select * into s from agarias.alliance_sites t where t.campaign_id = camp and t.plot_id = best_plot for update;
  select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = best_uid;
  w := case when best_mejora then b->'mejora' else b end;
  dias0 := coalesce((w->>'dias0')::int, greatest(1, (w->>'ends')::int - (w->>'start')::int));
  quitados := coalesce((w->'ayuda'->>'quitados')::int, 0);
  hoy := case when (w->'ayuda'->'porPj'->key->>'dia')::int = d then coalesce((w->'ayuda'->'porPj'->key->>'n')::int, 0) else 0 end;
  exito := agarias.hash01('obra:' || pid || ':' || d || ':' || block) < coalesce((wc->'exito'->>exp)::numeric, 0.55);
  q := case when exito then 1 else 0 end;
  exitos := coalesce((w->'ayuda'->>'exitos')::int, 0) + q;
  calidad := coalesce(w->>'calidad', 'comun');
  if exito and exitos % (wc->>'calidadCada')::int = 0 and calidad <> 'excelente' then
    calidad := cal[least(4, coalesce(array_position(cal, calidad), 2) + 1)];
  end if;
  w := w || jsonb_build_object('dias0', dias0, 'ends', (w->>'ends')::int - q, 'calidad', calidad,
         'ayuda', jsonb_build_object('quitados', quitados + q, 'exitos', exitos,
           'porPj', coalesce(w->'ayuda'->'porPj', '{}'::jsonb) || jsonb_build_object(key, jsonb_build_object('dia', d, 'n', hoy + q))));
  b := case when best_mejora then b || jsonb_build_object('mejora', w) else w end;
  update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', (select jsonb_agg(case when e->>'uid' = best_uid then b else e end)
      from jsonb_array_elements(t.layout->'buildings') e)), revision = t.revision + 1, updated_at = now()
   where t.campaign_id = camp and t.plot_id = best_plot;
  return q;
end $$;

/** Pone al día el trabajo de reclutas y contratados (como mucho `diasMax` días de golpe). */
create or replace function agarias.work_settle(camp text, ally_id text)
returns void language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances;
  wc jsonb := agarias.work_catalog();
  today int := coalesce(agarias.world_day(camp), 0);
  desde int;
  d int;
  p agarias.alliance_people;
  bloques int;
  j int;
  lista jsonb;
  r jsonb;
  units int;
  prod jsonb := '{}'::jsonb;
  quitados int := 0;
  obreros int := 0;
  k text;
  item jsonb;
  perdido int;
  perdidos int := 0;
  resumen text := '';
begin
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if not found then return; end if;
  if ally.work_day is null or ally.work_day > today then
    update agarias.alliances t set work_day = today where t.campaign_id = camp and t.alliance_id = ally_id;
    return;
  end if;
  if ally.work_day = today then return; end if;
  desde := greatest(ally.work_day + 1, today - (wc->>'diasMax')::int + 1);
  for d in desde .. today loop
    for p in select * from agarias.alliance_people t
              where t.campaign_id = camp and t.alliance_id = ally_id and t.status = 'activo' and t.kind in ('recluta','contratado')
                and t.joined_day < d and (t.oficio = 'constructor' or wc->'recolectores' ? t.oficio)
              order by t.person_id loop
      bloques := case when p.tired_until >= d then 1 when p.jornada = 12 then 3 else 2 end;
      if p.oficio = 'constructor' then
        obreros := obreros + 1;
        for j in 1 .. bloques loop
          quitados := quitados + agarias.work_build(camp, ally_id, p.person_id, p.exp, d, j);
        end loop;
      else
        lista := wc->'recolectores'->p.oficio;
        for j in 1 .. bloques loop
          r := lista->(floor(agarias.hash01('rec:' || p.person_id || ':' || d || ':' || j) * jsonb_array_length(lista))::int);
          -- Redondeo al azar (estable): 0,4 unidades de media dan 1 unidad 4 de cada 10 veces.
          units := floor(p.salary_cp / 60.0
                     * ((wc->'produccion'->>'min')::numeric + agarias.hash01('n:' || p.person_id || ':' || d || ':' || j)
                        * ((wc->'produccion'->>'max')::numeric - (wc->'produccion'->>'min')::numeric))
                     / greatest(1, (r->>'valorCp')::numeric) + agarias.hash01('r:' || p.person_id || ':' || d || ':' || j))::int;
          continue when units < 1;
          prod := jsonb_set(prod, array[r->>'ref'], to_jsonb(coalesce((prod->>(r->>'ref'))::int, 0) + units));
        end loop;
      end if;
      if p.jornada = 12 and p.tired_until < d and agarias.hash01('cansa:' || p.person_id || ':' || d) < (wc->>'cansancio')::numeric then
        update agarias.alliance_people t set tired_until = d + 1 where t.campaign_id = camp and t.person_id = p.person_id;
      end if;
    end loop;
  end loop;
  for k in select jsonb_object_keys(prod) loop
    select x into r from jsonb_each(wc->'recolectores') o, jsonb_array_elements(o.value) x where x->>'ref' = k limit 1;
    item := jsonb_build_object('name', r->>'nombre', 'ref', k, 'weight', (r->>'peso')::numeric, 'cat', 'material',
              'notes', 'Material de la Alianza (trabajo de reclutas y contratados). Se puede devolver a la bolsa de su oficio.');
    perdido := agarias.work_deposit(camp, ally_id, item, (prod->>k)::int);
    perdidos := perdidos + perdido;
    resumen := resumen || case when resumen = '' then '' else ', ' end || (prod->>k) || ' × ' || (r->>'nombre');
  end loop;
  if resumen <> '' or quitados > 0 then
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, text, data)
    values (camp, ally_id, today, 'Alianza', 'trabajo',
            left('Trabajo de ' || (today - desde + 1) || ' día' || case when today - desde = 0 then '' else 's' end || ': '
                 || case when resumen <> '' then resumen else 'sin materiales' end
                 || case when quitados > 0 then '; los constructores adelantaron las obras ' || quitados || ' día' || case when quitados = 1 then '' else 's' end else '' end
                 || case when perdidos > 0 then '; ' || perdidos || ' unidades no cupieron en los almacenes' else '' end || '.', 500),
            jsonb_build_object('produccion', prod, 'quitados', quitados, 'perdidos', perdidos, 'desde', desde, 'hasta', today));
  end if;
  update agarias.alliances t set work_day = today where t.campaign_id = camp and t.alliance_id = ally_id;
end $$;

/**
 * Cobra y paga los meses que pasaron (como mucho 12 de una vez) y propone llegadas de familias
 * si hay viviendas libres. 2.76: antes, el trabajo diario. Devuelve la Alianza actualizada.
 */
create or replace function agarias.people_settle(camp text, ally_id text)
returns agarias.alliances language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances;
  cat jsonb := agarias.people_catalog();
  mes int := (cat->>'mes')::int;
  today int := coalesce(agarias.world_day(camp), 0);
  periods int;
  i int;
  month int;
  tax bigint;
  prod bigint;
  pay bigint;
  income bigint;
  paid_debt bigint;
  faltan bigint;
  gone int;
  free int;
  n int;
  fam text;
begin
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  -- 2.76: primero el trabajo diario de reclutas y contratados (obras adelantadas, materiales).
  perform agarias.work_settle(camp, ally_id);
  -- Primero terminan las obras que tocaba: una casa recién acabada ya da viviendas este mes (1.77).
  perform agarias.site_settle(camp, l.plot_id) from agarias.land_claims l where l.campaign_id = camp and l.alliance_id = ally_id;
  if ally.people_day is null or ally.people_day > today then
    update agarias.alliances t set people_day = today where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
  end if;
  periods := least(12, (today - ally.people_day) / mes);
  for i in 1 .. periods loop
    month := ally.people_day / mes + i;
    tax := agarias.people_tax(camp, ally_id, ally.reputation);
    select coalesce(sum(agarias.people_output(p, month)), 0), coalesce(sum(p.salary_cp), 0) into prod, pay
      from agarias.alliance_people p where p.campaign_id = camp and p.alliance_id = ally_id and p.status = 'activo';
    income := tax + prod;
    paid_debt := least(ally.debt_cp, income);
    income := income - paid_debt;
    faltan := greatest(0, pay - (ally.treasury_cp + income));
    gone := 0;
    if faltan > 0 then
      -- Sin dinero para todos: los contratados se van; los reclutas esperan (la Alianza se endeuda).
      update agarias.alliance_people p set status = 'se_fue', left_day = today
       where p.campaign_id = camp and p.alliance_id = ally_id and p.status = 'activo' and p.kind = 'contratado';
      get diagnostics gone = row_count;
    end if;
    update agarias.alliances t set treasury_cp = greatest(0, t.treasury_cp + income - pay),
           debt_cp = t.debt_cp - paid_debt + faltan, updated_at = now()
     where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
    values (camp, ally_id, ally.people_day + i * mes, 'Alianza', 'mes', income - pay,
            left('Cuentas del mes: impuestos ' || tax || ' pc, producción ' || prod || ' pc, salarios ' || pay || ' pc'
                 || case when paid_debt > 0 then ', se pagaron ' || paid_debt || ' pc de deuda' else '' end
                 || case when faltan > 0 then '; faltaron ' || faltan || ' pc (deuda)' else '' end
                 || case when gone > 0 then '; ' || gone || ' contratado' || case when gone = 1 then ' se fue' else 's se fueron' end || ' sin cobrar' else '' end || '.', 500),
            jsonb_build_object('tax', tax, 'production', prod, 'salaries', pay, 'debtPaid', paid_debt, 'short', faltan));
  end loop;
  if periods > 0 then
    update agarias.alliances t set people_day = t.people_day + periods * mes where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
    -- Viviendas libres: una familia quiere establecerse (la acepta el Líder o un administrador).
    free := agarias.people_capacity(camp, ally_id) - agarias.people_occupants(camp, ally_id);
    if free >= (cat->'llegada'->>'minLibre')::int and ally.reputation not in ('hostil')
       and not exists (select 1 from agarias.alliance_events e where e.campaign_id = camp and e.alliance_id = ally_id and e.kind = 'llegada' and e.status in ('oculto','abierto')) then
      n := least(free, (cat->'llegada'->>'max')::int, 2 + (((hashtext(ally_id || ':' || ally.people_day)::bigint % 4) + 4) % 4)::int);
      fam := cat->'familias'->>((((hashtext(ally_id || ':f:' || ally.people_day)::bigint % jsonb_array_length(cat->'familias')) + jsonb_array_length(cat->'familias')) % jsonb_array_length(cat->'familias'))::int);
      insert into agarias.alliance_events (campaign_id, event_id, alliance_id, kind, icon, title, body, decide, status, effects, day)
      values (camp, agarias.short_id(), ally_id, 'llegada', '🏡', 'La familia ' || fam || ' quiere establecerse',
              'Son ' || n || '. Han oído que en los terrenos de la Alianza hay casas libres y quieren quedarse. Pagarán impuestos como habitantes.',
              'alianza', 'abierto', jsonb_build_object('aceptar', jsonb_build_object('habitantes', n, 'familia', fam), 'rechazar', '{}'::jsonb), today);
    end if;
  end if;
  return ally;
end $$;


create or replace function public.alliance_people(campaign_id text, key text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  ids text[];
  x agarias.alliances;
  res jsonb := '[]'::jsonb;
  aid text;
begin
  if is_dm then
    select coalesce(array_agg(t.alliance_id), '{}') into ids from agarias.alliances t where t.campaign_id = alliance_people.campaign_id;
  else
    select coalesce(array_agg(distinct m.alliance_id), '{}') into ids from agarias.alliance_members m join agarias.campaign_characters c
        on c.campaign_id = m.campaign_id and c.pc_id = m.pc_id
     where m.campaign_id = alliance_people.campaign_id and m.left_at is null and c.member_id = a->>'memberId' and c.status = 'activo';
  end if;
  foreach aid in array ids loop
    x := agarias.people_settle(campaign_id, aid);
    res := res || jsonb_build_array(jsonb_build_object(
      'allianceId', x.alliance_id, 'reputation', x.reputation, 'debtCp', x.debt_cp, 'peopleDay', x.people_day, 'workDay', x.work_day,
      'capacity', agarias.people_capacity(campaign_id, aid), 'occupants', agarias.people_occupants(campaign_id, aid),
      'taxCp', agarias.people_tax(campaign_id, aid, x.reputation),
      'people', coalesce((select jsonb_agg(jsonb_build_object('personId', p.person_id, 'kind', p.kind, 'name', p.name, 'count', p.count,
          'oficio', p.oficio, 'exp', p.exp, 'salaryCp', p.salary_cp, 'funcion', p.funcion, 'guardian', p.guardian, 'ref', p.ref, 'joinedDay', p.joined_day, 'jornada', p.jornada, 'tiredUntil', p.tired_until)
          order by p.kind, p.created_at)
        from agarias.alliance_people p where p.campaign_id = alliance_people.campaign_id and p.alliance_id = aid and p.status = 'activo'), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(jsonb_build_object('eventId', e.event_id, 'kind', e.kind, 'icon', e.icon, 'title', e.title, 'body', e.body,
          'test', e.test, 'decide', e.decide, 'status', e.status, 'outcome', e.outcome, 'result', e.result, 'day', e.day, 'resolvedDay', e.resolved_day,
          'effects', case when is_dm or e.decide = 'alianza' then e.effects else null end)
          order by e.created_at desc)
        from agarias.alliance_events e where e.campaign_id = alliance_people.campaign_id and e.alliance_id = aid
          and (is_dm or e.status <> 'oculto') and e.status <> 'descartado'
          and (e.status <> 'resuelto' or e.resolved_at > now() - interval '30 days')), '[]'::jsonb)));
  end loop;
  return jsonb_build_object('day', coalesce(agarias.world_day(campaign_id), 0), 'alliances', res);
end $$;


/** Jornada de un recluta o contratado: 8 o 12 h. DM, Líder o administración. */
create or replace function public.alliance_person_shift(campaign_id text, key text, pc_id text, alliance_id text, person_id text, jornada int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  act record;
  p agarias.alliance_people;
begin
  if jornada not in (8, 12) then perform agarias.fail('invalid'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null and coalesce(act.role, '') not in ('lider','admin') then perform agarias.fail('forbidden'); end if;
  perform agarias.work_settle(campaign_id, alliance_id);
  update agarias.alliance_people t set jornada = alliance_person_shift.jornada
   where t.campaign_id = alliance_person_shift.campaign_id and t.alliance_id = alliance_person_shift.alliance_id
     and t.person_id = alliance_person_shift.person_id and t.status = 'activo' and t.kind in ('recluta','contratado')
  returning * into p;
  if not found then perform agarias.fail('not_found'); end if;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, left(act.who, 80), 'jornada', p.name,
          left(act.who || ' pone a ' || p.name || ' a trabajar ' || jornada || ' h al día.', 500), jsonb_build_object('personId', p.person_id, 'jornada', jornada));
  return jsonb_build_object('personId', p.person_id, 'jornada', p.jornada);
end $$;

do $$
begin
  execute 'revoke all on function agarias.work_settle(text,text) from public';
  execute 'revoke all on function agarias.work_build(text,text,text,text,int,int) from public';
  execute 'revoke all on function agarias.work_deposit(text,text,jsonb,int) from public';
  execute 'revoke all on function public.alliance_person_shift(text,text,text,text,text,int) from public';
  execute 'revoke all on function public.alliance_people(text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.alliance_person_shift(text,text,text,text,text,int) to anon, authenticated';
    execute 'grant execute on function public.alliance_people(text,text) to anon, authenticated';
  end if;
end $$;
