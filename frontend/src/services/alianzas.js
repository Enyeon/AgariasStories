// Alianzas, grupos e inventarios compartidos (AgSt 1.67). Sólo en campañas.
//
// Todo pasa por el servidor (supabase/migrations/20261202000000_alianzas.sql):
// quién ve qué, quién puede mover qué y el registro de movimientos los decide
// la base de datos, no el dispositivo.
//
// Movimientos (problemas 9 y 10 de la propuesta):
//   - Una llamada por movimiento, aunque sean 20 cosas (selección múltiple).
//   - Cada movimiento lleva un requestId: si se corta la conexión, se reintenta
//     UNA vez con el mismo id y el servidor no lo duplica.
//   - El servidor cambia la ficha de campaña y devuelve la revisión nueva; aquí
//     se trae esa versión a la copia del dispositivo (refreshCopy), que combina
//     con lo que hubiera sin subir.

import { allianceApi, ApiError } from './api.js';
import { campaignError } from './campaign-play.js';
import { campaignCopyId } from './characters.js';
import { nuevoRequestId } from '../domain/alianzas/movimientos.js';

const RETRY = new Set(['network', 'timeout']);
const fail = (err) => {
  const e = campaignError(err);
  if (!e.userMessage && err instanceof ApiError) e.userMessage = err.userMessage;
  throw e;
};

