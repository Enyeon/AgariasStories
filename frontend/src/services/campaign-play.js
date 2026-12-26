// Campañas en juego: miembros, PJ por campaña, registro y herramientas del DM.
//
// Las claves salen de las membresías guardadas en este dispositivo
// (services/homebrew.js). Las fichas de los PJ de campaña son COPIAS: el
// personaje original del jugador no se toca. La copia vive en el servidor y,
// en el dispositivo del jugador, también como un personaje más (id cp_…) que
// se abre en la ficha y en la Tienda como cualquier otro.

import { cleanName, PLAYER_NAME_MAX } from '../domain/names.js';
import { campaignApi as defaultApi, ApiError } from './api.js';
import { createDocument, campaignCopyId } from './characters.js';
import { parseDocument } from '../domain/validation.js';
import { pcSummary, dmGiveHomebrewItem } from '../domain/campaign-play.js';
import { getEntry, listEntries } from '../content/registry.js';
import { itemIdOf } from '../content/library.js';

const MESSAGES = {
  forbidden: 'No tienes permiso para hacer eso en esta campaña (o tu acceso está pendiente o fue retirado).',
  not_found: 'No se encontró en la campaña (pudo eliminarse).',
  conflict: 'La ficha cambió mientras tanto. Inténtalo de nuevo.',
  payload_too_large: 'Se alcanzó el límite de la campaña (miembros, PJ o tamaño).',
  rate_limited: 'Hay demasiadas solicitudes pendientes en esta campaña. Pide al DM que las revise.',
  invalid: 'Los datos no son válidos.',
  server_not_ready: 'El servidor todavía no tiene esta función.',
  duplicate: 'Ya hay otra parte con ese número en el capítulo.',
  in_progress: 'Esa sesión sigue en curso: termínala antes de borrarla.',
  in_use: 'Todavía hay muebles o vehículos de los jugadores colocados ahí: que los recojan antes (vacíos vuelven a su ficha).',
};

// Qué migración trae cada función nueva (para el aviso «falta aplicar…»).
const MIGRATION_OF = [
  [/^alliance_dissolve$/, '20261229000000_disolver_clan.sql (disolver un Clan)'],
  [/^mission_save$/, '20261228000000_misiones_principales.sql (misiones principales por piso)'],
  [/^(part_|session_delete$|missions_list$|mission_)/, '20261223000000_misiones_partes.sql (partes, borrar sesiones y Misiones)'],
  [/^alliance_ghost_deliver$/, '20261217000000_alianzas_integridad.sql (Día Fantasma e integridad de los Clanes)'],
  [/^enemies_/, '20261215000000_enemigos.sql (enemigos y encuentros del DM)'],
  [/^container_move$/, '20261207000000_alianzas_organizar.sql (organizar los inventarios compartidos)'],
  [/^(alliance_person_shift)$/, '20261227000000_trabajadores.sql (trabajo diario de reclutas y contratados)'],
  [/^(alliance_people|alliance_recruit|alliance_dismiss|alliance_npc_save|alliance_reputation_set|alliance_event_create|alliance_event_status|alliance_event_resolve)$/, '20261206000000_alianzas_poblacion.sql (población y acontecimientos de los Clanes)'],
  [/^(alliance_sites|alliance_build|alliance_demolish|alliance_site_save)$/, '20261205000000_alianzas_construcciones.sql (construir en los terrenos de los Clanes)'],
  [/^(land_claims_list|alliance_land_buy)$/, '20261204000000_alianzas_terrenos.sql (terrenos de los Clanes)'],
  [/^member_rename$/, '20261201000000_renombrar_miembro.sql (renombrar jugadores)'],
  [/^(shared_|group_|alliance_|container_save$|inventory_transfer$|money_transfer$|proposal_)/, '20261202000000_alianzas.sql (Clanes, grupos e inventarios compartidos)'],
  [/^(event_pin|event_delete)$/, '20261120000000_registro_anclas.sql (anclar y eliminar en el registro)'],
  [/^(world_|sessions_list$|chapter_upsert$|session_update$|pc_transfer$)/, '20261119000000_mundo_sesiones.sql (Mundo, sesiones e intercambio)'],
];
const DEFAULT_MIGRATION = '20261118000000_campanas_jugadores.sql';

