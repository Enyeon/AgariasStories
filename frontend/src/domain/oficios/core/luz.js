/**
 * Luz para los oficios que la necesitan (bajo tierra, en el abismo…).
 *
 *   Con luz del inventario (antorcha, vela, lámpara, linterna…): se trabaja
 *   con normalidad, pero al terminar puede gastarse y desaparecer.
 *   Con visión en la oscuridad: no hace falta luz (no se gasta ninguna), y
 *   nada más: ver en grises no da ventajas extra.
 *   A oscuras: desventaja en las tiradas que dependen de la vista.
 *
 * Una luz mágica (piedra luminosa, «luz continua») no se gasta nunca.
 */
import { dados } from './dados.js';

// Probabilidad de gastarse al terminar una actividad (de 0 a 1), de peor a mejor.
const FUENTES = [
  { patron: /luz continua|piedra luminosa|orbe de luz|luz eterna/i, gasto: 0, nombre: 'luz mágica' },
  { patron: /linterna/i, gasto: 0.1 },
  { patron: /l[áa]mpara/i, gasto: 0.15 },
  { patron: /antorcha/i, gasto: 0.35 },
  // 2.63: la vela larga de la Artesanía dura cuatro horas.
  { patron: /vela larga/i, gasto: 0.2 },
  { patron: /vela/i, gasto: 0.5 },
];

const RE_VISION = /visi[oó]n en la (oscuridad|sombra)|darkvision/i;

/** ¿El PJ ve en la oscuridad? (rasgos de raza, rasgos propios o el Shadow Knight). */
export function veEnOscuridad(character, raceInfo = '') {
  if (RE_VISION.test(raceInfo)) return true;
  if ((character?.traits ?? []).some((t) => RE_VISION.test(`${t?.name ?? ''} ${t?.description ?? ''}`))) return true;
  if ((character?.levels ?? []).some((l) => l?.classKey === 'shadow')) return true;
  return RE_VISION.test(String(character?.notes?.features ?? ''));
}

/** La mejor luz del inventario → { index, nombre, gasto } o null. */
export function luzDelInventario(character) {
  let best = null;
  (character?.equipment?.items ?? []).forEach((it, index) => {
    if ((Number(it.quantity) || 0) < 1) return;
    const f = FUENTES.find((x) => x.patron.test(it.name ?? ''));
    if (f && (!best || f.gasto < best.gasto)) best = { index, nombre: it.name, gasto: f.gasto };
  });
  return best;
}

/**
 * Cómo ve el PJ al trabajar → { modo: 'luz'|'vision'|'oscuras', luz, texto }.
 * Con visión en la oscuridad no se enciende nada (no se gasta).
 */
export function iluminacion(character, raceInfo = '') {
  if (veEnOscuridad(character, raceInfo)) return { modo: 'vision', luz: null, texto: 'Visión en la oscuridad: no necesitas luz.' };
  const luz = luzDelInventario(character);
  if (luz) return { modo: 'luz', luz, texto: `${luz.nombre}${luz.gasto ? ` (puede gastarse: ${Math.round(luz.gasto * 100)} %)` : ' (no se gasta)'}.` };
  return { modo: 'oscuras', luz: null, texto: 'A oscuras: desventaja en las tiradas que dependen de la vista. Lleva una antorcha, una lámpara o una linterna.' };
}

/** ¿Se gasta la luz al terminar? (tirada con semilla) */
export function seGastaLuz(ilum, seed) {
  if (ilum?.modo !== 'luz' || !ilum.luz?.gasto) return false;
  return dados(seed, 'luz').d(100) <= Math.round(ilum.luz.gasto * 100);
}
