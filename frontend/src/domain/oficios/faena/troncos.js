/**
 * Troncos especiales del Leñador (AgSt 1.78, fase B de la ampliación de oficios).
 *
 * Se suman a las maderas de cada zona. Cada uno tiene una probabilidad por
 * tala (cada faena con éxito; el doble con un hallazgo) y sólo aparece:
 *  - en la Torre, en los pisos cuyo bioma encaja con él (y desde su piso
 *    mínimo); el DM puede abrirlo o cerrarlo en cada piso;
 *  - en el mundo D&D (sin pisos), como tronco raro desde su zona mínima.
 * En los dos casos hace falta trabajar en su zona mínima o más adentro.
 */
import { pisoDe } from '../../lord100/atlas.js';

/** Biomas de «bosque» (los troncos normales crecen en cualquiera). */
export const esBosque = (bioma) => /^(bosque|selva|jardin)/.test(String(bioma ?? ''));

/** Biomas de las zonas de un piso de Lord 100. */
export const biomasDePiso = (piso) => [...new Set((pisoDe(piso)?.zonas ?? []).map((z) => z.bioma).filter(Boolean))];

/** ¿El tronco encaja con el piso por sí solo (sin lo que decida el DM)? */
export function encajaEnPiso(t, piso) {
  if (t.pisoMin && piso < t.pisoMin) return false;
  const biomas = biomasDePiso(piso);
  return t.biomas === 'bosque' ? biomas.some(esBosque) : biomas.some((b) => t.biomas.includes(b));
}

/** Lo que decidió el DM para un piso: { [troncoId]: true (abierto) | false (cerrado) }. */
export const decisionesDm = (lord100, piso) => lord100?.troncos?.[piso] ?? {};

/**
 * Estado de cada tronco en un piso (o en el mundo D&D si `piso` es null):
 * → [{ ...tronco, abierto, porDefecto, dm: true|false|null }]
 */
export function troncosDelPiso(cfg, piso, lord100 = null) {
  const lista = cfg?.troncos?.lista ?? [];
  const dm = piso ? decisionesDm(lord100, piso) : {};
  return lista.map((t) => {
    const porDefecto = piso ? encajaEnPiso(t, piso) : true;
    const d = typeof dm[t.id] === 'boolean' ? dm[t.id] : null;
    return { ...t, porDefecto, dm: d, abierto: d ?? porDefecto };
  });
}

/** Troncos que pueden salir al talar en esta zona y este piso. */
export function troncosDisponibles(cfg, { zona, piso = null, lord100 = null }) {
  if (!zona) return [];
  return troncosDelPiso(cfg, piso, lord100).filter((t) => t.abierto && zona.n >= t.zonaMin);
}

/**
 * Tirada de tronco especial tras una tala con éxito. Se tira por cada tronco
 * disponible y, si salen varios, gana el más raro. `r` es un generador de
 * dados (core/dados.js). → { recurso, n, tronco } | null
 */
export function tirarTronco(r, disponibles, { hallazgo = false } = {}) {
  let mejor = null;
  for (const t of disponibles) {
    const umbral = Math.round(t.pct * (hallazgo ? 2 : 1) * 1000); // sobre 100 000
    if (r.d(100000) <= umbral && (!mejor || t.pct < mejor.pct)) mejor = t;
  }
  return mejor ? { recurso: mejor.recurso, n: mejor.haces ?? 1, tronco: mejor } : null;
}

/** «0,5 %», «0,01 %». */
export const pctTexto = (pct) => `${String(pct).replace('.', ',')} %`;
