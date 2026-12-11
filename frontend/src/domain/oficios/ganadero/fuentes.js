/**
 * De dónde más salen los animales y el forraje del Ganadero (AgSt 2.27):
 *
 *   · Presas vivas de la Caza («vivo-<presa>» en el morral de caza): si la
 *     presa es de una especie que se cría, puede pasar al corral.
 *   · Forraje del huerto: las hortalizas y cereales de la bolsa de cosecha.
 *     Cada medida da tantas raciones como pc vale (no se pierde valor).
 *   · Forraje de la Tienda: «Forraje (1 día)» del inventario (5 raciones).
 *
 * Funciones puras: devuelven un personaje nuevo (sin tocar el que reciben).
 */
import { GANADERO as G, ESPECIES } from './datos.js';
import { presa as presaCaza } from '../caza/datos.js';
import { DEF as AGR } from '../agricultura/datos.js';
import { contenidoDe, tirarDeBolsa } from '../core/recompensas.js';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const PATRONES = ESPECIES.map((e) => [e, (e.caza ?? []).map((p) => new RegExp(p))]);

/** La especie que corresponde al nombre de una presa («Cabra montés» → cabra). */
export function especieDePresa(nombre) {
  const n = norm(nombre);
  return PATRONES.find(([, res]) => res.some((re) => re.test(n)))?.[0] ?? null;
}

/** Presas vivas del morral de caza que se pueden criar → [{ recurso, calidad, n, nombre, especie }] */
export function vivosDeCaza(character) {
  return Object.entries(contenidoDe(character, 'caza')).map(([k, n]) => {
    const [recurso, calidad] = k.split('|');
    const m = /^vivo-(.+)$/.exec(recurso);
    const p = m ? presaCaza(m[1]) : null;
    const especie = p ? especieDePresa(p.nombre) : null;
    return especie && n > 0 ? { recurso, calidad, n, nombre: p.nombre, especie } : null;
  }).filter(Boolean);
}

/** Saca una presa viva del morral. → personaje o null si ya no está. */
export function sacarVivo(character, { recurso, calidad }) {
  const r = tirarDeBolsa(character, { oficio: 'caza', recurso, calidad, n: 1 });
  return r.n === 1 ? r.character : null;
}

/** Raciones que da una medida del huerto. */
export const racionesDeMedida = (recurso, calidad) => Math.max(1, Math.floor(AGR.valorCp(recurso, calidad)));

/** Forraje que hay a mano → [{ id, fuente: 'huerto'|'tienda', nombre, n, raciones (por unidad), … }] */
export function forrajeDisponible(character) {
  const huerto = Object.entries(contenidoDe(character, 'agricultura')).map(([k, n]) => {
    const [recurso, calidad] = k.split('|');
    if (!G.fuentesForraje.categoriasHuerto.includes(AGR.categoriaDe(recurso)) || !(n > 0)) return null;
    return { id: `huerto:${k}`, fuente: 'huerto', recurso, calidad, n, nombre: AGR.nombreDe(recurso), raciones: racionesDeMedida(recurso, calidad) };
  }).filter(Boolean);
  const tienda = (character?.equipment?.items ?? []).map((it, index) => {
    const es = it.ref === 'forraje' || /^forraje\b/i.test(String(it.name ?? '').trim());
    const n = Math.trunc(Number(it.quantity) || 0);
    return es && n > 0 ? { id: `tienda:${index}`, fuente: 'tienda', index, n, nombre: it.name, raciones: G.fuentesForraje.tienda } : null;
  }).filter(Boolean);
  return [...huerto, ...tienda];
}

/**
 * Lleva forraje al pajar (todo lo que haya de esa fuente, hasta llenarlo).
 * → { character, corral, raciones, unidades } o { error }
 */
export function alPajar(character, corral, id) {
  const f = forrajeDisponible(character).find((x) => x.id === id);
  if (!f) return { error: 'Ese forraje ya no está.' };
  const cabe = Math.floor((G.forraje.max - corral.forraje) / f.raciones);
  const unidades = Math.min(f.n, cabe);
  if (unidades < 1) return { error: 'No cabe más forraje en el pajar.' };
  let c2;
  if (f.fuente === 'huerto') c2 = tirarDeBolsa(character, { oficio: 'agricultura', recurso: f.recurso, calidad: f.calidad, n: unidades }).character;
  else {
    c2 = structuredClone(character);
    const it = c2.equipment.items[f.index];
    const queda = Math.trunc(Number(it.quantity) || 0) - unidades;
    if (queda > 0) it.quantity = queda;
    else c2.equipment.items.splice(f.index, 1);
  }
  const raciones = unidades * f.raciones;
  return { character: c2, corral: { ...structuredClone(corral), forraje: corral.forraje + raciones }, raciones, unidades, nombre: f.nombre };
}
