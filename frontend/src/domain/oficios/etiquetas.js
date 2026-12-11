/**
 * Etiquetas de materiales (AgSt 1.83). Un material puede ser a la vez
 * «metal» y «mineral», o «vegetal», «alquímico» y «venenoso». Las recetas
 * reconocen materiales compatibles preguntando por una etiqueta
 * (tieneEtiqueta) en vez de listar cada recurso.
 *
 * De dónde salen, en orden:
 *   1. su categoría en su oficio (data/oficios/etiquetas.json → porCategoria);
 *      si no hay, las del oficio (porOficio: recursos de un piso de la Torre);
 *   2. su tipo en la Forja (metal, madera, piedra, hueso, cuero, cristal, gema)
 *      y «mágico» si tiene afinidad arcana;
 *   3. «combustible» si la Forja lo quema;
 *   4. los ajustes del material (porRecurso: poner / quitar);
 *   5. un campo «etiquetas» en el propio recurso, si lo tiene.
 * Sólo datos: no hay que tocar las fichas.
 */
import ET from '../../data/oficios/etiquetas.json';
import MIN from '../../data/oficios/mineria.json';
import LEN from '../../data/oficios/lenador.json';
import CAN from '../../data/oficios/cantera.json';
import CAZ from '../../data/oficios/caza.json';
import PES from '../../data/oficios/pesca.json';
import AGR from '../../data/oficios/agricultura.json';
import REC from '../../data/oficios/recolector.json';
import INV from '../../data/oficios/investigador.json';
import GAN from '../../data/oficios/ganadero.json';
import MAT from '../../data/oficios/forja-materiales.json';
import { recursoAtlas } from '../lord100/atlas.js';

export const ETIQUETAS = ET.etiquetas;
export const ETIQUETA_IDS = Object.freeze(Object.keys(ET.etiquetas));

/** Recursos de cada oficio que da materiales. */
const TABLAS = {
  mineria: MIN.minerales, lenador: LEN.recursos, cantera: CAN.recursos, caza: CAZ.recursos, pesca: PES.especies,
  agricultura: AGR.cultivos, recolector: REC.recursos, investigador: INV.recursos, ganadero: GAN.recursos,
};
export const OFICIOS_CON_MATERIALES = Object.freeze(Object.keys(TABLAS));

const FORJA = new Map(MAT.materiales.map((m) => [`${m.oficio}:${m.recurso}`, m]));
const QUEMA = new Set(MAT.combustible.opciones.map((o) => `${o.oficio}:${o.recurso}`));

/** El recurso (de su tabla o, si es de un piso, del Atlas). */
export function recursoDe(oficio, id) {
  const t = TABLAS[oficio];
  if (t && Object.hasOwn(t, id ?? '')) return t[id];
  const a = recursoAtlas(id);
  return a ? { nombre: a.nombre, categoria: a.nivel === 'unico' ? 'unico' : 'piso', piso: true } : null;
}

const cache = new Map();

/** Etiquetas de un material, ordenadas como en el catálogo. → ['metal', 'mineral'] */
export function etiquetasDe(oficio, id) {
  const clave = `${oficio}:${id}`;
  if (cache.has(clave)) return cache.get(clave);
  const r = recursoDe(oficio, id);
  if (!r) return [];
  const set = new Set(ET.porCategoria[`${oficio}:${r.categoria}`] ?? ET.porOficio[oficio] ?? []);
  if (r.piso && r.categoria === 'unico') set.add('magico');
  const f = FORJA.get(clave);
  if (f) {
    set.add(f.tipo);
    if (f.arcano > 0) set.add('magico');
  }
  if (QUEMA.has(clave)) set.add('combustible');
  const aj = ET.porRecurso[clave];
  for (const e of aj?.poner ?? []) set.add(e);
  for (const e of Array.isArray(r.etiquetas) ? r.etiquetas : []) set.add(e);
  for (const e of aj?.quitar ?? []) set.delete(e);
  const out = Object.freeze(ETIQUETA_IDS.filter((e) => set.has(e)));
  cache.set(clave, out);
  return out;
}

/** ¿El material tiene la etiqueta? (o una de varias, si se pasa una lista) */
export function tieneEtiqueta(oficio, id, etiqueta) {
  const ets = etiquetasDe(oficio, id);
  return Array.isArray(etiqueta) ? etiqueta.some((e) => ets.includes(e)) : ets.includes(etiqueta);
}

/** Todos los materiales con una etiqueta. → [{ oficio, recurso, nombre }] */
export function materialesCon(etiqueta) {
  return OFICIOS_CON_MATERIALES.flatMap((oficio) => Object.keys(TABLAS[oficio])
    .filter((id) => tieneEtiqueta(oficio, id, etiqueta))
    .map((id) => ({ oficio, recurso: id, nombre: TABLAS[oficio][id].nombre ?? id })));
}

/** «⚙️ Metal · 🪨 Mineral» */
export const textoEtiquetas = (ets) => ets.map((e) => `${ETIQUETAS[e]?.icono ?? ''} ${ETIQUETAS[e]?.nombre ?? e}`.trim()).join(' · ');
