/**
 * Lo que la Ciclotecnia guarda en la ficha (character.oficios.estado.ciclotecnia):
 *   hoja      la hoja de borrador de la Mesa (gratis: nada se gasta hasta «Probar»)
 *   activo    el número del grimorio donde se anota
 *   intentos  cuántas veces probó (para que cada tirada sea distinta)
 *   ultimo    el último intento, para anotarlo: { id, hoja, res, gasto, dia, exito, anotado }
 * Las páginas viven en los grimorios del inventario (grimorio.js).
 */
import { normalizarHoja, hojaVacia } from './hoja.js';
import { normalizarRes } from './grimorio.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export const cicloVacio = () => ({ hoja: hojaVacia(), activo: 1, intentos: 0, ultimo: null });

export function normalizarCiclotecnia(raw) {
  if (!isObj(raw)) return cicloVacio();
  const u = raw.ultimo;
  return {
    hoja: normalizarHoja(raw.hoja),
    activo: int(raw.activo, 1, 999, 1),
    intentos: int(raw.intentos, 0, 1e9, 0),
    ultimo: isObj(u) ? {
      id: str(u.id, 40), hoja: normalizarHoja(u.hoja), res: normalizarRes(u.res), gasto: str(u.gasto, 200),
      dia: int(u.dia, 0, 100_000, 0), exito: u.exito === true, anotado: u.anotado === true,
    } : null,
  };
}

export const cicloDe = (character) => normalizarCiclotecnia(character?.oficios?.estado?.ciclotecnia);
