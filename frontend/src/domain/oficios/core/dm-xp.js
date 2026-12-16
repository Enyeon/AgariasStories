/**
 * AgSt 2.50 · El DM da (o quita) experiencia de oficios a un PJ.
 *
 * Es la misma experiencia que dan las jornadas (`oficios.maestria[oficio].xp`):
 * suma rangos igual que trabajar. No toca especialidades: si el PJ llega a un
 * rango que da una, la elige él en el oficio.
 */
import INDICE from '../../../data/oficios/index.json';
import { OFICIO_IDS } from './estado.js';
import { maestriaDe, rangoDe } from './maestria.js';

const XP_MAX = 1_000_000;
const PASO_MAX = 100_000;

/** Oficios abiertos que guardan experiencia. → [{ id, nombre, icono }] */
export function oficiosConXp() {
  return INDICE.oficios
    .filter((o) => o.estado === 'disponible' && OFICIO_IDS.includes(o.id))
    .map((o) => ({ id: o.id, nombre: o.nombre, icono: o.icono }));
}

/** Experiencia y rango de cada oficio del PJ (rango sin contar el oficio de origen). */
export function xpOficios(character) {
  return oficiosConXp().map((o) => {
    const xp = maestriaDe(character, o.id).xp;
    return { ...o, xp, rango: rangoDe(xp).nombre };
  });
}

/**
 * `cambios`: { [oficio]: cantidad } (negativa = quita; nunca baja de 0).
 * → { character, events, cambios: [{ id, nombre, antes, despues, rangoAntes, rangoDespues }] } o { error }
 */
export function dmXpOficios(character, cambios = {}, motivo = '') {
  const ofs = new Map(oficiosConXp().map((o) => [o.id, o]));
  const c = structuredClone(character);
  c.oficios ??= {};
  c.oficios.maestria ??= {};
  const hechos = [];
  for (const [id, raw] of Object.entries(cambios ?? {})) {
    const o = ofs.get(id);
    const n = Math.max(-PASO_MAX, Math.min(PASO_MAX, Math.trunc(Number(raw)) || 0));
    if (!o || !n) continue;
    const m = maestriaDe(c, id);
    const despues = Math.max(0, Math.min(XP_MAX, m.xp + n));
    if (despues === m.xp) continue;
    c.oficios.maestria[id] = { xp: despues, especialidades: m.especialidades };
    hechos.push({ id, nombre: o.nombre, icono: o.icono, antes: m.xp, despues, rangoAntes: rangoDe(m.xp).nombre, rangoDespues: rangoDe(despues).nombre });
  }
  if (!hechos.length) return { error: 'No cambió nada: pon una cantidad en algún oficio.' };
  const partes = hechos.map((h) => {
    const d = h.despues - h.antes;
    return `${h.icono} ${h.nombre} ${d > 0 ? '+' : ''}${d}${h.rangoAntes !== h.rangoDespues ? ` (${h.rangoAntes} → ${h.rangoDespues})` : ''}`;
  });
  const por = String(motivo ?? '').trim().slice(0, 120);
  return {
    character: c,
    cambios: hechos,
    events: [{ kind: 'oficio', text: `⚒️ Experiencia de oficio: ${partes.join(' · ')}${por ? `. ${por}` : '.'}`.slice(0, 480), visibility: 'privado', data: { oficios: hechos.map((h) => ({ id: h.id, xp: h.despues - h.antes })) } }],
  };
}
