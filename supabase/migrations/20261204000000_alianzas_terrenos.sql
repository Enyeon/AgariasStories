-- AgSt 1.70 · Alianzas fase 4: terrenos de las Alianzas.
-- Requiere 20261202000000_alianzas.sql y 20261203000000_alianzas_moneda.sql.
--
--   · land_claims: qué terrenos son de qué Alianza. El nombre de la Alianza que ocupa
--     un terreno lo ven todos los de la campaña (decisión del DM); lo demás, sólo sus miembros.
--   · alliance_land_buy: compra con el Tesoro, en una transacción, respetando el límite
--     de terrenos por nivel (Manual de Gremios: 0,1,1,2,3,4,5,6,7,9) y que nadie lo tenga
--     ya (ni otra Alianza ni un personaje en el mundo de la Tienda). En modo Líder compran
--     el Líder o un administrador; en Mesa redonda se vota (propuesta «terreno»).
--   · Límite aceptado: el precio lo calcula la app (tabla del Manual + regateo); queda en
--     el registro de la Alianza para que el DM lo vea.

create table if not exists agarias.land_claims (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  plot_id text not null check (plot_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  alliance_id text not null,
  price_cp bigint not null default 0 check (price_cp >= 0),
  plot jsonb not null default '{}'::jsonb check (jsonb_typeof(plot) = 'object' and octet_length(plot::text) <= 4000),
  claimed_at timestamptz not null default now(),
  primary key (campaign_id, plot_id),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade
);
alter table agarias.land_claims enable row level security;

alter table agarias.alliance_proposals drop constraint if exists alliance_proposals_kind_check;
alter table agarias.alliance_proposals add constraint alliance_proposals_kind_check
  check (kind in ('retiro','dinero','editor','texto','terreno'));

/** Terrenos que puede tener una Alianza según su nivel. */
create or replace function agarias.land_max(lvl int)
returns int language sql immutable set search_path = pg_catalog as $$
  select (array[0,1,1,2,3,4,5,6,7,9])[greatest(1, least(10, coalesce(lvl, 1)))]
$$;

/** Compra efectiva (sin comprobar quién llama: eso lo hacen las funciones públicas). */
create or replace function agarias.land_buy_exec(camp text, ally_id text, plot_key text, price bigint, info jsonb, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances;
  owned int;
  name text := left(coalesce(nullif(info->>'name', ''), plot_key), 120);
begin
  if plot_key !~ '^[A-Za-z0-9_-]{1,64}$' or price is null or price < 0 or price > 1000000000000 then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if exists (select 1 from agarias.land_claims l where l.campaign_id = camp and l.plot_id = plot_key) then perform agarias.fail('taken'); end if;
  if exists (select 1 from agarias.shop_markets m where m.campaign_id = camp
               and nullif(m.world->'estate'->'properties'->plot_key->>'owner', '') is not null) then perform agarias.fail('taken'); end if;
  select count(*) into owned from agarias.land_claims l where l.campaign_id = camp and l.alliance_id = ally_id;
  if owned >= agarias.land_max(ally.level) then perform agarias.fail('level_limit'); end if;
  if ally.treasury_cp < price then perform agarias.fail('insufficient'); end if;
  update agarias.alliances t set treasury_cp = t.treasury_cp - price, updated_at = now() where t.campaign_id = camp and t.alliance_id = ally_id;
  insert into agarias.land_claims (campaign_id, plot_id, alliance_id, price_cp, plot) values (camp, plot_key, ally_id, price, coalesce(info, '{}'::jsonb));
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, amount_cp, text, data)
  values (camp, ally_id, agarias.world_day(camp), member, pc, left(actor, 80), 'terreno', name, price,
          left(actor || ' compró «' || name || '» para la Alianza por ' || price || ' pc.', 500), jsonb_build_object('plotId', plot_key));
  return jsonb_build_object('plotId', plot_key, 'allianceId', ally_id, 'priceCp', price, 'pending', null);
end $$;

/** Terrenos ocupados por Alianzas (todos los de la campaña ven el nombre de la Alianza). */
create or replace function public.land_claims_list(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare a jsonb := agarias.active_actor(campaign_id, key);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('plotId', l.plot_id, 'allianceId', l.alliance_id, 'label', x.name))
    from agarias.land_claims l join agarias.alliances x on x.campaign_id = l.campaign_id and x.alliance_id = l.alliance_id
   where l.campaign_id = land_claims_list.campaign_id), '[]'::jsonb);
