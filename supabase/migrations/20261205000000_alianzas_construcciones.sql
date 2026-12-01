-- AgSt 1.71 · Alianzas fase 5: construir en los terrenos de una Alianza.
-- Requiere 20261202000000_alianzas.sql, 20261203000000_alianzas_moneda.sql y 20261204000000_alianzas_terrenos.sql.
--
--   · alliance_sites: el mapa de cada terreno de Alianza (rejilla de casillas de 2 m, rocas,
--     entrada, caminos y edificios con su huella). Sólo lo ven los miembros (y el DM).
--   · alliance_build: obra nueva o reparación de una ruina. El servidor calcula el coste con
--     su copia del catálogo (no se fía del dispositivo), usa los materiales de Oficios que haya
--     en los inventarios de la Alianza, cobra el resto del Tesoro y comprueba que el edificio
--     quepa. Modo Líder: el Líder o un administrador. Mesa redonda: propuesta «obra».
--   · alliance_site_save: mover / girar edificios y trazar caminos. Sólo quien edita el mapa:
--     el Líder (modo Líder) o el editor que eligió la Mesa redonda (editor_key). El DM, siempre.
--   · alliance_demolish: derribar (el inventario del edificio tiene que estar vacío).
--   · Al terminar una obra (día del mundo de la Tienda), el edificio con inventario crea su
--     inventario compartido de la Alianza (Casa, Almacén, Granero, Forja, Sede…).

alter table agarias.alliance_proposals drop constraint if exists alliance_proposals_kind_check;
alter table agarias.alliance_proposals add constraint alliance_proposals_kind_check
  check (kind in ('retiro','dinero','editor','texto','terreno','obra'));

create table if not exists agarias.alliance_sites (
  campaign_id text not null,
  plot_id text not null,
  alliance_id text not null,
  layout jsonb not null check (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 200000),
  revision int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, plot_id),
  foreign key (campaign_id, plot_id) references agarias.land_claims(campaign_id, plot_id) on delete cascade
);
alter table agarias.alliance_sites enable row level security;

