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
 * estable `et` que lo distingue de otro igual. Si falta, se le pone una al
 * normalizar. No cuenta para la firma. Desde 2.11 Externo e Interno son la
 * relación con el padre, no un tipo de círculo: EX-nn va sobre una línea,
 * IN-nn en un centro o dentro.
 *
 * 2.11 (modelo de energía):
 *   `canales`: cuántos ᛚ Canal hay enchufados al base (lo correcto es 1).
 *   Nodo Posición: { c: 'posicion', dir: '前' } — no ocupa lugar.
 *   Carretera Condicional: { tipo: 'condicional', de, a, si: { tipo: 'activo'|'inactivo'|'cargas', ref: id, n? } }
 *
 * 2.19 (anillos exteriores):
 *   `proteccion` (0|1): anillo de Protección, por fuera de todo (también de las Mejoras).
 *   `detallador` (0|1): anillo de runas por fuera de las Mejoras; convierte la
 *     primera Mejora en un piso.
 *   `piso`: los círculos montados sobre la primera Mejora (como una línea del base).
 *   Vacío: un nodo { c: 'vacio' } en el círculo del base; no se conecta con nada.
 * `conexionesDesconocidas: true` marca una hoja cuyas conexiones existen pero
 * no se conocen (Hafalth): no se inventan carreteras.
 *
 * Conectar, Desconectar y Traspasar no son círculos: son carreteras entre dos
 * círculos (2.08). Una hoja de 2.07 con esos círculos se convierte sola: cada
 * uno pasa a ser una carretera entre sus vecinos.
 *
 * Una ruta señala un lugar: [] es el base; ['dentro', 2] el tercer círculo de
 * dentro; ['linea', 0, 'linea', 1] un Externo montado sobre otro…
 *
 * 2.21 (Diagramar): `diagrama` (sólo si hay alguno) = [{ hoja, ancla, union, nombre? }].
 *   Cada uno es un círculo completo (su Tema, su Canal…) que se apoya sobre un
 *   Externo de otro círculo del diagrama y recibe por ahí la energía.
 *   ancla = { en, id }: en 0 = el principal, en j = el diagramado j (siempre uno
 *   anterior: el diagrama es un árbol); null = suelto o, con conexiones
 *   desconocidas, unión desconocida. union: 'conectar'|'traspasar'|'direccional'|null.
 *   Las rutas dentro de un diagramado: ['diagrama', k, 'hoja', …ruta en su hoja].
 */
import C from '../../../data/oficios/ciclotecnia.json';
import CATALOGO from '../../../data/oficios/ciclotecnia-catalogo.json';
import { hashString } from '../core/dados.js';

