-- AgSt 1.72 · Alianzas fase 6: población, eventos y bandeja del DM.
-- Requiere las migraciones de Alianzas 20261202 … 20261205.
--
--   · alliance_people: habitantes (familias; pagan impuestos según la reputación), reclutas
--     (limitados por el nivel; leales: si no se les paga, la Alianza se endeuda), contratados
--     (sin límite, cobran ×1,5 y se van si no se les paga) y PNJ del DM (Guardianes, limitados
--     por el nivel). Todos menos los PNJ necesitan vivienda (población de los edificios terminados).
--   · Cada mes (30 días del mundo de la Tienda) se cobran impuestos, se suma lo que producen
--     reclutas y contratados con oficio (entre ×0,8 y ×1,7 su salario: techo de ingresos ×1,7) y
--     se pagan salarios. La Deuda de la Alianza se paga primero; no hay bancarrota.
--   · alliance_events: acontecimientos. El DM los crea (tabla d20 en la app), los guarda en su
--     bandeja o los muestra, y los resuelve (éxito / parcial / fracaso). Las llegadas de familias
--     las genera el servidor cuando hay viviendas libres y las acepta el Líder o un administrador.
--     Ningún evento baja el nivel ni deja el Tesoro en negativo (protección de progreso).

alter table agarias.alliances add column if not exists reputation text not null default 'neutral'
  check (reputation in ('hostil','mala','neutral','buena','excelente'));
alter table agarias.alliances add column if not exists people_day int;
alter table agarias.alliances add column if not exists debt_cp bigint not null default 0 check (debt_cp >= 0);

alter table agarias.alliance_proposals drop constraint if exists alliance_proposals_kind_check;
alter table agarias.alliance_proposals add constraint alliance_proposals_kind_check
  check (kind in ('retiro','dinero','editor','texto','terreno','obra','poblacion'));

create table if not exists agarias.alliance_people (
  campaign_id text not null,
  person_id text not null check (person_id ~ '^[a-z0-9]{6,24}$'),
  alliance_id text not null,
  kind text not null check (kind in ('habitante','recluta','contratado','pnj')),
  name text not null check (char_length(name) between 1 and 60),
  count int not null default 1 check (count between 1 and 50),
  oficio text check (oficio is null or oficio ~ '^[a-z]{2,24}$'),
  exp text check (exp is null or exp in ('novato','oficial','maestro')),
  salary_cp bigint not null default 0 check (salary_cp between 0 and 100000000),
  funcion text not null default '' check (char_length(funcion) <= 60),
  guardian boolean not null default false,
  ref text not null default '' check (char_length(ref) <= 120),
  status text not null default 'activo' check (status in ('activo','se_fue')),
  joined_day int,
  left_day int,
  created_at timestamptz not null default now(),
  primary key (campaign_id, person_id),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade
);
create index if not exists alliance_people_ally on agarias.alliance_people (campaign_id, alliance_id, status);
alter table agarias.alliance_people enable row level security;

create table if not exists agarias.alliance_events (
  campaign_id text not null,
  event_id text not null check (event_id ~ '^[a-z0-9]{6,24}$'),
  alliance_id text not null,
  kind text not null check (kind ~ '^[a-z0-9-]{2,24}$'),
  icon text not null default '📣' check (char_length(icon) <= 8),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 1000),
  test text not null default '' check (char_length(test) <= 200),
  decide text not null default 'dm' check (decide in ('dm','alianza')),
  status text not null default 'oculto' check (status in ('oculto','abierto','resuelto','descartado')),
  effects jsonb not null default '{}'::jsonb check (jsonb_typeof(effects) = 'object' and octet_length(effects::text) <= 4000),
  outcome text,
  result text,
  day int,
  resolved_day int,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (campaign_id, event_id),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade
);
create index if not exists alliance_events_ally on agarias.alliance_events (campaign_id, alliance_id, status);
alter table agarias.alliance_events enable row level security;