end $$;

/**
 * Comprar un terreno para la Alianza con su Tesoro.
 * Modo Líder: el Líder o un administrador. Mesa redonda: crea una propuesta «terreno».
 */
create or replace function public.alliance_land_buy(campaign_id text, key text, request_id text, pc_id text, alliance_id text,
                                                    plot_id text, price_cp bigint, plot jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  ally agarias.alliances;
  m agarias.alliance_members;
  pid text;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_land_buy.campaign_id and t.alliance_id = alliance_land_buy.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  if a->>'role' = 'dm' then
    res := agarias.land_buy_exec(campaign_id, alliance_id, plot_id, price_cp, plot, 'DM', pc_id, null);
  else
    p := agarias.acting_pc(campaign_id, a, pc_id);
    who := agarias.pc_name(p);
    m := agarias.alliance_member(campaign_id, alliance_id, pc_id);
    if m.member_key is null then perform agarias.fail('forbidden'); end if;
    if ally.government = 'mesa' then
      if exists (select 1 from agarias.land_claims l where l.campaign_id = alliance_land_buy.campaign_id and l.plot_id = alliance_land_buy.plot_id) then perform agarias.fail('taken'); end if;
      if (select count(*) from agarias.land_claims l where l.campaign_id = alliance_land_buy.campaign_id and l.alliance_id = ally.alliance_id) >= agarias.land_max(ally.level) then
        perform agarias.fail('level_limit');
      end if;
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, alliance_id, m.member_key, 'terreno',
              left(who || ' propone comprar «' || coalesce(plot->>'name', plot_id) || '»', 160),
              jsonb_build_object('pcId', pc_id, 'plotId', plot_id, 'priceCp', price_cp, 'valueCp', price_cp, 'plot', coalesce(plot, '{}'::jsonb)),
              agarias.world_day(campaign_id) + 3);
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, amount_cp, text, data)
      values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, who, 'propuesta', price_cp,
              left(who || ' propone comprar «' || coalesce(plot->>'name', plot_id) || '» (se vota).', 500), jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid);
    elsif m.role in ('lider','admin') then
      res := agarias.land_buy_exec(campaign_id, alliance_id, plot_id, price_cp, plot, who, pc_id, a->>'memberId');
    else
      perform agarias.fail('forbidden');
    end if;
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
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