// 2.36: el catálogo de diseños ocultos (simples, semi-simples, medios y
// complejos) se suma a los canon: se descubren igual, trazándolos.
if (!C.canon.some((t) => t.catalogo)) C.canon.push(...CATALOGO);
export const CICLO = C;
const DG = C.diagramar;
const copia = (x) => JSON.parse(JSON.stringify(x));
// 2.21: los trazos canon hechos de piezas. «hojaDe» toma el principal de otro
// trazo; { pieza } en un diagrama trae la hoja de esa pieza (unión desconocida,
// salvo que diga { ancla, union }: 2.49).
for (const t of C.canon) {
  const de = t.hojaDe ? C.canon.find((x) => x.id === t.hojaDe) : null;
  if (de && !t.hoja) { t.hoja = copia(de.hoja); delete t.hoja.diagrama; }
}
for (const t of C.canon) {
  if (!Array.isArray(t.hoja?.diagrama)) continue;
  t.hoja.diagrama = t.hoja.diagrama.map((d) => {
    const p = d.pieza ? C.canon.find((x) => x.id === d.pieza) : null;
    if (!p) return d;
    const h = copia(p.hoja);
    delete h.diagrama;
    return { hoja: h, ancla: d.ancla ?? null, union: d.union ?? null, nombre: p.nombre };
  });
}
export const CIRCULOS = Object.freeze(C.circulos);
const POR_ID = new Map(CIRCULOS.map((x) => [x.id, x]));
export const circuloDe = (id) => POR_ID.get(id) ?? null;
export const claseDe = (id) => circuloDe(id)?.clase ?? null;
export const esTema = (id) => claseDe(id) === 'tema';
export const esCarretera = (id) => claseDe(id) === 'carretera';
/** Círculo de función desconocida (2.10): tiene clase y lugar, pero no se sabe qué hace. */
export const esDesconocido = (id) => circuloDe(id)?.desconocido === true;
export const esPosicion = (id) => id === 'posicion';
/** Externo (sobre una línea) o Interno (centro o dentro): la relación con el padre. */
const prefijoDe = (lugar) => (lugar === 'linea' || lugar === 'piso' ? 'EX' : 'IN');
const ET = /^(EX|IN)-(\d{2,3})$/;
/** Círculos que cambiaron de id (2.11): los desconocidos de 2.10 son uno solo. */
const ALIAS = Object.freeze({ 'externo-desconocido': 'desconocido', 'interno-desconocido': 'desconocido' });
export const DIRS = Object.freeze(C.posiciones.map((x) => x.k));
export const dirDe = (k) => C.posiciones.find((x) => x.k === k) ?? null;
const CONDICIONES = Object.freeze(['activo', 'inactivo', 'cargas']);
const MAX_CANALES = 9;
export const TIPOS_CARRETERA = Object.freeze(Object.keys(C.carreteras));
export const SLOTS = Object.freeze(['centro', 'linea', 'dentro']);
/** Anillos que se ponen por fuera del base (no son hijos de nadie). */
export const ANILLOS = Object.freeze(['proteccion', 'detallador']);
export const esVacio = (id) => id === 'vacio';

const MAX_NODOS = 200;
const MAX_PROF = 8;
const MAX_ENLACES = 200;
const ID = /^[a-z0-9]{1,12}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nuevoId = () => Math.random().toString(36).slice(2, 8) || 'x';

export const hojaVacia = () => ({ base: null, mejoras: 0, canales: 0, proteccion: 0, detallador: 0, conexionesDesconocidas: false, centro: null, linea: [], piso: [], dentro: [], enlaces: [] });

/**
 * Normaliza un nodo. Los círculos-carretera de 2.07 se apartan en `cuenta.viejos`
 * (con su lista y posición) para convertirlos en carreteras.
 */
function normNodo(raw, prof, cuenta, lugar) {
  const n = isObj(raw) && ALIAS[raw.c] ? { ...raw, c: ALIAS[raw.c] } : raw;
  if (!isObj(n) || !POR_ID.has(n.c) || cuenta.n >= MAX_NODOS) return null;
  cuenta.n += 1;
  let id = typeof n.id === 'string' && ID.test(n.id) && !cuenta.ids.has(n.id) ? n.id : null;
  if (!id) { do { id = `k${cuenta.sig += 1}`; } while (cuenta.ids.has(id)); }
  cuenta.ids.add(id);
  const out = { id, c: n.c };
  if (esPosicion(n.c)) out.dir = DIRS.includes(n.dir) ? n.dir : DIRS[4];
  const pre = prefijoDe(lugar);
  if (typeof n.et === 'string' && n.et.startsWith(`${pre}-`) && ET.test(n.et) && !cuenta.ets.has(n.et)) {
    out.et = n.et;
    cuenta.ets.add(n.et);
  }
  const m = Math.trunc(Number(n.mejoras));
  if (m > 0) out.mejoras = Math.min(9, m);
  if (prof < MAX_PROF) {
    const centro = normNodo(n.centro, prof + 1, cuenta, 'centro');
    if (centro && !esCarretera(centro.c)) out.centro = centro;
    for (const k of ['dentro', 'linea']) {
      const lista = normLista(n[k], prof + 1, cuenta, out.id, k);
      if (lista.length) out[k] = lista;
    }
  }
  return out;
}

