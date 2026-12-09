/**
 * Ciclotecnia: la hoja de trabajo y sus círculos (AgSt 2.07; 2.08 carreteras y líneas propias).
 *
 * Una hoja es un árbol pequeño:
 *   { base: 'creacion'|'destruccion'|null, mejoras: n,
 *     centro: Nodo|null,   el hueco del medio del círculo base (alcanza a todos)
 *     linea:  [Nodo],      Externos montados sobre la línea más exterior del base
 *     dentro: [Nodo],      dentro del base, en orden (posiciones 1, 2, 3…)
 *     enlaces: [Carretera] }
 *   Nodo = { id, c, mejoras?, centro?: Nodo, dentro?: [Nodo], linea?: [Nodo] }
 *          (`linea`: Externos montados sobre la línea de ESE círculo)
 *   Carretera = { tipo: 'conectar'|'desconectar'|'traspasar', de: id, a: id }  ('base' = el base)
 *
 * 2.10 (identidad individual): cada círculo tiene además una etiqueta propia y
 * estable `et` (EX-01, IN-01, AX-01, TM-01) que lo distingue de otro igual. Si
 * falta, se le pone una al normalizar. No cuenta para la firma.
 * `conexionesDesconocidas: true` marca una hoja cuyas conexiones existen pero
 * no se conocen (Hafalth): no se inventan carreteras.
 *
 * Conectar, Desconectar y Traspasar no son círculos: son carreteras entre dos
 * círculos (2.08). Una hoja de 2.07 con esos círculos se convierte sola: cada
 * uno pasa a ser una carretera entre sus vecinos.
 *
 * Una ruta señala un lugar: [] es el base; ['dentro', 2] el tercer círculo de
 * dentro; ['linea', 0, 'linea', 1] un Externo montado sobre otro…
 */
import C from '../../../data/oficios/ciclotecnia.json';
import { hashString } from '../core/dados.js';

export const CICLO = C;
export const CIRCULOS = Object.freeze(C.circulos);
const POR_ID = new Map(CIRCULOS.map((x) => [x.id, x]));
export const circuloDe = (id) => POR_ID.get(id) ?? null;
export const claseDe = (id) => circuloDe(id)?.clase ?? null;
export const esTema = (id) => claseDe(id) === 'tema';
export const esCarretera = (id) => claseDe(id) === 'carretera';
/** Círculo de función desconocida (2.10): tiene clase y lugar, pero no se sabe qué hace. */
export const esDesconocido = (id) => circuloDe(id)?.desconocido === true;
const PREFIJO = Object.freeze({ externo: 'EX', interno: 'IN', auxiliar: 'AX', tema: 'TM' });
const ET = /^(EX|IN|AX|TM)-(\d{2,3})$/;
export const TIPOS_CARRETERA = Object.freeze(Object.keys(C.carreteras));
export const SLOTS = Object.freeze(['centro', 'linea', 'dentro']);

const MAX_NODOS = 200;
const MAX_PROF = 8;
const MAX_ENLACES = 200;
const ID = /^[a-z0-9]{1,12}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nuevoId = () => Math.random().toString(36).slice(2, 8) || 'x';

export const hojaVacia = () => ({ base: null, mejoras: 0, conexionesDesconocidas: false, centro: null, linea: [], dentro: [], enlaces: [] });

/**
 * Normaliza un nodo. Los círculos-carretera de 2.07 se apartan en `cuenta.viejos`
 * (con su lista y posición) para convertirlos en carreteras.
 */
