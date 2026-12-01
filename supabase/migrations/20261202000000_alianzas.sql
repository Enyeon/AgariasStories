-- AgSt 1.67 · Alianzas de jugadores, grupos de la campaña e inventarios compartidos (Fase 1: datos).
--
-- Decisiones del DM (claude/gremios-propuesta.md):
--   · Grupos: el DM separa a los PERSONAJES de la campaña en grupos (un PJ, un grupo).
--   · Alianza (no «Gremio»: ése es la institución NPC de Lord 100): la crea el DM;
--     puede tener PJ de varios grupos y PNJ con voto. Gobierno: «lider» o «mesa»
--     (Mesa redonda: se vota a favor / en contra / abstención; el DM vota por los PNJ).
--   · Inventarios compartidos por CASILLAS (tipo Minecraft): casillas de objetos y
--     casillas de armas; pilas de hasta ×100 según la categoría del objeto.
--   · Visibilidad: el inventario de una Alianza lo ven sus miembros (de cualquier
--     grupo); el de un grupo, sólo ese grupo. El DM lo ve todo. Nunca se cruzan.
--   · Todo lo depositado lo puede sacar cualquiera que comparta el inventario; por
--     encima del valor que fija el DM hace falta aprobación (Líder/administradores o
--     votación en Mesa redonda).
--
-- Integridad (problemas 9 y 10 de la propuesta):
--   · Cada movimiento es UNA transacción en el servidor: quita de la ficha del PJ
--     (campaign_characters.document), agrega al inventario y escribe el registro.
--   · Cada movimiento lleva request_id: si el cliente reintenta, se devuelve el mismo
--     resultado sin repetirlo.
--   · La ficha sube de revisión y se devuelve: el dispositivo queda al día.
--   · El registro (alliance_ledger) sólo admite INSERT: no hay función que lo edite o borre.
--
-- Límite aceptado: la categoría y el valor por unidad de lo depositado los calcula
-- la app (catálogo). Declarar mal una categoría no crea objetos ni dinero; queda en
-- el registro con el nombre real del objeto.

-- ─────────────────────────── tablas ───────────────────────────

create table if not exists agarias.campaign_groups (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  group_id text not null check (group_id ~ '^[a-z0-9]{6,24}$'),
  name text not null check (char_length(name) between 1 and 40),
  color text not null default '' check (char_length(color) <= 16),
  treasury_cp bigint not null default 0 check (treasury_cp >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, group_id)
);
alter table agarias.campaign_groups enable row level security;

create table if not exists agarias.campaign_group_pcs (
  campaign_id text not null,
  pc_id text not null,
  group_id text not null,
  primary key (campaign_id, pc_id),
  foreign key (campaign_id, group_id) references agarias.campaign_groups(campaign_id, group_id) on delete cascade,
  foreign key (campaign_id, pc_id) references agarias.campaign_characters(campaign_id, pc_id) on delete cascade
);
alter table agarias.campaign_group_pcs enable row level security;

create table if not exists agarias.alliances (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  alliance_id text not null check (alliance_id ~ '^[a-z0-9]{6,24}$'),
  name text not null check (char_length(name) between 1 and 40),
  motto text not null default '' check (char_length(motto) <= 120),
  emblem jsonb not null default '{}'::jsonb check (jsonb_typeof(emblem) = 'object' and octet_length(emblem::text) <= 2000),
  level int not null default 1 check (level between 1 and 10),
  government text not null default 'lider' check (government in ('lider','mesa')),
  -- Editor del mapa en Mesa redonda (elegido por votación); en modo Líder edita el Líder.
  editor_key text,
  -- Retiros por encima de este valor (pc) necesitan aprobación. 0 = nunca.
  approval_cp bigint not null default 0 check (approval_cp >= 0),
  treasury_cp bigint not null default 0 check (treasury_cp >= 0),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 20000),
  -- Terrenos, mapa, población, eventos (fases siguientes).
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 500000),
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, alliance_id)
);
alter table agarias.alliances enable row level security;

-- Miembros: PJ («pc:<pcId>») o PNJ («pnj:<id>», votan a través del DM).
create table if not exists agarias.alliance_members (
  campaign_id text not null,
  alliance_id text not null,
  member_key text not null check (member_key ~ '^(pc|pnj):[a-z0-9]{6,24}$'),
  pc_id text,
  npc_name text check (npc_name is null or char_length(npc_name) between 1 and 60),
  role text not null default 'miembro' check (role in ('lider','admin','miembro')),
  perms text[] not null default '{ver,depositar,retirar,dinero}',
  votes boolean not null default true,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (campaign_id, alliance_id, member_key),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade,
  check ((member_key like 'pc:%' and pc_id is not null) or (member_key like 'pnj:%' and npc_name is not null))
);
alter table agarias.alliance_members enable row level security;
create index if not exists alliance_members_pc on agarias.alliance_members (campaign_id, pc_id);

-- Inventarios compartidos: de una Alianza o de un grupo (nunca de los dos).
create table if not exists agarias.shared_containers (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  container_id text not null check (container_id ~ '^[a-z0-9]{6,24}$'),
  alliance_id text,
  group_id text,
  kind text not null check (kind in ('sede','casa','carreta','almacen','granero','herreria','otro')),
  name text not null check (char_length(name) between 1 and 60),
  slots_items int not null check (slots_items between 0 and 100000),
  slots_weapons int not null check (slots_weapons between 0 and 10000),
  accepts text[],                                   -- null = todo; si no, categorías admitidas
  created_at timestamptz not null default now(),
  primary key (campaign_id, container_id),
  check ((alliance_id is null) <> (group_id is null)),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade,
  foreign key (campaign_id, group_id) references agarias.campaign_groups(campaign_id, group_id) on delete cascade
);
alter table agarias.shared_containers enable row level security;

create table if not exists agarias.shared_stacks (
  campaign_id text not null,
  stack_id bigint generated always as identity primary key,
  container_id text not null,
  stack_key text not null,
  item jsonb not null check (jsonb_typeof(item) = 'object' and octet_length(item::text) <= 20000),
  cat text not null,
  slot text not null check (slot in ('objeto','arma')),
  per_slot int not null check (per_slot between 1 and 100),
  qty int not null check (qty between 1 and 1000000),
  unit_cp bigint not null default 0 check (unit_cp >= 0),
  updated_at timestamptz not null default now(),
  constraint shared_stacks_key unique (campaign_id, container_id, stack_key),
  foreign key (campaign_id, container_id) references agarias.shared_containers(campaign_id, container_id) on delete cascade
);
alter table agarias.shared_stacks enable row level security;