/** Normaliza una lista; los círculos-carretera viejos se vuelven carreteras entre vecinos. */
function normLista(raw, prof, cuenta, contenedor, lugar) {
  const items = (Array.isArray(raw) ? raw : []).map((x) => normNodo(x, prof, cuenta, lugar)).filter(Boolean);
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
export function normalizarHoja(raw, { sub = false } = {}) {
  const h = hojaVacia();
  if (!isObj(raw)) return h;
  h.base = esTema(raw.base) ? raw.base : null;
  h.mejoras = Math.max(0, Math.min(9, Math.trunc(Number(raw.mejoras)) || 0));
  h.conexionesDesconocidas = raw.conexionesDesconocidas === true;
  h.canales = Math.max(0, Math.min(MAX_CANALES, Math.trunc(Number(raw.canales)) || 0));
  for (const a of ANILLOS) h[a] = raw[a] ? 1 : 0;
  const cuenta = { n: 0, sig: 0, ids: new Set(['base']), ets: new Set(), viejos: [] };
  const centro = normNodo(raw.centro, 1, cuenta, 'centro');
  h.centro = centro && !esCarretera(centro.c) ? centro : null;
  h.linea = normLista(raw.linea, 1, cuenta, 'base', 'linea');
  h.piso = normLista(raw.piso, 1, cuenta, 'base', 'piso');
  h.dentro = normLista(raw.dentro, 1, cuenta, 'base', 'dentro');
  const ids = new Set(['base', ...recorrer(h).map((x) => x.nodo.id)]);
  const vistos = new Set();
  h.enlaces = [...(Array.isArray(raw.enlaces) ? raw.enlaces : []), ...cuenta.viejos]
    .filter((e) => isObj(e) && TIPOS_CARRETERA.includes(e.tipo) && ids.has(e.de) && ids.has(e.a) && e.de !== e.a)
    .map((e) => (e.tipo === 'condicional' ? { tipo: e.tipo, de: e.de, a: e.a, si: normSi(e.si, e.de, ids) } : { tipo: e.tipo, de: e.de, a: e.a }))
    .filter((e) => { const k = `${e.tipo}|${e.de}|${e.a}`; return !vistos.has(k) && vistos.add(k); })
    .slice(0, MAX_ENLACES);
  etiquetar(h, cuenta.ets);
  if (!sub) {
    const dg = normDiagrama(raw.diagrama, h);
    if (dg.length) h.diagrama = dg;
  }
  return h;
}

/**
 * Los círculos diagramados (2.21). Un ancla que no existe se vuelve null (el
 * diagramado queda suelto, no se pierde); un diagramado sin Tema se descarta.
 */
function normDiagrama(raw, h) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const usadas = new Set();
  let total = contarCirculos(h);
  for (const x of raw.slice(0, DG.max)) {
    if (!isObj(x)) continue;
    const pieza = normalizarHoja(x.hoja, { sub: true });
    if (!pieza.base) continue;
    total += contarCirculos(pieza);
    if (total > DG.maxCirculos) break;
    const hosts = [h, ...out.map((o) => o.hoja)];
    let ancla = null;
    const en = Math.trunc(Number(x.ancla?.en));
    const id = x.ancla?.id;
    if (Number.isInteger(en) && en >= 0 && en < hosts.length && typeof id === 'string' && id !== 'base' && rutaDe(hosts[en], id) && !usadas.has(`${en}:${id}`)) {
      ancla = { en, id };
      usadas.add(`${en}:${id}`);
    }
    const union = DG.uniones.includes(x.union) ? x.union : ancla ? DG.uniones[0] : null;
    const d = { hoja: pieza, ancla, union };
    if (typeof x.nombre === 'string' && x.nombre.trim()) d.nombre = x.nombre.trim().slice(0, 80);
    out.push(d);
  }
  return out;
}

