/**
 * La Guía del Ciclotecnista (AgSt 2.12): lo que el PJ sabe de cada círculo.
 *
 * Todos los círculos están en la lista desde el principio, pero nadie dice
 * qué hacen. Se aprende probando:
 *   · Un trazo que sale bien en el dado y FUNCIONA enseña cada tipo de
 *     círculo y carretera usado (para qué sirve y cómo funciona), y el diseño
 *     canon si coincide con uno.
 *   · Un trazo que sale bien en el dado y FALLA, si además se entiende el
 *     fallo, enseña la lección de los culpables (el «por qué»), pero no para
 *     qué sirven.
 *   · Un trazo defectuoso, lo desconocido o lo que «se sostiene» no enseñan nada.
 * El Personaje DM lo sabe todo.
 *
 * estado.saberes = { circulos: { [id]: { via: 'exito'|'fallo', dia, lecciones: [texto] } }, disenos: [idCanon] }
 */
import { CICLO, CIRCULOS, recorrer, circuloDe, enRuta, hojasDe } from './hoja.js';
import { esPersonajeDm } from '../core/dm.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const MAX_LECCIONES = 3;
const CANON = new Set(CICLO.canon.map((t) => t.id));
/** Lo que aparece en la Guía (el desconocido es cosa del DM). */
export const EN_GUIA = Object.freeze(CIRCULOS.filter((x) => !x.desconocido));

export const saberesVacios = () => ({ circulos: {}, disenos: [] });

export function normalizarSaberes(raw) {
  const out = saberesVacios();
  if (!isObj(raw)) return out;
  for (const [id, s] of Object.entries(isObj(raw.circulos) ? raw.circulos : {})) {
    if (!circuloDe(id) || !isObj(s)) continue;
    out.circulos[id] = {
      via: s.via === 'exito' ? 'exito' : 'fallo',
      dia: Math.max(0, Math.min(100_000, Math.trunc(Number(s.dia)) || 0)),
      lecciones: (Array.isArray(s.lecciones) ? s.lecciones : []).filter((t) => typeof t === 'string' && t).map((t) => t.slice(0, 300)).slice(0, MAX_LECCIONES),
    };
  }
  out.disenos = [...new Set((Array.isArray(raw.disenos) ? raw.disenos : []).filter((id) => CANON.has(id)))];
  return out;
}

/** Tipos de círculo y carretera que usa una hoja. */
export function tiposDe(hoja) {
  const t = new Set();
  // 2.21: en un diagrama, los de todas sus partes (y las uniones).
  for (const h of hojasDe(hoja)) {
    if (h.base) t.add(h.base);
    if (h.mejoras || recorrer(h).some((x) => x.nodo.mejoras)) t.add('mejora');
    if (h.canales) t.add('canal');
    for (const x of recorrer(h)) t.add(x.nodo.c);
    for (const e of h.enlaces ?? []) t.add(e.tipo);
  }
  for (const d of hoja.diagrama ?? []) if (d.union) t.add(d.union);
  return [...t].filter((id) => circuloDe(id) && !circuloDe(id).desconocido);
}

/** El tipo del culpable de una causa. */
function tipoCausa(hoja, c) {
  if (c.ruta === null || c.ruta === undefined) return { R17: 'canal', R20: hoja.base, R14: 'mejora' }[c.regla] ?? null;
  // 2.21: la carretera puede ser de un diagramado (['diagrama', k, 'hoja', 'enlace', i]).
  const e = c.ruta.indexOf('enlace');
  if (e >= 0) return enRuta(hoja, c.ruta.slice(0, e))?.enlaces?.[c.ruta[e + 1]]?.tipo ?? null;
  return enRuta(hoja, c.ruta)?.c ?? null;
}

/**
 * Lo que enseña un intento. → { circulos: [{ id, via, leccion? }], diseno: id|null }
 * `trazoOk`: salió bien el dado de Trazar. `sabe`: entendió el fallo.
 */
export function leccionDe(hoja, ev, { trazoOk, sabe }) {
  const out = { circulos: [], diseno: null };
  if (!trazoOk) return out;
  if (ev.estado === 'estable') {
    out.circulos = tiposDe(hoja).map((id) => ({ id, via: 'exito' }));
    // Los diseños cotidianos los conoce todo el mundo: no se «descubren» (2.14).
    out.diseno = ev.canon && ev.canon.tipo !== 'cotidiano' ? ev.canon.id : null;
    return out;
  }
  if (ev.estado !== 'fallo' || !sabe) return out;
  const vistos = new Set();
  for (const c of ev.causas ?? []) {
    const id = tipoCausa(hoja, c);
    if (!id || !circuloDe(id) || circuloDe(id).desconocido) continue;
    out.circulos.push({ id, via: 'fallo', leccion: c.texto });
    vistos.add(id);
  }
  return out;
}

/**
 * Suma una lección a los saberes (los modifica). Lo aprendido por un éxito no
 * se pierde por un fallo. → ids que aparecen nuevos o pasan a «sabido»
 */
export function aprender(saberes, leccion, dia = 0) {
  const nuevos = [];
  for (const { id, via, leccion: texto } of leccion.circulos) {
    const prev = saberes.circulos[id];
    if (!prev) {
      saberes.circulos[id] = { via, dia, lecciones: texto ? [texto] : [] };
      nuevos.push(id);
      continue;
    }
    if (via === 'exito' && prev.via !== 'exito') { prev.via = 'exito'; prev.dia = dia; nuevos.push(id); }
    if (texto && !prev.lecciones.includes(texto)) prev.lecciones = [texto, ...prev.lecciones].slice(0, MAX_LECCIONES);
  }
  if (leccion.diseno && !saberes.disenos.includes(leccion.diseno)) {
    saberes.disenos.push(leccion.diseno);
    nuevos.push(`diseno:${leccion.diseno}`);
  }
  return nuevos;
}

/** ¿Qué sabe el PJ de un círculo? → 'exito' | 'fallo' | null (el DM, todo) */
export function sabeDe(character, saberes, id) {
  if (esPersonajeDm(character)) return 'exito';
  return saberes.circulos[id]?.via ?? null;
}

/** Diseños que conoce el PJ: los cotidianos (todos) y los secretos que descubrió (el DM, todos). */
export const disenosDe = (character, saberes) => (esPersonajeDm(character) ? CICLO.canon : CICLO.canon.filter((t) => t.tipo === 'cotidiano' || saberes.disenos.includes(t.id)));
/** ¿Puede llevar ese diseño a la Mesa? */
export const conoceDiseno = (character, saberes, id) => disenosDe(character, saberes).some((t) => t.id === id);