-- CATALOGO:INICIO (copia exacta de catalogoPoblacionServidor() en frontend/src/domain/alianzas/poblacion.js)
create or replace function agarias.people_catalog()
returns jsonb language sql immutable set search_path = pg_catalog as $fn$
  select $cat${"mes":30,"salarios":{"novato":1000,"oficial":2500,"maestro":6000},"contratadoMult":1.5,"produccion":{"min":0.8,"max":1.7},"experiencias":{"novato":"Novato","oficial":"Oficial","maestro":"Maestro"},"oficios":[{"id":"lenador","label":"Leñador","icon":"🪓","produce":true},{"id":"cantero","label":"Cantero","icon":"🪨","produce":true},{"id":"minero","label":"Minero","icon":"⛏️","produce":true},{"id":"herrero","label":"Herrero","icon":"⚒️","produce":true},{"id":"carpintero","label":"Carpintero","icon":"🪚","produce":true},{"id":"granjero","label":"Granjero","icon":"🌾","produce":true},{"id":"pescador","label":"Pescador","icon":"🎣","produce":true},{"id":"cazador","label":"Cazador","icon":"🏹","produce":true},{"id":"alfarero","label":"Alfarero","icon":"🏺","produce":true},{"id":"sastre","label":"Sastre","icon":"🧵","produce":true},{"id":"cocinero","label":"Cocinero","icon":"🍲","produce":true},{"id":"alquimista","label":"Alquimista","icon":"⚗️","produce":true},{"id":"comerciante","label":"Comerciante","icon":"💰","produce":true},{"id":"guardia","label":"Guardia","icon":"🛡️","produce":false},{"id":"sanador","label":"Sanador","icon":"🩹","produce":false},{"id":"escriba","label":"Escriba","icon":"📜","produce":false}],"reputaciones":["hostil","mala","neutral","buena","excelente"],"reputacionLabel":{"hostil":"Hostil","mala":"Mala","neutral":"Neutral","buena":"Buena","excelente":"Excelente"},"llegada":{"minLibre":2,"max":5},"familias":["Pozoclaro","Manoligera","Tresvientos","Piedrafría","Robledal","Caminante","Cardo","Hollín","Barbarroja","Sal","Ventura","Ceniza","Molinero","Del Vado","Altozano","Brezo"],"impuestos":{"porReputacion":{"hostil":0,"mala":0,"neutral":0.5,"buena":0.75,"excelente":1},"techoPo":1},"niveles":{"reclutas":[3,5,8,12,16,22,28,35,45,60],"guardianes":[1,2,3,4,6,8,10,13,16,20]}}$cat$::jsonb
$fn$;
-- CATALOGO:FIN

/** Salario mensual (pc) según el tipo y la experiencia. */
create or replace function agarias.people_salary(kind text, exp text)
returns bigint language sql immutable set search_path = pg_catalog, agarias as $$
  select round((agarias.people_catalog()->'salarios'->>coalesce(exp, 'novato'))::numeric
               * case when kind = 'contratado' then (agarias.people_catalog()->>'contratadoMult')::numeric else 1 end)::bigint
$$;

/** Viviendas: población de los edificios terminados en los terrenos de la Alianza. */
create or replace function agarias.people_capacity(camp text, ally text)
returns int language sql stable set search_path = pg_catalog, agarias as $$
  select coalesce(sum((agarias.building_def(e->>'id')->>'poblacion')::int), 0)::int
    from agarias.alliance_sites s, jsonb_array_elements(s.layout->'buildings') e
   where s.campaign_id = camp and s.alliance_id = ally and e->>'state' = 'operativa'
$$;

/** Quienes ocupan vivienda (los PNJ del DM no cuentan). */
create or replace function agarias.people_occupants(camp text, ally text)
returns int language sql stable set search_path = pg_catalog, agarias as $$
  select coalesce(sum(p.count), 0)::int from agarias.alliance_people p
   where p.campaign_id = camp and p.alliance_id = ally and p.status = 'activo' and p.kind <> 'pnj'
$$;