function normNodo(n, prof, cuenta) {
  if (!isObj(n) || !POR_ID.has(n.c) || cuenta.n >= MAX_NODOS) return null;
  cuenta.n += 1;
  let id = typeof n.id === 'string' && ID.test(n.id) && !cuenta.ids.has(n.id) ? n.id : null;
  if (!id) { do { id = `k${cuenta.sig += 1}`; } while (cuenta.ids.has(id)); }
  cuenta.ids.add(id);
  const out = { id, c: n.c };
  const pre = PREFIJO[claseDe(n.c)];
  if (pre && typeof n.et === 'string' && n.et.startsWith(`${pre}-`) && ET.test(n.et) && !cuenta.ets.has(n.et)) {
    out.et = n.et;
    cuenta.ets.add(n.et);
  }
  const m = Math.trunc(Number(n.mejoras));
  if (m > 0) out.mejoras = Math.min(9, m);
  if (prof < MAX_PROF) {
    const centro = normNodo(n.centro, prof + 1, cuenta);
    if (centro && !esCarretera(centro.c)) out.centro = centro;
    for (const k of ['dentro', 'linea']) {
      const lista = normLista(n[k], prof + 1, cuenta, out.id);
      if (lista.length) out[k] = lista;
    }
  }
  return out;
}

/** Normaliza una lista; los círculos-carretera viejos se vuelven carreteras entre vecinos. */
function normLista(raw, prof, cuenta, contenedor) {
  const items = (Array.isArray(raw) ? raw : []).map((x) => normNodo(x, prof, cuenta)).filter(Boolean);
  const out = [];
  items.forEach((x, i) => {
    if (!esCarretera(x.c)) { out.push(x); return; }
    const prev = [...items.slice(0, i)].reverse().find((y) => !esCarretera(y.c));
    const next = items.slice(i + 1).find((y) => !esCarretera(y.c));
    cuenta.viejos.push({ tipo: x.c, de: prev?.id ?? contenedor, a: next?.id ?? contenedor });
  });
  return out;
}

/** Hoja válida (lo que no se entiende se descarta). */
export function normalizarHoja(raw) {
  const h = hojaVacia();
  if (!isObj(raw)) return h;
  h.base = esTema(raw.base) ? raw.base : null;
  h.mejoras = Math.max(0, Math.min(9, Math.trunc(Number(raw.mejoras)) || 0));
  h.conexionesDesconocidas = raw.conexionesDesconocidas === true;
  const cuenta = { n: 0, sig: 0, ids: new Set(['base']), ets: new Set(), viejos: [] };
  const centro = normNodo(raw.centro, 1, cuenta);
  h.centro = centro && !esCarretera(centro.c) ? centro : null;
  h.linea = normLista(raw.linea, 1, cuenta, 'base');
  h.dentro = normLista(raw.dentro, 1, cuenta, 'base');
  const ids = new Set(['base', ...recorrer(h).map((x) => x.nodo.id)]);
  const vistos = new Set();
  h.enlaces = [...(Array.isArray(raw.enlaces) ? raw.enlaces : []), ...cuenta.viejos]
    .filter((e) => isObj(e) && TIPOS_CARRETERA.includes(e.tipo) && ids.has(e.de) && ids.has(e.a) && e.de !== e.a)
    .map((e) => ({ tipo: e.tipo, de: e.de, a: e.a }))
    .filter((e) => { const k = `${e.tipo}|${e.de}|${e.a}`; return !vistos.has(k) && vistos.add(k); })
    .slice(0, MAX_ENLACES);
  etiquetar(h, cuenta.ets);
  return h;
}

/** La siguiente etiqueta libre de un prefijo: EX-01, EX-02… */
function siguienteEt(pre, usadas) {
  let k = 1;
  const f = (x) => `${pre}-${String(x).padStart(2, '0')}`;
  while (usadas.has(f(k))) k += 1;
  return f(k);
}
/** Pone etiqueta a los círculos que no la tienen, en orden de recorrido. */
function etiquetar(h, usadas) {
  for (const { nodo } of recorrer(h)) {
    if (nodo.et) continue;
    const pre = PREFIJO[claseDe(nodo.c)];
    if (!pre) continue;
    nodo.et = siguienteEt(pre, usadas);
    usadas.add(nodo.et);
  }
}
/** Etiqueta visible de un círculo ('Base' para el base). */
export const etiquetaDe = (n) => (n ? n.et ?? circuloDe(n.c)?.nombre ?? '?' : 'Base');

/**
 * Recorre todos los círculos (sin el base) con su contexto:
 * → [{ nodo, ruta, padre (Nodo|null = el base), lugar: 'centro'|'linea'|'dentro', i, hermanos, prof }]
 * `prof` = nivel: 1 cuelga del base, 2 de un círculo del nivel 1…
 */