/** Error con un texto para la persona usuaria (las RPC devuelven códigos). */
export function campaignError(err) {
  if (!(err instanceof ApiError) || !MESSAGES[err.code]) return err;
  let msg = MESSAGES[err.code];
  if (err.code === 'server_not_ready') {
    const migration = MIGRATION_OF.find(([re]) => re.test(err.rpc ?? ''))?.[1] ?? DEFAULT_MIGRATION;
    msg = `El servidor todavía no tiene esta función: hay que aplicar en Supabase la migración ${migration}.`;
  }
  return Object.assign(new ApiError(err.code, msg, err.status), { userMessage: msg, rpc: err.rpc });
}
const wrap = (p) => p.catch((err) => { throw campaignError(err); });

export function createCampaignPlay({ api = defaultApi, homebrew, characters }) {
  const keyOf = (id) => {
    const key = homebrew.membership(id)?.key;
    if (!key) throw campaignError(new ApiError('forbidden', MESSAGES.forbidden));
    return key;
  };
  const dmKey = (id) => {
    const m = homebrew.membership(id);
    if (m?.role !== 'dm') throw campaignError(new ApiError('forbidden', MESSAGES.forbidden));
    return m.key;
  };
  const ownerKey = (id) => {
    const key = homebrew.ownerKey(id);
    if (!key) throw campaignError(new ApiError('forbidden', MESSAGES.forbidden));
    return key;
  };

  /** Adaptador para services/characters.js (copias de PJ guardadas en el dispositivo). */
  const pcRemote = {
    get: (campaignId, pcId) => wrap(api.pcGet(campaignId, ownerKey(campaignId), pcId)),
    save: (campaignId, pcId, payload) => wrap(api.pcSave(campaignId, ownerKey(campaignId), pcId, payload)),
  };

  /**
   * Aplica una herramienta del DM a un PJ: lee la última versión, aplica `fn`
   * (→ { character, events } | { error }) y guarda con control de revisión.
   * Si alguien guardó a la vez, vuelve a leer y repite (una vez).
   */
  async function dmApply(campaignId, pcId, fn) {
    const key = dmKey(campaignId);
    for (let attempt = 0; attempt < 2; attempt++) {
      const remote = await wrap(api.pcGet(campaignId, key, pcId));
      const { character } = parseDocument(remote.document);
      const res = fn(character);
      if (res.error) return res;
      try {
        const saved = await api.pcSave(campaignId, key, pcId, {
          document: createDocument(res.character), summary: pcSummary(res.character), revision: remote.revision, events: res.events ?? [],
        });
        return { ...res, revision: saved.revision };
      } catch (err) {
        if (err instanceof ApiError && err.code === 'conflict' && attempt === 0) continue;
        throw campaignError(err);
      }
    }
    return { error: MESSAGES.conflict };
  }

  async function pcMeta(campaignId, pcId, key, change) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remote = await wrap(api.pcGet(campaignId, key, pcId));
      try {
        return await api.pcSave(campaignId, key, pcId, { revision: remote.revision, ...change });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'conflict' && attempt === 0) continue;
        throw campaignError(err);
      }
    }
    return null;
  }

  return {
    pcRemote,

    me: (id) => wrap(api.me(id, homebrew.ownerKey(id))),
    roster: (id) => wrap(api.roster(id, keyOf(id))),
    events: (id, opts) => wrap(api.events(id, keyOf(id), opts)),
    addEvent: (id, event) => wrap(api.eventAdd(id, keyOf(id), event)),
    /** Anclas del registro; si el servidor aún no las tiene, lista vacía. */
    pinnedEvents: (id) => api.events(id, keyOf(id), { pinnedOnly: true, limit: 200 }).then((r) => r.events).catch(() => []),
    pinEvent: async (id, eventId, scope, pinned = true) => wrap(api.eventPin(id, dmKey(id), eventId, { scope, pinned })),
    deleteEvent: async (id, eventId) => wrap(api.eventDelete(id, dmKey(id), eventId)),
    pcGet: (id, pcId) => wrap(api.pcGet(id, homebrew.ownerKey(id) ?? keyOf(id), pcId)),

    // DM
    approveMember: (id, memberId) => wrap(api.memberUpdate(id, dmKey(id), memberId, { status: 'activo' })),
    expelMember: (id, memberId) => wrap(api.memberUpdate(id, dmKey(id), memberId, { status: 'expulsado' })),
    removeMember: (id, memberId) => wrap(api.memberUpdate(id, dmKey(id), memberId, { status: 'eliminar' })),
    setMemberRole: (id, memberId, role) => wrap(api.memberUpdate(id, dmKey(id), memberId, { role })),
    renameMember(id, memberId, name) {
      const clean = cleanName(name);
      if (!clean || [...clean].length > PLAYER_NAME_MAX) return Promise.reject(Object.assign(new Error('invalid name'), { userMessage: `El nombre debe tener entre 1 y ${PLAYER_NAME_MAX} caracteres.` }));
      return wrap(api.memberRename(id, dmKey(id), memberId, clean));
    },
    setOpenInvite: (id, open) => wrap(api.setAccess(id, dmKey(id), open)),
    reviewPc: (id, pcId, status) => wrap(api.pcReview(id, dmKey(id), pcId, status)),
    removePc: (id, pcId) => wrap(api.pcRemove(id, dmKey(id), pcId)),
    setPcState: (id, pcId, state) => pcMeta(id, pcId, dmKey(id), { state }),
    startSession: (id, title, chapterId = null, partId = null) => wrap(api.sessionStart(id, dmKey(id), title, chapterId, partId)),
    sessions: (id) => wrap(api.sessionsList(id, keyOf(id))),
    saveChapter: (id, chapter) => wrap(api.chapterUpsert(id, dmKey(id), chapter)),
    updateSession: (id, sessionId, fields) => wrap(api.sessionUpdate(id, dmKey(id), sessionId, fields)),
    savePart: (id, part) => wrap(api.partUpsert(id, dmKey(id), part)),
    deletePart: (id, partId) => wrap(api.partDelete(id, dmKey(id), partId)),
    deleteSession: (id, sessionId) => wrap(api.sessionDelete(id, dmKey(id), sessionId)),

    // Misiones (AgSt 2.69): el servidor filtra lo que ve cada jugador.
    missions: (id) => wrap(api.missionsList(id, keyOf(id))),
    saveMission: (id, mission) => wrap(api.missionSave(id, dmKey(id), mission)),
    deleteMission: (id, missionId) => wrap(api.missionDelete(id, dmKey(id), missionId)),
    /** 2.79: otras campañas en las que eres DM (para copiar misiones). */
    otherDmCampaigns: (id) => homebrew.memberships().filter((m) => m.role === 'dm' && m.id !== id).map((m) => ({ id: m.id, name: m.name || 'Campaña' })),

    // Mundo
    world: (id) => wrap(api.worldList(id, keyOf(id))),
    saveWorld: (id, entry) => wrap(api.worldUpsert(id, keyOf(id), entry)),
    deleteWorld: (id, entryId) => wrap(api.worldDelete(id, keyOf(id), entryId)),

    // Enemigos (sólo el DM; AgSt 2.41)
    enemies: (id) => wrap(api.enemiesList(id, dmKey(id))),
    enemy: (id, entryId) => wrap(api.enemiesGet(id, dmKey(id), entryId)),
    saveEnemy: (id, entry) => wrap(api.enemiesUpsert(id, dmKey(id), entry)),
    deleteEnemy: (id, entryId) => wrap(api.enemiesDelete(id, dmKey(id), entryId)),

    /**
     * Da un objeto (índice + nombre) y/o monedas ({cp,sp,gp,pp}) de la copia
     * local de un PJ a otro PJ de la campaña. Antes se sube lo pendiente; luego
     * el servidor cambia las dos fichas a la vez y aquí se trae la nueva versión.
     */
    async transfer(recordId, toPc, { itemIndex = null, itemName = null, qty = 1, coins = null } = {}) {
      let opened = await characters.open(recordId);
      let pc = opened?.record.pc;
      if (!pc) throw campaignError(new ApiError('not_found', MESSAGES.not_found));
      if (pc.dirty) {
        await characters.save(opened.record, opened.character);
        opened = await characters.open(recordId);
        pc = opened.record.pc;
      }
      const res = await wrap(api.pcTransfer(pc.campaignId, ownerKey(pc.campaignId), { fromPc: pc.pcId, toPc, revision: pc.revision, itemIndex, itemName, qty, coins }));
      await characters.refreshCopy(recordId);
      return res;
    },
    endSession: (id) => wrap(api.sessionEnd(id, dmKey(id))),
    dmApply,

    /**
     * Objetos Homebrew que el DM puede dar en una campaña: los de la campaña
     * (cualquier estado salvo retirado: también un borrador, para dárselo sólo
     * a quien lo encontró) y los de su biblioteca. [{ label, entries }]
     */
    giftableObjects(campaignId) {
      // AgSt 2.73: también armas y vehículos Homebrew.
      const TIPOS = ['objeto', 'arma', 'vehiculo'];
      const usable = (e) => TIPOS.includes(e.type) && e.origin !== 'snapshot' && e.status !== 'retirado';
      const byName = (a, b) => a.item.name.localeCompare(b.item.name, 'es');
      const of = (packId) => TIPOS.flatMap((t) => listEntries(t, { selectable: false, packId }));
      const campaign = of(campaignId).filter(usable).sort(byName);
      const libraryId = homebrew.localPack?.()?.id;
      // Lo que la campaña ya tiene vinculado de la biblioteca sale una sola vez (el de la campaña).
      const linked = new Set(campaign.map((e) => e.item.linkedFrom?.id).filter(Boolean));
      const library = libraryId ? of(libraryId)
        .filter((e) => usable(e) && !linked.has(itemIdOf(e.ref))).sort(byName) : [];
      return [
        { label: 'De la campaña', entries: campaign },
        { label: 'De mi biblioteca', entries: library },
      ].filter((g) => g.entries.length);
    },

    /** El DM le da a un PJ un objeto Homebrew (con su descripción guardada en la ficha). */
    giveHomebrewItem(campaignId, pcId, ref, { quantity = 1, notes = '' } = {}) {
      return dmApply(campaignId, pcId, (c) => dmGiveHomebrewItem(c, getEntry(ref), { quantity, notes }));
    },

    /** El dueño (o el DM) cambia quién ve la ficha completa. */
    setPcPrivacy: (id, pcId, privacy) => pcMeta(id, pcId, homebrew.membership(id)?.role === 'dm' ? dmKey(id) : ownerKey(id), { privacy }),

    /**
     * Vincula una COPIA de un personaje de este dispositivo a la campaña. El
     * original no cambia; la copia queda en «Tus personajes» con la insignia de
     * la campaña y es la que usan la Tienda y el DM.
     */
    async linkCharacter(campaignId, recordId) {
      const opened = await characters.open(recordId);
      if (!opened) throw Object.assign(new Error('Personaje no encontrado.'), { userMessage: 'Ese personaje ya no existe en este dispositivo.' });
      const m = homebrew.membership(campaignId);
      const copy = structuredClone(opened.character);
      copy.campaign = { id: campaignId, name: m?.name ?? '' };
      const res = await wrap(api.pcLink(campaignId, ownerKey(campaignId), createDocument(copy), pcSummary(copy)));
      return characters.adoptCampaignCopy({ campaignId, campaignName: m?.name ?? '', pcId: res.pcId, revision: res.revision, status: res.status, updatedAt: res.updatedAt }, copy);
    },

    /** Descarga en este dispositivo la copia de un PJ propio (p. ej. desde otro dispositivo). */
    async openMine(campaignId, pcId) {
      const local = await characters.open(campaignCopyId(campaignId, pcId)).catch(() => null);
      if (local) {
        await characters.refreshCopy(local.record.id).catch(() => null);
        return local.record.id;
      }
      const remote = await wrap(api.pcGet(campaignId, ownerKey(campaignId), pcId));
      const { character } = parseDocument(remote.document);
      const rec = await characters.adoptCampaignCopy({
        campaignId, campaignName: homebrew.membership(campaignId)?.name ?? '', pcId, revision: remote.revision,
        status: remote.status, state: remote.state, privacy: remote.privacy, updatedAt: remote.updatedAt,
      }, character);
      return rec.id;
    },
  };
}