/** Impuesto mensual (pc) de los habitantes según la reputación (techo 1 po por habitante). */
create or replace function agarias.people_tax(camp text, ally text, rep text)
returns bigint language sql stable set search_path = pg_catalog, agarias as $$
  select round(coalesce(sum(p.count), 0) * least((agarias.people_catalog()->'impuestos'->>'techoPo')::numeric,
                 coalesce((agarias.people_catalog()->'impuestos'->'porReputacion'->>rep)::numeric, 0)) * 100)::bigint
    from agarias.alliance_people p
   where p.campaign_id = camp and p.alliance_id = ally and p.status = 'activo' and p.kind = 'habitante'
$$;

/** Lo que produce un recluta o contratado en un mes: entre ×min y ×max su salario (techo de ingresos). */
create or replace function agarias.people_output(p agarias.alliance_people, month int)
returns bigint language sql immutable set search_path = pg_catalog, agarias as $$
  select case when p.kind not in ('recluta','contratado') or p.oficio is null
                or not coalesce((select (o->>'produce')::boolean from jsonb_array_elements(agarias.people_catalog()->'oficios') o where o->>'id' = p.oficio), false)
              then 0
              else floor(p.salary_cp * ((agarias.people_catalog()->'produccion'->>'min')::numeric
                     + (((hashtext(p.person_id || ':' || month)::bigint % 1000) + 1000) % 1000) / 999.0
                       * ((agarias.people_catalog()->'produccion'->>'max')::numeric - (agarias.people_catalog()->'produccion'->>'min')::numeric)))::bigint end
$$;

/** Límites del nivel: reclutas y Guardianes. */
create or replace function agarias.people_caps(lvl int, out reclutas int, out guardianes int)
language sql immutable set search_path = pg_catalog, agarias as $$
  select (agarias.people_catalog()->'niveles'->'reclutas'->>(greatest(1, least(10, coalesce(lvl, 1))) - 1))::int,
         (agarias.people_catalog()->'niveles'->'guardianes'->>(greatest(1, least(10, coalesce(lvl, 1))) - 1))::int
$$;

/** Ajusta la reputación un escalón arriba o abajo. */
create or replace function agarias.rep_step(rep text, delta int)
returns text language sql immutable set search_path = pg_catalog, agarias as $$
  select r.v from jsonb_array_elements_text(agarias.people_catalog()->'reputaciones') with ordinality r(v, i)
   where r.i = greatest(1, least(5, coalesce((select q.i from jsonb_array_elements_text(agarias.people_catalog()->'reputaciones') with ordinality q(v, i)
                                               where q.v = rep), 3) + delta))
$$;

