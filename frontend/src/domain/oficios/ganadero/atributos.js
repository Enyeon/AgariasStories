/**
 * Atributos de cada animal (AgSt 2.32). Cada animal tiene los atributos de su
 * especie (bloque.atributos: FUE, DES, CON, INT, SAB, CAR) con una variación
 * aleatoria (± G.porte.variacion), y un PORTE:
 *
 *   común · ⭐ Élite · 👑 Alfa
 *
 * Los de porte Élite o Alfa suman mucho a su atributo principal (el más alto
 * de la especie) y tienen más PG. El porte depende de cómo llegó el animal:
 * comprado (de raza: Élite), cazado vivo (según la calidad de la presa),
 * robado (según por cuánto acertaste) o nacido en la granja (al azar).
 *
 * Se guardan en el animal (`atr`, `porte`) al crearlo; a los animales de antes
 * de la 2.32 se les calculan con una semilla fija (siempre los mismos).
 */
import { GANADERO as G, especie } from './datos.js';
import { dados } from '../core/dados.js';
import { ABILITY_KEYS } from '../../constants.js';

export const PORTE = G.porte;
export const PORTES = G.porte.portes;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Índice del atributo principal de la especie (el más alto; a igualdad, el primero). */
export function principalDe(base) {
  return base.reduce((m, v, i) => (v > base[m] ? i : m), 0);
}

/** Atributos de un animal nuevo. → [FUE, DES, CON, INT, SAB, CAR] o null si la especie no tiene bloque. */
export function generarAtributos(especieId, porte = 'comun', ...semilla) {
  const base = especie(especieId)?.bloque?.atributos;
  if (!Array.isArray(base)) return null;
  const r = dados('ganadero-atr', especieId, ...semilla);
  const v = G.porte.variacion;
  const out = base.map((x) => clamp(x + r.d(2 * v + 1) - v - 1, 1, 30));
  const [min, max] = (PORTES[porte] ?? PORTES.comun).principal;
  if (max > 0) {
    const i = principalDe(base);
    out[i] = clamp(Math.max(out[i], base[i]) + min + r.d(max - min + 1) - 1, 1, 30);
  }
  return out;
}

/** Atributos de un animal (los guardados o, si es de antes, los de su semilla fija). */
export function atributosDe(a) {
  if (Array.isArray(a?.atr) && a.atr.length === 6) return a.atr;
  return generarAtributos(a?.especie, porteDe(a), a?.id, a?.desde ?? 0);
}

export const porteDe = (a) => (Object.hasOwn(PORTES, a?.porte ?? '') ? a.porte : 'comun');

/** Campos de porte y atributos para un animal que se crea. */
export function nacimiento(especieId, porte, ...semilla) {
  const p = Object.hasOwn(PORTES, porte) ? porte : 'comun';
  const atr = generarAtributos(especieId, p, ...semilla);
  return { ...(p !== 'comun' ? { porte: p } : {}), ...(atr ? { atr } : {}) };
}

/** Porte de una presa cazada viva según su calidad. */
export const porteDeCaza = (calidad) => G.porte.caza[calidad] ?? 'comun';

/** Porte de una cría robada según la tirada. */
export function porteDeRobo(tirada) {
  if (!tirada?.exito) return 'comun';
  if (tirada.natural === 20 || tirada.margen >= G.porte.robo.alfa) return 'alfa';
  return tirada.margen >= G.porte.robo.elite ? 'elite' : 'comun';
}

/** Porte de una cría nacida en la granja (1 en 10; 1 en 4 si un padre es Élite o Alfa). */
export function porteDeCria(r, padresDestacados) {
  return r.d(padresDestacados ? G.porte.cria.deElite : G.porte.cria.elite) === 1 ? 'elite' : 'comun';
}

/** «FUE 14 · DES 12 …» */
const CORTO = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
export const textoAtributos = (atr) => (atr ?? []).map((v, i) => `${CORTO[i]} ${v}`).join(' · ');

/** Atributos como objeto de la ficha ({ fuerza: 14, … }). */
export const atributosFicha = (atr) => Object.fromEntries(ABILITY_KEYS.map((k, i) => [k, atr[i]]));

/** Normaliza lo guardado. */
export function normAtributos(a) {
  const out = {};
  if (Object.hasOwn(PORTES, a?.porte ?? '') && a.porte !== 'comun') out.porte = a.porte;
  if (Array.isArray(a?.atr) && a.atr.length === 6 && a.atr.every((x) => Number.isFinite(Number(x)))) out.atr = a.atr.map((x) => clamp(Math.trunc(Number(x)), 1, 30));
  return out;
}
