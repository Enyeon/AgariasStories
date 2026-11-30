-- AgSt 1.60 · El nombre con el que un jugador entra en una campaña: hasta 30 caracteres
-- (antes 60). Sólo cambia la validación de las solicitudes nuevas: la columna
-- campaign_members.name conserva su CHECK de 60, así que los nombres que ya
-- existen siguen siendo válidos y no hay que tocar datos.

create or replace function public.campaign_join(campaign_id text, invite_code text, name text, role text default 'jugador')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  c agarias.campaigns;
  clean text := btrim(coalesce(name, ''));
  mid text := agarias.short_id();
  k text := agarias.token(24);
begin
  select * into c from agarias.campaigns t where t.id = campaign_join.campaign_id;
  if not found then perform agarias.fail('not_found'); end if;
  if c.invite_hash <> agarias.hash(invite_code) then perform agarias.fail('forbidden'); end if;
  if coalesce(role, '') not in ('jugador','observador') then perform agarias.fail('invalid'); end if;
  if char_length(clean) < 1 or char_length(clean) > 30 then perform agarias.fail('invalid'); end if;
  if (select count(*) from agarias.campaign_members m where m.campaign_id = c.id and m.status <> 'expulsado') >= 60 then
    perform agarias.fail('payload_too_large');
  end if;
  if (select count(*) from agarias.campaign_members m where m.campaign_id = c.id and m.status = 'pendiente') >= 20 then
    perform agarias.fail('rate_limited');
  end if;
  insert into agarias.campaign_members (campaign_id, member_id, key_hash, name, role)
  values (c.id, mid, agarias.hash(k), clean, campaign_join.role);
  return jsonb_build_object('id', c.id, 'name', c.name, 'memberId', mid, 'key', k, 'role', campaign_join.role, 'status', 'pendiente');
end $$;