/**
 * Cobra y paga los meses que pasaron (como mucho 12 de una vez) y propone llegadas de familias
 * si hay viviendas libres. Devuelve la Alianza actualizada.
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

/** Aplica los efectos de un evento (dinero, habitantes, reputación) y lo cierra. */
create or replace function agarias.event_apply(ev agarias.alliance_events, outcome text, actor text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  e jsonb := coalesce(ev.effects->outcome, '{}'::jsonb);
  ally agarias.alliances;
  money bigint := coalesce((e->>'tesoroCp')::bigint, 0);
  hab int := coalesce((e->>'habitantes')::int, 0);
  rep int := greatest(-1, least(1, coalesce((e->>'reputacion')::int, 0)));
  free int;
  took int;
  left_n int;
  p record;
  notes text[] := array[]::text[];
  today int := coalesce(agarias.world_day(ev.campaign_id), 0);
  -- Nombre de la familia: el del evento o uno de la lista (fijo para cada evento).
  fam text := coalesce(nullif(e->>'familia', ''), agarias.people_catalog()->'familias'->>((((hashtext(ev.event_id)::bigint % jsonb_array_length(agarias.people_catalog()->'familias'))
                       + jsonb_array_length(agarias.people_catalog()->'familias')) % jsonb_array_length(agarias.people_catalog()->'familias'))::int));
begin
  select * into ally from agarias.alliances t where t.campaign_id = ev.campaign_id and t.alliance_id = ev.alliance_id for update;
  if money < 0 then money := -least(-money, ally.treasury_cp); end if;   -- nunca en negativo
  if money <> 0 then
    update agarias.alliances t set treasury_cp = t.treasury_cp + money where t.campaign_id = ev.campaign_id and t.alliance_id = ev.alliance_id;
    notes := notes || case when money > 0 then '+' || money || ' pc al Tesoro' else money || ' pc del Tesoro' end;
  end if;
  if hab > 0 then
    free := agarias.people_capacity(ev.campaign_id, ev.alliance_id) - agarias.people_occupants(ev.campaign_id, ev.alliance_id);
    took := least(hab, greatest(0, free));
    if took > 0 then
      insert into agarias.alliance_people (campaign_id, person_id, alliance_id, kind, name, count, joined_day)
      values (ev.campaign_id, agarias.short_id(), ev.alliance_id, 'habitante', left('Familia ' || fam, 60), took, today);
      notes := notes || ('+' || took || ' habitante' || case when took = 1 then '' else 's' end);
    end if;
    if took < hab then notes := notes || ((hab - took) || ' no se quedaron por falta de viviendas'); end if;
  elsif hab < 0 then
    left_n := -hab;
    for p in select * from agarias.alliance_people t where t.campaign_id = ev.campaign_id and t.alliance_id = ev.alliance_id
              and t.kind = 'habitante' and t.status = 'activo' order by t.created_at desc loop
      exit when left_n <= 0;
      if p.count <= left_n then
        update agarias.alliance_people t set status = 'se_fue', left_day = today where t.campaign_id = p.campaign_id and t.person_id = p.person_id;
        left_n := left_n - p.count;
      else
        update agarias.alliance_people t set count = t.count - left_n where t.campaign_id = p.campaign_id and t.person_id = p.person_id;
        left_n := 0;
      end if;
    end loop;
    if -hab - left_n > 0 then notes := notes || ((-hab - left_n) || ' habitante' || case when -hab - left_n = 1 then ' se fue' else 's se fueron' end); end if;
  end if;
  if rep <> 0 then
    update agarias.alliances t set reputation = agarias.rep_step(t.reputation, rep) where t.campaign_id = ev.campaign_id and t.alliance_id = ev.alliance_id
    returning t.reputation into fam;
    notes := notes || ('reputación: ' || fam);
  end if;
  if nullif(e->>'nota', '') is not null then notes := array[left(e->>'nota', 200)] || notes; end if;
  update agarias.alliance_events t set status = 'resuelto', outcome = event_apply.outcome, result = left(array_to_string(notes, ' · '), 500),
         resolved_day = today, resolved_at = now()
   where t.campaign_id = ev.campaign_id and t.event_id = ev.event_id returning * into ev;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
  values (ev.campaign_id, ev.alliance_id, today, left(actor, 80), 'evento', nullif(money, 0),
          left('«' || ev.title || '»: ' || outcome || coalesce(' — ' || nullif(ev.result, ''), '') || '.', 500), jsonb_build_object('eventId', ev.event_id));
  return to_jsonb(ev);
end $$;

/** Reclutar o contratar (sin comprobar quién llama). */
create or replace function agarias.recruit_exec(camp text, ally_id text, kind text, name text, oficio text, exp text, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances := agarias.people_settle(camp, ally_id);
  clean text := left(regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g'), 60);
  pid text := agarias.short_id();
  sal bigint;
begin
  if kind not in ('recluta','contratado') or exp not in ('novato','oficial','maestro') or char_length(clean) < 1
     or not exists (select 1 from jsonb_array_elements(agarias.people_catalog()->'oficios') o where o->>'id' = oficio) then perform agarias.fail('invalid'); end if;
  if agarias.people_occupants(camp, ally_id) + 1 > agarias.people_capacity(camp, ally_id) then perform agarias.fail('no_housing'); end if;
  if kind = 'recluta' and (select count(*) from agarias.alliance_people p where p.campaign_id = camp and p.alliance_id = ally_id
        and p.status = 'activo' and p.kind = 'recluta') >= (agarias.people_caps(ally.level)).reclutas then perform agarias.fail('level_limit'); end if;
  sal := agarias.people_salary(kind, exp);
  insert into agarias.alliance_people (campaign_id, person_id, alliance_id, kind, name, oficio, exp, salary_cp, joined_day)
  values (camp, pid, ally_id, kind, clean, oficio, exp, sal, coalesce(agarias.world_day(camp), 0));
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, amount_cp, text, data)
  values (camp, ally_id, agarias.world_day(camp), member, pc, left(actor, 80), 'recluta', clean, sal,
          left(actor || case when kind = 'recluta' then ' reclutó a ' else ' contrató a ' end || clean || ' (' || oficio || ', ' || exp || ') por ' || sal || ' pc al mes.', 500),
          jsonb_build_object('personId', pid));
  return jsonb_build_object('personId', pid, 'salaryCp', sal, 'pending', null);
end $$;

/** Despedir (o dejar ir a un PNJ). Sin comprobar quién llama. */
create or replace function agarias.dismiss_exec(camp text, ally_id text, target text, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare p agarias.alliance_people;
begin
  update agarias.alliance_people t set status = 'se_fue', left_day = coalesce(agarias.world_day(camp), 0)
   where t.campaign_id = camp and t.alliance_id = ally_id and t.person_id = target and t.status = 'activo' and t.kind <> 'habitante'
  returning * into p;
  if not found then perform agarias.fail('not_found'); end if;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, text, data)
  values (camp, ally_id, agarias.world_day(camp), member, pc, left(actor, 80), 'despido', p.name,
          left(actor || ' despidió a ' || p.name || '.', 500), jsonb_build_object('personId', p.person_id));
  return jsonb_build_object('personId', p.person_id, 'pending', null);
end $$;

/** Población, cuentas y acontecimientos de mis Alianzas (el DM: todas, con su bandeja). Cobra los meses que pasaron. */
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
      'allianceId', x.alliance_id, 'reputation', x.reputation, 'debtCp', x.debt_cp, 'peopleDay', x.people_day,
      'capacity', agarias.people_capacity(campaign_id, aid), 'occupants', agarias.people_occupants(campaign_id, aid),
      'taxCp', agarias.people_tax(campaign_id, aid, x.reputation),
      'people', coalesce((select jsonb_agg(jsonb_build_object('personId', p.person_id, 'kind', p.kind, 'name', p.name, 'count', p.count,
          'oficio', p.oficio, 'exp', p.exp, 'salaryCp', p.salary_cp, 'funcion', p.funcion, 'guardian', p.guardian, 'ref', p.ref, 'joinedDay', p.joined_day)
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

/** Reclutar / contratar. DM o Líder/administrador (modo Líder); en Mesa redonda, propuesta. */
create or replace function public.alliance_recruit(campaign_id text, key text, request_id text, pc_id text, alliance_id text,
                                                   kind text, name text, oficio text, exp text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  act record;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_recruit.campaign_id and t.alliance_id = alliance_recruit.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null and ally.government = 'mesa' then
    if kind not in ('recluta','contratado') or exp not in ('novato','oficial','maestro') or char_length(btrim(coalesce(name, ''))) < 1 then perform agarias.fail('invalid'); end if;
    pid := agarias.short_id();
    insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
    values (campaign_id, pid, alliance_id, act.member_key, 'poblacion',
            left(act.who || ' propone ' || case when kind = 'recluta' then 'reclutar' else 'contratar' end || ' a ' || btrim(name) || ' (' || oficio || ')', 160),
            jsonb_build_object('action', 'reclutar', 'pcId', pc_id, 'kind', kind, 'name', left(btrim(name), 60), 'oficio', oficio, 'exp', exp,
                               'valueCp', agarias.people_salary(kind, exp)),
            coalesce(agarias.world_day(campaign_id), 0) + 3);
    res := jsonb_build_object('pending', pid);
  elsif act.member_key is null or act.role in ('lider','admin') then
    res := agarias.recruit_exec(campaign_id, alliance_id, kind, name, oficio, exp, act.who, pc_id, a->>'memberId');
  else
    perform agarias.fail('forbidden');
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/** Despedir. DM o Líder/administrador (modo Líder); en Mesa redonda, propuesta. Los PNJ, sólo el DM. */
create or replace function public.alliance_dismiss(campaign_id text, key text, request_id text, pc_id text, alliance_id text, person_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  act record;
  p agarias.alliance_people;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_dismiss.campaign_id and t.alliance_id = alliance_dismiss.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  select * into p from agarias.alliance_people t where t.campaign_id = alliance_dismiss.campaign_id and t.alliance_id = ally.alliance_id
     and t.person_id = alliance_dismiss.person_id and t.status = 'activo';
  if not found or p.kind = 'habitante' then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null and p.kind = 'pnj' then perform agarias.fail('forbidden'); end if;
  if act.member_key is not null and ally.government = 'mesa' then
    pid := agarias.short_id();
    insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
    values (campaign_id, pid, alliance_id, act.member_key, 'poblacion', left(act.who || ' propone despedir a ' || p.name, 160),
            jsonb_build_object('action', 'despedir', 'pcId', pc_id, 'personId', p.person_id), coalesce(agarias.world_day(campaign_id), 0) + 3);
    res := jsonb_build_object('pending', pid);
  elsif act.member_key is null or act.role in ('lider','admin') then
    res := agarias.dismiss_exec(campaign_id, alliance_id, p.person_id, act.who, pc_id, a->>'memberId');
  else
    perform agarias.fail('forbidden');
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/** DM: crear o editar un PNJ de la Alianza (Guardián, administrador, sacerdote…). Los Guardianes los limita el nivel. */
create or replace function public.alliance_npc_save(campaign_id text, dm_key text, alliance_id text, person_id text, name text,
                                                    funcion text default '', guardian boolean default false, ref text default '', salary_cp bigint default 0)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  pid text := coalesce(nullif(person_id, ''), agarias.short_id());
  ally agarias.alliances;
  clean text := left(regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g'), 60);
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_npc_save.campaign_id and t.alliance_id = alliance_npc_save.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  if char_length(clean) < 1 or coalesce(salary_cp, 0) < 0 then perform agarias.fail('invalid'); end if;
  if guardian and (select count(*) from agarias.alliance_people p where p.campaign_id = alliance_npc_save.campaign_id and p.alliance_id = ally.alliance_id
        and p.status = 'activo' and p.kind = 'pnj' and p.guardian and p.person_id <> pid) >= (agarias.people_caps(ally.level)).guardianes then
    perform agarias.fail('level_limit');
  end if;
  insert into agarias.alliance_people as t (campaign_id, person_id, alliance_id, kind, name, funcion, guardian, ref, salary_cp, joined_day)
  values (alliance_npc_save.campaign_id, pid, ally.alliance_id, 'pnj', clean, left(coalesce(funcion, ''), 60), coalesce(guardian, false),
          left(coalesce(ref, ''), 120), coalesce(salary_cp, 0), coalesce(agarias.world_day(alliance_npc_save.campaign_id), 0))
  on conflict on constraint alliance_people_pkey do update
    set name = excluded.name, funcion = excluded.funcion, guardian = excluded.guardian, ref = excluded.ref, salary_cp = excluded.salary_cp
    where t.kind = 'pnj' and t.alliance_id = excluded.alliance_id;
  return jsonb_build_object('personId', pid);
end $$;

/** DM: reputación de la Alianza (decide los impuestos y si llegan familias). */
create or replace function public.alliance_reputation_set(campaign_id text, dm_key text, alliance_id text, reputation text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if reputation not in ('hostil','mala','neutral','buena','excelente') then perform agarias.fail('invalid'); end if;
  update agarias.alliances t set reputation = alliance_reputation_set.reputation, updated_at = now()
   where t.campaign_id = alliance_reputation_set.campaign_id and t.alliance_id = alliance_reputation_set.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('reputation', reputation);
end $$;

/**
 * DM: crear un acontecimiento (de la tabla d20 o propio). `effects`: { exito, parcial, fracaso }
 * (o { aceptar, rechazar } si decide la Alianza), cada uno { tesoroCp, habitantes, reputacion, nota }.
 */
create or replace function public.alliance_event_create(campaign_id text, dm_key text, alliance_id text, kind text, icon text, title text,
                                                        body text, test text, decide text, status text, effects jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare eid text := agarias.short_id();
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if not exists (select 1 from agarias.alliances t where t.campaign_id = alliance_event_create.campaign_id and t.alliance_id = alliance_event_create.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  if status not in ('oculto','abierto') or decide not in ('dm','alianza') or jsonb_typeof(coalesce(effects, '{}')) <> 'object'
     or char_length(btrim(coalesce(title, ''))) < 1 then perform agarias.fail('invalid'); end if;
  insert into agarias.alliance_events (campaign_id, event_id, alliance_id, kind, icon, title, body, test, decide, status, effects, day)
  values (campaign_id, eid, alliance_id, coalesce(nullif(kind, ''), 'propio'), left(coalesce(nullif(icon, ''), '📣'), 8), left(btrim(title), 120),
          left(coalesce(body, ''), 1000), left(coalesce(test, ''), 200), decide, status, coalesce(effects, '{}'), coalesce(agarias.world_day(campaign_id), 0));
  return jsonb_build_object('eventId', eid);
end $$;

/** DM: mostrar a la Alianza un evento de su bandeja, o descartarlo. */
create or replace function public.alliance_event_status(campaign_id text, dm_key text, event_id text, status text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if status not in ('oculto','abierto','descartado') then perform agarias.fail('invalid'); end if;
  update agarias.alliance_events t set status = alliance_event_status.status
   where t.campaign_id = alliance_event_status.campaign_id and t.event_id = alliance_event_status.event_id and t.status <> 'resuelto';
  if not found then perform agarias.fail('closed'); end if;
  return jsonb_build_object('eventId', event_id, 'status', status);
end $$;

/**
 * Resolver: el DM (éxito / parcial / fracaso, o cualquier decisión); las decisiones de la Alianza
 * (aceptar / rechazar una familia) también el Líder o un administrador.
 */
create or replace function public.alliance_event_resolve(campaign_id text, key text, pc_id text, event_id text, outcome text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  ev agarias.alliance_events;
  act record;
begin
  select * into ev from agarias.alliance_events t where t.campaign_id = alliance_event_resolve.campaign_id and t.event_id = alliance_event_resolve.event_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if ev.status = 'resuelto' or ev.status = 'descartado' then perform agarias.fail('closed'); end if;
  if (ev.decide = 'dm' and outcome not in ('exito','parcial','fracaso')) or (ev.decide = 'alianza' and outcome not in ('aceptar','rechazar')) then
    perform agarias.fail('invalid');
  end if;
  act := agarias.site_actor(campaign_id, a, pc_id, ev.alliance_id);
  if act.member_key is not null and (ev.decide <> 'alianza' or ev.status <> 'abierto' or act.role not in ('lider','admin')) then perform agarias.fail('forbidden'); end if;
  perform agarias.people_settle(campaign_id, ev.alliance_id);
  return agarias.event_apply(ev, outcome, act.who);
end $$;

/** Cierra y, si se aprobó, ejecuta. Si al ejecutar ya no hay existencias, queda «fallida». */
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
declare f text;
begin
  foreach f in array array['alliance_people(text,text)', 'alliance_recruit(text,text,text,text,text,text,text,text,text)',
                           'alliance_dismiss(text,text,text,text,text,text)', 'alliance_npc_save(text,text,text,text,text,text,boolean,text,bigint)',
                           'alliance_reputation_set(text,text,text,text)', 'alliance_event_create(text,text,text,text,text,text,text,text,text,text,jsonb)',
                           'alliance_event_status(text,text,text,text)', 'alliance_event_resolve(text,text,text,text,text)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
