-- AgSt 2.70 · Biblioteca de Agarias: libros narrativos de cada campaña.
--
-- El libro es la versión CONTADA de la campaña; el registro de las sesiones
-- (campaign_sessions / campaign_events) sigue siendo el archivo original y no
-- se toca. El libro sólo lo enlaza: cada sección puede apuntar a las sesiones
-- que cuenta y cada capítulo o parte, a su capítulo o parte de las Sesiones.
--
--   campaign_books     libro (portada, visibilidad, escritores invitados)
--   book_chapters      capítulos: borrador o publicado, número propio
--   book_parts         partes de un capítulo (opcionales)
--   book_sections      secciones/escenas: lista de bloques (jsonb)
--   book_revisions     versiones anteriores de cada sección (últimas 20)
--   book_images        ilustraciones (WebP/JPEG reducidas, en la base)
--
-- Permisos (se deciden AQUÍ, no en la app):
--   · DM: todo.
--   · Escritores (miembros que el DM invita): editan capítulos, partes y
--     secciones y ven borradores y notas; no cambian visibilidad ni escritores
--     ni borran el libro.
--   · Miembros: leen libros «campana» o «publico», sólo capítulos publicados y
--     sin los bloques «nota».
--   · Cualquiera con el enlace público: lo mismo, sólo si el libro es «publico»,
--     y sin enlaces a sesiones ni personajes del Mundo.
-- Las tablas tienen RLS sin políticas: nadie las lee directo.

create table if not exists agarias.campaign_books (
  campaign_id text not null references agarias.campaigns(id) on delete cascade,
  book_id text not null check (book_id ~ '^[a-z0-9]{6,24}$'),
  title text not null check (char_length(title) between 1 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 200),
  synopsis text not null default '' check (char_length(synopsis) <= 2000),
  cover jsonb not null default '{}'::jsonb check (jsonb_typeof(cover) = 'object' and octet_length(cover::text) <= 2000),
  visibility text not null default 'campana' check (visibility in ('dm','campana','publico')),
  public_id text unique check (public_id is null or public_id ~ '^[A-Za-z0-9_-]{16,40}$'),
  editors text[] not null default '{}',
  orden int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, book_id)
);
alter table agarias.campaign_books enable row level security;

create table if not exists agarias.book_chapters (
  campaign_id text not null,
  book_id text not null,
  chapter_id int not null,
  number int not null check (number between 0 and 999),
  title text not null check (char_length(title) between 1 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 200),
  status text not null default 'borrador' check (status in ('borrador','publicado')),
  orden int not null default 0,
  session_chapter_id int,
  refs jsonb not null default '[]'::jsonb check (jsonb_typeof(refs) = 'array' and jsonb_array_length(refs) <= 40),
  cover jsonb not null default '{}'::jsonb check (jsonb_typeof(cover) = 'object' and octet_length(cover::text) <= 2000),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, book_id, chapter_id),
  foreign key (campaign_id, book_id) references agarias.campaign_books(campaign_id, book_id) on delete cascade
);
alter table agarias.book_chapters enable row level security;

create table if not exists agarias.book_parts (
  campaign_id text not null,
  book_id text not null,
  part_id int not null,
  chapter_id int not null,
  number int not null check (number between 0 and 999),
  title text not null check (char_length(title) between 1 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 200),
  orden int not null default 0,
  session_part_id int,
  primary key (campaign_id, book_id, part_id),
  foreign key (campaign_id, book_id, chapter_id) references agarias.book_chapters(campaign_id, book_id, chapter_id) on delete cascade
);
alter table agarias.book_parts enable row level security;

create table if not exists agarias.book_sections (
  campaign_id text not null,
  book_id text not null,
  section_id int not null,
  chapter_id int not null,
  part_id int,
  title text not null default '' check (char_length(title) <= 160),
  orden int not null default 0,
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and octet_length(blocks::text) <= 204800),
  session_ids int[] not null default '{}',
  words int not null default 0,
  revision int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null default '',
  primary key (campaign_id, book_id, section_id),
  foreign key (campaign_id, book_id, chapter_id) references agarias.book_chapters(campaign_id, book_id, chapter_id) on delete cascade,
  foreign key (campaign_id, book_id, part_id) references agarias.book_parts(campaign_id, book_id, part_id) on delete set null (part_id)
);
alter table agarias.book_sections enable row level security;
create index if not exists book_sections_by_chapter on agarias.book_sections (campaign_id, book_id, chapter_id, orden);

create table if not exists agarias.book_revisions (
  campaign_id text not null,
  book_id text not null,
  section_id int not null,
  revision int not null,
  title text not null default '',
  blocks jsonb not null,
  saved_at timestamptz not null default now(),
  saved_by text not null default '',
  primary key (campaign_id, book_id, section_id, revision),
  foreign key (campaign_id, book_id, section_id) references agarias.book_sections(campaign_id, book_id, section_id) on delete cascade
);
alter table agarias.book_revisions enable row level security;

