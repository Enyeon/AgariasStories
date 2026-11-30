/**
 * Forja · lo que decide el DM (AgSt 1.64, fase 4). Vive en el mundo del
 * mercado (world.forja), así el DM lo gestiona sin tocar la ficha del jugador:
 *
 *   solicitudes  [{ id, charId, charName, disenoId, nombre, firma, otros[], dia, estado, rarezas?, nota?, resuelta? }]
 *                «Otro efecto» inventado por un jugador: el DM lo aprueba
 *                (y fija su rareza) o lo rechaza. Sin aprobar no se forja.
 *   ajustes      { alquilerCp, tiempo }  precio de la forja alquilada por día
 *                y multiplicador del tiempo de todas las obras.
 */
import { cloneWorld } from './state.js';

const RAREZAS = ['comun', 'poco-comun', 'raro', 'muy-raro', 'legendario'];
export const AJUSTES_POR_DEFECTO = Object.freeze({ alquilerCp: 200, tiempo: 1 });

function ensure(w) {
  w.forja ??= {};
  w.forja.solicitudes = Array.isArray(w.forja.solicitudes) ? w.forja.solicitudes : [];
  w.forja.ajustes ??= {};
  return w.forja;
}

/** Huella de los «otros efectos» de un diseño: si cambian, hace falta otra aprobación. */
export const firmaOtros = (otros = []) => otros.map((o) => `${o.via}|${String(o.texto).trim().toLowerCase()}`).join('§').slice(0, 1200);

/** Ajustes de la Forja del mundo (con los valores por defecto). */
export function ajustesForja(world) {
  const a = world?.forja?.ajustes ?? {};
  return {
    alquilerCp: Number.isFinite(a.alquilerCp) ? a.alquilerCp : AJUSTES_POR_DEFECTO.alquilerCp,
    tiempo: Number.isFinite(a.tiempo) ? a.tiempo : AJUSTES_POR_DEFECTO.tiempo,
  };
}

/**
 * Estado de la aprobación de unos «otros efectos». → { estado: 'falta'|'pendiente'|'aprobada'|'rechazada', solicitud? }
 * `forja` = world.forja (o la copia que reciben los Oficios).
 */
export function aprobacionDe(forja, { charId, disenoId, otros }) {
  if (!otros?.length) return { estado: 'aprobada', solicitud: null };
  const firma = firmaOtros(otros);
  const s = [...(forja?.solicitudes ?? [])].reverse().find((x) => x.charId === charId && x.disenoId === disenoId && x.firma === firma);
  return s ? { estado: s.estado, solicitud: s } : { estado: 'falta', solicitud: null };
}

/** El jugador pide al DM que apruebe sus efectos inventados. */
export function solicitarEfecto(world, { charId, charName, disenoId, nombre, otros }) {
  if (!charId) return { error: 'Elige un personaje.' };
  if (!otros?.length) return { error: 'Este diseño no tiene efectos inventados.' };
  const prev = aprobacionDe(world.forja, { charId, disenoId, otros });
  if (prev.estado === 'pendiente') return { error: 'Ya está pedido: espera a que el DM decida.' };
  if (prev.estado === 'aprobada') return { error: 'El DM ya lo aprobó.' };
  const w = cloneWorld(world);
  const F = ensure(w);
  F.solicitudes.push({
    id: `fx-${charId}-${disenoId}-${w.day}-${F.solicitudes.length}`.slice(0, 120),
    charId: String(charId).slice(0, 80), charName: String(charName ?? '').slice(0, 80), disenoId: String(disenoId).slice(0, 40), nombre: String(nombre ?? '').slice(0, 80),
    firma: firmaOtros(otros), otros: otros.slice(0, 3).map((o) => ({ texto: String(o.texto).slice(0, 200), rareza: RAREZAS.includes(o.rareza) ? o.rareza : 'poco-comun', via: o.via === 'mecanismo' ? 'mecanismo' : 'magia' })),
    dia: w.day, estado: 'pendiente',
  });
  F.solicitudes = F.solicitudes.slice(-150);
  return { world: w, message: 'Pedido al DM. Cuando lo apruebe, podrás forjarlo.' };
}

/** El DM aprueba (fijando la rareza de cada efecto) o rechaza. */
export function resolverEfecto(world, { id, aprobar, rarezas = [], nota = '', isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide sobre los efectos inventados.' };
  const s0 = (world.forja?.solicitudes ?? []).find((x) => x.id === id);
  if (!s0 || s0.estado !== 'pendiente') return { error: 'Esa solicitud ya no está pendiente.' };
  const w = cloneWorld(world);
  const s = ensure(w).solicitudes.find((x) => x.id === id);
  s.estado = aprobar ? 'aprobada' : 'rechazada';
  s.resuelta = w.day;
  s.nota = String(nota ?? '').slice(0, 300);
  if (aprobar) s.rarezas = s.otros.map((o, i) => (RAREZAS.includes(rarezas[i]) ? rarezas[i] : o.rareza));
  return { world: w, message: aprobar ? `Aprobado: «${s.nombre || 'diseño'}» de ${s.charName || 'un PJ'}.` : `Rechazado: «${s.nombre || 'diseño'}».` };
}

/** El DM cambia los ajustes de la Forja de su mundo. */
export function ajustarForja(world, { alquilerCp, tiempo, isDm }) {
  if (!isDm) return { error: 'Sólo el DM cambia los ajustes de la Forja.' };
  const w = cloneWorld(world);
  const a = ensure(w).ajustes;
  if (alquilerCp !== undefined) a.alquilerCp = Math.max(0, Math.min(1_000_000, Math.round(Number(alquilerCp) || 0)));
  if (tiempo !== undefined) a.tiempo = Math.max(0.25, Math.min(4, Math.round((Number(tiempo) || 1) * 100) / 100));
  return { world: w, message: 'Ajustes de la Forja guardados.' };
}
