-- AgSt 1.73 · Alianzas fase 7: «Organizar» (mover pilas entre inventarios compartidos).
-- Requiere 20261202000000_alianzas.sql.
--
--   · container_move: mueve pilas de un inventario a otro del MISMO dueño (la misma Alianza o
--     el mismo grupo). Hace falta el permiso «organizar» en los dos (en un grupo, ser del grupo).
--     El DM puede mover entre dueños distintos (p. ej. de la carreta del grupo a la Sede).
--     Respeta lo que acepta el inventario de destino y sus casillas. Todo en una transacción,
--     idempotente con request_id, y queda en el registro de sólo añadir.

create or replace function public.container_move(campaign_id text, key text, request_id text, pc_id text,
                                                 from_id text, to_id text, lines jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  src agarias.shared_containers;
  dst agarias.shared_containers;
  line jsonb;
  st agarias.shared_stacks;
  n int;
  who text := 'DM';
  used jsonb;
  moved jsonb := '[]'::jsonb;
  label text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or from_id = to_id or jsonb_typeof(lines) <> 'array'
     or jsonb_array_length(lines) not between 1 and 50 then perform agarias.fail('invalid'); end if;
  select * into src from agarias.shared_containers x where x.campaign_id = container_move.campaign_id and x.container_id = from_id;
  if not found then perform agarias.fail('not_found'); end if;
  select * into dst from agarias.shared_containers x where x.campaign_id = container_move.campaign_id and x.container_id = to_id;
  if not found then perform agarias.fail('not_found'); end if;
  if a->>'role' <> 'dm' then
    who := agarias.pc_name(agarias.acting_pc(campaign_id, a, pc_id));
    if src.alliance_id is distinct from dst.alliance_id or src.group_id is distinct from dst.group_id then perform agarias.fail('forbidden'); end if;
  end if;
  if not agarias.can_use(campaign_id, a, pc_id, src, 'organizar') or not agarias.can_use(campaign_id, a, pc_id, dst, 'organizar') then
    perform agarias.fail('forbidden');
  end if;
  for line in select l from jsonb_array_elements(lines) l loop
    select * into st from agarias.shared_stacks s
     where s.campaign_id = container_move.campaign_id and s.container_id = src.container_id and s.stack_id = (line->>'stackId')::bigint
     for update;
    if not found then perform agarias.fail('not_found'); end if;
    n := (line->>'qty')::int;
    if n is null or n < 1 or n > st.qty then perform agarias.fail('invalid'); end if;
    if dst.accepts is not null and not st.cat = any (dst.accepts) then perform agarias.fail('not_accepted'); end if;
    if n = st.qty then
      delete from agarias.shared_stacks s where s.stack_id = st.stack_id;
    else
      update agarias.shared_stacks s set qty = s.qty - n, updated_at = now() where s.stack_id = st.stack_id;
    end if;
    insert into agarias.shared_stacks as s (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
    values (container_move.campaign_id, dst.container_id, st.stack_key, st.item, st.cat, st.slot, st.per_slot, n, st.unit_cp)
    on conflict on constraint shared_stacks_key do update
      set qty = s.qty + excluded.qty, unit_cp = greatest(s.unit_cp, excluded.unit_cp), updated_at = now();
    label := coalesce(st.item->>'name', 'Objeto');
    moved := moved || jsonb_build_object('name', label, 'qty', n);
    perform agarias.shared_log(campaign_id, dst, null, null, a, pc_id, who, 'organizar', label, n, null,
      who || ' movió ' || n || ' × ' || label || ' de «' || src.name || '» a «' || dst.name || '».', jsonb_build_object('from', src.container_id));
    if src.alliance_id is distinct from dst.alliance_id or src.group_id is distinct from dst.group_id then
      perform agarias.shared_log(campaign_id, src, null, null, a, pc_id, who, 'organizar', label, n, null,
        who || ' sacó ' || n || ' × ' || label || ' de «' || src.name || '» hacia «' || dst.name || '».', jsonb_build_object('to', dst.container_id));
    end if;
  end loop;
  used := agarias.slots_used(campaign_id, dst.container_id);
  if (used->>'objeto')::int > dst.slots_items or (used->>'arma')::int > dst.slots_weapons then perform agarias.fail('full'); end if;
  res := jsonb_build_object('moved', moved, 'pending', null, 'slots', used);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

revoke all on function public.container_move(text,text,text,text,text,text,jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.container_move(text,text,text,text,text,text,jsonb) to anon, authenticated;
  end if;
end $$;
