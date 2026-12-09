/**
 * Ciclotecnia (AgSt 2.07): la hoja de trabajo y sus círculos.
 *
 * Una hoja es un árbol pequeño:
 *   { base: 'creacion'|'destruccion'|null, mejoras: n,
 *     centro: Nodo|null,   el hueco del medio del círculo base (alcanza a todos)
 *     linea:  [Nodo],      montados sobre la línea más exterior (Externos)
 *     dentro: [Nodo] }     dentro del base, en orden (posiciones 1, 2, 3…)
 *   Nodo = { c: idCírculo, mejoras?: n, centro?: Nodo, dentro?: [Nodo] }
 *
 * Una ruta señala un lugar: [] es el base; ['dentro', 2] el tercer círculo
 * de dentro; ['linea', 0, 'dentro', 1]… y ['centro'] el del medio.
 */
import C from '../../../data/oficios/ciclotecnia.json';
import { hashString } from '../core/dados.js';

export const CICLO = C;
export const CIRCULOS = Object.freeze(C.circulos);
const POR_ID = new Map(CIRCULOS.map((x) => [x.id, x]));
export const circuloDe = (id) => POR_ID.get(id) ?? null;
export const claseDe = (id) => circuloDe(id)?.clase ?? null;
export const esTema = (id) => claseDe(id) === 'tema';

const MAX_NODOS = 200;
const MAX_PROF = 8;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export const hojaVacia = () => ({ base: null, mejoras: 0, centro: null, linea: [], dentro: [] });

function normNodo(n, prof, cuenta) {
  if (!isObj(n) || !POR_ID.has(n.c) || cuenta.n >= MAX_NODOS) return null;
  cuenta.n += 1;
  const out = { c: n.c };
  const m = Math.trunc(Number(n.mejoras));
  if (m > 0) out.mejoras = Math.min(9, m);
  if (prof < MAX_PROF) {
    const centro = normNodo(n.centro, prof + 1, cuenta);
    if (centro) out.centro = centro;
    const dentro = (Array.isArray(n.dentro) ? n.dentro : []).map((x) => normNodo(x, prof + 1, cuenta)).filter(Boolean);
    if (dentro.length) out.dentro = dentro;
  }
  return out;
}

/** Hoja válida (lo que no se entiende se descarta). */
export function normalizarHoja(raw) {
  const h = hojaVacia();
  if (!isObj(raw)) return h;
  h.base = esTema(raw.base) ? raw.base : null;
  h.mejoras = Math.max(0, Math.min(9, Math.trunc(Number(raw.mejoras)) || 0));
  const cuenta = { n: 0 };
  h.centro = normNodo(raw.centro, 1, cuenta);
  h.linea = (Array.isArray(raw.linea) ? raw.linea : []).map((x) => normNodo(x, 1, cuenta)).filter(Boolean);
  h.dentro = (Array.isArray(raw.dentro) ? raw.dentro : []).map((x) => normNodo(x, 1, cuenta)).filter(Boolean);
  return h;
}

/**
 * Recorre todos los círculos (sin el base) con su contexto:
 * → [{ nodo, ruta, padre (Nodo|null = el base), lugar: 'centro'|'linea'|'dentro', i, hermanos, prof }]
 */
export function recorrer(hoja) {
  const out = [];
  const visitar = (nodo, ruta, padre, lugar, i, hermanos, prof) => {
    out.push({ nodo, ruta, padre, lugar, i, hermanos, prof });
    if (nodo.centro) visitar(nodo.centro, [...ruta, 'centro'], nodo, 'centro', 0, [nodo.centro], prof + 1);
    (nodo.dentro ?? []).forEach((x, k) => visitar(x, [...ruta, 'dentro', k], nodo, 'dentro', k, nodo.dentro, prof + 1));
  };
  if (hoja.centro) visitar(hoja.centro, ['centro'], null, 'centro', 0, [hoja.centro], 1);
  hoja.linea.forEach((x, k) => visitar(x, ['linea', k], null, 'linea', k, hoja.linea, 1));
  hoja.dentro.forEach((x, k) => visitar(x, ['dentro', k], null, 'dentro', k, hoja.dentro, 1));
  return out;
}

/** Cuántos círculos hay en la hoja, sin contar el base ni sus Mejoras. */
export const contarCirculos = (hoja) => recorrer(hoja).length;
/** Nivel máximo de anidamiento (1 = todo cuelga del base). */
export const profundidad = (hoja) => recorrer(hoja).reduce((m, x) => Math.max(m, x.prof), 0);
/** Anillos de energía: el base y cada Mejora suya. */
export const anillosBase = (hoja) => 1 + (hoja?.mejoras ?? 0);

