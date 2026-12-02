-- Pruebas de abuso de AgSt 1.74 (auditoría de permisos de las Alianzas). Base de pruebas con todas las migraciones:
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_auditoria_test.sql
-- Cada bloque intenta saltarse una regla y espera el error del servidor.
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
  camp jsonb := public.campaign_create('Lord 100 · auditoría');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  other jsonb := public.campaign_create('Otra campaña');
  cid2 text := other->>'id';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  ally text; ally2 text; cont text; st bigint; r jsonb; pid text;
begin
  for i in 1..4 loop
    insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
    values (cid, 'mem' || i || 'xxxx', agarias.hash('clave-prueba-000' || i), 'Jugador ' || i, case when i = 4 then 'observador' else 'jugador' end, 'activo');
    if i < 4 then
      insert into agarias.campaign_characters (campaign_id, pc_id, member_id, document, summary, status)
      values (cid, 'pcprueba' || i, 'mem' || i || 'xxxx',
              jsonb_build_object('format','agarias-dnd-character','schemaVersion',1,'character', jsonb_build_object('identity', jsonb_build_object('name', 'PJ ' || i),
                'equipment', jsonb_build_object('items', '[]'::jsonb, 'coins', '{"cp":0,"sp":0,"gp":10000,"pp":0}'::jsonb))),
              jsonb_build_object('name', 'PJ ' || i), 'activo');
      pc := pc || ('pcprueba' || i);
    end if;
    k := k || ('clave-prueba-000' || i);
  end loop;
  insert into agarias.shop_markets (campaign_id, world) values (cid, '{"day":5}'::jsonb)
    on conflict (campaign_id) do update set world = excluded.world;
  ally := public.alliance_save(cid, dm, null, 'El Yunque', '', 10, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[2], null, null, 'admin');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3]);
  perform public.money_transfer(cid, k[1], 'req-tesoro-0001', pc[1], ally, null, 'depositar', 900000);

  -- ── 1. Terrenos: precio y datos los decide el catálogo del servidor ──
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0001', pc[1], ally, 'l100-p2-t2', 1, '{}'), 'invalid');           -- 1 pc
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0002', pc[1], ally, 'no-existe', 999999, '{}'), 'invalid');      -- inventado
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0003', pc[1], ally, 'l100-p1-mediano', 999999, '{}'), 'invalid'); -- del sistema anterior
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0004', pc[1], ally, 'l100-p1-t1', 999999, '{}'), 'not_for_sale'); -- piso 1 cerrado
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0005', pc[1], ally, 'l100-p3-t1', 999999, '{}'), 'not_for_sale'); -- condición sin cumplir
  -- El DM abre el piso 3 y da la condición por cumplida; confisca un terreno del piso 2 y deja otro «recuperable».
  update agarias.shop_markets set world = '{"day":5,"estate":{"pisos":{"3":{"cumplida":true}},"terrenos":{"l100-p2-t1":{"estado":"confiscado"},"l100-p2-t2":{"estado":"recuperable"}}}}' where campaign_id = cid;
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0006', pc[1], ally, 'l100-p2-t1', 999999, '{}'), 'not_for_sale');
  -- Recuperable: 66 400 × 0,6 = 39 840; con el mejor regateo (−30 %) el mínimo es 27 888.
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0007', pc[1], ally, 'l100-p2-t2', 27887, '{}'), 'invalid');
  r := public.alliance_land_buy(cid, k[1], 'req-land-0008', pc[1], ally, 'l100-p2-t2', 27888, '{"name":"Mi finca","size":"enorme","parcelas":16,"especial":"castillo"}');
  assert (select plot->>'size' from agarias.land_claims where plot_id = 'l100-p2-t2') = 'mediano', 'el tamaño sale del catálogo';
  assert (select plot->>'especial' from agarias.land_claims where plot_id = 'l100-p2-t2') is null, 'no se inventa un castillo';
  assert (select plot->>'name' from agarias.land_claims where plot_id = 'l100-p2-t2') = 'Mi finca', 'el nombre sí';
  r := public.alliance_land_buy(cid, k[1], 'req-land-0009', pc[1], ally, 'l100-p3-t1', 93600, '{}');
  assert r->>'plotId' = 'l100-p3-t1', 'condición cumplida: se compra';
  -- El DM puede regalar un terreno a cualquier precio.
  r := public.alliance_land_buy(cid, dm, 'req-land-0010', null, ally, 'l100-p4-t1', 0, '{}');
  assert r->>'plotId' = 'l100-p4-t1', 'el DM manda';

  -- ── 2. Retiros «en rodajas»: lo retirado en 24 h cuenta para la aprobación ──
  perform public.alliance_save(cid, dm, ally, 'El Yunque', '', 10, 'lider', 1000);
  r := public.money_transfer(cid, k[3], 'req-din-0001', pc[3], ally, null, 'retirar', 600);
  assert r->>'pending' is null, 'primer retiro, por debajo';
  r := public.money_transfer(cid, k[3], 'req-din-0002', pc[3], ally, null, 'retirar', 600);
  assert r->>'pending' is not null, 'el segundo suma 1 200: pide aprobación';
  perform public.proposal_decide(cid, k[1], pc[1], r->>'pending', true);
  cont := public.container_save(cid, dm, null, ally, null, 'sede', 'Sede', 50, 5)->>'containerId';
  insert into agarias.shared_stacks (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
  values (cid, cont, 'gema', '{"name":"Gema"}', 'tesoro', 'objeto', 100, 10, 300);
  st := (select stack_id from agarias.shared_stacks where container_id = cont);
  -- Lo aprobado no cuenta: 600 directos + 300 de una gema = 900, sin aprobación…
  r := public.inventory_transfer(cid, k[3], 'req-obj-0001', pc[3], cont, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1)));
  assert r->>'pending' is null, format('900 ≤ 1000: %s', r->>'pending');
  -- … pero dos gemas más (1 500 en 24 h), sí.
  r := public.inventory_transfer(cid, k[3], 'req-obj-0002', pc[3], cont, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 2)));
  assert r->>'pending' is not null, 'objetos en rodajas: pide aprobación';
  -- Otro PJ tiene su propia cuenta.
  r := public.inventory_transfer(cid, k[2], 'req-obj-0003', pc[2], cont, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1)));
  assert r->>'pending' is null, 'cada PJ, lo suyo';

  -- ── 3. Miembros y votos ──
  -- Modo Líder: el administrador no agrega PNJ ni cambia quién vota.
  perform pg_temp.expect_fail(format('select public.alliance_member_set(%L,%L,%L,%L,%L,null,%L)', cid, k[2], pc[2], ally, 'pnj:guardia01', 'Guardia'), 'forbidden');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3], null, null, 'miembro', null, false);   -- el DM le quita el voto
  perform public.alliance_member_set(cid, k[2], pc[2], ally, 'pc:' || pc[3], null, null, 'miembro', null, true);  -- el admin intenta devolverlo
  assert not (select votes from agarias.alliance_members where alliance_id = ally and member_key = 'pc:' || pc[3]), 'el voto no cambió';
  -- Mesa redonda: sólo el DM gestiona miembros.
  perform public.alliance_save(cid, dm, ally, 'El Yunque', '', 10, 'mesa', 1000);
  perform pg_temp.expect_fail(format('select public.alliance_member_set(%L,%L,%L,%L,%L,null,null,%L,null,true,true)', cid, k[2], pc[2], ally, 'pc:' || pc[3], 'miembro'), 'forbidden');
  perform pg_temp.expect_fail(format('select public.alliance_member_set(%L,%L,%L,%L,%L,null,null,%L,null,false)', cid, k[1], pc[1], ally, 'pc:' || pc[2], 'admin'), 'forbidden');

  -- ── 4. Propuestas: límite por autor ──
  -- Ya tiene una abierta (el retiro de las gemas): con 9 más llega a 10.
  for i in 1..9 loop
    perform public.proposal_create(cid, k[3], pc[3], ally, 'texto', 'Propuesta ' || i);
  end loop;
  perform pg_temp.expect_fail(format('select public.proposal_create(%L,%L,%L,%L,%L,%L)', cid, k[3], pc[3], ally, 'texto', 'Una más'), 'rate_limited');
  perform pg_temp.expect_fail(format('select public.money_transfer(%L,%L,%L,%L,%L,null,%L,%s)', cid, k[3], 'req-din-0009', pc[3], ally, 'retirar', 5000), 'rate_limited');
  r := public.proposal_create(cid, k[1], pc[1], ally, 'texto', 'Otro autor sí puede');

  -- ── 5. Editor del mapa: tiene que ser miembro; título y plazo válidos ──
  perform pg_temp.expect_fail(format('select public.proposal_create(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], pc[1], ally, 'editor', 'Editor', '{"editorKey":"pc:noexiste99"}'), 'invalid');
  perform pg_temp.expect_fail(format('select public.proposal_create(%L,%L,%L,%L,%L,%L)', cid, k[1], pc[1], ally, 'texto', '   '), 'invalid');
  perform pg_temp.expect_fail(format('select public.proposal_create(%L,%L,%L,%L,%L,%L,%L,%s)', cid, k[1], pc[1], ally, 'texto', 'Plazo', '{}', 999), 'invalid');
  r := public.proposal_create(cid, k[1], pc[1], ally, 'editor', 'Editor: PJ 2', jsonb_build_object('editorKey', 'pc:' || pc[2], 'extra', repeat('x', 100)));
  assert (select payload from agarias.alliance_proposals where proposal_id = r->>'proposalId') = jsonb_build_object('editorKey', 'pc:' || pc[2]), 'sin datos de más';

  -- ── 6. Fuera de la Alianza, de la campaña o como observador: nada ──
  ally2 := public.alliance_save(cid, dm, null, 'Los Otros', '', 3, 'lider', 0)->>'allianceId';
  perform pg_temp.expect_fail(format('select public.money_transfer(%L,%L,%L,%L,%L,null,%L,%s)', cid, k[1], 'req-x-0001', pc[1], ally2, 'depositar', 100), 'forbidden');
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,%L,null)', cid, k[1], ally2), 'forbidden');
  perform pg_temp.expect_fail(format('select public.money_transfer(%L,%L,%L,%L,%L,null,%L,%s)', cid, k[1], 'req-x-0002', pc[2], ally, 'depositar', 100), 'forbidden');   -- el PJ de otro
  perform pg_temp.expect_fail(format('select public.money_transfer(%L,%L,%L,%L,%L,null,%L,%s)', cid, k[4], 'req-x-0003', pc[1], ally, 'depositar', 100), 'forbidden');   -- observador
  perform pg_temp.expect_fail(format('select public.money_transfer(%L,%L,%L,%L,%L,null,%L,%s)', cid2, k[1], 'req-x-0004', pc[1], ally, 'depositar', 100), 'forbidden'); -- otra campaña
  perform pg_temp.expect_fail(format('select public.alliance_npc_save(%L,%L,%L,null,%L)', cid, k[1], ally, 'Golem'), 'forbidden');
  perform pg_temp.expect_fail(format('select public.alliance_event_create(%L,%L,%L,%L,%L,%L,%L,%L,%L,%L,%L)', cid, k[1], ally, 'x', '📣', 'Oro gratis', '', '', 'dm', 'abierto', '{}'), 'forbidden');
  perform pg_temp.expect_fail(format('select public.container_save(%L,%L,null,%L,null,%L,%L,%s,%s)', cid, k[1], ally, 'sede', 'Mía', 99999, 99), 'forbidden');
  assert jsonb_array_length(public.alliance_sites(cid, k[4])->'sites') = 0, 'el observador no ve mapas';
  -- Quien deja la Alianza pierde el acceso al instante.
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3], null, null, 'miembro', null, true, true);
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k[3], 'req-x-0005', pc[3], cont, 'retirar',
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1))), 'forbidden');
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,%L,null)', cid, k[3], ally), 'forbidden');

  raise notice 'alianzas_auditoria_test: TODO OK';
end $$;

rollback;
