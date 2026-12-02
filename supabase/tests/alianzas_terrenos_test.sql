-- Pruebas de AgSt 1.70 (terrenos de las Alianzas). Base de pruebas con todas las migraciones:
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_terrenos_test.sql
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
  camp jsonb := public.campaign_create('Lord 100 · terrenos');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  ally text; ally2 text; r jsonb; pid text; claims jsonb;
begin
  for i in 1..3 loop
    insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
    values (cid, 'mem' || i || 'xxxx', agarias.hash('clave-prueba-000' || i), 'Jugador ' || i, 'jugador', 'activo');
    insert into agarias.campaign_characters (campaign_id, pc_id, member_id, document, summary, status)
    values (cid, 'pcprueba' || i, 'mem' || i || 'xxxx',
            jsonb_build_object('format','agarias-dnd-character','schemaVersion',1,'character', jsonb_build_object('identity', jsonb_build_object('name', 'PJ ' || i),
              'equipment', jsonb_build_object('items', '[]'::jsonb, 'coins', '{"cp":0,"sp":0,"gp":1000,"pp":0}'::jsonb))),
            jsonb_build_object('name', 'PJ ' || i), 'activo');
    k := k || ('clave-prueba-000' || i); pc := pc || ('pcprueba' || i);
  end loop;

  -- Modo Líder, nivel 2 (1 terreno). PJ 1 Líder, PJ 2 miembro.
  ally := public.alliance_save(cid, dm, null, 'El Yunque', '', 2, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[2]);
  perform public.money_transfer(cid, k[1], 'req-tesoro-0001', pc[1], ally, null, 'depositar', 80000);

  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[2], 'req-land-0001', pc[2], ally, 'l100-p2-t1', 50000, '{"name":"Parcela"}'), 'forbidden');  -- un miembro no compra
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0002', pc[1], ally, 'l100-p2-t1', 90000, '{"name":"Parcela"}'), 'insufficient');
  r := public.alliance_land_buy(cid, k[1], 'req-land-0003', pc[1], ally, 'l100-p2-t1', 50000, '{"name":"Parcela del Molino","floor":2}');
  assert r->>'pending' is null and (select treasury_cp from agarias.alliances where alliance_id = ally) = 30000, 'compra con el Tesoro';
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[1], 'req-land-0004', pc[1], ally, 'l100-p2-t2', 66400, '{}'), 'level_limit');

  -- Otra Alianza no puede comprar el mismo terreno; un terreno de un PJ en la Tienda tampoco.
  ally2 := public.alliance_save(cid, dm, null, 'Los Otros', '', 5, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally2, 'pc:' || pc[3], null, null, 'lider');
  perform public.money_transfer(cid, k[3], 'req-tesoro-0002', pc[3], ally2, null, 'depositar', 100000);
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[3], 'req-land-0005', pc[3], ally2, 'l100-p2-t1', 46700, '{}'), 'taken');
  insert into agarias.shop_markets (campaign_id, world) values (cid, '{"day":7,"estate":{"properties":{"l100-p2-t3":{"owner":"cp_x"}}}}'::jsonb)
    on conflict (campaign_id) do update set world = excluded.world;
  perform pg_temp.expect_fail(format('select public.alliance_land_buy(%L,%L,%L,%L,%L,%L,%s,%L)', cid, k[3], 'req-land-0006', pc[3], ally2, 'l100-p2-t3', 86400, '{}'), 'taken');

  -- Todos ven el nombre de la Alianza que ocupa un terreno.
  claims := public.land_claims_list(cid, k[3]);
  assert claims->0->>'label' = 'El Yunque' and claims->0->>'plotId' = 'l100-p2-t1', 'se ve quién lo ocupa';

  -- Mesa redonda: comprar se vota y, al aprobarse, se compra.
  perform public.alliance_save(cid, dm, ally2, 'Los Otros', '', 5, 'mesa', 0);
  perform public.alliance_member_set(cid, dm, null, ally2, 'pc:' || pc[2]);
  r := public.alliance_land_buy(cid, k[3], 'req-land-0007', pc[3], ally2, 'l100-p4-t1', 70000, '{"name":"Pantano"}');
  pid := r->>'pending';
  assert pid is not null, 'en Mesa redonda queda pendiente';
  assert not exists (select 1 from agarias.land_claims where plot_id = 'l100-p4-t1'), 'todavía no compró';
  perform public.proposal_vote(cid, k[3], pid, 'pc:' || pc[3], 'favor');
  r := public.proposal_vote(cid, k[2], pid, 'pc:' || pc[2], 'favor');
  assert r->>'status' = 'aprobada', format('aprobada: %s', r);
  assert (select alliance_id from agarias.land_claims where plot_id = 'l100-p4-t1') = ally2, 'y compró';
  assert (select treasury_cp from agarias.alliances where alliance_id = ally2) = 30000, 'con su Tesoro';

  -- El resumen de la Alianza trae sus terrenos (sólo para sus miembros).
  assert jsonb_array_length((public.shared_overview(cid, k[1]))->'alliances'->0->'lands') = 1, 'terrenos en el resumen';

  raise notice 'alianzas_terrenos_test: TODO OK';
end $$;

rollback;