/** El círculo de una ruta (o la hoja si la ruta es vacía). */
export function enRuta(hoja, ruta) {
  let cur = hoja;
  for (let k = 0; k < ruta.length; k += 1) {
    if (cur === undefined || cur === null) return null;
    cur = cur[ruta[k]];
  }
  return cur ?? null;
}

const clonar = (h) => JSON.parse(JSON.stringify(h));
const igualRuta = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Pone un círculo en un hueco. `donde` = { ruta (del contenedor), lugar: 'centro'|'linea'|'dentro'|'base', i? }
 * Un Tema en lugar 'base' fija el base; una Mejora sobre un círculo (lugar
 * 'mejora') suma un anillo a ese círculo. → hoja nueva
 */
export function colocar(hoja, c, donde) {
  if (!POR_ID.has(c)) return hoja;
  const h = clonar(hoja);
  if (donde.lugar === 'base') {
    if (esTema(c)) h.base = c;
    return h;
  }
  const cont = donde.ruta.length ? enRuta(h, donde.ruta) : h;
  if (!cont) return hoja;
  if (donde.lugar === 'mejora') {
    cont.mejoras = (cont.mejoras ?? 0) + 1;
    return h;
  }
  if (donde.lugar === 'centro') {
    if (cont.centro) return hoja;
    cont.centro = { c };
    return h;
  }
  if (donde.lugar === 'linea' && donde.ruta.length === 0) {
    const i = Math.max(0, Math.min(h.linea.length, donde.i ?? h.linea.length));
    h.linea.splice(i, 0, { c });
    return h;
  }
  if (donde.lugar === 'dentro') {
    cont.dentro ??= [];
    const i = Math.max(0, Math.min(cont.dentro.length, donde.i ?? cont.dentro.length));
    cont.dentro.splice(i, 0, { c });
    return h;
  }
  return hoja;
}

/** Quita el círculo de una ruta (con todo lo que tenga dentro). */
export function quitar(hoja, ruta) {
  if (!ruta.length) return hojaVacia();
  const h = clonar(hoja);
  const padre = enRuta(h, ruta.slice(0, -1));
  const ult = ruta.at(-1);
  if (Array.isArray(padre)) {
    padre.splice(ult, 1);
    // Un contenedor sin hijos no guarda la lista vacía.
    const abuelo = enRuta(h, ruta.slice(0, -2));
    if (!padre.length && abuelo && ruta.length > 2) delete abuelo[ruta.at(-2)];
  } else if (padre && ult === 'centro') {
    if (ruta.length === 1) h.centro = null;
    else delete padre.centro;
  }
  return h;
}

/** Quita una Mejora del círculo de la ruta (o del base con []). */
export function quitarMejora(hoja, ruta) {
  const h = clonar(hoja);
  const n = ruta.length ? enRuta(h, ruta) : h;
  if (!n || !(n.mejoras > 0)) return hoja;
  n.mejoras -= 1;
  if (!n.mejoras && ruta.length) delete n.mejoras;
  return h;
}

/** Mueve un círculo una posición dentro de su lista (−1 / +1). */
export function mover(hoja, ruta, delta) {
  const lista = enRuta(hoja, ruta.slice(0, -1));
  const i = ruta.at(-1);
  if (!Array.isArray(lista) || !Number.isInteger(i)) return hoja;
  const j = i + delta;
  if (j < 0 || j >= lista.length) return hoja;
  const h = clonar(hoja);
  const l = enRuta(h, ruta.slice(0, -1));
  [l[i], l[j]] = [l[j], l[i]];
  return h;
}

/** Texto canónico de la hoja: dos hojas iguales dan la misma firma. */
export function canonica(hoja) {
  const h = normalizarHoja(hoja);
  const nodo = (n) => `${n.c}${n.mejoras ? `^${n.mejoras}` : ''}${n.centro ? `(${nodo(n.centro)})` : ''}${n.dentro?.length ? `[${n.dentro.map(nodo).join(',')}]` : ''}`;
  return `${h.base ?? '-'}^${h.mejoras}|c:${h.centro ? nodo(h.centro) : ''}|l:${h.linea.map(nodo).join(',')}|d:${h.dentro.map(nodo).join(',')}`;
}
export const firmaDe = (hoja) => `cc-${hashString(canonica(hoja)).toString(36)}`;

/** Trazo canon que coincide exactamente con la hoja, o null. */
export function canonDe(hoja) {
  const k = canonica(hoja);
  return C.canon.find((t) => canonica(t.hoja) === k) ?? null;
}

export { igualRuta };