-- CATALOGO:INICIO (copia exacta de catalogoServidor() en frontend/src/domain/alianzas/mapa.js)
create or replace function agarias.building_catalog()
returns jsonb language sql immutable set search_path = pg_catalog as $fn$
  select $cat${"celda":2,"rejilla":{"pequeño":[10,5],"mediano":[10,10],"grande":[20,10],"enorme":[20,20]},"rocasPct":4,"pisoMult":16,"peligroDias":0.25,"edificios":[{"id":"sede-civil","label":"Sede Civil","icon":"🏛️","ancho":6,"largo":6,"cost":160000,"days":30,"grupo":"sede","max":1,"contenedor":"sede","poblacion":8,"materiales":[{"oficio":"lenador","recurso":"roble","n":40,"cp":150},{"oficio":"cantera","recurso":"granito","n":100,"cp":150},{"oficio":"mineria","recurso":"hierro","n":10,"cp":225}],"descripcion":"El corazón de la Alianza: salas, archivo y un inventario que crece con el nivel. Una sola Sede por terreno."},{"id":"sede-militar","label":"Sede Militar","icon":"🏯","ancho":6,"largo":6,"cost":180000,"days":32,"grupo":"sede","max":1,"contenedor":"sede","poblacion":10,"materiales":[{"oficio":"lenador","recurso":"roble","n":30,"cp":150},{"oficio":"cantera","recurso":"granito","n":120,"cp":150},{"oficio":"mineria","recurso":"hierro","n":25,"cp":225}],"descripcion":"Cuartel, armería y patio de armas, con un inventario que crece con el nivel. Una sola Sede por terreno."},{"id":"casa","label":"Casa familiar","icon":"🏡","ancho":4,"largo":5,"cost":40000,"days":12,"max":6,"contenedor":"casa","poblacion":6,"materiales":[{"oficio":"lenador","recurso":"pino","n":30,"cp":75},{"oficio":"lenador","recurso":"roble","n":10,"cp":150},{"oficio":"cantera","recurso":"caliza","n":40,"cp":60}],"descripcion":"Hogar para varias personas, con su propio inventario."},{"id":"vivienda","label":"Vivienda","icon":"🏠","ancho":3,"largo":3,"cost":18000,"days":7,"max":12,"poblacion":4,"materiales":[{"oficio":"lenador","recurso":"pino","n":20,"cp":75},{"oficio":"cantera","recurso":"caliza","n":20,"cp":60}],"descripcion":"Casa pequeña: da techo a quienes viven en el terreno."},{"id":"mansion","label":"Mansión","icon":"🏰","ancho":8,"largo":7,"cost":220000,"days":40,"max":1,"contenedor":"casa","poblacion":12,"materiales":[{"oficio":"lenador","recurso":"roble","n":60,"cp":150},{"oficio":"cantera","recurso":"granito","n":80,"cp":150},{"oficio":"mineria","recurso":"hierro","n":10,"cp":225}],"descripcion":"Gran casa señorial, con inventario propio."},{"id":"almacen","label":"Almacén","icon":"📦","ancho":4,"largo":4,"cost":15000,"days":5,"max":4,"contenedor":"almacen","materiales":[{"oficio":"lenador","recurso":"pino","n":25,"cp":75}],"descripcion":"Estanterías y cajones: más sitio para guardar."},{"id":"granero","label":"Granero","icon":"🌾","ancho":4,"largo":5,"cost":20000,"days":6,"max":3,"contenedor":"granero","materiales":[{"oficio":"lenador","recurso":"pino","n":30,"cp":75},{"oficio":"cantera","recurso":"caliza","n":10,"cp":60}],"descripcion":"Guarda cosechas, materiales y consumibles."},{"id":"forja","label":"Forja","icon":"🔥","ancho":4,"largo":4,"cost":30000,"days":10,"max":2,"contenedor":"herreria","materiales":[{"oficio":"cantera","recurso":"granito","n":30,"cp":150},{"oficio":"mineria","recurso":"hierro","n":10,"cp":225}],"descripcion":"Yunque y fragua; su inventario acepta armas, armaduras, herramientas y materiales."},{"id":"taller","label":"Taller","icon":"⚙️","ancho":4,"largo":3,"cost":25000,"days":8,"max":3,"materiales":[{"oficio":"lenador","recurso":"roble","n":15,"cp":150},{"oficio":"cantera","recurso":"caliza","n":20,"cp":60}],"descripcion":"Banco de trabajo para los oficios."},{"id":"granja","label":"Granja","icon":"🌱","ancho":6,"largo":5,"cost":35000,"days":10,"max":3,"poblacion":3,"materiales":[{"oficio":"lenador","recurso":"pino","n":40,"cp":75},{"oficio":"cantera","recurso":"caliza","n":10,"cp":60}],"descripcion":"Campos cercados y una casilla para los aperos."},{"id":"establo","label":"Establo","icon":"🐎","ancho":4,"largo":5,"cost":25000,"days":8,"max":2,"materiales":[{"oficio":"lenador","recurso":"pino","n":30,"cp":75}],"descripcion":"Cuadras para monturas y animales de tiro."},{"id":"posada","label":"Posada","icon":"🛏️","ancho":6,"largo":5,"cost":90000,"days":20,"max":1,"poblacion":4,"materiales":[{"oficio":"lenador","recurso":"pino","n":50,"cp":75},{"oficio":"lenador","recurso":"roble","n":20,"cp":150},{"oficio":"cantera","recurso":"caliza","n":60,"cp":60}],"descripcion":"Habitaciones y comedor para viajeros."},{"id":"empalizada","label":"Tramo de empalizada","icon":"🪵","ancho":5,"largo":1,"cost":15000,"days":5,"max":12,"materiales":[{"oficio":"lenador","recurso":"pino","n":40,"cp":75}],"descripcion":"Diez metros de muro de troncos."},{"id":"torre-vigia","label":"Torre de vigía","icon":"🗼","ancho":2,"largo":2,"cost":40000,"days":12,"max":4,"materiales":[{"oficio":"cantera","recurso":"granito","n":40,"cp":150},{"oficio":"lenador","recurso":"roble","n":10,"cp":150}],"descripcion":"Se ve venir el peligro desde lejos."},{"id":"pozo","label":"Pozo","icon":"🪣","ancho":1,"largo":1,"cost":3000,"days":2,"max":4,"materiales":[{"oficio":"cantera","recurso":"caliza","n":10,"cp":60}],"descripcion":"Agua para el terreno."}],"contenedores":{"carreta":{"label":"Carreta","icon":"🛒","objetos":148,"armas":18},"casa":{"label":"Casa","icon":"🏠","objetos":444,"armas":54},"sede":{"label":"Sede","icon":"🏰","objetos":296,"armas":36,"porNivel":true},"almacen":{"label":"Almacén","icon":"📦","objetos":296,"armas":18},"granero":{"label":"Granero","icon":"🌾","objetos":296,"armas":0,"acepta":["material","consumible"]},"herreria":{"label":"Herrería","icon":"⚒️","objetos":148,"armas":36,"acepta":["arma","armadura","herramienta","material","municion"]},"otro":{"label":"Inventario","icon":"🧺","objetos":148,"armas":18}},"especiales":{"ruinas":{"edificio":"casa","reparar":0.4,"dias":0.6,"materiales":0.5,"label":"Ruinas de una casa fuerte","icon":"🏚️","tarea":"Limpiar escombros y asegurar los muros"},"castillo":{"edificio":"mansion","reparar":0.45,"dias":0.6,"materiales":0.6,"label":"Castillo abandonado","icon":"🏰","tarea":"Echar a lo que lo ocupa y reconstruir el portón"},"campamento-fortificado":{"edificio":"empalizada","reparar":0.3,"dias":0.5,"materiales":0.4,"label":"Muros parciales","icon":"🪵","tarea":"Completar los tramos caídos de la empalizada"},"mina":{"edificio":"almacen","reparar":0.5,"dias":0.6,"materiales":0.5,"label":"Mina cerrada","icon":"⛏️","tarea":"Apuntalar la galería y despejar la entrada"},"capilla":{"edificio":"casa","reparar":0.5,"dias":0.7,"materiales":0.5,"label":"Capilla profanada","icon":"⛪","tarea":"Purificar la capilla con un ritual"},"cripta":{"edificio":"almacen","reparar":0.5,"dias":0.6,"materiales":0.5,"label":"Cripta sellada","icon":"⚰️","tarea":"Romper el sello y vaciar los nichos"},"altar":{"edificio":"torre-vigia","reparar":0.5,"dias":0.7,"materiales":0.6,"label":"Altar profano","icon":"🩸","tarea":"Purificar el altar"},"granja":{"edificio":"granja","reparar":0.35,"dias":0.5,"materiales":0.4,"label":"Granja abandonada","icon":"🌾","tarea":"Arreglar cercas y limpiar los campos"},"torre":{"edificio":"torre-vigia","reparar":0.4,"dias":0.6,"materiales":0.5,"label":"Torre derruida","icon":"🗼","tarea":"Reconstruir los pisos superiores"}},"peligro":{"1":3,"2":2,"3":1,"4":0,"5":0}}$cat$::jsonb
