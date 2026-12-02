-- AgSt 1.77 · Los 10 casos del plan de Alianzas, de punta a punta en el servidor (con todas las migraciones).
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_casos_test.sql
-- (El caso 10, el celular, se prueba en el navegador: ver claude/alianzas-pruebas.md.)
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
  camp jsonb := public.campaign_create('Lord 100 · los 10 casos');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  names text[] := array['Ana', 'Beto', 'KOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOBOLD', 'Dora'];
  ga text; gb text; ally text; sede text; carreta text; st bigint; r jsonb; lay jsonb; uid text; pid text; ev text; rev int;
begin
  -- ── Caso 1 · el DM arma la campaña: 4 jugadores, 2 grupos, una Alianza con PJ de los dos grupos ──
  for i in 1..4 loop
    insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
    values (cid, 'mem' || i || 'xxxx', agarias.hash('clave-casos-000' || i), names[i], 'jugador', 'activo');
    insert into agarias.campaign_characters (campaign_id, pc_id, member_id, document, summary, status)
    values (cid, 'pccasos' || i, 'mem' || i || 'xxxx',
            jsonb_build_object('format','agarias-dnd-character','schemaVersion',1,'character', jsonb_build_object('identity', jsonb_build_object('name', 'PJ ' || i),
              'equipment', jsonb_build_object('items', '[{"name":"Espada larga","quantity":1,"cat":"arma"},{"name":"Lingote de hierro","quantity":10,"cat":"material"}]'::jsonb,
                                              'coins', '{"cp":0,"sp":0,"gp":10000,"pp":0}'::jsonb))),
            jsonb_build_object('name', 'PJ ' || i), 'activo');
    k := k || ('clave-casos-000' || i); pc := pc || ('pccasos' || i);
  end loop;
  insert into agarias.shop_markets (campaign_id, world) values (cid, '{"day":1}'::jsonb)
    on conflict (campaign_id) do update set world = excluded.world;
  ga := public.group_save(cid, dm, null, 'Grupo A')->>'groupId';
  gb := public.group_save(cid, dm, null, 'Grupo B')->>'groupId';
  for i in 1..3 loop perform public.group_assign(cid, dm, pc[i], ga); end loop;
  perform public.group_assign(cid, dm, pc[4], gb);
  carreta := public.container_save(cid, dm, null, null, ga, 'carreta', 'Carreta', 148, 18)->>'containerId';
  ally := public.alliance_save(cid, dm, null, 'Los del Umbral', 'Juntos hasta el piso 100', 3, 'lider', 2000)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3]);
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[4]);
  sede := public.container_save(cid, dm, null, ally, null, 'sede', 'Sede', 296, 36)->>'containerId';
  perform public.alliance_people(cid, k[1]);   -- la app lo pide al abrir las Alianzas: desde hoy cuentan los meses

  -- Caso 1 · Tula (PJ 1) deposita; Dora (PJ 4, otro grupo) retira; el registro lo cuenta.
  r := public.inventory_transfer(cid, k[1], 'casos-dep-0001', pc[1], sede, 'depositar',
    '[{"source":"item","index":1,"name":"Lingote de hierro","qty":10,"cat":"material","unitCp":50},{"source":"item","index":0,"name":"Espada larga","qty":1,"cat":"arma","unitCp":1800}]');
  assert (select count(*) from agarias.shared_stacks where container_id = sede) = 2, 'caso 1: depositó dos pilas';
  st := (select stack_id from agarias.shared_stacks where container_id = sede and item->>'name' = 'Lingote de hierro');
  r := public.inventory_transfer(cid, k[4], 'casos-ret-0001', pc[4], sede, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 3)));
  assert r->>'pending' is null, 'caso 1: 150 pc, sin aprobación';
  assert (select text from agarias.shared_ledger where alliance_id = ally and action = 'retiro') = 'PJ 4 retiró 3 × Lingote de hierro de «Sede».', 'caso 1: registro';

  -- ── Caso 2 · dinero: Tula deposita 30 po, Dora retira 5 po ──
  perform public.money_transfer(cid, k[1], 'casos-din-0001', pc[1], ally, null, 'depositar', 3000);
  perform public.money_transfer(cid, k[4], 'casos-din-0002', pc[4], ally, null, 'retirar', 500);
  assert (select treasury_cp from agarias.alliances where alliance_id = ally) = 2500, 'caso 2: Tesoro 25 po';
  assert (select string_agg(action, ',' order by id) from agarias.shared_ledger where alliance_id = ally and action like 'dinero%') = 'dinero_entra,dinero_sale', 'caso 2: historial';

  -- ── Caso 3 · privacidad: Dora (Grupo B) no ve ni toca la carreta del Grupo A ──
  assert not exists (select 1 from jsonb_array_elements(public.shared_overview(cid, k[4])->'containers') c where c->>'containerId' = carreta), 'caso 3: no la ve';
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,null,%L)', cid, k[4], ga), 'forbidden');
  assert exists (select 1 from jsonb_array_elements(public.shared_overview(cid, k[2])->'containers') c where c->>'containerId' = carreta), 'caso 3: Beto (Grupo A) sí';

  -- ── Caso 4 · terreno y obra con huella ──
  perform public.money_transfer(cid, k[1], 'casos-din-0003', pc[1], ally, null, 'depositar', 900000);
  r := public.alliance_land_buy(cid, k[1], 'casos-land-001', pc[1], ally, 'l100-p2-t2', 66400, '{"name":"Molino"}');
  lay := public.alliance_sites(cid, k[1])->'sites'->0->'layout';
  assert (lay->>'cols')::int = 10 and (lay->>'rows')::int = 10, 'caso 4: mediano = 10 × 10 casillas de 2 m';
  r := agarias.site_find(lay, 4, 5, 0);
  r := public.alliance_build(cid, k[1], 'casos-obra-001', pc[1], ally, 'l100-p2-t2', 'casa', (r->>'x')::int, (r->>'y')::int, (r->>'rot')::int);
  uid := r->>'uid';
  perform pg_temp.expect_fail(format('select public.alliance_build(%L,%L,%L,%L,%L,%L,%L,%s,%s,0)', cid, k[1], 'casos-obra-002', pc[1], ally, 'l100-p2-t2', 'casa',
    (select e->>'x' from jsonb_array_elements(public.alliance_sites(cid, k[1])->'sites'->0->'layout'->'buildings') e where e->>'uid' = uid),
    (select e->>'y' from jsonb_array_elements(public.alliance_sites(cid, k[1])->'sites'->0->'layout'->'buildings') e where e->>'uid' = uid)), 'collision');

  -- ── Casos 5 y 6 · mover y caminos: el Líder mueve; una revisión vieja no pisa lo nuevo ──
  r := public.alliance_sites(cid, k[1])->'sites'->0;
  rev := (r->>'revision')::int;
  lay := r->'layout';
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[3], pc[3], ally, 'l100-p2-t2', rev, '[]', '[]'), 'forbidden');
  r := public.alliance_site_save(cid, k[1], pc[1], ally, 'l100-p2-t2', rev, '[]', '[[5,8],[5,7],[5,6]]');
  assert jsonb_array_length(r->'layout'->'roads') >= 1, 'caso 6: caminos guardados (sin pisar edificios)';
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[1], pc[1], ally, 'l100-p2-t2', rev, '[]', '[]'), 'conflict');

  -- ── Caso 7 · población: al terminar la casa, en la MISMA visita ya hay viviendas y llega una familia ──
  update agarias.shop_markets set world = '{"day":60}' where campaign_id = cid;
  r := public.alliance_people(cid, k[1])->'alliances'->0;   -- sin abrir antes el mapa (1.77)
  assert (r->>'capacity')::int = 6, format('caso 7: la casa terminada da 6 plazas: %s', r->>'capacity');
  ev := (select event_id from agarias.alliance_events where alliance_id = ally and kind = 'llegada' and status = 'abierto');
  assert ev is not null, 'caso 7: llega una familia';
  r := public.alliance_event_resolve(cid, k[1], pc[1], ev, 'aceptar');
  assert (select sum(count) from agarias.alliance_people where alliance_id = ally and kind = 'habitante') between 2 and 5, 'caso 7: se quedan';

  -- ── Caso 8 · permisos: aprobación por valor (acumulado en 24 h) y quien se va pierde el acceso ──
  st := (select stack_id from agarias.shared_stacks where container_id = sede and item->>'name' = 'Espada larga');
  r := public.inventory_transfer(cid, k[4], 'casos-ret-0002', pc[4], sede, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1)));
  pid := r->>'pending';
  assert pid is not null, 'caso 8: 18 po + 6,5 po ya retirados > 20 po → aprobación';
  perform pg_temp.expect_fail(format('select public.proposal_decide(%L,%L,%L,%L,true)', cid, k[4], pc[4], pid), 'forbidden');   -- nadie se aprueba a sí mismo
  r := public.proposal_decide(cid, k[1], pc[1], pid, true);
  assert r->>'status' = 'aprobada', 'caso 8: la Líder aprueba';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3], null, null, 'miembro', null, true, true);
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,%L,null)', cid, k[3], ally), 'forbidden');
  assert (select document::text from agarias.campaign_characters where pc_id = pc[3]) like '%Lingote de hierro%', 'caso 8: sus cosas siguen en su ficha';

  -- ── Caso 9 · nombres largos: el DM corrige el nombre del jugador ──
  perform public.member_rename(cid, dm, 'mem3xxxx', 'Kobold');
  assert (select name from agarias.campaign_members where campaign_id = cid and member_id = 'mem3xxxx') = 'Kobold', 'caso 9';
  perform pg_temp.expect_fail(format('select public.member_rename(%L,%L,%L,%L)', cid, k[1], 'mem3xxxx', 'Hack'), 'forbidden');

  raise notice 'alianzas_casos_test: TODO OK';
end $$;

rollback;
