/**
 * Botín de las criaturas derrotadas (AgSt 2.67).
 *
 * Cada criatura deja 5 materiales: primero sus piezas propias
 * (data/bestiario/botin.json → especiales) y después los más valiosos de su
 * tipo que puede dar por su VD, su tamaño y su nombre (una arpía da plumas;
 * un ciervo, astas; un liche, su filacteria). Los de dragones y elementales
 * llevan su elemento («Escamas de dragón de fuego»).
 *
 * Funciones puras: la ficha del Manual de monstruos sólo pinta lo que sale.
 */
import B from '../data/bestiario/botin.json';
import { TAMANOS } from './monstruos.js';

export const BOTIN = B;
const idxTam = (t) => TAMANOS.indexOf(t);
const RE_EL = B.elementos.map(([patron, texto]) => [new RegExp(patron, 'i'), texto]);

/** «de fuego», «del Vacío»… según el nombre de la criatura (o ''). */
export function elementoDe(c) {
  const hit = RE_EL.find(([re]) => re.test(c?.nombre ?? ''));
  return hit ? hit[1] : '';
}

/** ¿Puede soltar este material? (VD, tamaño, vuelo y nombre) */
export function puedeSoltar(item, c) {
  if ((item.vd ?? 0) > (c.vdNum ?? 0)) return false;
  const t = idxTam(c.tamano);
  if (item.tamanoMin && t < idxTam(item.tamanoMin)) return false;
  if (item.tamanoMax && t > idxTam(item.tamanoMax)) return false;
  if (item.vuela && !/volando/i.test(c.velocidad ?? '')) return false;
  if (item.patron && !new RegExp(item.patron, 'i').test(c.nombre ?? '')) return false;
  return true;
}

/** Monedas que lleva encima según su VD («4d10 × 10 po»). */
export function monedasDe(c) {
  const vd = c?.vdNum ?? 0;
  return B.monedas.reduce((t, [desde, texto]) => (vd >= desde ? texto : t), B.monedas[0][1]);
}

const distingue = (it) => (it.patron || it.clave ? 1 : 0);

/** Unidades que da cada material según el tamaño. */
export const unidadesDe = (c) => B.tamanos[c?.tamano]?.[1] ?? 1;
/** Minutos que se tarda en sacar cada material. */
export const minutosDe = (c) => B.tamanos[c?.tamano]?.[0] ?? 30;
/** CD del despiece: 10 + la mitad del VD (hacia abajo). */
export const cdDespiece = (c) => B.despiece.cdBase + Math.floor((c?.vdNum ?? 0) / 2);
/** La prueba y la herramienta que da ventaja. */
export function pruebaDe(c) {
  const prueba = B.tipos[c?.tipo]?.prueba ?? 'Sabiduría (Supervivencia)';
  return { prueba, herramienta: B.herramientas[prueba] ?? '' };
}

/**
 * Los materiales que suelta la criatura. → [{ nombre, icono, po, uso, unidades, especial, caza? }]
 * Siempre `cantidad` (5) si su tipo tiene suficientes; las piezas propias van primero.
 */
export function botinDe(c) {
  if (!c) return [];
  const el = elementoDe(c);
  const u = unidadesDe(c);
  const forma = (it, especial) => ({
    nombre: it.n.replace('{el}', el ? ` ${el}` : ''),
    icono: it.icono,
    po: it.monedas ? monedasDe(c) : it.po,
    uso: it.uso,
    unidades: it.unidades === false ? null : u,
    especial,
    ...(it.caza ? { caza: it.caza } : {}),
  });
  const propios = (B.especiales[c.id] ?? []).map((it) => forma(it, true));
  const pool = (B.tipos[c.tipo]?.pool ?? [])
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => puedeSoltar(it, c))
    // Primero lo que la distingue (pide su nombre o es la pieza clave); luego lo más valioso
    // (por VD y, a igual VD, por precio); a igualdad, el orden del archivo.
    .sort((a, b) => (distingue(b.it) - distingue(a.it)) || (b.it.vd - a.it.vd) || ((Number(b.it.po) || 0) - (Number(a.it.po) || 0)) || (a.i - b.i))
    .map(({ it }) => forma(it, false));
  const vistos = new Set();
  return [...propios, ...pool].filter((x) => !vistos.has(x.nombre) && vistos.add(x.nombre)).slice(0, B.cantidad);
}

/** «30 po», «0,5 po», «según el VD». */
export function precioTexto(po) {
  if (typeof po !== 'number') return String(po);
  return `${po.toLocaleString('es-AR', { maximumFractionDigits: 2 })} po`;
}
