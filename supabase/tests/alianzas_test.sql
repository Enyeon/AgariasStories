-- Pruebas de AgSt 1.67 (Alianzas, grupos, inventarios compartidos) contra PostgreSQL.
-- Uso (base de pruebas, NUNCA la de producción): aplicar todas las migraciones y luego
--   psql -v ON_ERROR_STOP=1 -d <base_de_pruebas> -f supabase/tests/alianzas_test.sql
-- Todo ocurre dentro de una transacción que se deshace al final.

begin;

create or replace function pg_temp.expect_fail(sql text, code text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'Se esperaba el error «%» y no falló: %', code, left(sql, 200);
exception when others then
  if sqlerrm <> code then raise exception 'Se esperaba «%» y llegó «%» en: %', code, sqlerrm, left(sql, 200); end if;
end $$;

create or replace function pg_temp.doc(name text, items jsonb, coins jsonb default '{"cp":0,"sp":0,"gp":100,"pp":0}', bags jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('format', 'agarias-dnd-character', 'schemaVersion', 1,
    'character', jsonb_build_object('identity', jsonb_build_object('name', name),
      'equipment', jsonb_build_object('items', items, 'coins', coins),
      'oficios', jsonb_build_object('bolsas', bags)))
$$;

do $$
declare
  camp jsonb := public.campaign_create('Lord 100 · pruebas');
  cid text := camp->>'id';
  dm text := camp->>'dmKey';
  inv text := camp->>'inviteCode';
  j1 jsonb; j2 jsonb; j3 jsonb; j4 jsonb;
  k1 text; k2 text; k3 text; k4 text;
  pc1 text; pc2 text; pc3 text; pc4 text;
  ga text; gb text; ally text; sede text; carretaA text; carretaB text;
  r jsonb; ov jsonb; st bigint; pid text; led jsonb; doc jsonb;
  long_name text := repeat('K', 30);
begin
  -- Caso 1 (parte): DM crea campaña; entran 4 jugadores (uno con nombre de 30 caracteres).
  j1 := public.campaign_join(cid, inv, 'Ana'); k1 := j1->>'key';
  j2 := public.campaign_join(cid, inv, 'Beto'); k2 := j2->>'key';
  j3 := public.campaign_join(cid, inv, long_name); k3 := j3->>'key';
  j4 := public.campaign_join(cid, inv, 'Dora'); k4 := j4->>'key';
  perform public.member_update(cid, dm, j1->>'memberId', 'activo'); perform public.member_update(cid, dm, j2->>'memberId', 'activo');
  perform public.member_update(cid, dm, j3->>'memberId', 'activo'); perform public.member_update(cid, dm, j4->>'memberId', 'activo');
  perform pg_temp.expect_fail(format('select public.campaign_join(%L, %L, %L)', cid, inv, repeat('x', 31)), 'invalid');
  -- Caso 9: el DM corrige un nombre largo.
  perform public.member_rename(cid, dm, j3->>'memberId', 'Kobold');
  perform pg_temp.expect_fail(format('select public.member_rename(%L, %L, %L, %L)', cid, k1, j3->>'memberId', 'X'), 'forbidden');

  pc1 := public.pc_link(cid, k1, pg_temp.doc('Tula', '[{"name":"Espada larga","quantity":1,"cat":"arma"},{"name":"Lingote de hierro","quantity":10,"cat":"material"}]'::jsonb,
         '{"cp":0,"sp":0,"gp":100,"pp":0}', '{"mineria":{"contenido":{"hierro|comun":12}}}'))->>'pcId';
  pc2 := public.pc_link(cid, k2, pg_temp.doc('Brok', '[{"name":"Poción de curación","quantity":3,"cat":"consumible"}]'::jsonb))->>'pcId';
  pc3 := public.pc_link(cid, k3, pg_temp.doc('Kob', '[]'::jsonb))->>'pcId';
  pc4 := public.pc_link(cid, k4, pg_temp.doc('Dora', '[{"name":"Daga","quantity":2,"cat":"arma"}]'::jsonb))->>'pcId';
  perform public.pc_review(cid, dm, pc1, 'activo'); perform public.pc_review(cid, dm, pc2, 'activo');
  perform public.pc_review(cid, dm, pc3, 'activo'); perform public.pc_review(cid, dm, pc4, 'activo');

  -- Grupos A (Tula, Brok, Kob) y B (Dora).
  ga := public.group_save(cid, dm, null, 'Grupo A')->>'groupId';
  gb := public.group_save(cid, dm, null, 'Grupo B')->>'groupId';
  perform public.group_assign(cid, dm, pc1, ga); perform public.group_assign(cid, dm, pc2, ga);
  perform public.group_assign(cid, dm, pc3, ga); perform public.group_assign(cid, dm, pc4, gb);
  perform pg_temp.expect_fail(format('select public.group_save(%L, %L, null, %L)', cid, k1, 'Hack'), 'forbidden');

  -- Alianza con 3 PJ (Tula líder) y una Sede de 296 + 36 casillas.
  ally := public.alliance_save(cid, dm, null, 'Los del Umbral', 'Juntos', 1, 'lider', 5000)->>'allianceId';
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc1, null, null, 'lider');
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc2);
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc3);
  sede := public.container_save(cid, dm, null, ally, null, 'sede', 'Sede de la Alianza', 296, 36)->>'containerId';
  carretaA := public.container_save(cid, dm, null, null, ga, 'carreta', 'Carreta del Grupo A', 148, 18)->>'containerId';
  carretaB := public.container_save(cid, dm, null, null, gb, 'carreta', 'Carreta del Grupo B', 148, 18)->>'containerId';

  -- Caso 1: Tula deposita (de su inventario y de su bolsa de Minería) en una sola operación.
  r := public.inventory_transfer(cid, k1, 'req-deposito-0001', pc1, sede, 'depositar',
        jsonb_build_array(jsonb_build_object('source','item','index',0,'name','Espada larga','qty',1,'cat','arma','unitCp',1500),
                          jsonb_build_object('source','item','index',1,'name','Lingote de hierro','qty',4,'cat','material','unitCp',100),
                          jsonb_build_object('source','bolsa','oficio','mineria','key','hierro|comun','name','Hierro (Común)','qty',12,'unitCp',10)));
  assert r->>'pending' is null, 'el depósito no espera aprobación';
  assert jsonb_array_length(r->'document'->'character'->'equipment'->'items') = 1, 'quedó sólo el lingote';
  assert (r->'document'->'character'->'equipment'->'items'->0->>'quantity')::int = 6, '10 − 4 lingotes';
  assert r->'document'->'character'->'oficios'->'bolsas'->'mineria'->'contenido'->>'hierro|comun' is null, 'bolsa vacía';
  assert (r->'slots'->>'arma')::int = 1 and (r->'slots'->>'objeto')::int = 2, 'espada en casilla de arma; 2 pilas de objetos';
  -- Reintento con el mismo request_id: no se duplica.
  r := public.inventory_transfer(cid, k1, 'req-deposito-0001', pc1, sede, 'depositar',
        jsonb_build_array(jsonb_build_object('source','item','index',0,'name','Espada larga','qty',1)));
  assert (select qty from agarias.shared_stacks where container_id = sede and item->>'name' = 'Lingote de hierro') = 4, 'reintento ignorado';
  -- Apilado: 4 lingotes más van a la misma pila.
  r := public.inventory_transfer(cid, k1, 'req-deposito-0002', pc1, sede, 'depositar',
        jsonb_build_array(jsonb_build_object('source','item','index',0,'name','Lingote de hierro','qty',4,'cat','material')));
  assert (select qty from agarias.shared_stacks where container_id = sede and item->>'name' = 'Lingote de hierro') = 8, 'se apila';
  -- No se puede depositar lo que no se tiene, ni con un índice que ya no apunta a ese objeto.
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k1, 'req-deposito-0003', pc1, sede, 'depositar',
    '[{"source":"item","index":0,"name":"Lingote de hierro","qty":99}]'), 'insufficient');
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k1, 'req-deposito-0004', pc1, sede, 'depositar',
    '[{"source":"item","index":0,"name":"Otra cosa","qty":1}]'), 'conflict');

  -- Caso 1: otro jugador (Brok) retira el hierro de bolsa; queda en el registro.
  select stack_id into st from agarias.shared_stacks where container_id = sede and item->>'ref' = 'oficio-mineria-hierro-comun';
  r := public.inventory_transfer(cid, k2, 'req-retiro-0001', pc2, sede, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 4)));
  assert r->>'pending' is null, 'valor bajo: sin aprobación';
  assert exists (select 1 from jsonb_array_elements(r->'document'->'character'->'equipment'->'items') i where i->>'ref' = 'oficio-mineria-hierro-comun' and (i->>'quantity')::int = 4), 'Brok recibe 4 de hierro';
  led := public.shared_ledger_list(cid, k3, ally, null);
  assert led->0->>'text' = 'Brok retiró 4 × Hierro (Común) de «Sede de la Alianza».', format('registro: %s', led->0->>'text');

  -- Aprobación: la espada (1500) supera 5000? No; pido algo por encima: subo el umbral a 1000.
  perform public.alliance_save(cid, dm, ally, 'Los del Umbral', 'Juntos', 1, 'lider', 1000);
  select stack_id into st from agarias.shared_stacks where container_id = sede and item->>'name' = 'Espada larga';
  r := public.inventory_transfer(cid, k2, 'req-retiro-0002', pc2, sede, 'retirar', jsonb_build_array(jsonb_build_object('stackId', st, 'qty', 1)));
  pid := r->>'pending';
  assert pid is not null, 'objeto valioso: queda pendiente';
  assert exists (select 1 from agarias.shared_stacks where stack_id = st), 'no se movió nada';
  perform pg_temp.expect_fail(format('select public.proposal_decide(%L,%L,%L,%L,true)', cid, k3, pc3, pid), 'forbidden');   -- un miembro no aprueba
  r := public.proposal_decide(cid, k1, pc1, pid, true);                                                                       -- la Líder sí
  assert r->>'status' = 'aprobada', 'aprobada';
  assert not exists (select 1 from agarias.shared_stacks where stack_id = st), 'la espada salió';
  assert exists (select 1 from agarias.campaign_characters c, jsonb_array_elements(c.document->'character'->'equipment'->'items') i
                 where c.pc_id = pc2 and i->>'name' = 'Espada larga'), 'y está en la ficha de Brok';

  -- Caso 2: Tula deposita dinero; Brok retira; el historial lo muestra.
  r := public.money_transfer(cid, k1, 'req-dinero-0001', pc1, ally, null, 'depositar', 3000);
  assert (r->>'treasuryCp')::bigint = 3000, 'tesoro 30 po';
  assert agarias.coins_cp(r->'document'->'character'->'equipment'->'coins') = 7000, 'Tula: 100 po − 30 po';
  r := public.money_transfer(cid, k2, 'req-dinero-0002', pc2, ally, null, 'retirar', 500);
  assert (r->>'treasuryCp')::bigint = 2500, 'tesoro 25 po';
  led := public.shared_ledger_list(cid, k1, ally, null, null, 2);
  assert led->0->>'action' = 'dinero_sale' and (led->0->>'amountCp')::bigint = 500 and led->0->>'actor' = 'Brok', 'retiro de Brok registrado';
  assert led->1->>'action' = 'dinero_entra' and led->1->>'actor' = 'Tula', 'depósito de Tula registrado';
  r := public.money_transfer(cid, k2, 'req-dinero-0003', pc2, ally, null, 'retirar', 2000);
  assert r->>'pending' is not null, 'retiro grande de dinero: pendiente';

  -- Caso 3: el Grupo B no ve ni toca lo del Grupo A ni lo de la Alianza.
  ov := public.shared_overview(cid, k4);
  assert jsonb_array_length(ov->'alliances') = 0, 'Dora no ve la Alianza';
  assert (select count(*) from jsonb_array_elements(ov->'containers') c where c->>'containerId' in (sede, carretaA)) = 0, 'ni sus inventarios';
  assert jsonb_array_length(ov->'containers') = 1 and ov->'containers'->0->>'containerId' = carretaB, 'sólo su carreta';
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k4, 'req-intruso-01', pc4, carretaA, 'depositar',
    '[{"source":"item","index":0,"name":"Daga","qty":1}]'), 'forbidden');
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,null,%L)', cid, k4, ga), 'forbidden');
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k4, 'req-intruso-02', pc1, sede, 'retirar', '[]'), 'invalid');
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k4, 'req-intruso-03', pc1, sede, 'retirar',
    format('[{"stackId":%s,"qty":1}]', (select stack_id from agarias.shared_stacks where container_id = sede limit 1))), 'forbidden');   -- PJ ajeno
  ov := public.shared_overview(cid, k1);
  assert jsonb_array_length(ov->'alliances') = 1 and (select count(*) from jsonb_array_elements(ov->'containers')) = 2, 'Tula: Alianza + carreta A';
  ov := public.shared_overview(cid, dm);
  assert (select count(*) from jsonb_array_elements(ov->'containers')) = 3, 'el DM lo ve todo';

  -- Capacidad: la carreta B tiene 0 casillas de arma → no entra una daga.
  perform public.container_save(cid, dm, carretaB, null, gb, 'carreta', 'Carreta del Grupo B', 148, 0);
  perform pg_temp.expect_fail(format('select public.inventory_transfer(%L,%L,%L,%L,%L,%L,%L)', cid, k4, 'req-lleno-0001', pc4, carretaB, 'depositar',
    '[{"source":"item","index":0,"name":"Daga","qty":1,"cat":"arma"}]'), 'full');

  -- Caso 8: Kob deja la Alianza → pierde el acceso; sus cosas siguen en su ficha.
  perform public.alliance_member_set(cid, dm, null, ally, 'pc:' || pc3, remove => true);
  ov := public.shared_overview(cid, k3);
  assert jsonb_array_length(ov->'alliances') = 0, 'Kob ya no ve la Alianza';
  assert (select count(*) from jsonb_array_elements(ov->'containers') c where c->>'containerId' = carretaA) = 1, 'pero sí la carreta de su grupo';
  perform pg_temp.expect_fail(format('select public.shared_ledger_list(%L,%L,%L,null)', cid, k3, ally), 'forbidden');

  -- Mesa redonda: Tula, Brok y un PNJ (vota el DM). Se elige editor del mapa.
  perform public.alliance_save(cid, dm, ally, 'Los del Umbral', 'Juntos', 1, 'mesa', 1000);
  perform public.alliance_member_set(cid, dm, null, ally, 'pnj:herrerox1', null, 'Herrero Belmor', 'miembro');
  pid := public.proposal_create(cid, k2, pc2, ally, 'editor', 'Que Brok edite el mapa', jsonb_build_object('editorKey', 'pc:' || pc2))->>'proposalId';
  r := public.proposal_vote(cid, k1, pid, 'pc:' || pc1, 'favor');
  assert r->>'status' = 'abierta', 'falta gente';
  perform pg_temp.expect_fail(format('select public.proposal_vote(%L,%L,%L,%L,%L)', cid, k1, pid, 'pnj:herrerox1', 'favor'), 'forbidden');  -- por el PNJ vota el DM
  r := public.proposal_vote(cid, k2, pid, 'pc:' || pc2, 'contra');
  assert r->>'status' = 'abierta', '1–1';
  r := public.proposal_vote(cid, dm, pid, 'pnj:herrerox1', 'favor');
  assert r->>'status' = 'aprobada', format('2 a favor, 1 en contra: %s', r->>'outcome');
  assert (select editor_key from agarias.alliances where alliance_id = ally) = 'pc:' || pc2, 'Brok es el editor';
  -- Empate → rechazada.
  pid := public.proposal_create(cid, k1, pc1, ally, 'texto', 'Pintar la sede de rojo')->>'proposalId';
  perform public.proposal_vote(cid, k1, pid, 'pc:' || pc1, 'favor');
  perform public.proposal_vote(cid, k2, pid, 'pc:' || pc2, 'contra');
  r := public.proposal_vote(cid, dm, pid, 'pnj:herrerox1', 'abstencion');
  assert r->>'status' = 'rechazada', 'el empate rechaza';

  -- El registro no se puede tocar: no hay función que lo haga, y los jugadores no tienen acceso directo a las tablas.
  assert not has_table_privilege('anon', 'agarias.shared_ledger', 'DELETE'), 'anon no borra el registro';
  assert not has_table_privilege('anon', 'agarias.shared_stacks', 'UPDATE'), 'anon no toca las pilas';

  -- Fusionar grupos: B entra en A con su carreta.
  perform public.group_delete(cid, dm, gb, ga);
  assert (select group_id from agarias.campaign_group_pcs where pc_id = pc4) = ga, 'Dora pasa al Grupo A';
  assert (select group_id from agarias.shared_containers where container_id = carretaB) = ga, 'con su carreta';

  raise notice 'alianzas_test: TODO OK';
end $$;

rollback;
