-- Pruebas de AgSt 1.72 (población y acontecimientos de las Alianzas). Base de pruebas con todas las migraciones:
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_poblacion_test.sql
begin;

create or replace function pg_temp.expect_fail(sql text, code text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'Se esperaba el error «%» y no falló: %', code, left(sql, 200);
exception when others then
  if sqlerrm <> code then raise exception 'Se esperaba «%» y llegó «%» en: %', code, sqlerrm, left(sql, 200); end if;
end $$;

do $$
declare
  camp jsonb := public.campaign_create('Lord 100 · población');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  ally text; r jsonb; info jsonb; ev text; pid text; prod bigint; t0 bigint; n int;
begin
  for i in 1..3 loop
    insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
    values (cid, 'mem' || i || 'xxxx', agarias.hash('clave-prueba-000' || i), 'Jugador ' || i, 'jugador', 'activo');
    insert into agarias.campaign_characters (campaign_id, pc_id, member_id, document, summary, status)
    values (cid, 'pcprueba' || i, 'mem' || i || 'xxxx',
            jsonb_build_object('format','agarias-dnd-character','schemaVersion',1,'character', jsonb_build_object('identity', jsonb_build_object('name', 'PJ ' || i),
              'equipment', jsonb_build_object('items', '[]'::jsonb, 'coins', '{"cp":0,"sp":0,"gp":10000,"pp":0}'::jsonb))),
            jsonb_build_object('name', 'PJ ' || i), 'activo');
    k := k || ('clave-prueba-000' || i); pc := pc || ('pcprueba' || i);
  end loop;
  insert into agarias.shop_markets (campaign_id, world) values (cid, '{"day":10}'::jsonb)
    on conflict (campaign_id) do update set world = excluded.world;

  ally := public.alliance_save(cid, dm, null, 'El Yunque', '', 2, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[2], null, null, 'admin');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3]);
  perform public.money_transfer(cid, k[1], 'req-tesoro-0001', pc[1], ally, null, 'depositar', 100000);
  insert into agarias.land_claims (campaign_id, plot_id, alliance_id, price_cp, plot)
  values (cid, 'l100-p2-t1', ally, 0, '{"name":"Molino","floor":2,"size":"mediano","seguridad":4}');
  perform public.alliance_sites(cid, dm);
  -- Una casa (6) y una vivienda (4) terminadas: 10 plazas.
  update agarias.alliance_sites set layout = jsonb_set(layout, '{buildings}', '[
    {"uid":"casa000001","id":"casa","x":0,"y":0,"rot":0,"w":4,"h":5,"state":"operativa"},
    {"uid":"vivi000001","id":"vivienda","x":5,"y":0,"rot":0,"w":3,"h":3,"state":"operativa"}]') where campaign_id = cid;

  info := public.alliance_people(cid, k[3])->'alliances'->0;
  assert (info->>'capacity')::int = 10 and (info->>'occupants')::int = 0 and (info->>'peopleDay')::int = 10, format('viviendas: %s', info);

  -- Reclutar: Líder o administrador. Límite de reclutas por nivel (nivel 2: 5).
  perform pg_temp.expect_fail(format('select public.alliance_recruit(%L,%L,%L,%L,%L,%L,%L,%L,%L)', cid, k[3], 'req-rec-0001', pc[3], ally, 'recluta', 'Ivo', 'minero', 'oficial'), 'forbidden');
  r := public.alliance_recruit(cid, k[1], 'req-rec-0002', pc[1], ally, 'recluta', 'Ivo Hollín', 'minero', 'oficial');
  assert (r->>'salaryCp')::bigint = 2500, 'salario de oficial';
  r := public.alliance_recruit(cid, k[2], 'req-rec-0003', pc[2], ally, 'contratado', 'Berta', 'guardia', 'novato');
  assert (r->>'salaryCp')::bigint = 1500, 'contratado ×1,5';
  for i in 1..4 loop perform public.alliance_recruit(cid, k[1], 'req-rec-01' || i || 'x', pc[1], ally, 'recluta', 'Escriba ' || i, 'escriba', 'novato'); end loop;
  perform pg_temp.expect_fail(format('select public.alliance_recruit(%L,%L,%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-rec-0004', pc[1], ally, 'recluta', 'Otro', 'minero', 'novato'), 'level_limit');
  perform pg_temp.expect_fail(format('select public.alliance_recruit(%L,%L,%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-rec-0005', pc[1], ally, 'recluta', 'X', 'pirata', 'novato'), 'invalid');

  -- Pasa un mes: producción del minero (entre ×0,8 y ×1,7) menos salarios (2 500 + 1 500 + 4 × 1 000).
  t0 := (select treasury_cp from agarias.alliances where alliance_id = ally);
  update agarias.shop_markets set world = '{"day":40}' where campaign_id = cid;
  info := public.alliance_people(cid, k[1])->'alliances'->0;
  select agarias.people_output(p, 1) into prod from agarias.alliance_people p where p.campaign_id = cid and p.name = 'Ivo Hollín';
  assert prod between 2000 and 4250, format('producción con techo: %s', prod);
  assert (select treasury_cp from agarias.alliances where alliance_id = ally) = t0 + prod - 8000, 'cuentas del mes';
  assert (info->>'peopleDay')::int = 40 and exists (select 1 from agarias.shared_ledger where alliance_id = ally and action = 'mes'), 'registro del mes';

  -- Llega una familia (4 plazas libres): la acepta el Líder, no un miembro.
  ev := (select event_id from agarias.alliance_events where alliance_id = ally and kind = 'llegada' and status = 'abierto');
  assert ev is not null, 'propuesta de llegada';
  perform pg_temp.expect_fail(format('select public.alliance_event_resolve(%L,%L,%L,%L,%L)', cid, k[3], pc[3], ev, 'aceptar'), 'forbidden');
  r := public.alliance_event_resolve(cid, k[1], pc[1], ev, 'aceptar');
  n := (select sum(count) from agarias.alliance_people where alliance_id = ally and kind = 'habitante' and status = 'activo');
  assert n between 2 and 4 and r->>'status' = 'resuelto', format('familia: %s', r);
  perform pg_temp.expect_fail(format('select public.alliance_event_resolve(%L,%L,%L,%L,%L)', cid, k[1], pc[1], ev, 'aceptar'), 'closed');
  assert (public.alliance_people(cid, k[1])->'alliances'->0->>'taxCp')::bigint = n * 50, 'impuesto neutral: 0,5 po por habitante';

  -- El DM tira un evento: en su bandeja no lo ven los jugadores; al mostrarlo, sí.
  ev := public.alliance_event_create(cid, dm, ally, 'bandidos', '🗡️', 'Bandidos rondan', 'Vigilan los caminos.', 'Combate CD 14', 'dm', 'oculto',
          '{"exito":{"reputacion":1},"fracaso":{"tesoroCp":-999999999,"habitantes":-1,"reputacion":-1,"nota":"Saquearon."}}')->>'eventId';
  assert not exists (select 1 from jsonb_array_elements(public.alliance_people(cid, k[1])->'alliances'->0->'events') e where e->>'eventId' = ev), 'oculto';
  perform public.alliance_event_status(cid, dm, ev, 'abierto');
  assert exists (select 1 from jsonb_array_elements(public.alliance_people(cid, k[1])->'alliances'->0->'events') e where e->>'eventId' = ev and e->'effects' = 'null'), 'visible, sin efectos';
  perform pg_temp.expect_fail(format('select public.alliance_event_resolve(%L,%L,%L,%L,%L)', cid, k[1], pc[1], ev, 'exito'), 'forbidden');  -- lo resuelve el DM
  perform pg_temp.expect_fail(format('select public.alliance_event_resolve(%L,%L,%L,%L,%L)', cid, k[1], pc[1], ev, 'aceptar'), 'invalid');
  r := public.alliance_event_resolve(cid, dm, null, ev, 'fracaso');
  assert (select treasury_cp from agarias.alliances where alliance_id = ally) = 0, 'el Tesoro no queda en negativo';
  assert (select reputation from agarias.alliances where alliance_id = ally) = 'mala', 'baja la reputación';
  assert (select sum(count) from agarias.alliance_people where alliance_id = ally and kind = 'habitante' and status = 'activo') = n - 1, 'se fue uno';
  assert (select level from agarias.alliances where alliance_id = ally) = 2, 'el nivel no baja';

  -- Sin dinero: los contratados se van y la Alianza se endeuda con los reclutas.
  update agarias.shop_markets set world = '{"day":70}' where campaign_id = cid;
  perform public.alliance_people(cid, k[1]);
  assert (select status from agarias.alliance_people where name = 'Berta') = 'se_fue', 'el contratado se fue';
  assert (select debt_cp from agarias.alliances where alliance_id = ally) > 0, 'deuda';

  -- PNJ del DM: Guardianes limitados por nivel (nivel 2: 2). Los jugadores no los despiden.
  pid := public.alliance_npc_save(cid, dm, ally, null, 'Golem de piedra', 'Guardián del portón', true, 'homebrew:golem', 0)->>'personId';
  perform public.alliance_npc_save(cid, dm, ally, null, 'Lobo gris', 'Guardián', true);
  perform pg_temp.expect_fail(format('select public.alliance_npc_save(%L,%L,%L,null,%L,%L,true)', cid, dm, ally, 'Otro', 'Guardián'), 'level_limit');
  perform public.alliance_npc_save(cid, dm, ally, pid, 'Golem de granito', 'Guardián del portón', true);  -- editar no cuenta doble
  perform pg_temp.expect_fail(format('select public.alliance_dismiss(%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-dis-0001', pc[1], ally, pid), 'forbidden');

  -- Mesa redonda: contratar se vota.
  perform public.alliance_save(cid, dm, ally, 'El Yunque', '', 2, 'mesa', 0);
  perform public.alliance_reputation_set(cid, dm, ally, 'buena');
  r := public.alliance_recruit(cid, k[3], 'req-rec-0006', pc[3], ally, 'contratado', 'Hilda', 'cocinero', 'maestro');
  pid := r->>'pending';
  assert pid is not null, 'pendiente';
  for i in 1..3 loop r := public.proposal_vote(cid, k[i], pid, 'pc:' || pc[i], 'favor'); end loop;
  assert r->>'status' = 'aprobada' and exists (select 1 from agarias.alliance_people where name = 'Hilda' and salary_cp = 9000), format('contratada: %s', r);

  raise notice 'alianzas_poblacion_test: TODO OK';
end $$;

rollback;