-- Registro de movimientos: SÓLO se inserta. Ninguna función lo modifica ni lo borra.
create table if not exists agarias.shared_ledger (
  id bigint generated always as identity primary key,
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  alliance_id text,
  group_id text,
  container_id text,
  at timestamptz not null default now(),
  day int,
  member_id text,
  pc_id text,
  actor text not null,
  action text not null check (action ~ '^[a-z_]{2,24}$'),
  item_name text,
  qty int,
  amount_cp bigint,
  text text not null check (char_length(text) between 1 and 500),
  data jsonb not null default '{}'::jsonb
);
alter table agarias.shared_ledger enable row level security;
create index if not exists shared_ledger_alliance on agarias.shared_ledger (campaign_id, alliance_id, id desc);
create index if not exists shared_ledger_group on agarias.shared_ledger (campaign_id, group_id, id desc);

-- Reintentos: el mismo request_id devuelve el mismo resultado.
create table if not exists agarias.shared_requests (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  request_id text not null check (request_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (campaign_id, request_id)
);
alter table agarias.shared_requests enable row level security;

-- Propuestas (aprobaciones del Líder o votaciones de la Mesa redonda).
create table if not exists agarias.alliance_proposals (
  campaign_id text not null,
  proposal_id text not null check (proposal_id ~ '^[a-z0-9]{6,24}$'),
  alliance_id text not null,
  author_key text not null,
  kind text not null check (kind in ('retiro','dinero','editor','texto')),
  title text not null check (char_length(title) between 1 and 160),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 20000),
  status text not null default 'abierta' check (status in ('abierta','aprobada','rechazada','cancelada','fallida')),
  deadline_day int,
  outcome text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (campaign_id, proposal_id),
  foreign key (campaign_id, alliance_id) references agarias.alliances(campaign_id, alliance_id) on delete cascade
);
alter table agarias.alliance_proposals enable row level security;

create table if not exists agarias.alliance_votes (
  campaign_id text not null,
  proposal_id text not null,
  voter_key text not null,
  vote text not null check (vote in ('favor','contra','abstencion')),
  cast_by text not null,
  at timestamptz not null default now(),
  primary key (campaign_id, proposal_id, voter_key),
  foreign key (campaign_id, proposal_id) references agarias.alliance_proposals(campaign_id, proposal_id) on delete cascade
);
alter table agarias.alliance_votes enable row level security;

-- ─────────────────────────── reglas (las mismas que domain/alianzas/casillas.js) ───────────────────────────

/** Casilla y tamaño de pila de un objeto según su categoría (y si está gastado o es único). */
create or replace function agarias.slot_rule(cat text, item jsonb, out slot text, out per_slot int)
language plpgsql immutable set search_path = pg_catalog as $$
begin
  slot := case when cat = 'arma' then 'arma' else 'objeto' end;
  per_slot := case
    when cat in ('arma','armadura','herramienta','magico') then 1
    when cat = 'equipo' then 10
    else 100 end;
  -- Lo gastado, lo forjado y lo sintonizable no se apila.
  if coalesce((item->>'wear')::numeric, 0) > 0 or item ? 'forja' or coalesce((item->>'requiresAttunement')::boolean, false) then
    per_slot := 1;
  end if;
end $$;