/** Condición de una Condicional: siempre interna a la hoja (2.11). */
function normSi(si, de, ids) {
  const tipo = CONDICIONES.includes(si?.tipo) ? si.tipo : 'activo';
  const ref = typeof si?.ref === 'string' && ids.has(si.ref) ? si.ref : de;
  const out = { tipo, ref };
  if (tipo === 'cargas') out.n = Math.max(1, Math.min(9, Math.trunc(Number(si?.n)) || 1));
  return out;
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
  for (const { nodo, lugar } of recorrer(h)) {
    if (nodo.et) continue;
    const pre = prefijoDe(lugar);
    nodo.et = siguienteEt(pre, usadas);
    usadas.add(nodo.et);
  }
}
/** Etiqueta visible de un círculo ('Base' para el base). */
export const etiquetaDe = (n) => (n ? n.et ?? circuloDe(n.c)?.nombre ?? '?' : 'Base');
/** Runa de un círculo; la Posición lleva la runa de su dirección: «ᛥ+ᛋ» (la dirección se guarda con su clave, p. ej. '前'). */
export const kDe = (n) => (n ? `${circuloDe(n.c)?.k ?? '?'}${esPosicion(n.c) ? `+${dirDe(n.dir ?? DIRS[4])?.runa ?? '?'}` : ''}` : '?');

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
  (hoja.piso ?? []).forEach((x, k) => visitar(x, ['piso', k], null, 'piso', k, hoja.piso, 1));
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

/** Cuántos círculos tiene encima o dentro un círculo (línea + centro + dentro). Las Posiciones no ocupan lugar. */
const cuentan = (l) => (l ?? []).filter((x) => !esPosicion(x.c)).length;
export const ocupados = (n) => cuentan(n?.linea) + cuentan(n?.dentro) + (n?.centro && !esPosicion(n.centro.c) ? 1 : 0);
/** Capacidad de un círculo: 5, +2 si tiene Mejora. */
export const capacidadDe = (n) => C.capacidad.circulo + (n?.mejoras ? C.capacidad.porMejora : 0);

/**
 * ¿Se puede poner algo en ese lugar? (los niveles son un límite de la Mesa:
 * base → círculo → círculo 2; al círculo 2 sólo se le montan Externos en la línea)
 */
export function lugarPermitido(hoja, donde, c = null) {
  const nivel = nivelDe(donde.ruta);
  if (donde.lugar === 'base' || donde.lugar === 'mejora' || donde.lugar === 'canal' || ANILLOS.includes(donde.lugar)) return true;
  // El piso es del base (2.19); el Vacío, sólo del círculo del base.
  if (donde.lugar === 'piso') return donde.ruta.length === 0 && !esVacio(c);
  if (esVacio(c)) return donde.ruta.length === 0 && donde.lugar === 'dentro';
  // La Posición se puede poner en cualquier círculo (no ocupa lugar ni cuenta como nivel).
  if (esPosicion(c)) return nivel <= C.capacidad.niveles;
  if (nivel >= C.capacidad.niveles + 1) return false;
  if (nivel === C.capacidad.niveles) return donde.lugar === 'linea';
  return true;
}

const clonar = (h) => JSON.parse(JSON.stringify(h));

/**
 * Pone un círculo en un hueco. `donde` = { ruta (del contenedor), lugar: 'base'|'mejora'|'centro'|'linea'|'dentro', i? }
 * → hoja nueva (la misma si no se puede)
 */
