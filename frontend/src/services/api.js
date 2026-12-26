// Cliente de la API de personajes compartidos.
// Convierte cualquier fallo (red, timeout, HTTP) en ApiError con un mensaje
// pensado para el usuario; el detalle técnico queda en la consola.

const BASE = (import.meta.env?.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(code, userMessage, status = 0, cause) {
    super(`${code}: ${userMessage}`);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.userMessage = userMessage;
    this.cause = cause;
  }
}

const DEFAULT_MESSAGES = {
  network: 'No hay conexión con el servidor. Tus cambios siguen guardados en este dispositivo.',
  timeout: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.',
  not_found: 'No existe ningún personaje con ese enlace (o fue eliminado).',
  forbidden: 'No tienes permiso para modificar este personaje.',
  conflict: 'La copia en línea cambió desde otro dispositivo.',
  payload_too_large: 'El personaje es demasiado grande. Prueba con una imagen más pequeña.',
  rate_limited: 'Demasiadas operaciones seguidas. Espera unos minutos.',
  server_error: 'El servidor tuvo un problema. Inténtalo más tarde.',
  invalid: 'Los datos enviados no son válidos.',
  unauthorized_content: 'Este personaje usa contenido Homebrew que el DM no ha publicado en la campaña.',
  server_not_ready: 'El servidor en línea no está preparado (faltan sus funciones de base de datos). Avisa a quien administra la app.',
  campaigns_unavailable: 'Las campañas necesitan el servidor en línea (Supabase), que no está configurado en esta instalación.',
  // AgSt 1.67: inventarios compartidos y Alianzas.
  insufficient: 'No hay tantas unidades (o tanto dinero) para mover.',
  full: 'No cabe: el inventario no tiene casillas libres suficientes.',
  not_accepted: 'Ese inventario no admite ese tipo de objeto.',
  closed: 'Esa propuesta ya está cerrada.',
  not_empty: 'Todavía tiene objetos o dinero: vacíalo o fusiónalo antes.',
  taken: 'Ese terreno ya tiene dueño.',
  level_limit: 'El Clan ya tiene todos los terrenos que permite su nivel.',
  // AgSt 1.71: construcciones en los terrenos de las Alianzas.
  collision: 'No cabe ahí: choca con otra construcción, con rocas o se sale del terreno.',
  building_limit: 'Ya no se pueden levantar más de esas en este terreno.',
  // AgSt 1.72: población.
  not_for_sale: 'Ese terreno no está a la venta ahora (piso cerrado, condición sin cumplir o estado que lo impide).',
  no_housing: 'No hay viviendas libres: construye casas o viviendas en los terrenos del Clan.',
  // AgSt 2.52: muebles de la Carpintería.
  not_furniture: 'Eso no es un mueble de la Carpintería.',
  furniture_limit: 'La base ya tiene 30 muebles: recoge alguno antes.',
  // AgSt 2.60: carretas y barcos de la Construcción.
  not_vehicle: 'Ese vehículo ya no está en la ficha.',
  vehicle_busy: 'Ese vehículo todavía está en obra.',
  vehicle_limit: 'Esa ficha ya tiene 6 vehículos: entrega o desarma alguno antes.',
  // AgSt 2.69: partes y sesiones.
  duplicate: 'Ya hay otra parte con ese número en el capítulo.',
  in_progress: 'Esa sesión sigue en curso: termínala antes de borrarla.',
  rank: 'Te falta rango en Construcción para esa mejora (Oficial para el nivel 2, Maestro para el 3).',
};