create or replace function public.shared_overview(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  my_pcs text[];
  my_groups text[];
  my_allies text[];
begin
  select coalesce(array_agg(t.pc_id), '{}') into my_pcs from agarias.campaign_characters t
   where t.campaign_id = shared_overview.campaign_id and t.member_id = a->>'memberId' and t.status = 'activo';
  if is_dm then
    select coalesce(array_agg(g.group_id), '{}') into my_groups from agarias.campaign_groups g where g.campaign_id = shared_overview.campaign_id;
    select coalesce(array_agg(x.alliance_id), '{}') into my_allies from agarias.alliances x where x.campaign_id = shared_overview.campaign_id;
  else
    select coalesce(array_agg(distinct g.group_id), '{}') into my_groups from agarias.campaign_group_pcs g
     where g.campaign_id = shared_overview.campaign_id and g.pc_id = any (my_pcs);
    select coalesce(array_agg(distinct m.alliance_id), '{}') into my_allies from agarias.alliance_members m
     where m.campaign_id = shared_overview.campaign_id and m.pc_id = any (my_pcs) and m.left_at is null;
  end if;
  return jsonb_build_object(
    'isDm', is_dm,
    'day', agarias.world_day(campaign_id),
    'myPcs', to_jsonb(my_pcs),
    -- Moneda de la campaña (la de las fichas): D&D o Lord 100.
    'coinSystem', coalesce((select t.document->'character'->'equipment'->'coins'->>'system' from agarias.campaign_characters t
                             where t.campaign_id = shared_overview.campaign_id and t.status = 'activo'
                             order by (t.pc_id = any (my_pcs)) desc, t.created_at limit 1), 'dnd'),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('groupId', g.group_id, 'name', g.name, 'color', g.color, 'treasuryCp', g.treasury_cp,
        'pcs', coalesce((select jsonb_agg(gp.pc_id) from agarias.campaign_group_pcs gp where gp.campaign_id = g.campaign_id and gp.group_id = g.group_id), '[]'::jsonb))
        order by g.name) from agarias.campaign_groups g where g.campaign_id = shared_overview.campaign_id and g.group_id = any (my_groups)), '[]'::jsonb),
    'alliances', coalesce((select jsonb_agg(jsonb_build_object('allianceId', x.alliance_id, 'name', x.name, 'motto', x.motto, 'emblem', x.emblem,
        'level', x.level, 'government', x.government, 'editorKey', x.editor_key, 'approvalCp', x.approval_cp, 'treasuryCp', x.treasury_cp,
        'revision', x.revision,
        'members', coalesce((select jsonb_agg(jsonb_build_object('memberKey', m.member_key, 'pcId', m.pc_id, 'npcName', m.npc_name, 'role', m.role,
            'perms', to_jsonb(m.perms), 'votes', m.votes, 'name', coalesce(m.npc_name, (select agarias.pc_name(c) from agarias.campaign_characters c where c.campaign_id = m.campaign_id and c.pc_id = m.pc_id))))
            from agarias.alliance_members m where m.campaign_id = x.campaign_id and m.alliance_id = x.alliance_id and m.left_at is null), '[]'::jsonb),
        'lands', coalesce((select jsonb_agg(jsonb_build_object('plotId', l.plot_id, 'priceCp', l.price_cp, 'plot', l.plot, 'claimedAt', l.claimed_at) order by l.claimed_at)
            from agarias.land_claims l where l.campaign_id = x.campaign_id and l.alliance_id = x.alliance_id), '[]'::jsonb),
        'proposals', coalesce((select jsonb_agg(agarias.proposal_json(pr) order by pr.created_at desc) from agarias.alliance_proposals pr
            where pr.campaign_id = x.campaign_id and pr.alliance_id = x.alliance_id and (pr.status = 'abierta' or pr.resolved_at > now() - interval '14 days')), '[]'::jsonb))
        order by x.name) from agarias.alliances x where x.campaign_id = shared_overview.campaign_id and x.alliance_id = any (my_allies)), '[]'::jsonb),
    'containers', coalesce((select jsonb_agg(jsonb_build_object('containerId', c.container_id, 'allianceId', c.alliance_id, 'groupId', c.group_id,
        'kind', c.kind, 'name', c.name, 'slotsItems', c.slots_items, 'slotsWeapons', c.slots_weapons, 'accepts', to_jsonb(c.accepts),
        'used', agarias.slots_used(c.campaign_id, c.container_id),
        'stacks', coalesce((select jsonb_agg(jsonb_build_object('stackId', s.stack_id, 'item', s.item, 'cat', s.cat, 'slot', s.slot,
            'perSlot', s.per_slot, 'qty', s.qty, 'unitCp', s.unit_cp) order by s.cat, s.item->>'name')
            from agarias.shared_stacks s where s.campaign_id = c.campaign_id and s.container_id = c.container_id), '[]'::jsonb))
        order by c.name) from agarias.shared_containers c where c.campaign_id = shared_overview.campaign_id
          and (c.alliance_id = any (my_allies) or c.group_id = any (my_groups))), '[]'::jsonb));
end $$;


do $$
declare f text;
begin
  foreach f in array array['land_claims_list(text,text)', 'alliance_land_buy(text,text,text,text,text,text,bigint,jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
