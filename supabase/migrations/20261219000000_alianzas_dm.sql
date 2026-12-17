-- AgSt 2.53 · Herramientas del DM en las Alianzas.
--
--   alliance_treasury_adjust: el DM agrega (o quita) monedas del Tesoro sin que
--     salgan de ninguna ficha (botín, recompensas, multas…).
--   alliance_level_up: el DM sube la Alianza un nivel y, si quiere, cobra el
--     coste del Tesoro en la misma transacción.
-- Las dos son idempotentes por request_id y quedan en el registro.

create or replace function public.alliance_treasury_adjust(campaign_id text, dm_key text, request_id text, alliance_id text,
                                                          amount_cp bigint, reason text default '')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  why text := left(regexp_replace(btrim(coalesce(reason, '')), '\s+', ' ', 'g'), 120);
  have bigint;
  res jsonb;
begin
  if done is not null then return done; end if;
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or amount_cp is null or amount_cp = 0 or abs(amount_cp) > 1000000000000 then
    perform agarias.fail('invalid');
  end if;
  select * into ally from agarias.alliances x
   where x.campaign_id = alliance_treasury_adjust.campaign_id and x.alliance_id = alliance_treasury_adjust.alliance_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  have := ally.treasury_cp + amount_cp;
  if have < 0 then perform agarias.fail('insufficient'); end if;
  update agarias.alliances x set treasury_cp = have, updated_at = now()
   where x.campaign_id = alliance_treasury_adjust.campaign_id and x.alliance_id = alliance_treasury_adjust.alliance_id;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), 'DM', case when amount_cp > 0 then 'dm_dinero_entra' else 'dm_dinero_sale' end,
          abs(amount_cp),
          'El DM ' || case when amount_cp > 0 then 'agregó ' else 'quitó ' end || abs(amount_cp) || ' pc ' ||
          case when amount_cp > 0 then 'al' else 'del' end || ' Tesoro' || case when why <> '' then ' (' || why || ')' else '' end || '.',
          '{}'::jsonb);
  res := jsonb_build_object('treasuryCp', have);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/** Sube UN nivel (level tiene que ser el actual + 1). cost_cp > 0 se cobra del Tesoro. */
create or replace function public.alliance_level_up(campaign_id text, dm_key text, request_id text, alliance_id text,
                                                   level int, cost_cp bigint default 0)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  res jsonb;
begin
  if done is not null then return done; end if;
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or level is null or level not between 2 and 10
     or cost_cp is null or cost_cp < 0 or cost_cp > 1000000000000 then
    perform agarias.fail('invalid');
  end if;
  select * into ally from agarias.alliances x
   where x.campaign_id = alliance_level_up.campaign_id and x.alliance_id = alliance_level_up.alliance_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  -- Otro dispositivo ya la subió (o la cambió): no se sube dos veces.
  if ally.level <> level - 1 then perform agarias.fail('conflict'); end if;
  if ally.treasury_cp < cost_cp then perform agarias.fail('insufficient'); end if;
  update agarias.alliances x set level = alliance_level_up.level, treasury_cp = x.treasury_cp - cost_cp,
         updated_at = now(), revision = x.revision + 1
   where x.campaign_id = alliance_level_up.campaign_id and x.alliance_id = alliance_level_up.alliance_id
  returning * into ally;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), 'DM', 'nivel', nullif(cost_cp, 0),
          'La Alianza sube al nivel ' || level ||
          case when cost_cp > 0 then ': se pagaron ' || cost_cp || ' pc del Tesoro.' else '.' end,
          jsonb_build_object('level', level));
  res := jsonb_build_object('level', ally.level, 'treasuryCp', ally.treasury_cp, 'revision', ally.revision);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

do $$
begin
  execute 'revoke all on function public.alliance_treasury_adjust(text,text,text,text,bigint,text) from public';
  execute 'revoke all on function public.alliance_level_up(text,text,text,text,int,bigint) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.alliance_treasury_adjust(text,text,text,text,bigint,text) to anon, authenticated';
    execute 'grant execute on function public.alliance_level_up(text,text,text,text,int,bigint) to anon, authenticated';
  end if;
end $$;
