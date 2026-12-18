/**
 * Mejorar edificios (AgSt 2.57, fase 2 de la Construcción).
 *
 * Un edificio terminado sube de nivel 1 → 2 → 3. Cada nivel es una obra
 * (cuesta la mitad del edificio y luego el edificio entero, y dura la mitad de
 * sus días) que el PJ puede acelerar trabajando en ella como en cualquier obra.
 * Para encargarla, el PJ necesita rango en Construcción: Oficial para el
 * nivel 2 y Maestro para el 3.
 *
 *   · Terrenos personales: cada tipo de edificio tiene su efecto por nivel
 *     (establo: lugares de corral; almacén y local: productos; posada:
 *     habitaciones; granja: cosecha; empalizada y torre: defensa).
 *   · Alianzas: los edificios con inventario ganan +25 % de casillas por
 *     nivel y los que alojan gente, +2 de población (lo aplica el servidor).
 */
import { CONS as C } from './datos.js';
import { maestriaDe, rangoDe, RANGOS } from '../core/maestria.js';

export const MEJ = C.mejoras;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Nivel de un edificio (1 si nunca se mejoró). */
export const nivelDe = (n) => clamp(Math.trunc(Number(n)) || 1, 1, MEJ.max);

/** Lo que gana un edificio de los Terrenos por nivel (o null si no se mejora). */
export const efectoTerreno = (buildingId) => MEJ.terrenos[buildingId] ?? null;

/** ¿Se puede mejorar este edificio de una Alianza? (tiene inventario o aloja gente) */
export const mejorableAlianza = (def) => Boolean(def?.contenedor || def?.poblacion);

/** Lo que gana un edificio de una Alianza por nivel. */
export function efectoAlianza(def) {
  const out = [];
  if (def?.contenedor) out.push(`+${Math.round(MEJ.alianzas.contenedor * 100)} % de casillas en su inventario`);
  if (def?.poblacion) out.push(`+${MEJ.alianzas.poblacion} de población`);
  return out.join(' y ');
}

/** Rango de Construcción que pide subir a `nivel` (índice de RANGOS). */
export const rangoPara = (nivel) => MEJ.maestria[clamp(nivel, 2, MEJ.max) - 2];

/** ¿Tiene el PJ rango para encargarla? → '' o el motivo */
export function motivoRango(character, nivel, { dm = false } = {}) {
  if (dm) return '';
  const pide = rangoPara(nivel);
  const r = rangoDe(maestriaDe(character, 'construccion').xp);
  return r.indice >= pide ? '' : `Para subir a nivel ${nivel} necesitas ser ${RANGOS[pide].nombre} en Construcción (eres ${r.nombre}).`;
}

/** Coste (pc) y días de subir a `nivel` un edificio que cuesta `cost` y dura `days`. */
export const costeMejora = (cost, nivel) => Math.round(cost * MEJ.coste[clamp(nivel, 2, MEJ.max) - 2]);
export const diasMejora = (days) => Math.max(1, Math.round(days * MEJ.dias));