$fn$;
-- CATALOGO:FIN

/** Definición de un edificio del catálogo (o null). */
create or replace function agarias.building_def(bid text)
returns jsonb language sql immutable set search_path = pg_catalog, agarias as $$
  select e from jsonb_array_elements(agarias.building_catalog()->'edificios') e where e->>'id' = bid limit 1
$$;

/** Ancho y largo tal como está girado. */
create or replace function agarias.site_dims(b jsonb, out w int, out h int)
language sql immutable set search_path = pg_catalog as $$
  select case when (b->>'rot')::int in (90, 270) then (b->>'h')::int else (b->>'w')::int end,
         case when (b->>'rot')::int in (90, 270) then (b->>'w')::int else (b->>'h')::int end
$$;

/** ¿Cabe el edificio `b` en el mapa sin pisar rocas, la entrada ni otro edificio (salvo `ignore`)? */
create or replace function agarias.site_fits(layout jsonb, b jsonb, ignore text)
returns boolean language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  x int := (b->>'x')::int;
  y int := (b->>'y')::int;
  d record := agarias.site_dims(b);
  o record;
begin
  if x is null or y is null or d.w is null or d.h is null or d.w < 1 or d.h < 1 then return false; end if;
  if x < 0 or y < 0 or x + d.w > (layout->>'cols')::int or y + d.h > (layout->>'rows')::int then return false; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(layout->'blocked', '[]')) r
              where (r->>0)::int between x and x + d.w - 1 and (r->>1)::int between y and y + d.h - 1) then return false; end if;
  if (layout->'entrance'->>0)::int between x and x + d.w - 1 and (layout->'entrance'->>1)::int between y and y + d.h - 1 then return false; end if;
  for o in select e from jsonb_array_elements(coalesce(layout->'buildings', '[]')) e where e->>'uid' is distinct from ignore loop
    declare od record := agarias.site_dims(o.e); ox int := (o.e->>'x')::int; oy int := (o.e->>'y')::int;
    begin
      if x < ox + od.w and ox < x + d.w and y < oy + od.h and oy < y + d.h then return false; end if;
    end;
  end loop;
  return true;
end $$;

/** Primer hueco (fila por fila) para un edificio de w × h. → {x, y, rot} o null */
create or replace function agarias.site_find(layout jsonb, w int, h int, prefer int default 0)
returns jsonb language plpgsql immutable set search_path = pg_catalog, agarias as $$
declare
  r int;
  yy int;
  xx int;
  cand jsonb;
begin
  foreach r in array array[prefer, case when prefer in (90, 270) then 0 else 90 end] loop
    for yy in 0 .. (layout->>'rows')::int - 1 loop
      for xx in 0 .. (layout->>'cols')::int - 1 loop
        cand := jsonb_build_object('x', xx, 'y', yy, 'rot', r, 'w', w, 'h', h);
        if agarias.site_fits(layout, cand, null) then return cand; end if;
      end loop;
    end loop;
  end loop;
  return null;
end $$;

/** Quita los caminos que pisan edificios, rocas o la entrada, o se salen; sin repetidos. */
create or replace function agarias.site_clean_roads(layout jsonb)
returns jsonb language sql immutable set search_path = pg_catalog, agarias as $$
  select jsonb_set(layout, '{roads}', coalesce((
    select jsonb_agg(jsonb_build_array(rx, ry) order by ry, rx) from (
      select distinct (r->>0)::int rx, (r->>1)::int ry from jsonb_array_elements(coalesce(layout->'roads', '[]')) r
       where jsonb_typeof(r) = 'array' and jsonb_array_length(r) = 2) q
     where rx >= 0 and ry >= 0 and rx < (layout->>'cols')::int and ry < (layout->>'rows')::int
       and not (rx = (layout->'entrance'->>0)::int and ry = (layout->'entrance'->>1)::int)
       and not exists (select 1 from jsonb_array_elements(coalesce(layout->'blocked', '[]')) b where (b->>0)::int = rx and (b->>1)::int = ry)
       and not exists (select 1 from jsonb_array_elements(coalesce(layout->'buildings', '[]')) e, agarias.site_dims(e) d
                        where rx between (e->>'x')::int and (e->>'x')::int + d.w - 1 and ry between (e->>'y')::int and (e->>'y')::int + d.h - 1)
  ), '[]'::jsonb))
$$;

/** Crea el mapa de un terreno de Alianza si todavía no existe (rejilla, rocas, entrada y la ruina, si es especial). */
create or replace function agarias.site_ensure(camp text, plot_key text)
returns agarias.alliance_sites language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites;
  l agarias.land_claims;
  cat jsonb := agarias.building_catalog();
  grid jsonb;
  cols int;
  rows int;
  ex int;
  layout jsonb;
  esp jsonb;
  def jsonb;
  spot jsonb;
  blocked jsonb := '[]'::jsonb;
  xx int;
  yy int;
