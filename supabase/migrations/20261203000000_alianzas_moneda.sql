-- AgSt 1.68 · Alianzas fase 2 (pantallas): shared_overview devuelve también la moneda
-- de la campaña (la de las fichas: D&D o Lord 100) para mostrar el Tesoro.
-- Requiere 20261202000000_alianzas.sql.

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

