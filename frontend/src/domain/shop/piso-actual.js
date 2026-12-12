/**
 * Piso actual de cada PJ en Lord 100 (AgSt 2.30).
 *
 * La progresión del mundo marca hasta qué piso llegó el grupo (`progress.current`).
 * Cada PJ puede estar en cualquiera de los pisos ya alcanzados: lo elige en
 * Oficios (o viajando por pisos en la Tienda) y las dos pantallas muestran
 * ese piso (sus criaturas, minerales, maderas, negocios…).
 *
 *   world.pisoActual = { [charId]: { piso, alcanzado } }
 *
 * `alcanzado` recuerda hasta dónde había llegado el grupo cuando se eligió:
 * si después llegan a un piso nuevo, el PJ pasa a ese piso automáticamente.
 */
import { progressOf } from './floors.js';

const entero = (v) => Math.trunc(Number(v));

/** Piso donde está el PJ (null si el mundo no tiene pisos). */
export function pisoActualDe(world, charId) {
  const p = progressOf(world);
  if (!p.enabled) return null;
  const max = Math.max(1, entero(p.current) || 1);
  const e = world?.pisoActual?.[charId ?? '_'];
  const piso = entero(e?.piso);
  if (e && entero(e.alcanzado) === max && piso >= 1 && piso <= max) return piso;
  return max;
}

/** Guarda el piso elegido (modifica `world`). → el piso guardado o { error } */
export function fijarPiso(world, charId, n) {
  const p = progressOf(world);
  if (!p.enabled) return { error: 'Este mundo no tiene progresión por pisos.' };
  const max = Math.max(1, entero(p.current) || 1);
  const piso = Math.max(1, Math.min(max, entero(n) || 1));
  world.pisoActual = { ...(world.pisoActual ?? {}), [charId ?? '_']: { piso, alcanzado: max } };
  return piso;
}