export function recorrer(hoja) {
  const out = [];
  const visitar = (nodo, ruta, padre, lugar, i, hermanos, prof) => {
    out.push({ nodo, ruta, padre, lugar, i, hermanos, prof });
    if (nodo.centro) visitar(nodo.centro, [...ruta, 'centro'], nodo, 'centro', 0, [nodo.centro], prof + 1);
    for (const k of ['linea', 'dentro']) (nodo[k] ?? []).forEach((x, j) => visitar(x, [...ruta, k, j], nodo, k, j, nodo[k], prof + 1));
  };
  if (hoja.centro) visitar(hoja.centro, ['centro'], null, 'centro', 0, [hoja.centro], 1);
  hoja.linea.forEach((x, k) => visitar(x, ['linea', k], null, 'linea', k, hoja.linea, 1));
  hoja.dentro.forEach((x, k) => visitar(x, ['dentro', k], null, 'dentro', k, hoja.dentro, 1));
  return out;
}

/** Cuántos círculos hay en la hoja, sin contar el base, sus Mejoras ni las carreteras. */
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
/** Ruta de un círculo por su id ('base' → []). */
export function rutaDe(hoja, id) {
  if (id === 'base') return [];
  return recorrer(hoja).find((x) => x.nodo.id === id)?.ruta ?? null;
}
/** Nivel de una ruta: [] = 0, ['linea', 0] = 1… */
export const nivelDe = (ruta) => ruta.filter((x) => typeof x === 'string').length;

/** Cuántos círculos tiene encima o dentro un círculo (línea + centro + dentro). */
export const ocupados = (n) => (n?.linea?.length ?? 0) + (n?.dentro?.length ?? 0) + (n?.centro ? 1 : 0);
/** Capacidad de un círculo: 5, +2 si es un Externo con Mejora. */
export const capacidadDe = (n) => C.capacidad.circulo + (claseDe(n?.c) === 'externo' && n?.mejoras ? C.capacidad.porMejoraExterno : 0);

/**
 * ¿Se puede poner algo en ese lugar? (los niveles son un límite de la Mesa:
 * base → círculo → círculo 2; al círculo 2 sólo se le montan Externos en la línea)
 */
export function lugarPermitido(hoja, donde) {
  const nivel = nivelDe(donde.ruta);
  if (donde.lugar === 'base' || donde.lugar === 'mejora') return true;
  if (nivel >= C.capacidad.niveles + 1) return false;
  if (nivel === C.capacidad.niveles) return donde.lugar === 'linea';
  return true;
}

const clonar = (h) => JSON.parse(JSON.stringify(h));

/**
 * Pone un círculo en un hueco. `donde` = { ruta (del contenedor), lugar: 'base'|'mejora'|'centro'|'linea'|'dentro', i? }
 * → hoja nueva (la misma si no se puede)
 */
export function colocar(hoja, c, donde) {
  if (!POR_ID.has(c) || esCarretera(c)) return hoja;
  const h = clonar(hoja);
  if (donde.lugar === 'base') {
    if (esTema(c)) h.base = c;
    return h;
  }
  if (!lugarPermitido(h, donde)) return hoja;
  const cont = donde.ruta.length ? enRuta(h, donde.ruta) : h;
  if (!cont) return hoja;
  if (donde.lugar === 'mejora') {
    cont.mejoras = (cont.mejoras ?? 0) + 1;
    return h;
  }
  const nodo = { id: nuevoUnico(h), c };
  const pre = PREFIJO[claseDe(c)];
  if (pre) nodo.et = siguienteEt(pre, new Set(recorrer(h).map((x) => x.nodo.et).filter(Boolean)));
  if (donde.lugar === 'centro') {
    if (cont.centro) return hoja;
    cont.centro = nodo;
    return h;
  }
  if (donde.lugar === 'linea' || donde.lugar === 'dentro') {
    cont[donde.lugar] ??= [];
    const lista = cont[donde.lugar];
    const i = Math.max(0, Math.min(lista.length, donde.i ?? lista.length));
    lista.splice(i, 0, nodo);
    return h;
  }
  return hoja;
}
function nuevoUnico(h) {
  const ids = new Set(recorrer(h).map((x) => x.nodo.id));
  let id = nuevoId();
  while (ids.has(id) || id === 'base') id = nuevoId();
  return id;
}