export function createAlianzas({ api = allianceApi, homebrew, characters = null }) {
  const keyOf = (id) => {
    const key = homebrew.membership(id)?.key;
    if (!key) fail(new ApiError('forbidden', 'No tienes acceso a esta campaña.'));
    return key;
  };
  const dmKey = (id) => {
    const m = homebrew.membership(id);
    if (m?.role !== 'dm') fail(new ApiError('forbidden', 'Sólo el DM puede hacer eso.'));
    return m.key;
  };
  const call = (p) => p.catch(fail);

  /** Movimiento idempotente: si falla la red, reintenta una vez con el MISMO requestId. */
  async function move(fn, params) {
    const requestId = params.requestId ?? nuevoRequestId();
    try {
      return await fn({ ...params, requestId });
    } catch (err) {
      if (err instanceof ApiError && RETRY.has(err.code)) return fn({ ...params, requestId }).catch(fail);
      return fail(err);
    }
  }

  /** Trae a este dispositivo la ficha que cambió el servidor. */
  async function syncPc(campaignId, pcId) {
    if (!characters?.refreshCopy) return null;
    try { return await characters.refreshCopy(campaignCopyId(campaignId, pcId)); } catch { return null; }
  }

  return {
    overview: async (id) => call(api.overview(id, keyOf(id))),
    ledger: async (id, opts) => call(api.ledger(id, keyOf(id), opts)),

    // ── Jugadores ──
    async depositar(id, { pcId, containerId, lineas }) {
      const res = await move((p) => api.transfer(id, keyOf(id), p), { pcId, containerId, direction: 'depositar', lines: lineas });
      await syncPc(id, pcId);
      return res;
    },
    /** Si el valor supera el límite de la Alianza, devuelve { pending: proposalId } y no mueve nada. */
    async retirar(id, { pcId, containerId, lineas }) {
      const res = await move((p) => api.transfer(id, keyOf(id), p), { pcId, containerId, direction: 'retirar', lines: lineas });
      if (!res.pending) await syncPc(id, pcId);
      return res;
    },
    async dinero(id, { pcId, allianceId = null, groupId = null, direction, amountCp }) {
      const res = await move((p) => api.money(id, keyOf(id), p), { pcId, allianceId, groupId, direction, amountCp });
      if (!res.pending) await syncPc(id, pcId);
      return res;
    },
    /** Terrenos ocupados por Alianzas: [{ plotId, allianceId, label }]. */
    terrenosOcupados: async (id) => call(api.landClaims(id, keyOf(id))),
    /** Comprar un terreno con el Tesoro (en Mesa redonda devuelve { pending }). */
    comprarTerreno: async (id, params) => move((p) => api.landBuy(id, keyOf(id), p), params),
    // ── Terrenos de la Alianza (1.71) ──
    /** Mapas de los terrenos de mis Alianzas: { day, sites: [{ plotId, allianceId, plot, layout, revision }] }. */
    terrenos: async (id) => call(api.sites(id, keyOf(id))),
    /** Construir o reparar (en Mesa redonda devuelve { pending }). */
    construir: async (id, params) => move((p) => api.build(id, keyOf(id), p), params),
    derribar: async (id, params) => move((p) => api.demolish(id, keyOf(id), p), params),
    /** 2.57: sube un edificio de nivel (Construcción). */
    mejorar: async (id, params) => move((p) => api.upgrade(id, keyOf(id), p), params),
    /** 2.57: una jornada del PJ en una obra o mejora de la Alianza (la tirada se hizo en el oficio). */
    trabajarObra: async (id, params) => move((p) => api.siteWork(id, keyOf(id), p), params),
    /** Mover / girar edificios y caminos. Falla con «conflict» si otro guardó antes. */
    guardarMapa: async (id, params) => call(api.siteSave(id, keyOf(id), params)),
    /** Mover pilas de un inventario compartido a otro del mismo dueño (1.73). lines: [{ stackId, qty }]. */
    organizar: async (id, params) => move((p) => api.containerMove(id, keyOf(id), p), params),
    // 2.52: muebles de la Carpintería (salen de la ficha y vuelven a ella).
    async colocarMueble(id, { pcId, allianceId, index, name }) {
      const res = await move((p) => api.furniturePlace(id, keyOf(id), p), { pcId, allianceId, index, name });
      await syncPc(id, pcId);
      return res;
    },
    async recogerMueble(id, { pcId, containerId }) {
      const res = await move((p) => api.furnitureRemove(id, keyOf(id), p), { pcId, containerId });
      await syncPc(id, pcId);
      return res;
    },
    // 2.60: carretas y barcos de la Construcción (salen de la ficha vacíos y vuelven vacíos).
    async entregarVehiculo(id, { pcId, uid, allianceId = null, groupId = null }) {
      const res = await move((p) => api.vehicleGive(id, keyOf(id), p), { pcId, uid, allianceId, groupId });
      await syncPc(id, pcId);
      return res;
    },
    async recuperarVehiculo(id, { pcId, containerId }) {
      const res = await move((p) => api.vehicleTake(id, keyOf(id), p), { pcId, containerId });
      await syncPc(id, pcId);
      return res;
    },
    // ── Población y acontecimientos (1.72) ──
    /** { day, alliances: [{ allianceId, reputation, debtCp, capacity, occupants, taxCp, people, events }] }. Cobra los meses que pasaron. */
    poblacion: async (id) => call(api.people(id, keyOf(id))),
    reclutar: async (id, params) => move((p) => api.recruit(id, keyOf(id), p), params),
    despedir: async (id, params) => move((p) => api.dismiss(id, keyOf(id), p), params),
    /** 2.76: jornada de 8 o 12 h de un recluta o contratado. */
    jornada: async (id, params) => call(api.personShift(id, keyOf(id), params)),
    resolverEvento: async (id, params) => call(api.eventResolve(id, keyOf(id), params)),
    proponer: async (id, params) => call(api.proposalCreate(id, keyOf(id), params)),
    votar: async (id, proposalId, voterKey, vote) => call(api.proposalVote(id, keyOf(id), proposalId, voterKey, vote)),
    cerrar: async (id, proposalId, force = false) => call(api.proposalClose(id, keyOf(id), proposalId, force)),
    async decidir(id, { pcId = null, proposalId, approve }) {
      const res = await call(api.proposalDecide(id, keyOf(id), { pcId, proposalId, approve }));
      const target = res?.payload?.pcId;
      if (res?.status === 'aprobada' && target) await syncPc(id, target);
      return res;
    },
    miembro: async (id, params) => call(api.memberSet(id, keyOf(id), params)),

    // ── DM ──
    guardarGrupo: async (id, params) => call(api.groupSave(id, dmKey(id), params)),
    asignarGrupo: async (id, pcId, groupId) => call(api.groupAssign(id, dmKey(id), pcId, groupId)),
    eliminarGrupo: async (id, groupId, mergeInto = null) => call(api.groupDelete(id, dmKey(id), groupId, mergeInto)),
    guardarAlianza: async (id, params) => call(api.allianceSave(id, dmKey(id), params)),
    /** 2.80 · DM: disuelve el Clan (falla con «in_use» si quedan muebles o vehículos de los jugadores). */
    disolverAlianza: async (id, allianceId, nombre) => call(api.allianceDissolve(id, dmKey(id), allianceId, nombre)),
    /** 2.53 · DM: suma (o resta, con amountCp negativo) monedas al Tesoro. */
    ajustarTesoro: async (id, params) => move((p) => api.treasuryAdjust(id, dmKey(id), p), params),
    /** 2.53 · DM: sube un nivel; costCp > 0 lo cobra del Tesoro. */
    subirNivel: async (id, params) => move((p) => api.levelUp(id, dmKey(id), p), params),
    guardarInventario: async (id, params) => call(api.containerSave(id, dmKey(id), params)),
    /**
     * Día Fantasma: entrega lo simulado en un inventario de la Alianza. El requestId
     * es el de la simulación: tocar «Confirmar» dos veces (o reintentar) no duplica.
     */
    entregarFantasma: async (id, params) => move((p) => api.ghostDeliver(id, dmKey(id), p), params),
    guardarPnj: async (id, params) => call(api.npcSave(id, dmKey(id), params)),
    reputacion: async (id, allianceId, reputation) => call(api.reputationSet(id, dmKey(id), allianceId, reputation)),
    crearEvento: async (id, params) => call(api.eventCreate(id, dmKey(id), params)),
    estadoEvento: async (id, eventId, status) => call(api.eventStatus(id, dmKey(id), eventId, status)),
  };
}
