/**
 * Cristal energizador (AgSt 2.13): guarda energía para la Ciclotecnia.
 * `item.energizador = { cargas }`; cada cristal guarda 3 (PROPUESTA). Varios
 * apilados suman. Recién comprado, lleno.
 */
import { CICLO } from './hoja.js';

const U = CICLO.usos;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const POR_CRISTAL = U.energizador.cargas;

export const esEnergizador = (it) => it?.ref === U.energizador.ref || isObj(it?.energizador);
/** Cargas de un cristal (o de varios apilados). Recién comprado, lleno. */
export function normalizarEnergizador(raw, cantidad = 1) {
  const max = POR_CRISTAL * Math.max(1, Math.trunc(Number(cantidad)) || 1);
  const n = isObj(raw) && Number.isFinite(Number(raw.cargas)) ? Math.trunc(Number(raw.cargas)) : max;
  return { cargas: Math.max(0, Math.min(max, n)) };
}
export const maxCargas = (it) => POR_CRISTAL * Math.max(1, Math.trunc(Number(it?.quantity)) || 1);
export const cargasDe = (it) => normalizarEnergizador(it?.energizador, it?.quantity).cargas;
/** Cristales del PJ → [{ index, it, cargas, max }] */
export const energizadoresDe = (character) => (character?.equipment?.items ?? [])
  .map((it, index) => ({ index, it }))
  .filter(({ it }) => esEnergizador(it) && (Number(it.quantity) || 0) > 0)
  .map(({ index, it }) => ({ index, it, cargas: cargasDe(it), max: maxCargas(it) }));