begin
  select * into s from agarias.alliance_sites t where t.campaign_id = camp and t.plot_id = plot_key for update;
  if found then return s; end if;
  select * into l from agarias.land_claims t where t.campaign_id = camp and t.plot_id = plot_key;
  if not found then perform agarias.fail('not_found'); end if;
  grid := coalesce(cat->'rejilla'->(l.plot->>'size'), cat->'rejilla'->'mediano');
  cols := (grid->>0)::int;
  rows := (grid->>1)::int;
  ex := cols / 2;
  layout := jsonb_build_object('v', 1, 'cell', cat->'celda', 'cols', cols, 'rows', rows, 'entrance', jsonb_build_array(ex, rows - 1),
                               'blocked', '[]'::jsonb, 'roads', '[]'::jsonb, 'buildings', '[]'::jsonb);
  -- La estructura vieja de un terreno especial (ruinas, castillo…): se repara en vez de construirse.
  esp := cat->'especiales'->(l.plot->>'especial');
  if esp is not null then
    def := agarias.building_def(esp->>'edificio');
    if def is not null then
      spot := agarias.site_find(layout, (def->>'ancho')::int, (def->>'largo')::int, 0);
      if spot is not null then
        layout := jsonb_set(layout, '{buildings}', jsonb_build_array(jsonb_build_object(
          'uid', agarias.short_id(), 'id', def->>'id', 'x', spot->'x', 'y', spot->'y', 'rot', spot->'rot', 'w', def->'ancho', 'h', def->'largo',
          'state', 'ruina', 'especial', l.plot->>'especial')));
      end if;
    end if;
  end if;
  -- Rocas: unas pocas, fijas para cada terreno; nunca en la columna de la entrada ni en la fila de abajo.
  for yy in 0 .. rows - 2 loop
    for xx in 0 .. cols - 1 loop
      continue when xx = ex;
      if ((hashtext(plot_key || ':' || xx || ':' || yy)::bigint % 100) + 100) % 100 < coalesce((cat->>'rocasPct')::int, 0)
         and agarias.site_fits(layout, jsonb_build_object('x', xx, 'y', yy, 'rot', 0, 'w', 1, 'h', 1), null) then
        blocked := blocked || jsonb_build_array(jsonb_build_array(xx, yy));
      end if;
    end loop;
  end loop;
  layout := jsonb_set(layout, '{blocked}', blocked);
  insert into agarias.alliance_sites (campaign_id, plot_id, alliance_id, layout) values (camp, plot_key, l.alliance_id, layout)
  on conflict on constraint alliance_sites_pkey do nothing;
  select * into s from agarias.alliance_sites t where t.campaign_id = camp and t.plot_id = plot_key for update;
  return s;
end $$;

/** Capacidad del inventario de un edificio (la Sede crece con el nivel). */
create or replace function agarias.site_capacity(kind text, lvl int, out items int, out weapons int)
language sql immutable set search_path = pg_catalog, agarias as $$
  select (c->>'objetos')::int * case when (c->>'porNivel')::boolean then greatest(1, lvl) else 1 end,
         (c->>'armas')::int * case when (c->>'porNivel')::boolean then greatest(1, lvl) else 1 end
    from (select agarias.building_catalog()->'contenedores'->kind c) q
$$;

/**
 * Termina las obras cuyo día llegó (día del mundo de la Tienda) y crea el inventario de
 * los edificios que lo tienen. También agranda los inventarios de Sede si la Alianza subió de nivel.
 */
create or replace function agarias.site_settle(camp text, plot_key text)
returns agarias.alliance_sites language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites := agarias.site_ensure(camp, plot_key);
  ally agarias.alliances;
  today int := coalesce(agarias.world_day(camp), 0);
  list jsonb := '[]'::jsonb;
  b jsonb;
  def jsonb;
  kind text;
  cap record;
  cid text;
  changed boolean := false;
  pname text;
  cname text;
  n int;
begin
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = s.alliance_id;
  select left(split_part(coalesce(l.plot->>'name', plot_key), ' · ', 1), 30) into pname from agarias.land_claims l where l.campaign_id = camp and l.plot_id = plot_key;
  for b in select e from jsonb_array_elements(coalesce(s.layout->'buildings', '[]')) e loop
    def := agarias.building_def(b->>'id');
    kind := def->>'contenedor';
    if b->>'state' = 'obra' and coalesce((b->>'ends')::int, 0) <= today then
      b := (b - 'repair' - 'especial') || jsonb_build_object('state', 'operativa', 'done', today);
      changed := true;
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, actor, action, text, data)
      values (camp, s.alliance_id, today, 'Alianza', 'obra_fin', left('Terminó la obra: ' || coalesce(def->>'label', b->>'id') || ' en «' || pname || '».', 500),
              jsonb_build_object('plotId', plot_key, 'uid', b->>'uid'));
    end if;
    if b->>'state' = 'operativa' and kind is not null then
      cap := agarias.site_capacity(kind, ally.level);
      cid := b->>'containerId';
      if cid is null or not exists (select 1 from agarias.shared_containers c where c.campaign_id = camp and c.container_id = cid) then
        cid := agarias.short_id();
        cname := coalesce(def->>'label', kind) || ' · ' || pname;
        -- Si ya hay otro igual en la Alianza, se numera («Casa familiar · Molino 2»).
        n := (select count(*) from agarias.shared_containers c where c.campaign_id = camp and c.alliance_id = s.alliance_id
               and (c.name = cname or c.name like cname || ' %'));
        insert into agarias.shared_containers (campaign_id, container_id, alliance_id, kind, name, slots_items, slots_weapons, accepts)
        values (camp, cid, s.alliance_id, kind, left(cname || case when n > 0 then ' ' || (n + 1) else '' end, 60), cap.items, cap.weapons,
                (select array_agg(x) from jsonb_array_elements_text(agarias.building_catalog()->'contenedores'->kind->'acepta') x));
        b := b || jsonb_build_object('containerId', cid);
        changed := true;
      elsif (agarias.building_catalog()->'contenedores'->kind->>'porNivel')::boolean then
        update agarias.shared_containers c set slots_items = greatest(c.slots_items, cap.items), slots_weapons = greatest(c.slots_weapons, cap.weapons)
         where c.campaign_id = camp and c.container_id = cid and (c.slots_items < cap.items or c.slots_weapons < cap.weapons);
      end if;
    end if;
    list := list || jsonb_build_array(b);
  end loop;
  if changed then
    update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', list), revision = t.revision + 1, updated_at = now()
     where t.campaign_id = camp and t.plot_id = plot_key returning * into s;
  end if;
  return s;
