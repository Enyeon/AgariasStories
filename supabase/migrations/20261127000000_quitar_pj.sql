-- Stories of Agarias · Quitar un PJ de la campaña (AgSt 1.46).
--
-- Requiere 20261118000000_campanas_jugadores.sql. Aditivo e idempotente.
--
-- Hasta ahora el DM sólo podía DESVINCULAR un PJ (sigue en la lista, se puede
-- volver a vincular). QUITAR borra la copia de la campaña:
--   - desaparece de la lista de personajes y de la Tienda de la campaña;
--   - el registro conserva sus entradas (son historia de la mesa);
--   - la ficha original del jugador, en su dispositivo, no se toca.

create or replace function public.pc_remove(campaign_id text, dm_key text, pc_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare p agarias.campaign_characters;
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  delete from agarias.campaign_characters t
   where t.campaign_id = pc_remove.campaign_id and t.pc_id = pc_remove.pc_id
   returning * into p;
  if not found then perform agarias.fail('not_found'); end if;
  perform agarias.log_event(p.campaign_id, p.pc_id, p.member_id, 'sistema', 'pj',
    coalesce(p.summary->>'name', 'Un PJ') || ' ya no está en la campaña.', '{}'::jsonb, 'publico');
  return jsonb_build_object('pcId', p.pc_id, 'deleted', true);
end $$;

do $$
begin
  execute 'revoke all on function public.pc_remove(text,text,text) from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.pc_remove(text,text,text) to anon, authenticated';
  end if;
end $$;
