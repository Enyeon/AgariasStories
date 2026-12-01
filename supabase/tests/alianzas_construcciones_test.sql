-- Pruebas de AgSt 1.71 (construir en los terrenos de las Alianzas). Base de pruebas con todas las migraciones:
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_construcciones_test.sql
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
  camp jsonb := public.campaign_create('Lord 100 · obras');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  ally text; cont text; r jsonb; site jsonb; lay jsonb; spot jsonb; ruin text; alm text; pid text; rev int; t0 bigint;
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

  -- Modo Líder, nivel 3. PJ 1 Líder, PJ 2 administrador, PJ 3 miembro.
  ally := public.alliance_save(cid, dm, null, 'El Yunque', '', 3, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[2], null, null, 'admin');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[3]);
  perform public.money_transfer(cid, k[1], 'req-tesoro-0001', pc[1], ally, null, 'depositar', 500000);
  insert into agarias.land_claims (campaign_id, plot_id, alliance_id, price_cp, plot)
  values (cid, 'l100-p2-t1', ally, 0, '{"name":"Ruinas del Molino","floor":2,"size":"mediano","seguridad":4,"especial":"ruinas"}');

  -- El mapa se crea solo: 10 × 10 (mediano), entrada abajo al centro, la ruina de la casa fuerte.
  r := public.alliance_sites(cid, k[3]);
  assert (r->>'day')::int = 10 and jsonb_array_length(r->'sites') = 1, format('sitios: %s', r);
  lay := r->'sites'->0->'layout';
  assert (lay->>'cols')::int = 10 and (lay->>'rows')::int = 10 and lay->'entrance' = '[5,9]'::jsonb, 'rejilla y entrada';
  assert lay->'buildings'->0->>'state' = 'ruina' and lay->'buildings'->0->>'id' = 'casa', 'la ruina';
  ruin := lay->'buildings'->0->>'uid';
  assert jsonb_array_length(public.alliance_sites(cid, dm)->'sites') = 1, 'el DM lo ve';

  -- Materiales de Oficios en un inventario de la Alianza.
  cont := public.container_save(cid, dm, null, ally, null, 'otro', 'Cofre', 100, 10)->>'containerId';
  insert into agarias.shared_stacks (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty)
  values (cid, cont, 'pino-c', '{"name":"Pino","ref":"oficio-lenador-pino-comun","cat":"material"}', 'material', 'objeto', 100, 30);

  -- Un miembro no construye; el administrador sí (almacén: 15 000 × 1,06 = 15 900; los 25 pinos salen del cofre).
  spot := agarias.site_find(lay, 4, 4, 0);
  perform pg_temp.expect_fail(format('select public.alliance_build(%L,%L,%L,%L,%L,%L,%L,%s,%s,0)', cid, k[3], 'req-obra-0001', pc[3], ally, 'l100-p2-t1', 'almacen', spot->>'x', spot->>'y'), 'forbidden');
  t0 := (select treasury_cp from agarias.alliances where alliance_id = ally);
  r := public.alliance_build(cid, k[2], 'req-obra-0002', pc[2], ally, 'l100-p2-t1', 'almacen', (spot->>'x')::int, (spot->>'y')::int, 0);
  assert (r->>'costCp')::bigint = 15900 and (r->>'days')::int = 5 and (r->>'ends')::int = 15, format('presupuesto: %s', r);
  assert (select treasury_cp from agarias.alliances where alliance_id = ally) = t0 - 15900, 'cobró del Tesoro';
  assert (select qty from agarias.shared_stacks where container_id = cont) = 5, 'usó 25 pinos';
  alm := r->>'uid';
  -- Repetir la petición no cobra dos veces.
  r := public.alliance_build(cid, k[2], 'req-obra-0002', pc[2], ally, 'l100-p2-t1', 'almacen', (spot->>'x')::int, (spot->>'y')::int, 0);
  assert (select treasury_cp from agarias.alliances where alliance_id = ally) = t0 - 15900, 'idempotente';
  -- En el mismo sitio no cabe otro.
  perform pg_temp.expect_fail(format('select public.alliance_build(%L,%L,%L,%L,%L,%L,%L,%s,%s,0)', cid, k[1], 'req-obra-0003', pc[1], ally, 'l100-p2-t1', 'taller', spot->>'x', spot->>'y'), 'collision');
  perform pg_temp.expect_fail(format('select public.alliance_build(%L,%L,%L,%L,%L,%L,%L,8,0,0)', cid, k[1], 'req-obra-0004', pc[1], ally, 'l100-p2-t1', 'taller'), 'collision');  -- se sale

  -- Mapa: sólo el Líder (modo Líder). Revisión vieja = conflicto. Los caminos bajo edificios se quitan.
  site := public.alliance_sites(cid, k[1])->'sites'->0;
  rev := (site->>'revision')::int;
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[2], pc[2], ally, 'l100-p2-t1', rev, '[]', '[]'), 'forbidden');
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[1], pc[1], ally, 'l100-p2-t1', rev - 1, '[]', '[]'), 'conflict');
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[1], pc[1], ally, 'l100-p2-t1', rev,
    jsonb_build_array(jsonb_build_object('uid', ruin, 'x', 0, 'y', 0, 'rot', 0)), '[]'), 'invalid');  -- las ruinas no se mueven
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[1], pc[1], ally, 'l100-p2-t1', rev,
    jsonb_build_array(jsonb_build_object('uid', alm, 'x', 9, 'y', 0, 'rot', 0)), '[]'), 'collision');
  r := public.alliance_site_save(cid, k[1], pc[1], ally, 'l100-p2-t1', rev, '[]',
    jsonb_build_array(jsonb_build_array(5, 8), jsonb_build_array(5, 7), jsonb_build_array((spot->>'x')::int, (spot->>'y')::int)));
  assert (r->>'revision')::int = rev + 1 and r->'layout'->'roads' @> '[[5,8],[5,7]]'::jsonb, 'caminos guardados';
  assert not (r->'layout'->'roads' @> jsonb_build_array(jsonb_build_array((spot->>'x')::int, (spot->>'y')::int))), 'sin caminos bajo edificios';

  -- Pasan los días: termina la obra y aparece el inventario del Almacén.
  update agarias.shop_markets set world = '{"day":15}' where campaign_id = cid;
  site := public.alliance_sites(cid, k[3])->'sites'->0;
  assert (select e->>'state' from jsonb_array_elements(site->'layout'->'buildings') e where e->>'uid' = alm) = 'operativa', 'obra terminada';
  assert exists (select 1 from agarias.shared_containers c where c.campaign_id = cid and c.alliance_id = ally and c.kind = 'almacen'
                  and c.slots_items = 296 and c.slots_weapons = 18), 'inventario del almacén';

  -- Reparar la ruina: 40 000 × 1,06 × 0,4 = 16 960 + materiales a la mitad comprados (5 pinos del cofre).
  r := public.alliance_build(cid, k[1], 'req-obra-0005', pc[1], ally, 'l100-p2-t1', null, null, null, null, true, ruin);
  -- pino: 15 (5 del cofre, 10 × 79,5 = 795), roble: 5 × 159 = 795, caliza: 20 × 63,6 = 1 272
  assert (r->>'costCp')::bigint = 16960 + 795 + 795 + 1272 and (r->>'days')::int = 7, format('reparación: %s', r);
  assert not exists (select 1 from agarias.shared_stacks where container_id = cont), 'gastó los pinos que quedaban';

  -- Derribar: el inventario tiene que estar vacío. Sólo el Líder (el administrador no).
  cont := (select container_id from agarias.shared_containers where campaign_id = cid and kind = 'almacen');
  insert into agarias.shared_stacks (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty)
  values (cid, cont, 'cuerda', '{"name":"Cuerda"}', 'equipo', 'objeto', 10, 1);
  perform pg_temp.expect_fail(format('select public.alliance_demolish(%L,%L,%L,%L,%L,%L,%L)', cid, k[2], 'req-derr-0001', pc[2], ally, 'l100-p2-t1', alm), 'forbidden');
  perform pg_temp.expect_fail(format('select public.alliance_demolish(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-derr-0002', pc[1], ally, 'l100-p2-t1', alm), 'not_empty');
  delete from agarias.shared_stacks where container_id = cont;
  perform public.alliance_demolish(cid, k[1], 'req-derr-0003', pc[1], ally, 'l100-p2-t1', alm);
  assert not exists (select 1 from agarias.shared_containers where container_id = cont), 'se fue su inventario';

  -- Una sola Sede por terreno.
  lay := public.alliance_sites(cid, k[1])->'sites'->0->'layout';
  spot := agarias.site_find(lay, 6, 6, 0);
  if spot is not null then
    perform public.alliance_build(cid, k[1], 'req-obra-0006', pc[1], ally, 'l100-p2-t1', 'sede-civil', (spot->>'x')::int, (spot->>'y')::int, (spot->>'rot')::int);
    perform pg_temp.expect_fail(format('select public.alliance_build(%L,%L,%L,%L,%L,%L,%L,0,0,0)', cid, k[1], 'req-obra-0007', pc[1], ally, 'l100-p2-t1', 'sede-militar'), 'building_limit');
  end if;
  assert (agarias.site_capacity('sede', 3)).items = 888, 'la Sede crece con el nivel';

  -- Mesa redonda: construir se vota; editar el mapa, sólo el editor elegido.
  perform public.alliance_save(cid, dm, ally, 'El Yunque', '', 3, 'mesa', 0);
  lay := public.alliance_sites(cid, k[3])->'sites'->0->'layout';
  spot := agarias.site_find(lay, 1, 1, 0);
  r := public.alliance_build(cid, k[3], 'req-obra-0008', pc[3], ally, 'l100-p2-t1', 'pozo', (spot->>'x')::int, (spot->>'y')::int, 0);
  pid := r->>'pending';
  assert pid is not null, 'en Mesa redonda queda pendiente';
  for i in 1..3 loop r := public.proposal_vote(cid, k[i], pid, 'pc:' || pc[i], 'favor'); end loop;
  assert r->>'status' = 'aprobada', format('aprobada: %s', r);
  assert exists (select 1 from jsonb_array_elements((public.alliance_sites(cid, k[3])->'sites'->0->'layout'->'buildings')) e where e->>'id' = 'pozo'), 'y se construyó';
  rev := (public.alliance_sites(cid, k[1])->'sites'->0->>'revision')::int;
  perform pg_temp.expect_fail(format('select public.alliance_site_save(%L,%L,%L,%L,%L,%s,%L,%L)', cid, k[1], pc[1], ally, 'l100-p2-t1', rev, '[]', '[]'), 'forbidden');
  update agarias.alliances set editor_key = 'pc:' || pc[2] where alliance_id = ally;
  perform public.alliance_site_save(cid, k[2], pc[2], ally, 'l100-p2-t1', rev, '[]', '[]');

  -- Otra Alianza no ve este mapa.
  insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
  values (cid, 'mem9xxxx', agarias.hash('clave-prueba-0009'), 'Jugador 9', 'jugador', 'activo');
  assert jsonb_array_length(public.alliance_sites(cid, 'clave-prueba-0009')->'sites') = 0, 'privado';

  raise notice 'alianzas_construcciones_test: TODO OK';
end $$;

rollback;