end $$;

/** Una obra: nueva (building_id + posición) o reparación de una ruina (repair_uid). Sin comprobar quién llama. */
create or replace function agarias.site_build_exec(camp text, ally_id text, plot_key text, building_id text, px int, py int, prot int,
                                                   use_materials boolean, repair_uid text, actor text, pc text, member text, relocate boolean default false)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites;
  l agarias.land_claims;
  ally agarias.alliances;
  cat jsonb := agarias.building_catalog();
  lay jsonb;
  def jsonb;
  esp jsonb;
  ruin jsonb;
  cand jsonb;
  m jsonb;
  st record;
  today int := coalesce(agarias.world_day(camp), 0);
  mult numeric;
  peligro int;
  base bigint;
  total bigint;
  days int;
  need int;
  have int;
  take int;
  plan jsonb := '[]'::jsonb;
  used_text text := '';
  uid text;
  label text;
begin
  select * into l from agarias.land_claims t where t.campaign_id = camp and t.plot_id = plot_key;
  if not found or l.alliance_id <> ally_id then perform agarias.fail('not_found'); end if;
  s := agarias.site_settle(camp, plot_key);
  lay := s.layout;
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if nullif(repair_uid, '') is not null then
    select e into ruin from jsonb_array_elements(lay->'buildings') e where e->>'uid' = repair_uid and e->>'state' = 'ruina';
    if ruin is null then perform agarias.fail('not_found'); end if;
    esp := cat->'especiales'->(ruin->>'especial');
    def := agarias.building_def(ruin->>'id');
    if esp is null or def is null then perform agarias.fail('invalid'); end if;
    cand := ruin;
    uid := ruin->>'uid';
  else
    def := agarias.building_def(building_id);
    if def is null or prot not in (0, 90, 180, 270) then perform agarias.fail('invalid'); end if;
    if (def->>'max') is not null and (select count(*) from jsonb_array_elements(lay->'buildings') e
          where e->>'id' = def->>'id' and e->>'state' <> 'ruina') >= (def->>'max')::int then perform agarias.fail('building_limit'); end if;
    if def->>'grupo' is not null and exists (select 1 from jsonb_array_elements(lay->'buildings') e
          where e->>'state' <> 'ruina' and e->>'id' <> def->>'id' and agarias.building_def(e->>'id')->>'grupo' = def->>'grupo') then perform agarias.fail('building_limit'); end if;
    cand := jsonb_build_object('x', px, 'y', py, 'rot', prot, 'w', def->'ancho', 'h', def->'largo');
    if not agarias.site_fits(lay, cand, null) then
      if not relocate then perform agarias.fail('collision'); end if;
      cand := agarias.site_find(lay, (def->>'ancho')::int, (def->>'largo')::int, prot);
      if cand is null then perform agarias.fail('collision'); end if;
    end if;
    uid := agarias.short_id();
  end if;
  label := def->>'label';
  -- Coste (igual que presupuesto() en mapa.js).
  mult := round(1 + (greatest(1, coalesce((l.plot->>'floor')::int, 1)) - 1)::numeric / (cat->>'pisoMult')::numeric, 2);
  peligro := coalesce((cat->'peligro'->>(l.plot->>'seguridad'))::int, 1);
  base := round((def->>'cost')::numeric * mult * coalesce((esp->>'reparar')::numeric, 1));
  total := base;
  days := greatest(1, round((def->>'days')::numeric * coalesce((esp->>'dias')::numeric, 1) * (1 + (cat->>'peligroDias')::numeric * peligro)))::int;
  for m in select e from jsonb_array_elements(coalesce(def->'materiales', '[]')) e loop
    need := case when esp is null then (m->>'n')::int else greatest(1, ceil((m->>'n')::numeric * (esp->>'materiales')::numeric))::int end;
    have := 0;
    if use_materials then
      select coalesce(sum(t.qty), 0) into have from agarias.shared_stacks t join agarias.shared_containers c
          on c.campaign_id = t.campaign_id and c.container_id = t.container_id
       where t.campaign_id = camp and c.alliance_id = ally_id and t.item->>'ref' like 'oficio-' || (m->>'oficio') || '-' || (m->>'recurso') || '-%'
         and t.item->>'ref' ~ ('^oficio-' || (m->>'oficio') || '-' || (m->>'recurso') || '-(pobre|comun|fina|excepcional)$');
    end if;
    take := least(need, have);
    total := total + round((m->>'cp')::numeric * mult * (need - take));
    plan := plan || jsonb_build_array(m || jsonb_build_object('need', need, 'take', take));
  end loop;
  if ally.treasury_cp < total then perform agarias.fail('insufficient'); end if;
  -- Gasta los materiales de los inventarios (primero los comunes, luego pobres, finos, excepcionales).
  for m in select e from jsonb_array_elements(plan) e where (e->>'take')::int > 0 loop
    take := (m->>'take')::int;
    for st in select t.stack_id, t.qty, t.container_id, t.item->>'name' as nm from agarias.shared_stacks t join agarias.shared_containers c
                  on c.campaign_id = t.campaign_id and c.container_id = t.container_id
                where t.campaign_id = camp and c.alliance_id = ally_id
                  and t.item->>'ref' ~ ('^oficio-' || (m->>'oficio') || '-' || (m->>'recurso') || '-(pobre|comun|fina|excepcional)$')
                order by array_position(array['comun','pobre','fina','excepcional'], substring(t.item->>'ref' from '[a-z]+$')), t.stack_id
                for update of t loop
      exit when take <= 0;
      if st.qty <= take then
        delete from agarias.shared_stacks t where t.stack_id = st.stack_id;
        take := take - st.qty;
      else
        update agarias.shared_stacks t set qty = t.qty - take, updated_at = now() where t.stack_id = st.stack_id;
        take := 0;
      end if;
    end loop;
    used_text := used_text || case when used_text = '' then '' else ', ' end || (m->>'take') || ' × ' || (m->>'recurso');
  end loop;
  update agarias.alliances t set treasury_cp = t.treasury_cp - total, updated_at = now() where t.campaign_id = camp and t.alliance_id = ally_id;
  if ruin is not null then
    lay := jsonb_set(lay, '{buildings}', (select jsonb_agg(case when e->>'uid' = uid
        then e || jsonb_build_object('state', 'obra', 'start', today, 'ends', today + days, 'repair', true) else e end)
      from jsonb_array_elements(lay->'buildings') e));
  else
    lay := jsonb_set(lay, '{buildings}', lay->'buildings' || jsonb_build_array(jsonb_build_object(
      'uid', uid, 'id', def->>'id', 'x', cand->'x', 'y', cand->'y', 'rot', cand->'rot', 'w', def->'ancho', 'h', def->'largo',
      'state', 'obra', 'start', today, 'ends', today + days)));
  end if;
  lay := agarias.site_clean_roads(lay);
  update agarias.alliance_sites t set layout = lay, revision = t.revision + 1, updated_at = now()
   where t.campaign_id = camp and t.plot_id = plot_key;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, amount_cp, text, data)
  values (camp, ally_id, today, member, pc, left(actor, 80), 'obra', label, total,
          left(actor || case when ruin is not null then ' mandó reparar ' else ' mandó construir ' end || label || ' en «' || coalesce(l.plot->>'name', plot_key)
               || '» por ' || total || ' pc (' || days || ' días)' || case when used_text <> '' then '; materiales de la Alianza: ' || used_text else '' end || '.', 500),
          jsonb_build_object('plotId', plot_key, 'uid', uid, 'materials', plan));
  return jsonb_build_object('uid', uid, 'costCp', total, 'days', days, 'ends', today + days, 'pending', null);
