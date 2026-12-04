/**
 * Investigador · bandeja del DM (AgSt 1.81). Los hallazgos relevantes de los
 * investigadores viven en el mundo del mercado (world.investigacion), así el
 * DM decide sin tocar la ficha del jugador:
 *
 *   hallazgos [{ id, charId, charName, dia, lugar, clase, titulo, texto,
 *               estado: 'pendiente'|'real'|'menor'|'descartado', nota?, resuelto? }]
 *     real        es lo que parece (el DM escribe qué es: el mapa, la entrada…)
 *     menor       era poca cosa (queda como curiosidad o rumor)
 *     descartado  no hay nada
 */
import { cloneWorld } from './state.js';

export const ESTADOS_HALLAZGO = Object.freeze({
  pendiente: { icono: '⏳', nombre: 'Pendiente del DM' },
  real: { icono: '✅', nombre: 'Es real' },
  menor: { icono: '🤏', nombre: 'Era poca cosa' },
  descartado: { icono: '✕', nombre: 'No era nada' },
});
const CLASES = ['mapa', 'material', 'entrada', 'pista'];
const MAX = 200;

function ensure(w) {
  w.investigacion ??= {};
  w.investigacion.hallazgos = Array.isArray(w.investigacion.hallazgos) ? w.investigacion.hallazgos : [];
  return w.investigacion;
}

export const hallazgosDe = (world) => world?.investigacion?.hallazgos ?? [];
export const pendientes = (world) => hallazgosDe(world).filter((h) => h.estado === 'pendiente');

/** El investigador manda un hallazgo relevante. `id` lo genera el cliente (idempotente). */
export function enviarHallazgo(world, { id, charId, charName, dia, lugar, clase, titulo, texto }) {
  if (!charId) return { error: 'Elige un personaje.' };
  if (!/^[\w:.-]{1,120}$/.test(String(id ?? ''))) return { error: 'Hallazgo no válido.' };
  if (hallazgosDe(world).some((h) => h.id === id)) return { world, message: 'Ya estaba en la bandeja del DM.' };
  const w = cloneWorld(world);
  const I = ensure(w);
  I.hallazgos.push({
    id, charId: String(charId).slice(0, 80), charName: String(charName ?? '').slice(0, 80),
    dia: Math.max(0, Math.trunc(Number(dia) || w.day || 0)), lugar: String(lugar ?? '').slice(0, 120),
    clase: CLASES.includes(clase) ? clase : 'pista', titulo: String(titulo ?? '').slice(0, 80), texto: String(texto ?? '').slice(0, 300),
    estado: 'pendiente',
  });
  // Se recortan primero los ya resueltos más antiguos.
  while (I.hallazgos.length > MAX) {
    const i = I.hallazgos.findIndex((h) => h.estado !== 'pendiente');
    I.hallazgos.splice(i >= 0 ? i : 0, 1);
  }
  return { world: w, message: 'Enviado a la bandeja del DM.' };
}

/** El DM decide qué es el hallazgo. */
export function resolverHallazgo(world, { id, estado, nota = '', isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide qué es un hallazgo.' };
  if (!['real', 'menor', 'descartado', 'pendiente'].includes(estado)) return { error: 'Decisión no válida.' };
  if (!hallazgosDe(world).some((h) => h.id === id)) return { error: 'Ese hallazgo ya no está.' };
  const w = cloneWorld(world);
  const h = ensure(w).hallazgos.find((x) => x.id === id);
  h.estado = estado;
  h.nota = String(nota ?? '').slice(0, 400);
  if (estado === 'pendiente') delete h.resuelto;
  else h.resuelto = w.day;
  return { world: w, message: `${ESTADOS_HALLAZGO[estado].icono} ${h.titulo || 'Hallazgo'} de ${h.charName || 'un PJ'}: ${ESTADOS_HALLAZGO[estado].nombre.toLowerCase()}.` };
}
