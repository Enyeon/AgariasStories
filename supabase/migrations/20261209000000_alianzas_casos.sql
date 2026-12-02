-- AgSt 1.77 · Alianzas fase 11 (pruebas de punta a punta): arreglos que aparecieron.
-- Requiere las migraciones de Alianzas 20261202 … 20261208.
--
--   · Las cuentas del mes (people_settle) calculaban las viviendas antes de terminar las obras
--     del mismo día: una Casa recién acabada no contaba hasta la siguiente visita, y no llegaba
--     la familia. Ahora primero se terminan las obras que tocaba.

/**
 * Cobra y paga los meses que pasaron (como mucho 12 de una vez) y propone llegadas de familias
 * si hay viviendas libres. Devuelve la Alianza actualizada.
 */
create or replace function agarias.people_settle(camp text, ally_id text)
returns agarias.alliances language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances;
  cat jsonb := agarias.people_catalog();
  mes int := (cat->>'mes')::int;
  today int := coalesce(agarias.world_day(camp), 0);
  periods int;
  i int;
  month int;
  tax bigint;
  prod bigint;
  pay bigint;
  income bigint;
  paid_debt bigint;
  faltan bigint;
  gone int;
  free int;
  n int;
  fam text;
begin
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  -- Primero terminan las obras que tocaba: una casa recién acabada ya da viviendas este mes (1.77).
  perform agarias.site_settle(camp, l.plot_id) from agarias.land_claims l where l.campaign_id = camp and l.alliance_id = ally_id;
  if ally.people_day is null or ally.people_day > today then
    update agarias.alliances t set people_day = today where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
  end if;
  periods := least(12, (today - ally.people_day) / mes);
  for i in 1 .. periods loop
    month := ally.people_day / mes + i;
    tax := agarias.people_tax(camp, ally_id, ally.reputation);
    select coalesce(sum(agarias.people_output(p, month)), 0), coalesce(sum(p.salary_cp), 0) into prod, pay
      from agarias.alliance_people p where p.campaign_id = camp and p.alliance_id = ally_id and p.status = 'activo';
    income := tax + prod;
    paid_debt := least(ally.debt_cp, income);
    income := income - paid_debt;
    faltan := greatest(0, pay - (ally.treasury_cp + income));
    gone := 0;
    if faltan > 0 then
      -- Sin dinero para todos: los contratados se van; los reclutas esperan (la Alianza se endeuda).
      update agarias.alliance_people p set status = 'se_fue', left_day = today
       where p.campaign_id = camp and p.alliance_id = ally_id and p.status = 'activo' and p.kind = 'contratado';
      get diagnostics gone = row_count;
    end if;
    update agarias.alliances t set treasury_cp = greatest(0, t.treasury_cp + income - pay),
           debt_cp = t.debt_cp - paid_debt + faltan, updated_at = now()
     where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, amount_cp, text, data)
    values (camp, ally_id, ally.people_day + i * mes, 'Alianza', 'mes', income - pay,
            left('Cuentas del mes: impuestos ' || tax || ' pc, producción ' || prod || ' pc, salarios ' || pay || ' pc'
                 || case when paid_debt > 0 then ', se pagaron ' || paid_debt || ' pc de deuda' else '' end
                 || case when faltan > 0 then '; faltaron ' || faltan || ' pc (deuda)' else '' end
                 || case when gone > 0 then '; ' || gone || ' contratado' || case when gone = 1 then ' se fue' else 's se fueron' end || ' sin cobrar' else '' end || '.', 500),
            jsonb_build_object('tax', tax, 'production', prod, 'salaries', pay, 'debtPaid', paid_debt, 'short', faltan));
  end loop;
  if periods > 0 then
    update agarias.alliances t set people_day = t.people_day + periods * mes where t.campaign_id = camp and t.alliance_id = ally_id returning * into ally;
    -- Viviendas libres: una familia quiere establecerse (la acepta el Líder o un administrador).
    free := agarias.people_capacity(camp, ally_id) - agarias.people_occupants(camp, ally_id);
    if free >= (cat->'llegada'->>'minLibre')::int and ally.reputation not in ('hostil')
       and not exists (select 1 from agarias.alliance_events e where e.campaign_id = camp and e.alliance_id = ally_id and e.kind = 'llegada' and e.status in ('oculto','abierto')) then
      n := least(free, (cat->'llegada'->>'max')::int, 2 + (((hashtext(ally_id || ':' || ally.people_day)::bigint % 4) + 4) % 4)::int);
      fam := cat->'familias'->>((((hashtext(ally_id || ':f:' || ally.people_day)::bigint % jsonb_array_length(cat->'familias')) + jsonb_array_length(cat->'familias')) % jsonb_array_length(cat->'familias'))::int);
      insert into agarias.alliance_events (campaign_id, event_id, alliance_id, kind, icon, title, body, decide, status, effects, day)
      values (camp, agarias.short_id(), ally_id, 'llegada', '🏡', 'La familia ' || fam || ' quiere establecerse',
              'Son ' || n || '. Han oído que en los terrenos de la Alianza hay casas libres y quieren quedarse. Pagarán impuestos como habitantes.',
              'alianza', 'abierto', jsonb_build_object('aceptar', jsonb_build_object('habitantes', n, 'familia', fam), 'rechazar', '{}'::jsonb), today);
    end if;
  end if;
  return ally;
end $$;