create table if not exists agarias.book_images (
  campaign_id text not null,
  book_id text not null,
  image_id text not null check (image_id ~ '^[a-z0-9]{6,24}$'),
  data text not null check (data ~ '^data:image/(webp|jpeg|png);base64,' and char_length(data) <= 700000),
  width int not null default 0,
  height int not null default 0,
  credit text not null default '' check (char_length(credit) <= 200),
  created_at timestamptz not null default now(),
  primary key (campaign_id, book_id, image_id),
  foreign key (campaign_id, book_id) references agarias.campaign_books(campaign_id, book_id) on delete cascade
);
alter table agarias.book_images enable row level security;

-- ─────────────────────────── ayudas ───────────────────────────

/** Quién llama y qué puede con ESTE libro: { role, memberId, canEdit, isDm, book }. Falla si no puede leerlo. */
create or replace function agarias.book_actor(camp_id text, key text, bid text)
returns jsonb language plpgsql stable set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(camp_id, key);
  b agarias.campaign_books;
  is_dm boolean := a->>'role' = 'dm';
  can_edit boolean;
begin
  select * into b from agarias.campaign_books x where x.campaign_id = camp_id and x.book_id = bid;
  if not found then perform agarias.fail('not_found'); end if;
  can_edit := is_dm or (a->>'memberId' is not null and (a->>'memberId') = any(b.editors));
  if not can_edit and b.visibility = 'dm' then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('isDm', is_dm, 'canEdit', can_edit, 'memberId', a->>'memberId');
end $$;

/** Igual, pero exige poder editar. */
create or replace function agarias.book_editor(camp_id text, key text, bid text)
returns jsonb language plpgsql stable set search_path = pg_catalog, agarias as $$
declare a jsonb := agarias.book_actor(camp_id, key, bid);
begin
  if not (a->>'canEdit')::boolean then perform agarias.fail('forbidden'); end if;
  return a;
end $$;

/** Palabras de una lista de bloques (texto, líneas y pie de imagen). */
create or replace function agarias.block_words(blocks jsonb)
returns int language sql immutable set search_path = pg_catalog as $$
  select coalesce(sum(coalesce(array_length(regexp_split_to_array(nullif(btrim(t), ''), '\s+'), 1), 0)), 0)::int
    from (
      select coalesce(b->>'text', '') || ' ' || coalesce(b->>'title', '') || ' ' ||
             coalesce((select string_agg(l, ' ') from jsonb_array_elements_text(case when jsonb_typeof(b->'lines') = 'array' then b->'lines' else '[]'::jsonb end) l), '') as t
        from jsonb_array_elements(blocks) b where b->>'type' <> 'nota'
    ) x
$$;

/** Bloques válidos: lista de objetos con un tipo conocido. */
create or replace function agarias.blocks_ok(blocks jsonb)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 3000
     and not exists (
       select 1 from jsonb_array_elements(blocks) b
        where jsonb_typeof(b) <> 'object'
           or coalesce(b->>'type', '') not in ('parrafo','dialogo','escena','sistema','revelacion','imagen','ritmo','nota','separador','cita')
           or (b->>'type' = 'imagen' and not (coalesce(b->>'imageId', '') ~ '^[a-z0-9]{6,24}$' or (coalesce(b->>'url', '') ~ '^https://[^\s"<>]{4,}$' and char_length(b->>'url') <= 600)))
     )
$$;

/** Bloques para un lector: sin las notas si no puede editar. */
create or replace function agarias.blocks_for(blocks jsonb, can_edit boolean)
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select case when can_edit then blocks
    else coalesce((select jsonb_agg(b order by o) from jsonb_array_elements(blocks) with ordinality t(b, o) where b->>'type' <> 'nota'), '[]'::jsonb) end
$$;

/** Índice de un libro (capítulos, partes y secciones sin su texto). */
create or replace function agarias.book_index(camp_id text, bid text, can_edit boolean)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select jsonb_build_object(
    'chapters', coalesce((select jsonb_agg(jsonb_build_object(
        'chapterId', c.chapter_id, 'number', c.number, 'title', c.title, 'subtitle', c.subtitle, 'status', c.status,
        'sessionChapterId', c.session_chapter_id, 'refs', c.refs, 'cover', c.cover, 'publishedAt', c.published_at, 'updatedAt', c.updated_at)
        order by c.orden, c.number, c.chapter_id)
      from agarias.book_chapters c where c.campaign_id = camp_id and c.book_id = bid and (can_edit or c.status = 'publicado')), '[]'::jsonb),
    'parts', coalesce((select jsonb_agg(jsonb_build_object(
        'partId', p.part_id, 'chapterId', p.chapter_id, 'number', p.number, 'title', p.title, 'subtitle', p.subtitle, 'sessionPartId', p.session_part_id)
        order by p.orden, p.number, p.part_id)
      from agarias.book_parts p join agarias.book_chapters c using (campaign_id, book_id, chapter_id)
      where p.campaign_id = camp_id and p.book_id = bid and (can_edit or c.status = 'publicado')), '[]'::jsonb),
    'sections', coalesce((select jsonb_agg(jsonb_build_object(
        'sectionId', s.section_id, 'chapterId', s.chapter_id, 'partId', s.part_id, 'title', s.title, 'words', s.words,
        'revision', s.revision, 'updatedAt', s.updated_at)
        order by s.orden, s.section_id)
      from agarias.book_sections s join agarias.book_chapters c using (campaign_id, book_id, chapter_id)
      where s.campaign_id = camp_id and s.book_id = bid and (can_edit or c.status = 'publicado')), '[]'::jsonb))