end $$;

/** Derribar (o cancelar una obra, sin devolución). El inventario del edificio tiene que estar vacío. */
create or replace function agarias.site_demolish_exec(camp text, ally_id text, plot_key text, target text, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  s agarias.alliance_sites;
  b jsonb;
  used jsonb;
begin
  if not exists (select 1 from agarias.land_claims t where t.campaign_id = camp and t.plot_id = plot_key and t.alliance_id = ally_id) then perform agarias.fail('not_found'); end if;
  s := agarias.site_settle(camp, plot_key);
  select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = target;
  if b is null then perform agarias.fail('not_found'); end if;
  if b->>'containerId' is not null then
    used := agarias.slots_used(camp, b->>'containerId');
    if (used->>'objeto')::int > 0 or (used->>'arma')::int > 0 then perform agarias.fail('not_empty'); end if;
    delete from agarias.shared_containers c where c.campaign_id = camp and c.container_id = b->>'containerId';
  end if;
  update agarias.alliance_sites t set layout = jsonb_set(t.layout, '{buildings}', coalesce((select jsonb_agg(e) from jsonb_array_elements(t.layout->'buildings') e where e->>'uid' <> target), '[]'::jsonb)),
         revision = t.revision + 1, updated_at = now()
   where t.campaign_id = camp and t.plot_id = plot_key;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, text, data)
  values (camp, ally_id, agarias.world_day(camp), member, pc, left(actor, 80), 'derribo', coalesce(agarias.building_def(b->>'id')->>'label', b->>'id'),
          left(actor || case when b->>'state' = 'obra' then ' canceló la obra de ' else ' derribó ' end || coalesce(agarias.building_def(b->>'id')->>'label', b->>'id') || '.', 500),
          jsonb_build_object('plotId', plot_key, 'uid', target));
  return jsonb_build_object('uid', target, 'pending', null);
end $$;

/** Quién llama y qué puede: devuelve el miembro (o null si es el DM). Falla si no es miembro. */
create or replace function agarias.site_actor(camp text, a jsonb, pc text, ally_id text, out who text, out member_key text, out role text)
language plpgsql stable set search_path = pg_catalog, agarias as $$
declare
  p agarias.campaign_characters;
  m agarias.alliance_members;
