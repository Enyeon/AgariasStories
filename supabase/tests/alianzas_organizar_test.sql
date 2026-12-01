-- Pruebas de AgSt 1.73 («Organizar»: mover pilas entre inventarios). Base de pruebas con todas las migraciones:
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_organizar_test.sql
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
  camp jsonb := public.campaign_create('Lord 100 · organizar');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  i int; k text[] := array[]::text[]; pc text[] := array[]::text[];
  ally text; grp text; sede text; alm text; gran text; carreta text; st bigint; r jsonb;
begin
  for i in 1..3 loop
    insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role, status)
    values (cid, 'mem' || i || 'xxxx', agarias.hash('clave-prueba-000' || i), 'Jugador ' || i, 'jugador', 'activo');
    insert into agarias.campaign_characters (campaign_id, pc_id, member_id, document, summary, status)
    values (cid, 'pcprueba' || i, 'mem' || i || 'xxxx',
            jsonb_build_object('format','agarias-dnd-character','schemaVersion',1,'character', jsonb_build_object('identity', jsonb_build_object('name', 'PJ ' || i),
              'equipment', jsonb_build_object('items', '[]'::jsonb, 'coins', '{"cp":0,"sp":0,"gp":10,"pp":0}'::jsonb))),
            jsonb_build_object('name', 'PJ ' || i), 'activo');
    k := k || ('clave-prueba-000' || i); pc := pc || ('pcprueba' || i);
  end loop;
  ally := public.alliance_save(cid, dm, null, 'El Yunque', '', 1, 'lider', 0)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[1], null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc[2]);
  grp := public.group_save(cid, dm, null, 'Grupo A')->>'groupId';
  perform public.group_assign(cid, dm, pc[1], grp);
  perform public.group_assign(cid, dm, pc[3], grp);
  sede := public.container_save(cid, dm, null, ally, null, 'sede', 'Sede', 10, 2)->>'containerId';
  alm := public.container_save(cid, dm, null, ally, null, 'almacen', 'Almacén', 1, 0)->>'containerId';
  gran := public.container_save(cid, dm, null, ally, null, 'granero', 'Granero', 10, 0, array['material','consumible'])->>'containerId';
  carreta := public.container_save(cid, dm, null, null, grp, 'carreta', 'Carreta', 10, 2)->>'containerId';
  insert into agarias.shared_stacks (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
  values (cid, sede, 'cuerda', '{"name":"Cuerda"}', 'equipo', 'objeto', 10, 25, 100),
         (cid, sede, 'espada', '{"name":"Espada larga"}', 'arma', 'arma', 1, 1, 1500);
  st := (select stack_id from agarias.shared_stacks where container_id = sede and stack_key = 'cuerda');

  -- Un miembro sin «organizar» no puede; el Líder sí (y parte de la pila).
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[2], 'req-org-0001', pc[2], sede, alm,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 5))), 'forbidden');
  r := public.container_move(cid, k[1], 'req-org-0002', pc[1], sede, alm, jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 5)));
  assert (select qty from agarias.shared_stacks where container_id = sede and stack_key = 'cuerda') = 20, 'quedan 20';
  assert (select qty from agarias.shared_stacks where container_id = alm and stack_key = 'cuerda') = 5, 'llegaron 5';
  -- Repetir la petición no mueve dos veces.
  perform public.container_move(cid, k[1], 'req-org-0002', pc[1], sede, alm, jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 5)));
  assert (select qty from agarias.shared_stacks where container_id = alm and stack_key = 'cuerda') = 5, 'idempotente';
  -- Casillas (el almacén tiene 1: 10 cuerdas caben, 11 no) y lo que acepta el destino.
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-org-0003', pc[1], sede, alm,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 6))), 'full');
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-org-0004', pc[1], sede, gran,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1))), 'not_accepted');
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-org-0005', pc[1], sede, alm,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 99))), 'invalid');
  -- Entre dueños distintos (Alianza → carreta del grupo): sólo el DM.
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[1], 'req-org-0006', pc[1], sede, carreta,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1))), 'forbidden');
  r := public.container_move(cid, dm, 'req-org-0007', null, sede, carreta, jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 20)));
  assert not exists (select 1 from agarias.shared_stacks where container_id = sede and stack_key = 'cuerda'), 'pila entera movida';
  assert (select count(*) from agarias.shared_ledger where campaign_id = cid and action = 'organizar') = 3, 'registro (dos líneas al cambiar de dueño)';
  -- Dentro del grupo: cualquiera del grupo organiza; los de fuera, no.
  gran := public.container_save(cid, dm, null, null, grp, 'otro', 'Baúl', 5, 0)->>'containerId';
  st := (select stack_id from agarias.shared_stacks where container_id = carreta);
  perform public.container_move(cid, k[3], 'req-org-0008', pc[3], carreta, gran, jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 2)));
  perform pg_temp.expect_fail(format('select public.container_move(%L,%L,%L,%L,%L,%L,%L)', cid, k[2], 'req-org-0009', pc[2], carreta, gran,
    jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1))), 'forbidden');

  raise notice 'alianzas_organizar_test: TODO OK';
end $$;

rollback;
