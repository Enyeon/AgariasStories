-- AgSt 1.66 · Nombres largos: el DM corrige el nombre de un jugador de su campaña.
-- Mismas reglas que al unirse (1–30 caracteres, sin espacios de más). Los nombres
-- antiguos de hasta 60 siguen siendo válidos (la columna conserva su CHECK); la app
-- los marca con «⚠️ Nombre largo» para que el DM los corrija con esta función.
-- Queda en el registro de la campaña («Ana ahora se llama Anita»).

create or replace function public.member_rename(campaign_id text, dm_key text, member_id text, name text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  m agarias.campaign_members;
  clean text := regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g');
  before text;
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if char_length(clean) < 1 or char_length(clean) > 30 then perform agarias.fail('invalid'); end if;
  select * into m from agarias.campaign_members t
   where t.campaign_id = member_rename.campaign_id and t.member_id = member_rename.member_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  before := m.name;
  if before = clean then
    return jsonb_build_object('memberId', m.member_id, 'name', m.name, 'role', m.role, 'status', m.status);
  end if;
  update agarias.campaign_members t set name = clean, updated_at = now()
   where t.campaign_id = m.campaign_id and t.member_id = m.member_id returning * into m;
  perform agarias.log_event(m.campaign_id, null, m.member_id, 'sistema', 'miembro',
    before || ' ahora se llama ' || clean || '.', '{}'::jsonb, 'publico');
  return jsonb_build_object('memberId', m.member_id, 'name', m.name, 'role', m.role, 'status', m.status);
end $$;

revoke all on function public.member_rename(text, text, text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.member_rename(text, text, text, text) to anon, authenticated;
  end if;
end $$;