begin
  if a->>'role' = 'dm' then who := 'DM'; return; end if;
  p := agarias.acting_pc(camp, a, pc);
  who := agarias.pc_name(p);
  m := agarias.alliance_member(camp, ally_id, pc);
  if m.member_key is null then perform agarias.fail('forbidden'); end if;
  member_key := m.member_key;
  role := m.role;
end $$;

/** Mapas de los terrenos de las Alianzas a las que pertenezco (el DM, todas). Termina las obras que tocaba. */
create or replace function public.alliance_sites(campaign_id text, key text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  l record;
  res jsonb := '[]'::jsonb;
  s agarias.alliance_sites;
begin
  for l in select c.plot_id, c.alliance_id, c.plot from agarias.land_claims c
            where c.campaign_id = alliance_sites.campaign_id
              and (a->>'role' = 'dm' or exists (select 1 from agarias.alliance_members m join agarias.campaign_characters t
                     on t.campaign_id = m.campaign_id and t.pc_id = m.pc_id
                    where m.campaign_id = c.campaign_id and m.alliance_id = c.alliance_id and m.left_at is null
                      and t.member_id = a->>'memberId' and t.status = 'activo'))
            order by c.claimed_at loop
    s := agarias.site_settle(campaign_id, l.plot_id);
    res := res || jsonb_build_array(jsonb_build_object('plotId', l.plot_id, 'allianceId', l.alliance_id, 'plot', l.plot,
                                                       'layout', s.layout, 'revision', s.revision));
  end loop;
  return jsonb_build_object('day', coalesce(agarias.world_day(campaign_id), 0), 'sites', res);
end $$;

/**
 * Construir o reparar. DM: directo. Modo Líder: el Líder o un administrador. Mesa redonda:
 * crea una propuesta «obra» (al aprobarse, si el sitio ya no está libre, busca otro hueco).
 */
create or replace function public.alliance_build(campaign_id text, key text, request_id text, pc_id text, alliance_id text, plot_id text,
                                                 building_id text, x int, y int, rot int, use_materials boolean default true, repair_uid text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  act record;
  s agarias.alliance_sites;
  def jsonb;
  pid text;
  res jsonb;
  what text;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_build.campaign_id and t.alliance_id = alliance_build.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null and ally.government = 'mesa' then
    if not exists (select 1 from agarias.land_claims t where t.campaign_id = alliance_build.campaign_id and t.plot_id = alliance_build.plot_id and t.alliance_id = ally.alliance_id) then
      perform agarias.fail('not_found');
    end if;
    s := agarias.site_settle(campaign_id, plot_id);
    if nullif(repair_uid, '') is not null then
      select agarias.building_def(e->>'id') into def from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = repair_uid and e->>'state' = 'ruina';
      what := 'reparar ';
    else
      def := agarias.building_def(building_id);
      what := 'construir ';
      if def is not null and not agarias.site_fits(s.layout, jsonb_build_object('x', x, 'y', y, 'rot', rot, 'w', def->'ancho', 'h', def->'largo'), null) then
        perform agarias.fail('collision');
      end if;
    end if;
    if def is null then perform agarias.fail('invalid'); end if;
    pid := agarias.short_id();
    insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
    values (campaign_id, pid, alliance_id, act.member_key, 'obra', left(act.who || ' propone ' || what || (def->>'label'), 160),
            jsonb_build_object('action', 'construir', 'pcId', pc_id, 'plotId', plot_id, 'buildingId', def->>'id', 'x', x, 'y', y, 'rot', rot,
                               'useMaterials', coalesce(use_materials, true), 'repairUid', nullif(repair_uid, '')),
            coalesce(agarias.world_day(campaign_id), 0) + 3);
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, act.who, 'propuesta',
            left(act.who || ' propone ' || what || (def->>'label') || ' (se vota).', 500), jsonb_build_object('proposalId', pid));
    res := jsonb_build_object('pending', pid);
  elsif act.member_key is null or act.role in ('lider','admin') then
    res := agarias.site_build_exec(campaign_id, alliance_id, plot_id, building_id, x, y, rot, coalesce(use_materials, true), repair_uid,
                                   act.who, pc_id, a->>'memberId');
  else
    perform agarias.fail('forbidden');
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/** Derribar un edificio o cancelar una obra. DM o Líder (modo Líder); en Mesa redonda, se vota. */
create or replace function public.alliance_demolish(campaign_id text, key text, request_id text, pc_id text, alliance_id text, plot_id text, uid text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  ally agarias.alliances;
  act record;
  s agarias.alliance_sites;
  b jsonb;
  label text;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_demolish.campaign_id and t.alliance_id = alliance_demolish.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null and ally.government = 'mesa' then
    if not exists (select 1 from agarias.land_claims t where t.campaign_id = alliance_demolish.campaign_id and t.plot_id = alliance_demolish.plot_id and t.alliance_id = ally.alliance_id) then
      perform agarias.fail('not_found');
    end if;
    s := agarias.site_settle(campaign_id, plot_id);
    select e into b from jsonb_array_elements(s.layout->'buildings') e where e->>'uid' = alliance_demolish.uid;
    if b is null then perform agarias.fail('not_found'); end if;
    label := coalesce(agarias.building_def(b->>'id')->>'label', b->>'id');
    pid := agarias.short_id();
    insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
    values (campaign_id, pid, alliance_id, act.member_key, 'obra', left(act.who || ' propone derribar ' || label, 160),
            jsonb_build_object('action', 'derribar', 'pcId', pc_id, 'plotId', plot_id, 'uid', uid), coalesce(agarias.world_day(campaign_id), 0) + 3);
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, act.who, 'propuesta',
            left(act.who || ' propone derribar ' || label || ' (se vota).', 500), jsonb_build_object('proposalId', pid));
    res := jsonb_build_object('pending', pid);
  elsif act.member_key is null or act.role = 'lider' then
    res := agarias.site_demolish_exec(campaign_id, alliance_id, plot_id, uid, act.who, pc_id, a->>'memberId');
  else
    perform agarias.fail('forbidden');
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;

/**
 * Guardar la distribución: mover / girar edificios (moves: [{uid, x, y, rot}]) y los caminos
 * (roads: [[x, y], …]). Sólo quien edita el mapa. Las ruinas no se mueven.
 */
create or replace function public.alliance_site_save(campaign_id text, key text, pc_id text, alliance_id text, plot_id text,
                                                     revision int, moves jsonb, roads jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  ally agarias.alliances;
  act record;
  s agarias.alliance_sites;
  lay jsonb;
  mv jsonb;
  b jsonb;
  pname text;
begin
  select * into ally from agarias.alliances t where t.campaign_id = alliance_site_save.campaign_id and t.alliance_id = alliance_site_save.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  act := agarias.site_actor(campaign_id, a, pc_id, alliance_id);
  if act.member_key is not null then
    if ally.government = 'mesa' and ally.editor_key is distinct from act.member_key then perform agarias.fail('forbidden'); end if;
    if ally.government = 'lider' and act.role <> 'lider' then perform agarias.fail('forbidden'); end if;
  end if;
  select coalesce(l.plot->>'name', l.plot_id) into pname from agarias.land_claims l
   where l.campaign_id = alliance_site_save.campaign_id and l.plot_id = alliance_site_save.plot_id and l.alliance_id = ally.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  s := agarias.site_settle(campaign_id, plot_id);
  if s.revision <> alliance_site_save.revision then perform agarias.fail('conflict'); end if;
  if jsonb_typeof(coalesce(moves, '[]')) <> 'array' or jsonb_typeof(coalesce(roads, '[]')) <> 'array'
     or jsonb_array_length(coalesce(roads, '[]')) > (s.layout->>'cols')::int * (s.layout->>'rows')::int then perform agarias.fail('invalid'); end if;
  lay := s.layout;
  for mv in select e from jsonb_array_elements(coalesce(moves, '[]')) e loop
    if jsonb_typeof(mv->'x') is distinct from 'number' or jsonb_typeof(mv->'y') is distinct from 'number' or coalesce((mv->>'rot')::int, -1) not in (0, 90, 180, 270) then perform agarias.fail('invalid'); end if;
    select e into b from jsonb_array_elements(lay->'buildings') e where e->>'uid' = mv->>'uid';
    if b is null then perform agarias.fail('not_found'); end if;
    if b->>'state' = 'ruina' then perform agarias.fail('invalid'); end if;
    lay := jsonb_set(lay, '{buildings}', (select jsonb_agg(case when e->>'uid' = mv->>'uid'
        then e || jsonb_build_object('x', (mv->>'x')::int, 'y', (mv->>'y')::int, 'rot', (mv->>'rot')::int) else e end)
      from jsonb_array_elements(lay->'buildings') e));
  end loop;
  for b in select e from jsonb_array_elements(lay->'buildings') e loop
    if not agarias.site_fits(lay, b, b->>'uid') then perform agarias.fail('collision'); end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(coalesce(roads, '[]')) r
              where jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2
                 or (r->>0)::int not between 0 and (lay->>'cols')::int - 1 or (r->>1)::int not between 0 and (lay->>'rows')::int - 1) then
    perform agarias.fail('invalid');
  end if;
  lay := agarias.site_clean_roads(jsonb_set(lay, '{roads}', coalesce(roads, '[]')));
  update agarias.alliance_sites t set layout = lay, revision = t.revision + 1, updated_at = now()
   where t.campaign_id = alliance_site_save.campaign_id and t.plot_id = alliance_site_save.plot_id returning * into s;
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, act.who, 'mapa',
          left(act.who || ' reorganizó el mapa de «' || pname || '».', 500), jsonb_build_object('plotId', plot_id));
  return jsonb_build_object('revision', s.revision, 'layout', s.layout);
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
  elsif approved and pr.kind = 'obra' then
    begin
      if pr.payload->>'action' = 'derribar' then
        perform agarias.site_demolish_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', pr.payload->>'uid', 'Alianza (votación)', pr.payload->>'pcId', null);
      else
        -- Si el sitio se ocupó mientras se votaba, busca otro hueco.
        perform agarias.site_build_exec(pr.campaign_id, pr.alliance_id, pr.payload->>'plotId', pr.payload->>'buildingId',
                                        (pr.payload->>'x')::int, (pr.payload->>'y')::int, coalesce((pr.payload->>'rot')::int, 0),
                                        coalesce((pr.payload->>'useMaterials')::boolean, true), pr.payload->>'repairUid',
                                        'Alianza (votación)', pr.payload->>'pcId', null, true);
      end if;
    exception when others then
      final := 'fallida';
      note := outcome || ' · no se pudo hacer la obra (' || sqlerrm || ')';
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


do $$
declare f text;
begin
  foreach f in array array['alliance_sites(text,text)', 'alliance_build(text,text,text,text,text,text,text,integer,integer,integer,boolean,text)',
                           'alliance_demolish(text,text,text,text,text,text,text)', 'alliance_site_save(text,text,text,text,text,integer,jsonb,jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