async function request(method, path, { body, token, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetchImpl(`${BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    console.error(`[api] ${method} ${path}`, err);
    const code = err?.name === 'AbortError' ? 'timeout' : 'network';
    throw new ApiError(code, DEFAULT_MESSAGES[code], 0, err);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return null;
  let payload = null;
  try { payload = await res.json(); } catch { /* respuesta sin JSON */ }

  if (!res.ok) {
    const code = payload?.error?.code ?? (res.status >= 500 ? 'server_error' : 'http_error');
    const message = payload?.error?.message ?? DEFAULT_MESSAGES[code] ?? 'No se pudo completar la operación.';
    console.warn(`[api] ${method} ${path} → ${res.status}`, payload);
    throw new ApiError(code, message, res.status);
  }
  if (!payload) throw new ApiError('server_error', DEFAULT_MESSAGES.server_error, res.status);
  return payload;
}

export function createApi(fetchImpl) {
  const opts = (o = {}) => (fetchImpl ? { ...o, fetchImpl } : o);
  return {
    createCharacter: (document) => request('POST', '/api/characters', opts({ body: { document } })),
    getCharacter: (id) => request('GET', `/api/characters/${encodeURIComponent(id)}`, opts()),
    updateCharacter: (id, document, { token, revision }) =>
      request('PUT', `/api/characters/${encodeURIComponent(id)}`, opts({ body: { document, revision }, token })),
    deleteCharacter: (id, token) => request('DELETE', `/api/characters/${encodeURIComponent(id)}`, opts({ token })),
  };
}

// ── Supabase (funciones RPC de supabase/migrations) ─────────────────────────

const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY ?? '';

/** ¿Hay un servidor Supabase configurado? (necesario para las campañas) */
export const hasSupabase = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

/**
 * Cliente de las funciones RPC. Las excepciones de PostgreSQL llegan como
 * { code: 'P0001', message: '<código>' }: el mensaje ES el código estable.
 */
export function createRpc({ url = SUPABASE_URL, key = SUPABASE_KEY, fetchImpl = (...a) => fetch(...a) } = {}) {
  return async function rpc(fn, params) {
    if (!url || !key) throw new ApiError('campaigns_unavailable', DEFAULT_MESSAGES.campaigns_unavailable);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        // Las claves «publishable» (sb_publishable_…) van sólo en `apikey`; las
        // «anon» antiguas (JWT) también como Authorization.
        headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(params ?? {}),
        signal: controller.signal,
      });
    } catch (err) {
      console.error(`[rpc] ${fn}`, err);
      const code = err?.name === 'AbortError' ? 'timeout' : 'network';
      throw new ApiError(code, DEFAULT_MESSAGES[code], 0, err);
    } finally {
      clearTimeout(timer);
    }
    let payload = null;
    try { payload = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) {
      const raw = String(payload?.message ?? '');
      // PGRST202: la función RPC no existe (migración sin aplicar en Supabase).
      const code = Object.hasOwn(DEFAULT_MESSAGES, raw) ? raw
        : payload?.code === 'PGRST202' || (res.status === 404 && /function/i.test(raw)) ? 'server_not_ready'
        : res.status === 413 ? 'payload_too_large'
          : res.status === 429 ? 'rate_limited'
            : res.status >= 500 ? 'server_error' : 'http_error';
      console.warn(`[rpc] ${fn} → ${res.status}`, payload);
      // `rpc`: qué función falló (para decir qué migración falta).
      throw Object.assign(new ApiError(code, DEFAULT_MESSAGES[code] ?? 'No se pudo completar la operación.', res.status), { rpc: fn });
    }
    return payload;
  };
}

/** Misma interfaz que createApi, pero sobre Supabase. */
export function createSupabaseApi(rpc = createRpc()) {
  return {
    createCharacter: (document) => rpc('share_create', { document }),
    getCharacter: (id) => rpc('share_get', { share_id: id }),
    updateCharacter: (id, document, { token, revision }) => rpc('share_update', { share_id: id, token, document, expected_revision: revision ?? null }),
    deleteCharacter: (id, token) => rpc('share_delete', { share_id: id, token }),
  };
}

/** API de campañas (sólo con Supabase). */
export function createCampaignApi(rpc = createRpc()) {
  return {
    create: (name) => rpc('campaign_create', { name }),
    get: (id, key) => rpc('campaign_get', { campaign_id: id, key }),
    update: (id, dmKey, { name = null, rules = null } = {}) => rpc('campaign_update', { campaign_id: id, dm_key: dmKey, name, rules }),
    rotateInvite: (id, dmKey) => rpc('campaign_rotate_invite', { campaign_id: id, dm_key: dmKey }),
    setDetails: (id, dmKey, details) => rpc('campaign_set_details', { campaign_id: id, dm_key: dmKey, details }),
    upsertContent: (id, key, { type, data, contentId = null, status = null }) => rpc('content_upsert', { campaign_id: id, key, type, data, content_id: contentId, status }),
    setStatus: (id, dmKey, contentId, status) => rpc('content_set_status', { campaign_id: id, dm_key: dmKey, content_id: contentId, status }),
    remove: (id, dmKey, contentId) => rpc('content_delete', { campaign_id: id, dm_key: dmKey, content_id: contentId }),
    // Jugadores, PJ y registro (supabase/migrations/20261118000000_campanas_jugadores.sql).
    join: (id, code, name, role = 'jugador') => rpc('campaign_join', { campaign_id: id, invite_code: code, name, role }),
    me: (id, key) => rpc('campaign_me', { campaign_id: id, key }),
    roster: (id, key) => rpc('campaign_roster', { campaign_id: id, key }),
    memberUpdate: (id, dmKey, memberId, { status = null, role = null } = {}) => rpc('member_update', { campaign_id: id, dm_key: dmKey, member_id: memberId, status, role }),
    /** AgSt 1.66: el DM corrige el nombre de un jugador (1–30 caracteres). */
    memberRename: (id, dmKey, memberId, name) => rpc('member_rename', { campaign_id: id, dm_key: dmKey, member_id: memberId, name }),
    setAccess: (id, dmKey, openInvite) => rpc('campaign_set_access', { campaign_id: id, dm_key: dmKey, open_invite: openInvite }),
    pcLink: (id, key, document, summary) => rpc('pc_link', { campaign_id: id, key, document, summary }),
    pcReview: (id, dmKey, pcId, status) => rpc('pc_review', { campaign_id: id, dm_key: dmKey, pc_id: pcId, status }),
    /** El DM quita un PJ de la campaña (borra la copia; el registro se conserva). */
    pcRemove: (id, dmKey, pcId) => rpc('pc_remove', { campaign_id: id, dm_key: dmKey, pc_id: pcId }),
    pcGet: (id, key, pcId) => rpc('pc_get', { campaign_id: id, key, pc_id: pcId }),
    pcSave: (id, key, pcId, { document = null, summary = null, revision, events = [], state = null, privacy = null }) =>
      rpc('pc_save', { campaign_id: id, key, pc_id: pcId, document, summary, expected_revision: revision, events, state, privacy }),
    eventAdd: (id, key, { kind, text, data = null, pcId = null, visibility = 'publico', day = null }) =>
      rpc('event_add', { campaign_id: id, key, kind, message: text, data, pc_id: pcId, visibility, day }),
    events: (id, key, { before = null, pcId = null, limit = 50, session = null, pinnedOnly = false } = {}) => rpc('events_list', {
      campaign_id: id, key, before_id: before, pc_id: pcId, lim: limit, ...(session != null ? { session } : {}), ...(pinnedOnly ? { pinned_only: true } : {}),
    }),
    // Registro: anclar y eliminar (20261120000000_registro_anclas.sql).
    eventPin: (id, dmKey, eventId, { scope = 'todos', pinned = true } = {}) => rpc('event_pin', { campaign_id: id, dm_key: dmKey, event_id: eventId, scope, pinned }),
    eventDelete: (id, dmKey, eventId) => rpc('event_delete', { campaign_id: id, dm_key: dmKey, event_id: eventId }),
    sessionStart: (id, dmKey, title = '', chapterId = null, partId = null) => rpc('session_start', {
      campaign_id: id, dm_key: dmKey, title, ...(chapterId != null ? { chapter_id: chapterId } : {}), ...(partId != null ? { part_id: partId } : {}),
    }),
    // Mundo, capítulos e intercambio (20261119000000_mundo_sesiones.sql).
    worldList: (id, key) => rpc('world_list', { campaign_id: id, key }),
    worldUpsert: (id, key, { entryId = null, kind, title, data = {}, secret = {}, reveal = null, revealedTo = null }) =>
      rpc('world_upsert', { campaign_id: id, key, entry_id: entryId, kind, title, data, secret, reveal, revealed_to: revealedTo }),
    worldDelete: (id, key, entryId) => rpc('world_delete', { campaign_id: id, key, entry_id: entryId }),
    // Enemigos y encuentros del DM (20261215000000_enemigos.sql, AgSt 2.41).
    enemiesList: (id, dmKey) => rpc('enemies_list', { campaign_id: id, key: dmKey }),
    enemiesGet: (id, dmKey, entryId) => rpc('enemies_get', { campaign_id: id, key: dmKey, entry_id: entryId }),
    enemiesUpsert: (id, dmKey, { entryId = null, kind, title, summary = {}, data }) =>
      rpc('enemies_upsert', { campaign_id: id, key: dmKey, entry_id: entryId, kind, title, summary, data }),
    enemiesDelete: (id, dmKey, entryId) => rpc('enemies_delete', { campaign_id: id, key: dmKey, entry_id: entryId }),
    sessionsList: (id, key) => rpc('sessions_list', { campaign_id: id, key }),
    chapterUpsert: (id, dmKey, { chapterId = null, title, summary = '' }) => rpc('chapter_upsert', { campaign_id: id, dm_key: dmKey, chapter_id: chapterId, title, summary }),
    // `partId` sólo viaja si se indica (undefined = servidor sin Partes todavía).
    sessionUpdate: (id, dmKey, sessionId, { title = '', summary = '', dmNotes = '', chapterId = null, partId }) =>
      rpc('session_update', { campaign_id: id, dm_key: dmKey, session_id: sessionId, title, summary, dm_notes: dmNotes, chapter_id: chapterId, ...(partId !== undefined ? { part_id: partId } : {}) }),
    // Partes, borrar sesiones y Misiones (20261223000000_misiones_partes.sql, AgSt 2.69).
    partUpsert: (id, dmKey, { partId = null, chapterId = null, number = null, title, summary = '' }) =>
      rpc('part_upsert', { campaign_id: id, dm_key: dmKey, part_id: partId, chapter_id: chapterId, number, title, summary }),
    partDelete: (id, dmKey, partId) => rpc('part_delete', { campaign_id: id, dm_key: dmKey, part_id: partId }),
    sessionDelete: (id, dmKey, sessionId) => rpc('session_delete', { campaign_id: id, dm_key: dmKey, session_id: sessionId }),
    missionsList: (id, key) => rpc('missions_list', { campaign_id: id, key }),
    missionSave: (id, dmKey, { missionId = null, category, title, summary = '', objectives = [], reward = '', status = 'disponible', hidden = false, dmNotes = '', targets = [], kind = 'mision', mainFloor }) =>
      rpc('mission_save', { campaign_id: id, dm_key: dmKey, mission_id: missionId, category, kind, title, summary, objectives, reward, status, hidden, dm_notes: dmNotes, targets,
        // 2.79 (20261228000000): sólo se envía si la misión es o era principal.
        ...(mainFloor === undefined ? {} : { main_floor: mainFloor }) }),
    missionDelete: (id, dmKey, missionId) => rpc('mission_delete', { campaign_id: id, dm_key: dmKey, mission_id: missionId }),
    // Biblioteca (20261224000000_biblioteca.sql, AgSt 2.70).
    booksList: (id, key) => rpc('books_list', { campaign_id: id, key }),
    bookGet: (id, key, bookId) => rpc('book_get', { campaign_id: id, key, book_id: bookId }),
    bookSave: (id, dmKey, { bookId = null, title, subtitle = '', synopsis = '', cover = {}, visibility = 'campana', editors = [] }) =>
      rpc('book_save', { campaign_id: id, dm_key: dmKey, book_id: bookId, title, subtitle, synopsis, cover, visibility, editors }),
    bookDelete: (id, dmKey, bookId) => rpc('book_delete', { campaign_id: id, dm_key: dmKey, book_id: bookId }),
    bookChapterSave: (id, key, bookId, { chapterId = null, number = null, title, subtitle = '', status = 'borrador', sessionChapterId = null, refs = [], cover = {} }) =>
      rpc('book_chapter_save', { campaign_id: id, key, book_id: bookId, chapter_id: chapterId, number, title, subtitle, status, session_chapter_id: sessionChapterId, refs, cover }),
    bookChapterDelete: (id, key, bookId, chapterId) => rpc('book_chapter_delete', { campaign_id: id, key, book_id: bookId, chapter_id: chapterId }),
    bookPartSave: (id, key, bookId, { partId = null, chapterId = null, number = null, title, subtitle = '', sessionPartId = null }) =>
      rpc('book_part_save', { campaign_id: id, key, book_id: bookId, part_id: partId, chapter_id: chapterId, number, title, subtitle, session_part_id: sessionPartId }),
    bookPartDelete: (id, key, bookId, partId) => rpc('book_part_delete', { campaign_id: id, key, book_id: bookId, part_id: partId }),
    bookFromSessions: (id, key, bookId) => rpc('book_from_sessions', { campaign_id: id, key, book_id: bookId }),
    bookReorder: (id, key, bookId, kind, ids) => rpc('book_reorder', { campaign_id: id, key, book_id: bookId, kind, ids }),
    bookSectionGet: (id, key, bookId, sectionId) => rpc('book_section_get', { campaign_id: id, key, book_id: bookId, section_id: sectionId }),
    bookSectionSave: (id, key, bookId, { sectionId = null, chapterId, partId = null, title = '', blocks = [], sessionIds = [], expectedRevision = null }) =>
      rpc('book_section_save', { campaign_id: id, key, book_id: bookId, section_id: sectionId, chapter_id: chapterId, part_id: partId, title, blocks, session_ids: sessionIds, expected_revision: expectedRevision }),
    bookSectionDelete: (id, key, bookId, sectionId) => rpc('book_section_delete', { campaign_id: id, key, book_id: bookId, section_id: sectionId }),
    bookRevisions: (id, key, bookId, sectionId) => rpc('book_revisions_list', { campaign_id: id, key, book_id: bookId, section_id: sectionId }),
    bookRevision: (id, key, bookId, sectionId, revision) => rpc('book_revision_get', { campaign_id: id, key, book_id: bookId, section_id: sectionId, revision }),
    bookImagePut: (id, key, bookId, { data, width = 0, height = 0, credit = '' }) => rpc('book_image_put', { campaign_id: id, key, book_id: bookId, data, width, height, credit }),
    bookImageGet: (id, key, bookId, imageId) => rpc('book_image_get', { campaign_id: id, key, book_id: bookId, image_id: imageId }),
    bookImages: (id, key, bookId) => rpc('book_images_list', { campaign_id: id, key, book_id: bookId }),
    bookImageDelete: (id, key, bookId, imageId) => rpc('book_image_delete', { campaign_id: id, key, book_id: bookId, image_id: imageId }),
    bookPublicGet: (publicId) => rpc('book_public_get', { public_id: publicId }),
    bookPublicSection: (publicId, sectionId) => rpc('book_public_section', { public_id: publicId, section_id: sectionId }),
    bookPublicImage: (publicId, imageId) => rpc('book_public_image', { public_id: publicId, image_id: imageId }),
    pcTransfer: (id, key, { fromPc, toPc, revision, itemIndex = null, itemName = null, qty = 1, coins = null }) =>
      rpc('pc_transfer', { campaign_id: id, key, from_pc: fromPc, to_pc: toPc, expected_revision: revision, item_index: itemIndex, item_name: itemName, qty, coins }),
    sessionEnd: (id, dmKey) => rpc('session_end', { campaign_id: id, dm_key: dmKey }),
  };
}

/** Mercado de la Tienda por campaña (sólo con Supabase). Ver supabase/migrations/20261112000000_tienda.sql. */
export function createShopMarketApi(rpc = createRpc()) {
  return {
    get: (campaignId, key) => rpc('shop_market_get', { campaign_id: campaignId, key }),
    save: (campaignId, key, world, expectedRevision) => rpc('shop_market_save', { campaign_id: campaignId, key, world, expected_revision: expectedRevision }),
  };
}

/**
 * Alianzas, grupos e inventarios compartidos (AgSt 1.67, sólo en campañas).
 * Ver supabase/migrations/20261202000000_alianzas.sql.
 */
export function createAllianceApi(rpc = createRpc()) {
  return {
    overview: (id, key) => rpc('shared_overview', { campaign_id: id, key }),
    ledger: (id, key, { allianceId = null, groupId = null, beforeId = null, limit = 50 } = {}) =>
      rpc('shared_ledger_list', { campaign_id: id, key, alliance_id: allianceId, group_id: groupId, before_id: beforeId, max_rows: limit }),
    // DM
    groupSave: (id, dmKey, { groupId = null, name, color = '' }) => rpc('group_save', { campaign_id: id, dm_key: dmKey, group_id: groupId, name, color }),
    groupAssign: (id, dmKey, pcId, groupId) => rpc('group_assign', { campaign_id: id, dm_key: dmKey, pc_id: pcId, group_id: groupId }),
    groupDelete: (id, dmKey, groupId, mergeInto = null) => rpc('group_delete', { campaign_id: id, dm_key: dmKey, group_id: groupId, merge_into: mergeInto }),
    // 2.53 · DM: monedas al Tesoro (o quitarlas) y subir de nivel cobrando del Tesoro.
    treasuryAdjust: (id, dmKey, { requestId, allianceId, amountCp, reason = '' }) =>
      rpc('alliance_treasury_adjust', { campaign_id: id, dm_key: dmKey, request_id: requestId, alliance_id: allianceId, amount_cp: amountCp, reason }),
    levelUp: (id, dmKey, { requestId, allianceId, level, costCp = 0 }) =>
      rpc('alliance_level_up', { campaign_id: id, dm_key: dmKey, request_id: requestId, alliance_id: allianceId, level, cost_cp: costCp }),
    allianceSave: (id, dmKey, { allianceId = null, name, motto = '', level = 1, government = 'lider', approvalCp = 0, emblem = {} }) =>
      rpc('alliance_save', { campaign_id: id, dm_key: dmKey, alliance_id: allianceId, name, motto, level, government, approval_cp: approvalCp, emblem }),
    /** 2.80 (20261229000000_disolver_clan.sql): borra el Clan; hay que escribir su nombre. */
    allianceDissolve: (id, dmKey, allianceId, confirmName) =>
      rpc('alliance_dissolve', { campaign_id: id, dm_key: dmKey, alliance_id: allianceId, confirm_name: confirmName }),
    /** Día Fantasma (20261217000000_alianzas_integridad.sql, AgSt 2.43): sólo el DM. */
    ghostDeliver: (id, dmKey, { requestId, containerId, oficio, dias, lines, detalle = {} }) =>
      rpc('alliance_ghost_deliver', { campaign_id: id, key: dmKey, request_id: requestId, container_id: containerId, oficio, dias, lines, detalle }),
    containerSave: (id, dmKey, { containerId = null, allianceId = null, groupId = null, kind, name, slotsItems, slotsWeapons, accepts = null }) =>
      rpc('container_save', { campaign_id: id, dm_key: dmKey, container_id: containerId, alliance_id: allianceId, group_id: groupId, kind, name, slots_items: slotsItems, slots_weapons: slotsWeapons, accepts }),
    // DM o administradores de la Alianza
    memberSet: (id, key, { actingPc = null, allianceId, memberKey, npcName = null, role = 'miembro', perms = null, votes = true, remove = false }) =>
      rpc('alliance_member_set', { campaign_id: id, key, acting_pc: actingPc, alliance_id: allianceId, member_key: memberKey, pc_id: null, npc_name: npcName, role, perms, votes, remove }),
    // Jugadores
    transfer: (id, key, { requestId, pcId, containerId, direction, lines }) =>
      rpc('inventory_transfer', { campaign_id: id, key, request_id: requestId, pc_id: pcId, container_id: containerId, direction, lines }),
    money: (id, key, { requestId, pcId, allianceId = null, groupId = null, direction, amountCp }) =>
      rpc('money_transfer', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, group_id: groupId, direction, amount_cp: amountCp }),
    proposalCreate: (id, key, { pcId = null, allianceId, kind, title, payload = {}, deadlineDay = null }) =>
      rpc('proposal_create', { campaign_id: id, key, pc_id: pcId, alliance_id: allianceId, kind, title, payload, deadline_day: deadlineDay }),
    proposalVote: (id, key, proposalId, voterKey, vote) => rpc('proposal_vote', { campaign_id: id, key, proposal_id: proposalId, voter_key: voterKey, vote }),
    proposalClose: (id, key, proposalId, force = false) => rpc('proposal_close', { campaign_id: id, key, proposal_id: proposalId, force }),
    proposalDecide: (id, key, { pcId = null, proposalId, approve }) => rpc('proposal_decide', { campaign_id: id, key, pc_id: pcId, proposal_id: proposalId, approve }),
    // AgSt 1.70: terrenos de las Alianzas
    landClaims: (id, key) => rpc('land_claims_list', { campaign_id: id, key }),
    landBuy: (id, key, { requestId, pcId, allianceId, plotId, priceCp, plot = {} }) =>
      rpc('alliance_land_buy', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, price_cp: priceCp, plot }),
    // AgSt 1.71: construir en los terrenos de las Alianzas
    sites: (id, key) => rpc('alliance_sites', { campaign_id: id, key }),
    build: (id, key, { requestId, pcId, allianceId, plotId, buildingId = null, x = null, y = null, rot = 0, useMaterials = true, repairUid = null }) =>
      rpc('alliance_build', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, building_id: buildingId, x, y, rot, use_materials: useMaterials, repair_uid: repairUid }),
    // 2.57 · Construcción: mejorar un edificio y trabajar en una obra de la Alianza.
    upgrade: (id, key, { requestId, pcId, allianceId, plotId, uid }) =>
      rpc('alliance_building_upgrade', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, uid }),
    siteWork: (id, key, { requestId, pcId, allianceId, plotId, uid, quitar = 0, exito = false }) =>
      rpc('alliance_site_work', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, uid, quitar, exito }),
    demolish: (id, key, { requestId, pcId, allianceId, plotId, uid }) =>
      rpc('alliance_demolish', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, uid }),
    siteSave: (id, key, { pcId, allianceId, plotId, revision, moves = [], roads = [] }) =>
      rpc('alliance_site_save', { campaign_id: id, key, pc_id: pcId, alliance_id: allianceId, plot_id: plotId, revision, moves, roads }),
    // AgSt 1.73: organizar (mover pilas entre inventarios)
    containerMove: (id, key, { requestId, pcId = null, fromId, toId, lines }) =>
      rpc('container_move', { campaign_id: id, key, request_id: requestId, pc_id: pcId, from_id: fromId, to_id: toId, lines }),
    // AgSt 2.52: muebles de la Carpintería en la base de la Alianza
    furniturePlace: (id, key, { requestId, pcId, allianceId, index, name }) =>
      rpc('furniture_place', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, item_index: index, item_name: name }),
    furnitureRemove: (id, key, { requestId, pcId, containerId }) =>
      rpc('furniture_remove', { campaign_id: id, key, request_id: requestId, pc_id: pcId, container_id: containerId }),
    // AgSt 2.60: un vehículo de la ficha pasa a ser un inventario del grupo o la Alianza (y vuelve vacío)
    vehicleGive: (id, key, { requestId, pcId, uid, allianceId = null, groupId = null }) =>
      rpc('vehicle_give', { campaign_id: id, key, request_id: requestId, pc_id: pcId, vehicle_uid: uid, alliance_id: allianceId, group_id: groupId }),
    vehicleTake: (id, key, { requestId, pcId, containerId }) =>
      rpc('vehicle_take', { campaign_id: id, key, request_id: requestId, pc_id: pcId, container_id: containerId }),
    // AgSt 1.72: población y acontecimientos
    people: (id, key) => rpc('alliance_people', { campaign_id: id, key }),
    recruit: (id, key, { requestId, pcId, allianceId, kind, name, oficio, exp }) =>
      rpc('alliance_recruit', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, kind, name, oficio, exp }),
    dismiss: (id, key, { requestId, pcId, allianceId, personId }) =>
      rpc('alliance_dismiss', { campaign_id: id, key, request_id: requestId, pc_id: pcId, alliance_id: allianceId, person_id: personId }),
    npcSave: (id, dmKey, { allianceId, personId = null, name, funcion = '', guardian = false, ref = '', salaryCp = 0 }) =>
      rpc('alliance_npc_save', { campaign_id: id, dm_key: dmKey, alliance_id: allianceId, person_id: personId, name, funcion, guardian, ref, salary_cp: salaryCp }),
    reputationSet: (id, dmKey, allianceId, reputation) => rpc('alliance_reputation_set', { campaign_id: id, dm_key: dmKey, alliance_id: allianceId, reputation }),
    // 2.76: jornada de un recluta o contratado (8 o 12 h).
    personShift: (id, key, { pcId, allianceId, personId, jornada }) => rpc('alliance_person_shift', { campaign_id: id, key, pc_id: pcId, alliance_id: allianceId, person_id: personId, jornada }),
    eventCreate: (id, dmKey, { allianceId, kind, icon, title, body = '', test = '', decide = 'dm', status = 'oculto', effects = {} }) =>
      rpc('alliance_event_create', { campaign_id: id, dm_key: dmKey, alliance_id: allianceId, kind, icon, title, body, test, decide, status, effects }),
    eventStatus: (id, dmKey, eventId, status) => rpc('alliance_event_status', { campaign_id: id, dm_key: dmKey, event_id: eventId, status }),
    eventResolve: (id, key, { pcId = null, eventId, outcome }) => rpc('alliance_event_resolve', { campaign_id: id, key, pc_id: pcId, event_id: eventId, outcome }),
  };
}

/** Con Supabase configurado se usa para compartir; si no, el backend propio (/api). */
export const api = hasSupabase() ? createSupabaseApi() : createApi();
export const campaignApi = createCampaignApi();
export const shopMarketApi = createShopMarketApi();
export const allianceApi = createAllianceApi();

/** URL pública de un personaje compartido. */
export function shareUrl(cloudId) {
  return `${window.location.origin}/personaje/${encodeURIComponent(cloudId)}`;
}
