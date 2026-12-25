// Trabajo diario de Reclutas y Contratados de una Alianza (AgSt 2.76).
// Lo hace el servidor (migración 20261227000000, agarias.work_settle) cuando
// pasan los días; aquí está el catálogo que usa (una copia exacta va en la
// migración) y lo que se muestra: jornada, cansancio y lo que rinde al día.

import DATA from '../../data/alianzas/trabajo.json';
import { OFICIO_DEFS } from '../shop/propios.js';
import { nombreMaterial, refMaterial } from '../oficios/core/recompensas.js';

export const TRABAJO = DATA;
export const JORNADAS_ALIANZA = Object.freeze({ 8: '8 h', 12: '12 h (rinde más; puede cansarse)' });

/** Recursos que deja un recolector: [{ recurso, ref, nombre, peso, valorCp }]. */
export function recursosDe(oficioPoblacion) {
  if (!Object.hasOwn(DATA.recolectores, oficioPoblacion)) return [];
  const r = DATA.recolectores[oficioPoblacion];
  const def = OFICIO_DEFS[r.oficio];
  return r.lista.map((recurso) => ({
    recurso, ref: refMaterial(r.oficio, recurso, 'comun'), nombre: nombreMaterial(def, recurso, 'comun'),
    peso: def.pesoDe?.(recurso) ?? def.pesoLb, valorCp: def.valorCp(recurso, 'comun'),
  }));
}

/** Lo que el servidor necesita (la migración lleva una copia exacta). */
export function catalogoTrabajoServidor() {
  const { $comment, recolectores, ...rest } = DATA; // eslint-disable-line no-unused-vars
  return { ...rest, recolectores: Object.fromEntries(Object.keys(recolectores).map((k) => [k, recursosDe(k)])) };
}

/** Bloques de 4 h que trabaja hoy. */
export function bloquesHoy(p, dia) {
  if (p.tiredUntil >= dia) return 1;
  return p.jornada === 12 ? 3 : 2;
}

/** Valor medio (pc) de lo que produce al día un recolector con su jornada. */
export function rindeAlDia(p) {
  if (!Object.hasOwn(DATA.recolectores, p.oficio)) return 0;
  const media = (DATA.produccion.min + DATA.produccion.max) / 2;
  return Math.round(((p.salaryCp ?? 0) / 60) * media * (p.jornada === 12 ? 3 : 2));
}

/** ¿Trabaja solo cada día? ('recursos', 'obras' o null) */
export function tipoTrabajo(oficio) {
  if (Object.hasOwn(DATA.recolectores, oficio)) return 'recursos';
  if (oficio === 'constructor') return 'obras';
  return null;
}