create or replace function agarias.valid_cat(cat text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select cat in ('arma','municion','armadura','herramienta','consumible','equipo','material','magico','tesoro','otro')
$$;

/** Lo que identifica una pila: el objeto sin cantidad ni estado de uso. */
create or replace function agarias.stack_key(item jsonb)
returns text language sql immutable set search_path = pg_catalog as $$
  select md5((item - 'quantity' - 'equipped' - 'attuned')::text)
$$;

/** Casillas usadas de un inventario → {objeto, arma}. */
create or replace function agarias.slots_used(camp text, cont text)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select jsonb_build_object(
    'objeto', coalesce(sum(case when slot = 'objeto' then (qty + per_slot - 1) / per_slot end), 0),
    'arma', coalesce(sum(case when slot = 'arma' then (qty + per_slot - 1) / per_slot end), 0))
  from agarias.shared_stacks where campaign_id = camp and container_id = cont
$$;

create or replace function agarias.world_day(camp text)
returns int language sql stable set search_path = pg_catalog, agarias as $$
  select nullif(world->>'day', '')::int from agarias.shop_markets where campaign_id = camp
$$;

/** Valores de las monedas de la ficha (D&D o Lord 100). */
create or replace function agarias.coin_values(coins jsonb)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select case when coins->>'system' = 'lord100'
    then '{"cp":1,"sp":10,"gp":1000,"pp":100000}'::jsonb
    else '{"cp":1,"sp":10,"gp":100,"pp":1000}'::jsonb end
$$;

create or replace function agarias.coins_cp(coins jsonb)
returns bigint language sql immutable set search_path = pg_catalog, agarias as $$
  select coalesce((coins->>'cp')::bigint, 0) * 1
       + coalesce((coins->>'sp')::bigint, 0) * (agarias.coin_values(coins)->>'sp')::bigint
       + coalesce((coins->>'gp')::bigint, 0) * (agarias.coin_values(coins)->>'gp')::bigint
       + coalesce((coins->>'pp')::bigint, 0) * (agarias.coin_values(coins)->>'pp')::bigint
$$;

-- ─────────────────────────── quién llama ───────────────────────────

/** El PJ con el que actúa quien llama (suyo y activo) o, si es el DM, cualquiera. */
create or replace function agarias.acting_pc(camp text, a jsonb, pc text)
returns agarias.campaign_characters language plpgsql stable set search_path = pg_catalog, agarias as $$
declare p agarias.campaign_characters;
begin
  select * into p from agarias.campaign_characters t where t.campaign_id = camp and t.pc_id = pc;
  if not found then perform agarias.fail('not_found'); end if;
  if a->>'role' = 'dm' then return p; end if;
  if a->>'role' <> 'jugador' or p.member_id is distinct from a->>'memberId' or p.status <> 'activo' then
    perform agarias.fail('forbidden');
  end if;
  return p;
end $$;

/** Miembro activo de una Alianza (o null). */
create or replace function agarias.alliance_member(camp text, ally text, pc text)
returns agarias.alliance_members language sql stable set search_path = pg_catalog, agarias as $$
  select * from agarias.alliance_members m
   where m.campaign_id = camp and m.alliance_id = ally and m.pc_id = pc and m.left_at is null
$$;

/**
 * ¿Puede el PJ hacer `perm` en el inventario? DM: siempre.
 * Alianza: miembro activo con ese permiso (el Líder, todos). Grupo: el PJ está en el grupo.
 */
create or replace function agarias.can_use(camp text, a jsonb, pc text, cont agarias.shared_containers, perm text)
returns boolean language plpgsql stable set search_path = pg_catalog, agarias as $$
declare m agarias.alliance_members;
begin
  if a->>'role' = 'dm' then return true; end if;
  if cont.group_id is not null then
    return exists (select 1 from agarias.campaign_group_pcs g where g.campaign_id = camp and g.pc_id = pc and g.group_id = cont.group_id)
       and perm <> 'administrar';
  end if;
  m := agarias.alliance_member(camp, cont.alliance_id, pc);
  if m.member_key is null then return false; end if;
  return m.role = 'lider' or perm = any (m.perms);
end $$;

/** ¿Decide sin aprobación? DM, o Líder/administrador en modo Líder. */
create or replace function agarias.can_approve(camp text, a jsonb, pc text, ally agarias.alliances)
returns boolean language plpgsql stable set search_path = pg_catalog, agarias as $$
declare m agarias.alliance_members;
begin
  if a->>'role' = 'dm' then return true; end if;
  if ally.government <> 'lider' then return false; end if;
  m := agarias.alliance_member(camp, ally.alliance_id, pc);
  return m.role in ('lider','admin');
end $$;

create or replace function agarias.shared_log(camp text, cont agarias.shared_containers, ally text, grp text, a jsonb, pc text,
                                              actor text, action text, item_name text, qty int, amount bigint, txt text, data jsonb default '{}'::jsonb)
returns void language sql set search_path = pg_catalog, agarias as $$
  insert into agarias.shared_ledger (campaign_id, alliance_id, group_id, container_id, day, member_id, pc_id, actor, action, item_name, qty, amount_cp, text, data)
  values (camp, coalesce(ally, cont.alliance_id), coalesce(grp, cont.group_id), cont.container_id, agarias.world_day(camp),
          a->>'memberId', pc, left(actor, 80), action, left(item_name, 120), qty, amount, left(txt, 500), coalesce(data, '{}'::jsonb))
$$;

create or replace function agarias.pc_name(p agarias.campaign_characters)
returns text language sql immutable set search_path = pg_catalog as $$
  select left(coalesce(nullif(p.summary->>'name', ''), nullif(p.document->'character'->'identity'->>'name', ''), 'Un PJ'), 60)
$$;

-- ─────────────────────────── grupos (DM) ───────────────────────────

create or replace function public.group_save(campaign_id text, dm_key text, group_id text, name text, color text default '')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  gid text := coalesce(nullif(group_id, ''), agarias.short_id());
  g agarias.campaign_groups;
  clean text := regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g');
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if char_length(clean) < 1 or char_length(clean) > 40 then perform agarias.fail('invalid'); end if;
  if (select count(*) from agarias.campaign_groups t where t.campaign_id = group_save.campaign_id) >= 12
     and not exists (select 1 from agarias.campaign_groups t where t.campaign_id = group_save.campaign_id and t.group_id = gid) then
    perform agarias.fail('payload_too_large');
  end if;
  insert into agarias.campaign_groups as t (campaign_id, group_id, name, color)
  values (group_save.campaign_id, gid, clean, left(coalesce(color, ''), 16))
  on conflict on constraint campaign_groups_pkey do update set name = excluded.name, color = excluded.color, updated_at = now()
  returning * into g;
  return jsonb_build_object('groupId', g.group_id, 'name', g.name, 'color', g.color);
end $$;

/** Pone un PJ en un grupo (o lo saca con group_id null). */
create or replace function public.group_assign(campaign_id text, dm_key text, pc_id text, group_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if not exists (select 1 from agarias.campaign_characters t where t.campaign_id = group_assign.campaign_id and t.pc_id = group_assign.pc_id) then
    perform agarias.fail('not_found');
  end if;
  delete from agarias.campaign_group_pcs t where t.campaign_id = group_assign.campaign_id and t.pc_id = group_assign.pc_id;
  if group_id is not null then
    if not exists (select 1 from agarias.campaign_groups t where t.campaign_id = group_assign.campaign_id and t.group_id = group_assign.group_id) then
      perform agarias.fail('not_found');
    end if;
    insert into agarias.campaign_group_pcs (campaign_id, pc_id, group_id) values (group_assign.campaign_id, group_assign.pc_id, group_assign.group_id);
  end if;
  return jsonb_build_object('pcId', pc_id, 'groupId', group_id);
end $$;

/**
 * Elimina un grupo. Con merge_into, lo FUSIONA: sus PJ, sus inventarios y su fondo pasan
 * al otro grupo. Sin merge_into, sus PJ quedan sin grupo y sus inventarios se borran
 * (sólo si están vacíos: si no, hay que fusionar o vaciarlos antes).
 */
create or replace function public.group_delete(campaign_id text, dm_key text, group_id text, merge_into text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare g agarias.campaign_groups;
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  select * into g from agarias.campaign_groups t where t.campaign_id = group_delete.campaign_id and t.group_id = group_delete.group_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if merge_into is not null then
    if merge_into = group_id or not exists (select 1 from agarias.campaign_groups t where t.campaign_id = group_delete.campaign_id and t.group_id = merge_into) then
      perform agarias.fail('invalid');
    end if;
    update agarias.campaign_group_pcs t set group_id = merge_into where t.campaign_id = group_delete.campaign_id and t.group_id = g.group_id;
    update agarias.shared_containers t set group_id = merge_into where t.campaign_id = group_delete.campaign_id and t.group_id = g.group_id;
    update agarias.campaign_groups t set treasury_cp = t.treasury_cp + g.treasury_cp, updated_at = now()
     where t.campaign_id = group_delete.campaign_id and t.group_id = merge_into;
  else
    if g.treasury_cp > 0 or exists (select 1 from agarias.shared_stacks s join agarias.shared_containers c
                                     on c.campaign_id = s.campaign_id and c.container_id = s.container_id
                                     where c.campaign_id = group_delete.campaign_id and c.group_id = g.group_id) then
      perform agarias.fail('not_empty');
    end if;
  end if;
  delete from agarias.campaign_groups t where t.campaign_id = group_delete.campaign_id and t.group_id = g.group_id;
  return jsonb_build_object('deleted', true, 'mergedInto', merge_into);
end $$;

-- ─────────────────────────── Alianzas (DM) ───────────────────────────

create or replace function public.alliance_save(campaign_id text, dm_key text, alliance_id text, name text,
                                                motto text default '', level int default 1, government text default 'lider',
                                                approval_cp bigint default 0, emblem jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  aid text := coalesce(nullif(alliance_id, ''), agarias.short_id());
  x agarias.alliances;
  clean text := regexp_replace(btrim(coalesce(name, '')), '\s+', ' ', 'g');
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if char_length(clean) < 1 or char_length(clean) > 40 then perform agarias.fail('invalid'); end if;
  if level not between 1 and 10 or government not in ('lider','mesa') or approval_cp < 0 then perform agarias.fail('invalid'); end if;
  insert into agarias.alliances as t (campaign_id, alliance_id, name, motto, level, government, approval_cp, emblem)
  values (alliance_save.campaign_id, aid, clean, left(coalesce(motto, ''), 120), level, government, approval_cp, coalesce(emblem, '{}'::jsonb))
  on conflict on constraint alliances_pkey do update
    set name = excluded.name, motto = excluded.motto, level = excluded.level, government = excluded.government,
        approval_cp = excluded.approval_cp, emblem = excluded.emblem, updated_at = now(), revision = t.revision + 1
  returning * into x;
  return jsonb_build_object('allianceId', x.alliance_id, 'name', x.name, 'revision', x.revision);
end $$;

/**
 * Altas, bajas y cambios de miembros. DM: todo. Miembro con «administrar»: todo menos
 * nombrar o quitar al Líder. Quitar = left_at (pierde el acceso al instante; sus
 * objetos personales siguen en su ficha; lo que depositó es de la Alianza).
 */
create or replace function public.alliance_member_set(campaign_id text, key text, acting_pc text, alliance_id text,
                                                      member_key text, pc_id text default null, npc_name text default null,
                                                      role text default 'miembro', perms text[] default null,
                                                      votes boolean default true, remove boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  me agarias.alliance_members;
  cur agarias.alliance_members;
  ok_perms text[] := array['ver','depositar','retirar','dinero','organizar','administrar'];
  def_perms text[];
  who text;
begin
  if not exists (select 1 from agarias.alliances t where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  if not is_dm then
    perform agarias.acting_pc(campaign_id, a, acting_pc);
    me := agarias.alliance_member(campaign_id, alliance_id, acting_pc);
    if me.member_key is null or not (me.role = 'lider' or 'administrar' = any (me.perms)) then perform agarias.fail('forbidden'); end if;
  end if;
  if role not in ('lider','admin','miembro') then perform agarias.fail('invalid'); end if;
  if member_key !~ '^(pc|pnj):[a-z0-9]{6,24}$' then perform agarias.fail('invalid'); end if;
  if perms is not null and not perms <@ ok_perms then perform agarias.fail('invalid'); end if;
  select * into cur from agarias.alliance_members t
   where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.member_key = alliance_member_set.member_key for update;
  if not is_dm and (role = 'lider' or cur.role = 'lider') then perform agarias.fail('forbidden'); end if;
  if member_key like 'pc:%' then
    pc_id := substr(member_key, 4);
    if not exists (select 1 from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = alliance_member_set.pc_id) then
      perform agarias.fail('not_found');
    end if;
    npc_name := null;
  else
    pc_id := null;
    npc_name := left(regexp_replace(btrim(coalesce(npc_name, cur.npc_name, '')), '\s+', ' ', 'g'), 60);
    if npc_name = '' then perform agarias.fail('invalid'); end if;
  end if;
  who := coalesce(npc_name, (select agarias.pc_name(t) from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = alliance_member_set.pc_id));

  if remove then
    update agarias.alliance_members t set left_at = now()
     where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.member_key = alliance_member_set.member_key and t.left_at is null;
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', acting_pc, case when is_dm then 'DM' else coalesce((select agarias.pc_name(t) from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = acting_pc), 'Alguien') end,
            'miembro_sale', who || ' deja la Alianza.');
    return jsonb_build_object('memberKey', member_key, 'removed', true);
  end if;

  def_perms := case role when 'miembro' then array['ver','depositar','retirar','dinero'] else ok_perms end;
  -- Un solo Líder: nombrar a otro degrada al anterior a administrador.
  if role = 'lider' then
    update agarias.alliance_members t set role = 'admin'
     where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.role = 'lider' and t.member_key <> alliance_member_set.member_key;
  end if;
  insert into agarias.alliance_members as t (campaign_id, alliance_id, member_key, pc_id, npc_name, role, perms, votes, left_at)
  values (alliance_member_set.campaign_id, alliance_member_set.alliance_id, alliance_member_set.member_key, pc_id, npc_name, role,
          coalesce(perms, def_perms), coalesce(votes, true), null)
  on conflict on constraint alliance_members_pkey do update
    set role = excluded.role, perms = coalesce(alliance_member_set.perms, case when t.role = excluded.role then t.perms else def_perms end),
        votes = excluded.votes, npc_name = excluded.npc_name, left_at = null,
        joined_at = case when t.left_at is not null then now() else t.joined_at end;
  if cur.member_key is null or cur.left_at is not null then
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', acting_pc, case when is_dm then 'DM' else 'Administración' end,
            'miembro_entra', who || ' entra en la Alianza.');
  end if;
  return jsonb_build_object('memberKey', member_key, 'role', role);
end $$;

/** Inventario compartido (por ahora lo crea el DM; en la Fase 5 lo crean los edificios). */
create or replace function public.container_save(campaign_id text, dm_key text, container_id text, alliance_id text, group_id text,
                                                 kind text, name text, slots_items int, slots_weapons int, accepts text[] default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  cid text := coalesce(nullif(container_id, ''), agarias.short_id());
  c agarias.shared_containers;
  used jsonb;
begin
  if agarias.role_for(campaign_id, dm_key) <> 'dm' then perform agarias.fail('forbidden'); end if;
  if (alliance_id is null) = (group_id is null) then perform agarias.fail('invalid'); end if;
  if accepts is not null and exists (select 1 from unnest(accepts) x where not agarias.valid_cat(x)) then perform agarias.fail('invalid'); end if;
  used := agarias.slots_used(campaign_id, cid);
  if (used->>'objeto')::int > slots_items or (used->>'arma')::int > slots_weapons then perform agarias.fail('not_empty'); end if;
  insert into agarias.shared_containers as t (campaign_id, container_id, alliance_id, group_id, kind, name, slots_items, slots_weapons, accepts)
  values (container_save.campaign_id, cid, alliance_id, group_id, kind, left(btrim(name), 60), slots_items, slots_weapons, accepts)
  on conflict on constraint shared_containers_pkey do update
    set kind = excluded.kind, name = excluded.name, slots_items = excluded.slots_items, slots_weapons = excluded.slots_weapons, accepts = excluded.accepts
  returning * into c;
  return jsonb_build_object('containerId', c.container_id);
end $$;

-- ─────────────────────────── mover objetos ───────────────────────────

/** Saca `qty` de un objeto del documento del PJ. → {doc, item (sin cantidad)} */
create or replace function agarias.doc_take(doc jsonb, line jsonb, out doc_out jsonb, out item jsonb, out label text)
language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  qty int := (line->>'qty')::int;
  idx int;
  it jsonb;
  have int;
  bag text;
  k text;
  path text[];
begin
  if qty is null or qty < 1 then perform agarias.fail('invalid'); end if;
  if line->>'source' = 'bolsa' then
    bag := line->>'oficio';
    k := line->>'key';
    if bag !~ '^[a-z]{2,24}$' or k !~ '^[a-z0-9-]{1,40}\|(pobre|comun|fina|excepcional)$' then perform agarias.fail('invalid'); end if;
    path := array['character','oficios','bolsas',bag,'contenido',k];
    have := coalesce((doc #>> path)::int, 0);
    if have < qty then perform agarias.fail('insufficient'); end if;
    if have = qty then doc_out := doc #- path; else doc_out := jsonb_set(doc, path, to_jsonb(have - qty)); end if;
    item := jsonb_build_object('name', left(coalesce(nullif(btrim(line->>'name'), ''), split_part(k, '|', 1)), 120),
                               'ref', 'oficio-' || bag || '-' || split_part(k, '|', 1) || '-' || split_part(k, '|', 2),
                               'cat', 'material');
    label := item->>'name';
    return;
  end if;
  idx := (line->>'index')::int;
  it := doc->'character'->'equipment'->'items'->idx;
  if it is null or jsonb_typeof(it) <> 'object' then perform agarias.fail('not_found'); end if;
  -- El índice debe seguir apuntando al mismo objeto (por si la lista cambió).
  if it->>'name' is distinct from line->>'name' then perform agarias.fail('conflict'); end if;
  have := coalesce((it->>'quantity')::int, 1);
  if have < qty then perform agarias.fail('insufficient'); end if;
  if have = qty then
    doc_out := jsonb_set(doc, '{character,equipment,items}', (doc->'character'->'equipment'->'items') - idx);
  else
    doc_out := jsonb_set(doc, array['character','equipment','items',idx::text,'quantity'], to_jsonb(have - qty));
  end if;
  item := it - 'quantity' - 'equipped' - 'attuned';
  label := it->>'name';
end $$;

/** Agrega `qty` de un objeto al documento del PJ (se suma a una línea igual si la hay). */
create or replace function agarias.doc_give(doc jsonb, item jsonb, qty int)
returns jsonb language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  items jsonb := coalesce(doc->'character'->'equipment'->'items', '[]'::jsonb);
  i int;
  key text := agarias.stack_key(item);
begin
  for i in 0 .. jsonb_array_length(items) - 1 loop
    if agarias.stack_key(items->i) = key and coalesce((items->i->>'wear')::numeric, 0) = 0 then
      return jsonb_set(doc, array['character','equipment','items',i::text,'quantity'],
                       to_jsonb(least(99999, coalesce((items->i->>'quantity')::int, 1) + qty)));
    end if;
  end loop;
  if jsonb_array_length(items) >= 200 then perform agarias.fail('payload_too_large'); end if;
  return jsonb_set(doc, '{character,equipment,items}', items || jsonb_build_array(item || jsonb_build_object('quantity', qty)), true);
end $$;

create or replace function agarias.request_done(camp text, req text)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select result from agarias.shared_requests where campaign_id = camp and request_id = req
$$;

/**
 * Depositar o retirar varios objetos de una vez (una sola transacción).
 *   direction 'depositar': lines = [{source:'item', index, name, qty, cat, unitCp} | {source:'bolsa', oficio, key, name, qty, unitCp}]
 *   direction 'retirar':   lines = [{stackId, qty}]
 * Retiros por encima del valor de aprobación (Alianza): se crea una propuesta y no se mueve nada.
 * → { revision, document, moved: [...], pending: proposalId|null }
 */
create or replace function public.inventory_transfer(campaign_id text, key text, request_id text, pc_id text,
                                                     container_id text, direction text, lines jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  c agarias.shared_containers;
  ally agarias.alliances;
  doc jsonb;
  line jsonb;
  t record;
  st agarias.shared_stacks;
  rule record;
  skey text;
  cat text;
  used jsonb;
  moved jsonb := '[]'::jsonb;
  total_cp bigint := 0;
  who text;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  if direction not in ('depositar','retirar') or jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) not between 1 and 50 then
    perform agarias.fail('invalid');
  end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  select * into c from agarias.shared_containers x where x.campaign_id = inventory_transfer.campaign_id and x.container_id = inventory_transfer.container_id;
  if not found then perform agarias.fail('not_found'); end if;
  if not agarias.can_use(campaign_id, a, pc_id, c, case direction when 'depositar' then 'depositar' else 'retirar' end) then
    perform agarias.fail('forbidden');
  end if;
  if c.alliance_id is not null then
    select * into ally from agarias.alliances x where x.campaign_id = inventory_transfer.campaign_id and x.alliance_id = c.alliance_id;
  end if;
  -- Bloquea la ficha: nadie más la cambia hasta terminar.
  select * into p from agarias.campaign_characters x where x.campaign_id = inventory_transfer.campaign_id and x.pc_id = inventory_transfer.pc_id for update;
  doc := p.document;
  who := agarias.pc_name(p);

  if direction = 'depositar' then
    -- De mayor a menor índice: quitar una línea no mueve las que faltan.
    for line in select l from jsonb_array_elements(lines) l order by coalesce((l->>'index')::int, -1) desc loop
      select * into t from agarias.doc_take(doc, line);
      doc := t.doc_out;
      cat := coalesce(nullif(t.item->>'cat', ''), line->>'cat', 'otro');
      if not agarias.valid_cat(cat) then cat := 'otro'; end if;
      if c.accepts is not null and not cat = any (c.accepts) then perform agarias.fail('not_accepted'); end if;
      select * into rule from agarias.slot_rule(cat, t.item);
      skey := agarias.stack_key(t.item);
      insert into agarias.shared_stacks as s (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
      values (inventory_transfer.campaign_id, c.container_id, skey, t.item, cat, rule.slot, rule.per_slot, (line->>'qty')::int,
              greatest(0, least(1000000000000, coalesce((line->>'unitCp')::bigint, 0))))
      on conflict on constraint shared_stacks_key do update
        set qty = s.qty + excluded.qty, unit_cp = greatest(s.unit_cp, excluded.unit_cp), updated_at = now();
      moved := moved || jsonb_build_object('name', t.label, 'qty', (line->>'qty')::int);
      perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'deposito', t.label, (line->>'qty')::int, null,
        who || ' depositó ' || (line->>'qty') || ' × ' || t.label || ' en «' || c.name || '».');
    end loop;
    used := agarias.slots_used(campaign_id, c.container_id);
    if (used->>'objeto')::int > c.slots_items or (used->>'arma')::int > c.slots_weapons then perform agarias.fail('full'); end if;
  else
    -- ¿Hace falta aprobación? (sólo inventarios de Alianza, por valor total)
    for line in select l from jsonb_array_elements(lines) l loop
      select * into st from agarias.shared_stacks s
       where s.campaign_id = inventory_transfer.campaign_id and s.container_id = c.container_id and s.stack_id = (line->>'stackId')::bigint;
      if not found then perform agarias.fail('not_found'); end if;
      total_cp := total_cp + st.unit_cp * greatest(1, (line->>'qty')::int);
    end loop;
    if ally.alliance_id is not null and ally.approval_cp > 0 and total_cp > ally.approval_cp
       and not agarias.can_approve(campaign_id, a, pc_id, ally) then
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, ally.alliance_id, 'pc:' || pc_id, 'retiro',
              left(who || ' pide retirar objetos de «' || c.name || '»', 160),
              jsonb_build_object('pcId', pc_id, 'containerId', c.container_id, 'lines', lines, 'valueCp', total_cp),
              case when ally.government = 'mesa' then agarias.world_day(campaign_id) + 3 end);
      perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'solicitud', null, null, total_cp,
        who || ' pide permiso para retirar objetos valiosos de «' || c.name || '».', jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid, 'moved', '[]'::jsonb, 'revision', p.revision);
      insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
      return res;
    end if;
    doc := agarias.do_withdraw(campaign_id, c, a, pc_id, who, doc, lines, moved);
    moved := doc->'_moved';
    doc := doc - '_moved';
  end if;

  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'moved', moved, 'pending', null,
                            'slots', agarias.slots_used(campaign_id, c.container_id));
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

/** Saca pilas del inventario y las pone en el documento. Devuelve el documento con «_moved». */
create or replace function agarias.do_withdraw(camp text, c agarias.shared_containers, a jsonb, pc text, who text,
                                               doc jsonb, lines jsonb, moved jsonb)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  line jsonb;
  st agarias.shared_stacks;
  n int;
begin
  for line in select l from jsonb_array_elements(lines) l loop
    n := (line->>'qty')::int;
    if n is null or n < 1 then perform agarias.fail('invalid'); end if;
    select * into st from agarias.shared_stacks s
     where s.campaign_id = camp and s.container_id = c.container_id and s.stack_id = (line->>'stackId')::bigint for update;
    if not found then perform agarias.fail('not_found'); end if;
    if st.qty < n then perform agarias.fail('insufficient'); end if;
    if st.qty = n then delete from agarias.shared_stacks s where s.stack_id = st.stack_id;
    else update agarias.shared_stacks s set qty = s.qty - n, updated_at = now() where s.stack_id = st.stack_id; end if;
    doc := agarias.doc_give(doc, st.item, n);
    moved := moved || jsonb_build_object('name', st.item->>'name', 'qty', n);
    perform agarias.shared_log(camp, c, null, null, a, pc, who, 'retiro', st.item->>'name', n, null,
      who || ' retiró ' || n || ' × ' || coalesce(st.item->>'name', 'objeto') || ' de «' || c.name || '».');
  end loop;
  return doc || jsonb_build_object('_moved', moved);
end $$;

-- ─────────────────────────── dinero ───────────────────────────

/** Paga `amount` de las monedas de la ficha, con cambio (como domain/money.js). → monedas nuevas */
create or replace function agarias.coins_pay(coins jsonb, amount bigint)
returns jsonb language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  v jsonb := agarias.coin_values(coins);
  total bigint := agarias.coins_cp(coins);
  rest bigint;
begin
  if amount < 0 or total < amount then perform agarias.fail('insufficient'); end if;
  rest := total - amount;
  return agarias.coins_from_cp(coins, rest);
end $$;

/** Reparte `amount` pc en monedas (platino solo si el sistema lo usa así en la app: el resto en oro). */
create or replace function agarias.coins_from_cp(coins jsonb, amount bigint)
returns jsonb language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  v jsonb := agarias.coin_values(coins);
  gp bigint; sp bigint; cp bigint; rest bigint := amount;
begin
  gp := rest / (v->>'gp')::bigint; rest := rest - gp * (v->>'gp')::bigint;
  sp := rest / (v->>'sp')::bigint; rest := rest - sp * (v->>'sp')::bigint;
  cp := rest;
  return coalesce(coins, '{}'::jsonb) || jsonb_build_object('pp', 0, 'gp', gp, 'sp', sp, 'cp', cp);
end $$;

/**
 * Depositar o retirar dinero del Tesoro de una Alianza o del fondo de un grupo.
 * Retiros por encima del valor de aprobación → propuesta.
 */
create or replace function public.money_transfer(campaign_id text, key text, request_id text, pc_id text,
                                                 alliance_id text, group_id text, direction text, amount_cp bigint)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  ally agarias.alliances;
  g agarias.campaign_groups;
  fake agarias.shared_containers;
  doc jsonb;
  coins jsonb;
  who text;
  pid text;
  res jsonb;
  have bigint;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or direction not in ('depositar','retirar') or amount_cp is null or amount_cp < 1 or amount_cp > 1000000000000 then
    perform agarias.fail('invalid');
  end if;
  if (alliance_id is null) = (group_id is null) then perform agarias.fail('invalid'); end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  fake.campaign_id := campaign_id; fake.alliance_id := alliance_id; fake.group_id := group_id; fake.container_id := null; fake.name := 'Tesoro';
  if not agarias.can_use(campaign_id, a, pc_id, fake, 'dinero') then perform agarias.fail('forbidden'); end if;
  select * into p from agarias.campaign_characters x where x.campaign_id = money_transfer.campaign_id and x.pc_id = money_transfer.pc_id for update;
  who := agarias.pc_name(p);
  doc := p.document;
  coins := coalesce(doc->'character'->'equipment'->'coins', '{}'::jsonb);
  if alliance_id is not null then
    select * into ally from agarias.alliances x where x.campaign_id = money_transfer.campaign_id and x.alliance_id = money_transfer.alliance_id for update;
    if not found then perform agarias.fail('not_found'); end if;
    have := ally.treasury_cp;
  else
    select * into g from agarias.campaign_groups x where x.campaign_id = money_transfer.campaign_id and x.group_id = money_transfer.group_id for update;
    if not found then perform agarias.fail('not_found'); end if;
    have := g.treasury_cp;
  end if;

  if direction = 'depositar' then
    doc := jsonb_set(doc, '{character,equipment,coins}', agarias.coins_pay(coins, amount_cp), true);
    have := have + amount_cp;
  else
    if have < amount_cp then perform agarias.fail('insufficient'); end if;
    if ally.alliance_id is not null and ally.approval_cp > 0 and amount_cp > ally.approval_cp and not agarias.can_approve(campaign_id, a, pc_id, ally) then
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, ally.alliance_id, 'pc:' || pc_id, 'dinero', left(who || ' pide retirar dinero del Tesoro', 160),
              jsonb_build_object('pcId', pc_id, 'amountCp', amount_cp),
              case when ally.government = 'mesa' then agarias.world_day(campaign_id) + 3 end);
      perform agarias.shared_log(campaign_id, fake, null, null, a, pc_id, who, 'solicitud', null, null, amount_cp,
        who || ' pide permiso para retirar dinero del Tesoro.', jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid, 'revision', p.revision);
      insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
      return res;
    end if;
    doc := jsonb_set(doc, '{character,equipment,coins}', agarias.coins_from_cp(coins, agarias.coins_cp(coins) + amount_cp), true);
    have := have - amount_cp;
  end if;
  if alliance_id is not null then
    update agarias.alliances x set treasury_cp = have, updated_at = now() where x.campaign_id = money_transfer.campaign_id and x.alliance_id = money_transfer.alliance_id;
  else
    update agarias.campaign_groups x set treasury_cp = have, updated_at = now() where x.campaign_id = money_transfer.campaign_id and x.group_id = money_transfer.group_id;
  end if;
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, fake, null, null, a, pc_id, who, case direction when 'depositar' then 'dinero_entra' else 'dinero_sale' end,
    null, null, amount_cp, who || case direction when 'depositar' then ' depositó ' else ' retiró ' end || amount_cp || ' pc ' ||
    case direction when 'depositar' then 'en ' else 'de ' end || case when alliance_id is not null then 'el Tesoro de la Alianza.' else 'el fondo del grupo.' end);
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'treasuryCp', have, 'pending', null);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

-- ─────────────────────────── propuestas y Mesa redonda ───────────────────────────

/** Propuesta libre o para elegir al editor del mapa (Mesa redonda). */
create or replace function public.proposal_create(campaign_id text, key text, pc_id text, alliance_id text, kind text,
                                                  title text, payload jsonb default '{}'::jsonb, deadline_day int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  m agarias.alliance_members;
  pid text := agarias.short_id();
  author text;
begin
  if kind not in ('editor','texto') then perform agarias.fail('invalid'); end if;
  if a->>'role' = 'dm' then author := 'dm';
  else
    perform agarias.acting_pc(campaign_id, a, pc_id);
    m := agarias.alliance_member(campaign_id, alliance_id, pc_id);
    if m.member_key is null then perform agarias.fail('forbidden'); end if;
    author := m.member_key;
  end if;
  if kind = 'editor' and (payload->>'editorKey') !~ '^pc:[a-z0-9]{6,24}$' then perform agarias.fail('invalid'); end if;
  if (select count(*) from agarias.alliance_proposals t where t.campaign_id = proposal_create.campaign_id and t.alliance_id = proposal_create.alliance_id and t.status = 'abierta') >= 30 then
    perform agarias.fail('rate_limited');
  end if;
  insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
  values (campaign_id, pid, alliance_id, author, kind, left(btrim(title), 160), coalesce(payload, '{}'::jsonb), deadline_day);
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, author, 'propuesta',
          'Nueva propuesta: ' || left(btrim(title), 160), jsonb_build_object('proposalId', pid));
  return jsonb_build_object('proposalId', pid);
end $$;

/** Vota un PJ (su jugador) o un PNJ (el DM). Se puede cambiar el voto mientras esté abierta. */
create or replace function public.proposal_vote(campaign_id text, key text, proposal_id text, voter_key text, vote text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  pr agarias.alliance_proposals;
  m agarias.alliance_members;
begin
  if vote not in ('favor','contra','abstencion') then perform agarias.fail('invalid'); end if;
  select * into pr from agarias.alliance_proposals t where t.campaign_id = proposal_vote.campaign_id and t.proposal_id = proposal_vote.proposal_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if pr.status <> 'abierta' then perform agarias.fail('closed'); end if;
  select * into m from agarias.alliance_members t
   where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id and t.member_key = voter_key and t.left_at is null and t.votes;
  if not found then perform agarias.fail('forbidden'); end if;
  if a->>'role' <> 'dm' then
    if m.pc_id is null then perform agarias.fail('forbidden'); end if;    -- por los PNJ vota el DM
    perform agarias.acting_pc(campaign_id, a, m.pc_id);
  end if;
  insert into agarias.alliance_votes as t (campaign_id, proposal_id, voter_key, vote, cast_by)
  values (pr.campaign_id, pr.proposal_id, voter_key, vote, case when a->>'role' = 'dm' then 'dm' else a->>'memberId' end)
  on conflict on constraint alliance_votes_pkey do update set vote = excluded.vote, cast_by = excluded.cast_by, at = now();
  return public.proposal_close(campaign_id, key, proposal_id, false);
end $$;

/**
 * Cierra la propuesta si ya se puede:
 *   Mesa redonda: votaron todos, o venció el plazo, o force (DM). Quórum: la mitad de los
 *   votantes emitió voto (las abstenciones cuentan para el quórum). Se aprueba si hay más
 *   «a favor» que «en contra»; el empate rechaza.
 *   Modo Líder: no se vota (ver proposal_decide).
 * Al aprobarse se ejecuta: retiro de objetos o dinero al PJ que lo pidió, o nombra editor.
 */
create or replace function public.proposal_close(campaign_id text, key text, proposal_id text, force boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  pr agarias.alliance_proposals;
  ally agarias.alliances;
  voters int; cast_n int; fav int; con int;
  day int;
  approved boolean;
begin
  select * into pr from agarias.alliance_proposals t where t.campaign_id = proposal_close.campaign_id and t.proposal_id = proposal_close.proposal_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id;
  if a->>'role' <> 'dm' and not exists (select 1 from agarias.alliance_members m join agarias.campaign_characters c
       on c.campaign_id = m.campaign_id and c.pc_id = m.pc_id
       where m.campaign_id = pr.campaign_id and m.alliance_id = pr.alliance_id and m.left_at is null and c.member_id = a->>'memberId') then
    perform agarias.fail('forbidden');
  end if;
  if pr.status <> 'abierta' then return agarias.proposal_json(pr); end if;
  if ally.government <> 'mesa' then return agarias.proposal_json(pr); end if;
  select count(*) into voters from agarias.alliance_members m where m.campaign_id = pr.campaign_id and m.alliance_id = pr.alliance_id and m.left_at is null and m.votes;
  select count(*), count(*) filter (where vote = 'favor'), count(*) filter (where vote = 'contra')
    into cast_n, fav, con from agarias.alliance_votes v
   where v.campaign_id = pr.campaign_id and v.proposal_id = pr.proposal_id
     and exists (select 1 from agarias.alliance_members m where m.campaign_id = pr.campaign_id and m.alliance_id = pr.alliance_id
                  and m.member_key = v.voter_key and m.left_at is null and m.votes);
  day := agarias.world_day(pr.campaign_id);
  if not (cast_n >= voters or (pr.deadline_day is not null and day >= pr.deadline_day) or (force and a->>'role' = 'dm')) then
    return agarias.proposal_json(pr);
  end if;
  approved := cast_n * 2 >= voters and fav > con;
  return agarias.proposal_finish(pr, approved, format('%s a favor, %s en contra, %s abstenciones (%s votantes)', fav, con, cast_n - fav - con, voters));
end $$;

/** Modo Líder: el Líder, un administrador o el DM aprueba o rechaza. */
create or replace function public.proposal_decide(campaign_id text, key text, pc_id text, proposal_id text, approve boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  pr agarias.alliance_proposals;
  ally agarias.alliances;
begin
  select * into pr from agarias.alliance_proposals t where t.campaign_id = proposal_decide.campaign_id and t.proposal_id = proposal_decide.proposal_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if pr.status <> 'abierta' then perform agarias.fail('closed'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = pr.campaign_id and t.alliance_id = pr.alliance_id;
  if a->>'role' <> 'dm' then
    perform agarias.acting_pc(campaign_id, a, pc_id);
    if pr.author_key = 'pc:' || pc_id then
      -- Nadie se aprueba a sí mismo; sí puede retirar su propia propuesta.
      if approve then perform agarias.fail('forbidden'); end if;
      update agarias.alliance_proposals t set status = 'cancelada', outcome = 'Retirada por quien la propuso', resolved_at = now()
       where t.campaign_id = pr.campaign_id and t.proposal_id = pr.proposal_id returning * into pr;
      return agarias.proposal_json(pr);
    end if;
    if not agarias.can_approve(campaign_id, a, pc_id, ally) then perform agarias.fail('forbidden'); end if;
  end if;
  return agarias.proposal_finish(pr, approve, case when approve then 'Aprobada' else 'Rechazada' end);
end $$;

create or replace function agarias.proposal_json(pr agarias.alliance_proposals)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select jsonb_build_object('proposalId', pr.proposal_id, 'allianceId', pr.alliance_id, 'kind', pr.kind, 'title', pr.title,
    'status', pr.status, 'outcome', pr.outcome, 'authorKey', pr.author_key, 'payload', pr.payload, 'deadlineDay', pr.deadline_day,
    'createdAt', pr.created_at, 'resolvedAt', pr.resolved_at,
    'votes', coalesce((select jsonb_object_agg(v.voter_key, v.vote) from agarias.alliance_votes v
                        where v.campaign_id = pr.campaign_id and v.proposal_id = pr.proposal_id), '{}'::jsonb))
$$;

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

-- ─────────────────────────── lectura ───────────────────────────

/**
 * Lo que ve quien llama: sus grupos y Alianzas (las del PJ indicado o de todos sus PJ),
 * con inventarios, pilas, miembros y propuestas abiertas. DM: todo.
 * Nunca devuelve lo de un grupo o una Alianza a la que no pertenece.
 */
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

/** Historial de una Alianza o un grupo (paginado). Sólo para quien pertenece (o el DM). */
create or replace function public.shared_ledger_list(campaign_id text, key text, alliance_id text, group_id text,
                                                     before_id bigint default null, max_rows int default 50)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  ok boolean;
begin
  if (alliance_id is null) = (group_id is null) then perform agarias.fail('invalid'); end if;
  ok := a->>'role' = 'dm' or exists (
    select 1 from agarias.campaign_characters c
     where c.campaign_id = shared_ledger_list.campaign_id and c.member_id = a->>'memberId' and c.status = 'activo'
       and ((shared_ledger_list.alliance_id is not null and exists (select 1 from agarias.alliance_members m
              where m.campaign_id = c.campaign_id and m.alliance_id = shared_ledger_list.alliance_id and m.pc_id = c.pc_id and m.left_at is null))
         or (shared_ledger_list.group_id is not null and exists (select 1 from agarias.campaign_group_pcs g
              where g.campaign_id = c.campaign_id and g.group_id = shared_ledger_list.group_id and g.pc_id = c.pc_id))));
  if not ok then perform agarias.fail('forbidden'); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'day', l.day, 'actor', l.actor, 'action', l.action,
      'itemName', l.item_name, 'qty', l.qty, 'amountCp', l.amount_cp, 'text', l.text, 'containerId', l.container_id, 'pcId', l.pc_id) order by l.id desc)
    from (select * from agarias.shared_ledger l
           where l.campaign_id = shared_ledger_list.campaign_id
             and ((shared_ledger_list.alliance_id is not null and l.alliance_id = shared_ledger_list.alliance_id)
               or (shared_ledger_list.group_id is not null and l.group_id = shared_ledger_list.group_id))
             and (before_id is null or l.id < before_id)
           order by l.id desc limit least(greatest(coalesce(max_rows, 50), 1), 200)) l), '[]'::jsonb);
end $$;

-- ─────────────────────────── permisos de ejecución ───────────────────────────

do $$
declare f text;
begin
  foreach f in array array[
    'group_save(text,text,text,text,text)', 'group_assign(text,text,text,text)', 'group_delete(text,text,text,text)',
    'alliance_save(text,text,text,text,text,int,text,bigint,jsonb)',
    'alliance_member_set(text,text,text,text,text,text,text,text,text[],boolean,boolean)',
    'container_save(text,text,text,text,text,text,text,int,int,text[])',
    'inventory_transfer(text,text,text,text,text,text,jsonb)',
    'money_transfer(text,text,text,text,text,text,text,bigint)',
    'proposal_create(text,text,text,text,text,text,jsonb,int)', 'proposal_vote(text,text,text,text,text)',
    'proposal_close(text,text,text,boolean)', 'proposal_decide(text,text,text,text,boolean)',
    'shared_overview(text,text)', 'shared_ledger_list(text,text,text,text,bigint,int)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