/** Quita el círculo de una ruta (con todo lo que tenga dentro o encima, y sus carreteras). */
export function quitar(hoja, ruta) {
  if (!ruta.length) return hojaVacia();
  const h = clonar(hoja);
  const sale = enRuta(h, ruta);
  const ids = new Set();
  if (sale) {
    const marcar = (n) => { ids.add(n.id); if (n.centro) marcar(n.centro); for (const k of ['linea', 'dentro']) (n[k] ?? []).forEach(marcar); };
    marcar(sale);
  }
  const padre = enRuta(h, ruta.slice(0, -1));
  const ult = ruta.at(-1);
  if (Array.isArray(padre)) {
    padre.splice(ult, 1);
    const abuelo = enRuta(h, ruta.slice(0, -2));
    if (!padre.length && abuelo && ruta.length > 2) delete abuelo[ruta.at(-2)];
  } else if (padre && ult === 'centro') {
    if (ruta.length === 1) h.centro = null;
    else delete padre.centro;
  }
  h.enlaces = (h.enlaces ?? []).filter((e) => !ids.has(e.de) && !ids.has(e.a));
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

/** Mueve un círculo una posición dentro de su lista (−1 / +1). Las carreteras van con él (usan su id). */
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

/** Traza una carretera de A a B (ids). → hoja nueva */
export function enlazar(hoja, tipo, de, a) {
  if (!TIPOS_CARRETERA.includes(tipo) || de === a || rutaDe(hoja, de) === null || rutaDe(hoja, a) === null) return hoja;
  if ((hoja.enlaces ?? []).some((e) => e.tipo === tipo && e.de === de && e.a === a)) return hoja;
  const h = clonar(hoja);
  h.enlaces = [...(h.enlaces ?? []), { tipo, de, a }];
  return h;
}
/** Quita la carretera i. */
export function desenlazar(hoja, i) {
  const h = clonar(hoja);
  h.enlaces = (h.enlaces ?? []).filter((_, k) => k !== i);
  return h;
}

/** Texto canónico de la hoja: dos hojas iguales dan la misma firma (los ids no cuentan). */
export function canonica(hoja) {
  const h = normalizarHoja(hoja);
  const rutas = new Map([['base', 'b'], ...recorrer(h).map((x) => [x.nodo.id, x.ruta.join('.')])]);
  const nodo = (n) => `${n.c}${n.mejoras ? `^${n.mejoras}` : ''}${n.centro ? `(${nodo(n.centro)})` : ''}${n.linea?.length ? `{${n.linea.map(nodo).join(',')}}` : ''}${n.dentro?.length ? `[${n.dentro.map(nodo).join(',')}]` : ''}`;
  const enl = h.enlaces.map((e) => `${e.tipo}:${rutas.get(e.de)}>${rutas.get(e.a)}`).sort();
  return `${h.base ?? '-'}^${h.mejoras}${h.conexionesDesconocidas ? '|e?' : ''}|c:${h.centro ? nodo(h.centro) : ''}|l:${h.linea.map(nodo).join(',')}|d:${h.dentro.map(nodo).join(',')}${enl.length ? `|e:${enl.join(',')}` : ''}`;
}
export const firmaDe = (hoja) => `cc-${hashString(canonica(hoja)).toString(36)}`;

/** Marca o desmarca «conexiones desconocidas». */
export function alternarConexiones(hoja) {
  const h = clonar(hoja);
  h.conexionesDesconocidas = !h.conexionesDesconocidas;
  return h;
}

/** Trazo canon que coincide exactamente con la hoja, o null. */
export function canonDe(hoja) {
  const k = canonica(hoja);
  return C.canon.find((t) => canonica(t.hoja) === k) ?? null;
}