$$;

create or replace function agarias.book_json(b agarias.campaign_books, can_edit boolean, is_dm boolean)
returns jsonb language sql stable set search_path = pg_catalog, agarias as $$
  select jsonb_build_object('bookId', b.book_id, 'title', b.title, 'subtitle', b.subtitle, 'synopsis', b.synopsis,
    'cover', b.cover, 'visibility', b.visibility, 'updatedAt', b.updated_at,
    'publicId', case when is_dm then b.public_id end,
    'editors', case when is_dm then to_jsonb(b.editors) end,
    'canEdit', can_edit,
    'chapters', (select count(*) from agarias.book_chapters c where c.campaign_id = b.campaign_id and c.book_id = b.book_id and (can_edit or c.status = 'publicado')),
    'words', (select coalesce(sum(s.words), 0) from agarias.book_sections s join agarias.book_chapters c using (campaign_id, book_id, chapter_id)
               where s.campaign_id = b.campaign_id and s.book_id = b.book_id and (can_edit or c.status = 'publicado')))
$$;

-- ─────────────────────────── libros ───────────────────────────

/** Libros de la campaña que puede ver quien llama. */
create or replace function public.books_list(campaign_id text, key text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  me text := a->>'memberId';
  out jsonb;
begin
  select coalesce(jsonb_agg(agarias.book_json(b, is_dm or (me is not null and me = any(b.editors)), is_dm) order by b.orden, b.created_at), '[]'::jsonb)
    into out
    from agarias.campaign_books b
   where b.campaign_id = books_list.campaign_id
     and (is_dm or b.visibility <> 'dm' or (me is not null and me = any(b.editors)));
  return jsonb_build_object('books', out);
end $$;

/** Un libro con su índice. */
create or replace function public.book_get(campaign_id text, key text, book_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.book_actor(campaign_id, key, book_id);
  b agarias.campaign_books;
begin
  select * into b from agarias.campaign_books x where x.campaign_id = book_get.campaign_id and x.book_id = book_get.book_id;
  return agarias.book_json(b, (a->>'canEdit')::boolean, (a->>'isDm')::boolean)
      || agarias.book_index(campaign_id, book_id, (a->>'canEdit')::boolean);
end $$;

/** Crea o edita un libro (sólo el DM). */
create or replace function public.book_save(campaign_id text, dm_key text, book_id text, title text, subtitle text default '',
                                             synopsis text default '', cover jsonb default '{}'::jsonb, visibility text default 'campana',
                                             editors text[] default '{}')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  bid text := coalesce(nullif(book_id, ''), agarias.short_id());
  clean text := regexp_replace(btrim(coalesce(title, '')), '\s+', ' ', 'g');
  eds text[];
begin
  perform agarias.require_dm(campaign_id, dm_key);
  if char_length(clean) < 1 or char_length(clean) > 120 or char_length(coalesce(subtitle, '')) > 200 or char_length(coalesce(synopsis, '')) > 2000 then perform agarias.fail('invalid'); end if;
  if visibility not in ('dm','campana','publico') or cover is null or jsonb_typeof(cover) <> 'object' then perform agarias.fail('invalid'); end if;
  if bid !~ '^[a-z0-9]{6,24}$' then perform agarias.fail('invalid'); end if;
  -- Escritores: sólo miembros activos de esta campaña.
  select coalesce(array_agg(distinct m.member_id), '{}') into eds from agarias.campaign_members m
   where m.campaign_id = book_save.campaign_id and m.status = 'activo' and m.member_id = any(coalesce(editors, '{}'));
  if not exists (select 1 from agarias.campaign_books x where x.campaign_id = book_save.campaign_id and x.book_id = bid)
     and (select count(*) from agarias.campaign_books x where x.campaign_id = book_save.campaign_id) >= 10 then
    perform agarias.fail('payload_too_large');
  end if;
  insert into agarias.campaign_books as b (campaign_id, book_id, title, subtitle, synopsis, cover, visibility, editors, orden)
  values (book_save.campaign_id, bid, clean, coalesce(subtitle, ''), coalesce(synopsis, ''), cover, visibility, eds,
          (select coalesce(max(x.orden), 0) + 1 from agarias.campaign_books x where x.campaign_id = book_save.campaign_id))
  on conflict on constraint campaign_books_pkey do update set title = excluded.title, subtitle = excluded.subtitle, synopsis = excluded.synopsis,
     cover = excluded.cover, visibility = excluded.visibility, editors = excluded.editors, updated_at = now();
  -- El enlace público se crea al hacerlo público (y se conserva si se vuelve privado, para no romperlo si se reabre).
  if visibility = 'publico' then
    update agarias.campaign_books x set public_id = agarias.token(24)
     where x.campaign_id = book_save.campaign_id and x.book_id = bid and x.public_id is null;
  end if;
  return jsonb_build_object('bookId', bid, 'publicId', (select x.public_id from agarias.campaign_books x where x.campaign_id = book_save.campaign_id and x.book_id = bid));
end $$;

/** Borra un libro entero (sólo el DM). El registro de las sesiones no se toca. */
create or replace function public.book_delete(campaign_id text, dm_key text, book_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.require_dm(campaign_id, dm_key);
  delete from agarias.book_sections s where s.campaign_id = book_delete.campaign_id and s.book_id = book_delete.book_id;
  delete from agarias.campaign_books b where b.campaign_id = book_delete.campaign_id and b.book_id = book_delete.book_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ─────────────────────────── capítulos y partes ───────────────────────────

/** Crea (chapter_id null) o edita un capítulo. */
create or replace function public.book_chapter_save(campaign_id text, key text, book_id text, chapter_id int default null,
                                                     number int default null, title text default '', subtitle text default '',
                                                     status text default 'borrador', session_chapter_id int default null,
                                                     refs jsonb default '[]'::jsonb, cover jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  cid int := chapter_id;
  n int := number;
  clean text := btrim(coalesce(title, ''));
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  if char_length(clean) < 1 or char_length(clean) > 120 or char_length(coalesce(subtitle, '')) > 200 or status not in ('borrador','publicado') then perform agarias.fail('invalid'); end if;
  if refs is null or jsonb_typeof(refs) <> 'array' or jsonb_array_length(refs) > 40 or cover is null or jsonb_typeof(cover) <> 'object' then perform agarias.fail('invalid'); end if;
  if n is not null and (n < 0 or n > 999) then perform agarias.fail('invalid'); end if;
  if cid is null then
    if (select count(*) from agarias.book_chapters c where c.campaign_id = book_chapter_save.campaign_id and c.book_id = book_chapter_save.book_id) >= 200 then perform agarias.fail('payload_too_large'); end if;
    select coalesce(max(c.chapter_id), 0) + 1 into cid from agarias.book_chapters c
     where c.campaign_id = book_chapter_save.campaign_id and c.book_id = book_chapter_save.book_id;
    insert into agarias.book_chapters (campaign_id, book_id, chapter_id, number, title, subtitle, status, orden, session_chapter_id, refs, cover, published_at)
    values (book_chapter_save.campaign_id, book_chapter_save.book_id, cid,
            coalesce(n, (select coalesce(max(c.number), 0) + 1 from agarias.book_chapters c where c.campaign_id = book_chapter_save.campaign_id and c.book_id = book_chapter_save.book_id)),
            clean, coalesce(subtitle, ''), status,
            (select coalesce(max(c.orden), 0) + 1 from agarias.book_chapters c where c.campaign_id = book_chapter_save.campaign_id and c.book_id = book_chapter_save.book_id),
            session_chapter_id, refs, cover, case when status = 'publicado' then now() end);
  else
    update agarias.book_chapters c set number = coalesce(n, c.number), title = clean, subtitle = coalesce(book_chapter_save.subtitle, ''),
           status = book_chapter_save.status, session_chapter_id = book_chapter_save.session_chapter_id, refs = book_chapter_save.refs,
           cover = book_chapter_save.cover, updated_at = now(),
           published_at = case when book_chapter_save.status = 'publicado' then coalesce(c.published_at, now()) else null end
     where c.campaign_id = book_chapter_save.campaign_id and c.book_id = book_chapter_save.book_id and c.chapter_id = cid;
    if not found then perform agarias.fail('not_found'); end if;
  end if;
  update agarias.campaign_books b set updated_at = now() where b.campaign_id = book_chapter_save.campaign_id and b.book_id = book_chapter_save.book_id;
  return jsonb_build_object('chapterId', cid);
end $$;

/** Borra un capítulo: sólo si no tiene secciones (para no perder texto sin querer). */
create or replace function public.book_chapter_delete(campaign_id text, key text, book_id text, chapter_id int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  if exists (select 1 from agarias.book_sections s where s.campaign_id = book_chapter_delete.campaign_id and s.book_id = book_chapter_delete.book_id and s.chapter_id = book_chapter_delete.chapter_id) then
    perform agarias.fail('not_empty');
  end if;
  delete from agarias.book_chapters c where c.campaign_id = book_chapter_delete.campaign_id and c.book_id = book_chapter_delete.book_id and c.chapter_id = book_chapter_delete.chapter_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

/** Crea o edita una parte (el capítulo no cambia al editar). */
create or replace function public.book_part_save(campaign_id text, key text, book_id text, part_id int default null, chapter_id int default null,
                                                  number int default null, title text default '', subtitle text default '', session_part_id int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  pid int := part_id;
  ch int := chapter_id;
  clean text := btrim(coalesce(title, ''));
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  if char_length(clean) < 1 or char_length(clean) > 120 or char_length(coalesce(subtitle, '')) > 200 or (number is not null and (number < 0 or number > 999)) then perform agarias.fail('invalid'); end if;
  if pid is null then
    if not exists (select 1 from agarias.book_chapters c where c.campaign_id = book_part_save.campaign_id and c.book_id = book_part_save.book_id and c.chapter_id = ch) then perform agarias.fail('not_found'); end if;
    if (select count(*) from agarias.book_parts p where p.campaign_id = book_part_save.campaign_id and p.book_id = book_part_save.book_id) >= 500 then perform agarias.fail('payload_too_large'); end if;
    select coalesce(max(p.part_id), 0) + 1 into pid from agarias.book_parts p where p.campaign_id = book_part_save.campaign_id and p.book_id = book_part_save.book_id;
    insert into agarias.book_parts (campaign_id, book_id, part_id, chapter_id, number, title, subtitle, orden, session_part_id)
    values (book_part_save.campaign_id, book_part_save.book_id, pid, ch,
            coalesce(number, (select coalesce(max(p.number), 0) + 1 from agarias.book_parts p where p.campaign_id = book_part_save.campaign_id and p.book_id = book_part_save.book_id and p.chapter_id = ch)),
            clean, coalesce(subtitle, ''),
            (select coalesce(max(p.orden), 0) + 1 from agarias.book_parts p where p.campaign_id = book_part_save.campaign_id and p.book_id = book_part_save.book_id and p.chapter_id = ch),
            session_part_id);
  else
    update agarias.book_parts p set number = coalesce(book_part_save.number, p.number), title = clean, subtitle = coalesce(book_part_save.subtitle, ''),
           session_part_id = book_part_save.session_part_id
     where p.campaign_id = book_part_save.campaign_id and p.book_id = book_part_save.book_id and p.part_id = pid
    returning p.chapter_id into ch;
    if not found then perform agarias.fail('not_found'); end if;
  end if;
  return jsonb_build_object('partId', pid, 'chapterId', ch);
end $$;

/** Borra una parte: sus secciones quedan en el capítulo, sin parte. */
create or replace function public.book_part_delete(campaign_id text, key text, book_id text, part_id int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  delete from agarias.book_parts p where p.campaign_id = book_part_delete.campaign_id and p.book_id = book_part_delete.book_id and p.part_id = book_part_delete.part_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

/** Copia la estructura de las Sesiones (capítulos y partes que falten). No crea texto ni toca las sesiones. */
create or replace function public.book_from_sessions(campaign_id text, key text, book_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  sc record;
  sp record;
  cid int;
  made_c int := 0;
  made_p int := 0;
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  for sc in select * from agarias.campaign_chapters c where c.campaign_id = book_from_sessions.campaign_id order by c.chapter_id loop
    select c.chapter_id into cid from agarias.book_chapters c
     where c.campaign_id = book_from_sessions.campaign_id and c.book_id = book_from_sessions.book_id and c.session_chapter_id = sc.chapter_id;
    if cid is null then
      select (public.book_chapter_save(book_from_sessions.campaign_id, key, book_from_sessions.book_id, null, sc.chapter_id, sc.title, '', 'borrador', sc.chapter_id)->>'chapterId')::int into cid;
      made_c := made_c + 1;
    end if;
    for sp in select * from agarias.campaign_parts p where p.campaign_id = book_from_sessions.campaign_id and p.chapter_id = sc.chapter_id order by p.number loop
      if not exists (select 1 from agarias.book_parts p where p.campaign_id = book_from_sessions.campaign_id and p.book_id = book_from_sessions.book_id and p.session_part_id = sp.part_id) then
        perform public.book_part_save(book_from_sessions.campaign_id, key, book_from_sessions.book_id, null, cid, sp.number, sp.title, '', sp.part_id);
        made_p := made_p + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('chapters', made_c, 'parts', made_p);
end $$;

/** Reordena capítulos, partes (de un capítulo) o secciones según la lista de ids. */
create or replace function public.book_reorder(campaign_id text, key text, book_id text, kind text, ids int[])
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  if kind not in ('chapter','part','section') or ids is null or array_length(ids, 1) > 500 then perform agarias.fail('invalid'); end if;
  if kind = 'chapter' then
    update agarias.book_chapters c set orden = x.o from unnest(ids) with ordinality x(id, o)
     where c.campaign_id = book_reorder.campaign_id and c.book_id = book_reorder.book_id and c.chapter_id = x.id;
  elsif kind = 'part' then
    update agarias.book_parts p set orden = x.o from unnest(ids) with ordinality x(id, o)
     where p.campaign_id = book_reorder.campaign_id and p.book_id = book_reorder.book_id and p.part_id = x.id;
  else
    update agarias.book_sections s set orden = x.o from unnest(ids) with ordinality x(id, o)
     where s.campaign_id = book_reorder.campaign_id and s.book_id = book_reorder.book_id and s.section_id = x.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ─────────────────────────── secciones ───────────────────────────

/** Una sección con sus bloques (sin notas para quien sólo lee) y las sesiones que cuenta. */
create or replace function public.book_section_get(campaign_id text, key text, book_id text, section_id int)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.book_actor(campaign_id, key, book_id);
  can_edit boolean := (a->>'canEdit')::boolean;
  s agarias.book_sections;
begin
  select x.* into s from agarias.book_sections x join agarias.book_chapters c using (campaign_id, book_id, chapter_id)
   where x.campaign_id = book_section_get.campaign_id and x.book_id = book_section_get.book_id and x.section_id = book_section_get.section_id
     and (can_edit or c.status = 'publicado');
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('sectionId', s.section_id, 'chapterId', s.chapter_id, 'partId', s.part_id, 'title', s.title,
    'blocks', agarias.blocks_for(s.blocks, can_edit), 'revision', s.revision, 'words', s.words, 'updatedAt', s.updated_at,
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('sessionId', ss.session_id, 'title', ss.title) order by ss.session_id)
                            from agarias.campaign_sessions ss where ss.campaign_id = s.campaign_id and ss.session_id = any(s.session_ids)), '[]'::jsonb));
end $$;

/**
 * Crea (section_id null) o guarda una sección. Con expected_revision, falla
 * con «conflict» si otra persona guardó antes. La versión anterior queda en el
 * historial (últimas 20).
 */
create or replace function public.book_section_save(campaign_id text, key text, book_id text, section_id int default null,
                                                     chapter_id int default null, part_id int default null, title text default '',
                                                     blocks jsonb default '[]'::jsonb, session_ids int[] default '{}', expected_revision int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.book_editor(campaign_id, key, book_id);
  who text := case when (a->>'isDm')::boolean then 'dm' else coalesce(a->>'memberId', '') end;
  sid int := section_id;
  old agarias.book_sections;
  sess int[];
begin
  if char_length(coalesce(title, '')) > 160 or not agarias.blocks_ok(blocks) or octet_length(blocks::text) > 204800 then perform agarias.fail('invalid'); end if;
  if not exists (select 1 from agarias.book_chapters c where c.campaign_id = book_section_save.campaign_id and c.book_id = book_section_save.book_id and c.chapter_id = book_section_save.chapter_id) then
    perform agarias.fail('not_found');
  end if;
  if part_id is not null and not exists (select 1 from agarias.book_parts p where p.campaign_id = book_section_save.campaign_id and p.book_id = book_section_save.book_id
                                          and p.part_id = book_section_save.part_id and p.chapter_id = book_section_save.chapter_id) then
    perform agarias.fail('not_found');
  end if;
  -- Sólo sesiones que existen en esta campaña.
  select coalesce(array_agg(distinct ss.session_id order by ss.session_id), '{}') into sess from agarias.campaign_sessions ss
   where ss.campaign_id = book_section_save.campaign_id and ss.session_id = any(coalesce(session_ids, '{}'));
  if sid is null then
    if (select count(*) from agarias.book_sections s where s.campaign_id = book_section_save.campaign_id and s.book_id = book_section_save.book_id) >= 300 then perform agarias.fail('payload_too_large'); end if;
    select coalesce(max(s.section_id), 0) + 1 into sid from agarias.book_sections s where s.campaign_id = book_section_save.campaign_id and s.book_id = book_section_save.book_id;
    insert into agarias.book_sections (campaign_id, book_id, section_id, chapter_id, part_id, title, orden, blocks, session_ids, words, updated_by)
    values (book_section_save.campaign_id, book_section_save.book_id, sid, book_section_save.chapter_id, book_section_save.part_id, btrim(coalesce(title, '')),
            (select coalesce(max(s.orden), 0) + 1 from agarias.book_sections s where s.campaign_id = book_section_save.campaign_id and s.book_id = book_section_save.book_id and s.chapter_id = book_section_save.chapter_id),
            blocks, sess, agarias.block_words(blocks), who);
    return jsonb_build_object('sectionId', sid, 'revision', 1);
  end if;
  select * into old from agarias.book_sections s where s.campaign_id = book_section_save.campaign_id and s.book_id = book_section_save.book_id and s.section_id = sid for update;
  if not found then perform agarias.fail('not_found'); end if;
  if expected_revision is not null and expected_revision <> old.revision then perform agarias.fail('conflict'); end if;
  -- La versión que se reemplaza va al historial (si el texto cambió).
  if old.blocks is distinct from blocks or old.title is distinct from btrim(coalesce(title, '')) then
    insert into agarias.book_revisions (campaign_id, book_id, section_id, revision, title, blocks, saved_at, saved_by)
    values (old.campaign_id, old.book_id, old.section_id, old.revision, old.title, old.blocks, old.updated_at, old.updated_by)
    on conflict do nothing;
    delete from agarias.book_revisions r where r.campaign_id = old.campaign_id and r.book_id = old.book_id and r.section_id = old.section_id
       and r.revision <= old.revision - 20;
  end if;
  update agarias.book_sections s set chapter_id = book_section_save.chapter_id, part_id = book_section_save.part_id, title = btrim(coalesce(book_section_save.title, '')),
         blocks = book_section_save.blocks, session_ids = sess, words = agarias.block_words(book_section_save.blocks),
         revision = s.revision + 1, updated_at = now(), updated_by = who
   where s.campaign_id = old.campaign_id and s.book_id = old.book_id and s.section_id = sid;
  update agarias.campaign_books b set updated_at = now() where b.campaign_id = book_section_save.campaign_id and b.book_id = book_section_save.book_id;
  return jsonb_build_object('sectionId', sid, 'revision', old.revision + 1);
end $$;

/** Borra una sección (y su historial). */
create or replace function public.book_section_delete(campaign_id text, key text, book_id text, section_id int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  delete from agarias.book_sections s where s.campaign_id = book_section_delete.campaign_id and s.book_id = book_section_delete.book_id and s.section_id = book_section_delete.section_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

/** Versiones anteriores de una sección (sin los bloques). */
create or replace function public.book_revisions_list(campaign_id text, key text, book_id text, section_id int)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  return jsonb_build_object('revisions', coalesce((select jsonb_agg(jsonb_build_object('revision', r.revision, 'title', r.title, 'savedAt', r.saved_at,
      'savedBy', r.saved_by, 'words', agarias.block_words(r.blocks)) order by r.revision desc)
    from agarias.book_revisions r where r.campaign_id = book_revisions_list.campaign_id and r.book_id = book_revisions_list.book_id and r.section_id = book_revisions_list.section_id), '[]'::jsonb));
end $$;

/** Una versión anterior completa (para verla antes de restaurarla). */
create or replace function public.book_revision_get(campaign_id text, key text, book_id text, section_id int, revision int)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare r agarias.book_revisions;
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  select * into r from agarias.book_revisions x where x.campaign_id = book_revision_get.campaign_id and x.book_id = book_revision_get.book_id
     and x.section_id = book_revision_get.section_id and x.revision = book_revision_get.revision;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('revision', r.revision, 'title', r.title, 'blocks', r.blocks, 'savedAt', r.saved_at);
end $$;

-- ─────────────────────────── ilustraciones ───────────────────────────

/** Sube una ilustración (ya reducida en el navegador). */
create or replace function public.book_image_put(campaign_id text, key text, book_id text, data text, width int default 0, height int default 0, credit text default '')
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare iid text := agarias.short_id();
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  if data is null or data !~ '^data:image/(webp|jpeg|png);base64,' or char_length(data) > 700000 or char_length(coalesce(credit, '')) > 200 then perform agarias.fail('invalid'); end if;
  if (select count(*) from agarias.book_images i where i.campaign_id = book_image_put.campaign_id and i.book_id = book_image_put.book_id) >= 80 then perform agarias.fail('payload_too_large'); end if;
  insert into agarias.book_images (campaign_id, book_id, image_id, data, width, height, credit)
  values (book_image_put.campaign_id, book_image_put.book_id, iid, data, greatest(0, least(coalesce(width, 0), 10000)), greatest(0, least(coalesce(height, 0), 10000)), btrim(coalesce(credit, '')));
  return jsonb_build_object('imageId', iid);
end $$;

/** Una ilustración (quien puede leer el libro). */
create or replace function public.book_image_get(campaign_id text, key text, book_id text, image_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare i agarias.book_images;
begin
  perform agarias.book_actor(campaign_id, key, book_id);
  select * into i from agarias.book_images x where x.campaign_id = book_image_get.campaign_id and x.book_id = book_image_get.book_id and x.image_id = book_image_get.image_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('imageId', i.image_id, 'data', i.data, 'width', i.width, 'height', i.height, 'credit', i.credit);
end $$;

/** Ilustraciones del libro (sin los datos), para elegir una ya subida. */
create or replace function public.book_images_list(campaign_id text, key text, book_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  return jsonb_build_object('images', coalesce((select jsonb_agg(jsonb_build_object('imageId', i.image_id, 'width', i.width, 'height', i.height, 'credit', i.credit,
      'size', char_length(i.data)) order by i.created_at desc)
    from agarias.book_images i where i.campaign_id = book_images_list.campaign_id and i.book_id = book_images_list.book_id), '[]'::jsonb));
end $$;

/** Borra una ilustración (los bloques que la usen muestran un hueco). */
create or replace function public.book_image_delete(campaign_id text, key text, book_id text, image_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
begin
  perform agarias.book_editor(campaign_id, key, book_id);
  delete from agarias.book_images i where i.campaign_id = book_image_delete.campaign_id and i.book_id = book_image_delete.book_id and i.image_id = book_image_delete.image_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ─────────────────────────── lectura pública ───────────────────────────

/** Libro público por su enlace: sólo capítulos publicados, sin enlaces a sesiones ni al Mundo. */
create or replace function public.book_public_get(public_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  b agarias.campaign_books;
  idx jsonb;
begin
  select * into b from agarias.campaign_books x where x.public_id = book_public_get.public_id and x.visibility = 'publico';
  if not found then perform agarias.fail('not_found'); end if;
  idx := agarias.book_index(b.campaign_id, b.book_id, false);
  return jsonb_build_object('bookId', b.book_id, 'title', b.title, 'subtitle', b.subtitle, 'synopsis', b.synopsis, 'cover', b.cover,
      'campaign', (select c.name from agarias.campaigns c where c.id = b.campaign_id))
    || jsonb_set(idx, '{chapters}', coalesce((select jsonb_agg(c - 'refs' - 'sessionChapterId') from jsonb_array_elements(idx->'chapters') c), '[]'::jsonb))
    || jsonb_build_object('parts', coalesce((select jsonb_agg(p - 'sessionPartId') from jsonb_array_elements(idx->'parts') p), '[]'::jsonb));
end $$;

create or replace function public.book_public_section(public_id text, section_id int)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare
  b agarias.campaign_books;
  s agarias.book_sections;
begin
  select * into b from agarias.campaign_books x where x.public_id = book_public_section.public_id and x.visibility = 'publico';
  if not found then perform agarias.fail('not_found'); end if;
  select x.* into s from agarias.book_sections x join agarias.book_chapters c using (campaign_id, book_id, chapter_id)
   where x.campaign_id = b.campaign_id and x.book_id = b.book_id and x.section_id = book_public_section.section_id and c.status = 'publicado';
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('sectionId', s.section_id, 'chapterId', s.chapter_id, 'partId', s.part_id, 'title', s.title,
    'blocks', agarias.blocks_for(s.blocks, false), 'words', s.words, 'sessions', '[]'::jsonb);
end $$;

create or replace function public.book_public_image(public_id text, image_id text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, agarias as $$
declare i agarias.book_images;
begin
  select im.* into i from agarias.book_images im join agarias.campaign_books b using (campaign_id, book_id)
   where b.public_id = book_public_image.public_id and b.visibility = 'publico' and im.image_id = book_public_image.image_id;
  if not found then perform agarias.fail('not_found'); end if;
  return jsonb_build_object('imageId', i.image_id, 'data', i.data, 'width', i.width, 'height', i.height, 'credit', i.credit);
end $$;

-- ─────────────────────────── permisos ───────────────────────────

do $$
declare f text;
begin
  foreach f in array array['agarias.book_actor(text,text,text)', 'agarias.book_editor(text,text,text)', 'agarias.block_words(jsonb)',
                           'agarias.blocks_ok(jsonb)', 'agarias.blocks_for(jsonb,boolean)', 'agarias.book_index(text,text,boolean)',
                           'agarias.book_json(agarias.campaign_books,boolean,boolean)'] loop
    execute format('revoke all on function %s from public', f);
  end loop;
  foreach f in array array[
    'books_list(text,text)', 'book_get(text,text,text)',
    'book_save(text,text,text,text,text,text,jsonb,text,text[])', 'book_delete(text,text,text)',
    'book_chapter_save(text,text,text,int,int,text,text,text,int,jsonb,jsonb)', 'book_chapter_delete(text,text,text,int)',
    'book_part_save(text,text,text,int,int,int,text,text,int)', 'book_part_delete(text,text,text,int)',
    'book_from_sessions(text,text,text)', 'book_reorder(text,text,text,text,int[])',
    'book_section_get(text,text,text,int)', 'book_section_save(text,text,text,int,int,int,text,jsonb,int[],int)', 'book_section_delete(text,text,text,int)',
    'book_revisions_list(text,text,text,int)', 'book_revision_get(text,text,text,int,int)',
    'book_image_put(text,text,text,text,int,int,text)', 'book_image_get(text,text,text,text)', 'book_images_list(text,text,text)', 'book_image_delete(text,text,text,text)',
    'book_public_get(text)', 'book_public_section(text,int)', 'book_public_image(text,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function public.%s to anon, authenticated', f);
    end if;
  end loop;
end $$;