export function colocar(hoja, c, donde, { dir } = {}) {
  if (!POR_ID.has(c) || esCarretera(c)) return hoja;
  const h = clonar(hoja);
  if (donde.lugar === 'base') {
    if (esTema(c)) h.base = c;
    return h;
  }
  // El Canal no es hijo de nadie: se enchufa al base.
  if (c === 'canal' || donde.lugar === 'canal') {
    if (c !== 'canal' || (h.canales ?? 0) >= MAX_CANALES) return hoja;
    h.canales = (h.canales ?? 0) + 1;
    return h;
  }
  // Protección y Detallador: anillos por fuera del base (uno de cada uno).
  if (ANILLOS.includes(c) || ANILLOS.includes(donde.lugar)) {
    if (!ANILLOS.includes(c) || h[c]) return hoja;
    h[c] = 1;
    return h;
  }
  if (!lugarPermitido(h, donde, c)) return hoja;
  const cont = donde.ruta.length ? enRuta(h, donde.ruta) : h;
  if (!cont) return hoja;
  if (donde.lugar === 'mejora') {
    cont.mejoras = (cont.mejoras ?? 0) + 1;
    return h;
  }
  const nodo = { id: nuevoUnico(h), c };
  if (esPosicion(c)) nodo.dir = DIRS.includes(dir) ? dir : DIRS[4];
  nodo.et = siguienteEt(prefijoDe(donde.lugar), new Set(recorrer(h).map((x) => x.nodo.et).filter(Boolean)));
  if (donde.lugar === 'centro') {
    if (cont.centro) return hoja;
    cont.centro = nodo;
    return h;
  }
  if (donde.lugar === 'linea' || donde.lugar === 'dentro' || donde.lugar === 'piso') {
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
  // 2.21: lo que se apoyaba en un círculo quitado queda suelto (no se pierde).
  for (const d of h.diagrama ?? []) if (d.ancla?.en === 0 && ids.has(d.ancla.id)) d.ancla = null;
  return h;
}

/** Quita el anillo de Protección o el Detallador. */
export function quitarAnillo(hoja, a) {
  if (!ANILLOS.includes(a) || !hoja[a]) return hoja;
  const h = clonar(hoja);
  h[a] = 0;
  return h;
}

/** Desenchufa un Canal del base. */
export function quitarCanal(hoja) {
  if (!(hoja.canales > 0)) return hoja;
  const h = clonar(hoja);
  h.canales -= 1;
  return h;
}

/** Cambia la condición de la Condicional i. */
export function condicionar(hoja, i, si) {
  const e = hoja.enlaces?.[i];
  if (e?.tipo !== 'condicional') return hoja;
  const h = clonar(hoja);
  const ids = new Set(['base', ...recorrer(h).map((x) => x.nodo.id)]);
  h.enlaces[i].si = normSi({ ...e.si, ...si }, e.de, ids);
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
  // El Vacío no se conecta con nada (2.19).
  if ([de, a].some((id) => id !== 'base' && esVacio(enRuta(hoja, rutaDe(hoja, id))?.c))) return hoja;
  if ((hoja.enlaces ?? []).some((e) => e.tipo === tipo && e.de === de && e.a === a)) return hoja;
  const h = clonar(hoja);
  h.enlaces = [...(h.enlaces ?? []), tipo === 'condicional' ? { tipo, de, a, si: { tipo: 'activo', ref: de } } : { tipo, de, a }];
  return h;
}
/** Quita la carretera i. */
export function desenlazar(hoja, i) {
  const h = clonar(hoja);
  h.enlaces = (h.enlaces ?? []).filter((_, k) => k !== i);
  return h;
}

/** Texto canónico de la hoja: dos hojas iguales dan la misma firma (los ids no cuentan). */
/** Las carreteras de una hoja ya normalizada, por su lugar (los ids no cuentan), ordenadas. */
function enlacesPorLugar(h) {
  const rutas = new Map([['base', 'b'], ...recorrer(h).map((x) => [x.nodo.id, x.ruta.join('.')])]);
  const si = (e) => (e.si ? `?${e.si.tipo}:${rutas.get(e.si.ref)}${e.si.n ? `:${e.si.n}` : ''}` : '');
  return h.enlaces.map((e) => `${e.tipo}:${rutas.get(e.de)}>${rutas.get(e.a)}${si(e)}`).sort();
}
/** 2.44: las carreteras de una hoja por su lugar («conectar:dentro.0>centro»…). */
export const enlacesCanonicos = (hoja) => enlacesPorLugar(normalizarHoja(hoja));

export function canonica(hoja) {
  const h = normalizarHoja(hoja);
  const nodo = (n) => `${n.c}${n.dir ? `<${n.dir}>` : ''}${n.mejoras ? `^${n.mejoras}` : ''}${n.centro ? `(${nodo(n.centro)})` : ''}${n.linea?.length ? `{${n.linea.map(nodo).join(',')}}` : ''}${n.dentro?.length ? `[${n.dentro.map(nodo).join(',')}]` : ''}`;
  const enl = enlacesPorLugar(h);
  const anillos = `${h.proteccion ? '|pr' : ''}${h.detallador ? '|dt' : ''}${h.piso.length ? `|s:${h.piso.map(nodo).join(',')}` : ''}`;
  // 2.21: los diagramados, con dónde se apoyan (por su lugar, no por su id).
  const hosts = [h, ...(h.diagrama ?? []).map((d) => d.hoja)];
  const dg = (h.diagrama ?? []).map((d) => `${d.union ?? '?'}@${d.ancla ? `${d.ancla.en}:${rutaDe(hosts[d.ancla.en], d.ancla.id)?.join('.')}` : '?'}[${canonica(d.hoja)}]`);
  return `${h.base ?? '-'}^${h.mejoras}${h.canales ? `|p${h.canales}` : ''}${anillos}${h.conexionesDesconocidas ? '|e?' : ''}|c:${h.centro ? nodo(h.centro) : ''}|l:${h.linea.map(nodo).join(',')}|d:${h.dentro.map(nodo).join(',')}${enl.length ? `|e:${enl.join(',')}` : ''}${dg.length ? `|dg:${dg.join(';')}` : ''}`;
}
export const firmaDe = (hoja) => `cc-${hashString(canonica(hoja)).toString(36)}`;

/** Marca o desmarca «conexiones desconocidas». */
export function alternarConexiones(hoja) {
  const h = clonar(hoja);
  h.conexionesDesconocidas = !h.conexionesDesconocidas;
  return h;
}

/**
 * Trazo canon que coincide exactamente con la hoja, o null.
 * 2.44: un canon puede aceptar `variantes` (otras hojas exactas del mismo diseño).
 */
let canonicas = null;
export const hojasCanon = (t) => [t.hoja, ...(Array.isArray(t.variantes) ? t.variantes : [])].filter(Boolean);
let flexibles = null;
/**
 * 2.48: anillos que no se ven en el árbol de la Estructura (protección,
 * detallador y canales). Un canon `flexible` se reconoce tenga los que tenga.
 */
const sinAnillos = (hoja) => canonica({ ...normalizarHoja(hoja), proteccion: 0, detallador: 0, canales: 0 });
export function canonDe(hoja) {
  const k = canonica(hoja);
  canonicas ??= new Map(C.canon.flatMap((t) => hojasCanon(t).map((h) => [canonica(h), t])).reverse());
  const exacto = canonicas.get(k);
  if (exacto) return exacto;
  flexibles ??= new Map(C.canon.filter((t) => t.flexible).flatMap((t) => hojasCanon(t).map((h) => [sinAnillos(h), t])).reverse());
  return flexibles.size ? flexibles.get(sinAnillos(hoja)) ?? null : null;
}

// ── Diagramar (2.21) ────────────────────────────────────────────────────

/** Las hojas del diagrama: [principal (sin su diagrama), diagramado 1, 2…]. */
export function hojasDe(hoja) {
  const { diagrama, ...principal } = hoja;
  return [principal, ...(diagrama ?? []).map((d) => d.hoja)];
}
/** «el principal» / «el diagramado 2» (en = índice en hojasDe). */
export const parteDe = (en) => (en === 0 ? 'el principal' : `el diagramado ${en}`);
/** Prefijo de ruta de una parte del diagrama. */
export const prefijoParte = (en) => (en === 0 ? [] : ['diagrama', en - 1, 'hoja']);
/** Todos los círculos del diagrama (sin los Temas base). */
export const circulosTotales = (hoja) => hojasDe(hoja).reduce((s, h) => s + contarCirculos(h), 0);

/**
 * Dónde se puede apoyar un círculo diagramado: un Externo (sobre una línea o
 * el piso) de una parte anterior a `hasta`, que no sostenga ya otro diagramado.
 * → [{ en, id, ruta, nodo }]
 */
export function anclasLibres(hoja, { hasta = Infinity, menos = null } = {}) {
  const usadas = new Set((hoja.diagrama ?? []).filter((d, k) => d.ancla && k !== menos).map((d) => `${d.ancla.en}:${d.ancla.id}`));
  const out = [];
  hojasDe(hoja).forEach((h, en) => {
    if (en >= hasta) return;
    for (const x of recorrer(h)) {
      if ((x.lugar !== 'linea' && x.lugar !== 'piso') || esVacio(x.nodo.c) || esPosicion(x.nodo.c) || usadas.has(`${en}:${x.nodo.id}`)) continue;
      out.push({ en, id: x.nodo.id, ruta: x.ruta, nodo: x.nodo });
    }
  });
  return out;
}

/**
 * ¿Se puede diagramar `otra` con esta hoja? → '' o el motivo.
 * Necesita su Tema, un ᛚ Canal por donde recibir la energía, y un Externo libre donde apoyarse.
 */
export function motivoNoDiagrama(hoja, otra) {
  if (!hoja?.base) return 'Primero, un Tema base en la Mesa.';
  if (!otra?.base) return 'No tiene Tema base.';
  if ((otra.canales ?? 0) === 0 && !otra.conexionesDesconocidas) return 'No tiene un ᛚ Canal por donde recibir la energía.';
  if ((otra.canales ?? 0) > 1) return 'Tiene más de un ᛚ Canal: no sabría por dónde recibir.';
  if ((hoja.diagrama ?? []).length + 1 + (otra.diagrama ?? []).length > DG.max) return 'El diagrama ya no admite más círculos.';
  if (circulosTotales(hoja) + circulosTotales(otra) > DG.maxCirculos) return 'El diagrama ya es demasiado grande.';
  if (!anclasLibres(hoja).length) return 'No hay ningún Externo libre donde apoyarlo: un círculo diagramado se apoya sobre la línea de un Externo.';
  return '';
}

/**
 * Diagrama `otra` sobre el Externo `ancla` ({ en, id }) con la unión `union`.
 * Si `otra` ya era un diagrama, se suma entero (sus diagramados se apoyan donde estaban).
 */
export function diagramar(hoja, otra, { ancla, union = DG.uniones[0], nombre = '' } = {}) {
  if (motivoNoDiagrama(hoja, otra) || !anclasLibres(hoja).some((a) => a.en === ancla?.en && a.id === ancla?.id)) return hoja;
  const h = clonar(hoja);
  const { diagrama: suyos = [], ...principal } = clonar(otra);
  h.diagrama = [...(h.diagrama ?? [])];
  const base = h.diagrama.length + 1;
  h.diagrama.push({ hoja: principal, ancla: { en: ancla.en, id: ancla.id }, union: DG.uniones.includes(union) ? union : DG.uniones[0], ...(nombre ? { nombre } : {}) });
  for (const d of suyos) h.diagrama.push({ ...d, ancla: d.ancla ? { en: base + d.ancla.en, id: d.ancla.id } : null });
  return normalizarHoja(h);
}

/** Saca el diagramado k (0 = el primero). Los que se apoyaban en él quedan sueltos. */
export function quitarDiagramado(hoja, k) {
  if (!hoja.diagrama?.[k]) return hoja;
  const h = clonar(hoja);
  const en = k + 1;
  h.diagrama.splice(k, 1);
  for (const d of h.diagrama) {
    if (!d.ancla) continue;
    if (d.ancla.en === en) d.ancla = null;
    else if (d.ancla.en > en) d.ancla.en -= 1;
  }
  if (!h.diagrama.length) delete h.diagrama;
  return h;
}

/** Cambia dónde se apoya el diagramado k y/o su unión. `ancla` null lo deja suelto. */
export function reanclar(hoja, k, { ancla, union } = {}) {
  const d0 = hoja.diagrama?.[k];
  if (!d0) return hoja;
  const h = clonar(hoja);
  const d = h.diagrama[k];
  if (ancla !== undefined) {
    if (ancla === null) d.ancla = null;
    else if (anclasLibres(hoja, { hasta: k + 1, menos: k }).some((a) => a.en === ancla.en && a.id === ancla.id)) d.ancla = { en: ancla.en, id: ancla.id };
    else return hoja;
  }
  if (union !== undefined && DG.uniones.includes(union)) d.union = union;
  if (d.ancla && !d.union) d.union = DG.uniones[0];
  return h;
}
