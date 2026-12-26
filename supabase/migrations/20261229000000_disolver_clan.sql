-- AgSt 2.80: disolver un Clan (tabla agarias.alliances). Sólo el DM.
--
-- Se borra el Clan con lo suyo: miembros, Tesoro, inventarios compartidos y lo
-- que contienen, terrenos (quedan libres en la Tienda) con sus construcciones,
-- reclutas y contratados, acontecimientos y propuestas. Las misiones gremiales
-- pierden ese destinatario. El registro de movimientos (shared_ledger) se
-- conserva, con una última línea que lo cuenta.
--
-- Lo que es de los jugadores no se pierde: si quedan muebles o vehículos de
-- sus fichas colocados en el Clan, falla con «in_use» y hay que recogerlos
-- antes. Para evitar un borrado por error, hay que escribir el nombre.

create or replace function public.alliance_dissolve(campaign_id text, dm_key text, alliance_id text, confirm_name text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  x agarias.alliances;
  n_inv int;
  n_items int := 0;
  n_plots int;
  n_people int;
begin
  if agarias.role_for(campaign_id, dm_key) is distinct from 'dm' then perform agarias.fail('forbidden'); end if;
  select * into x from agarias.alliances t
   where t.campaign_id = alliance_dissolve.campaign_id and t.alliance_id = alliance_dissolve.alliance_id
   for update;
  if not found then perform agarias.fail('not_found'); end if;
  if lower(regexp_replace(btrim(coalesce(confirm_name, '')), '\s+', ' ', 'g')) <> lower(x.name) then perform agarias.fail('invalid'); end if;
  if exists (select 1 from agarias.shared_containers c
              where c.campaign_id = alliance_dissolve.campaign_id and c.alliance_id = alliance_dissolve.alliance_id and c.mueble is not null) then
    perform agarias.fail('in_use');
  end if;

  select count(*) into n_inv from agarias.shared_containers c where c.campaign_id = alliance_dissolve.campaign_id and c.alliance_id = alliance_dissolve.alliance_id;
  select count(*) into n_plots from agarias.land_claims l where l.campaign_id = alliance_dissolve.campaign_id and l.alliance_id = alliance_dissolve.alliance_id;
  select count(*) into n_people from agarias.alliance_people p where p.campaign_id = alliance_dissolve.campaign_id and p.alliance_id = alliance_dissolve.alliance_id;

  insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
  values (alliance_dissolve.campaign_id, alliance_dissolve.alliance_id, agarias.world_day(alliance_dissolve.campaign_id), 'DM', 'clan_disuelto',
          nullif(x.treasury_cp, 0),
          left('El DM disolvió el Clan «' || x.name || '».', 500),
          jsonb_build_object('name', x.name, 'level', x.level, 'treasuryCp', x.treasury_cp, 'inventarios', n_inv, 'terrenos', n_plots, 'personas', n_people));

  -- Las tablas que cuelgan del Clan se van en cascada (miembros, inventarios,
  -- terrenos → construcciones, población, acontecimientos, propuestas, destinos).
  delete from agarias.alliances t where t.campaign_id = alliance_dissolve.campaign_id and t.alliance_id = alliance_dissolve.alliance_id;

  return jsonb_build_object('ok', true, 'name', x.name, 'treasuryCp', x.treasury_cp, 'inventarios', n_inv, 'terrenos', n_plots, 'personas', n_people);
end $$;

do $$
begin
  execute 'revoke all on function public.alliance_dissolve(text,text,text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.alliance_dissolve(text,text,text,text) to anon, authenticated';
  end if;
end $$;

notify pgrst, 'reload schema';
