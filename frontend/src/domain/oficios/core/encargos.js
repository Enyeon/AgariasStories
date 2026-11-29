/**
 * Encargos (barra de misión): qué hace falta reunir para fabricar algo y
 * cuánto te falta según lo que guardas en las bolsas de tus oficios.
 * El encargo que sigues se guarda en `character.oficios.mision`.
 */
import E from '../../../data/oficios/encargos.json';
import { DEF as MINERIA } from '../mineria/datos.js';
import { DEF as PESCA } from '../pesca/datos.js';
import { DEF as AGRICULTURA } from '../agricultura/datos.js';

const DEFS = { mineria: MINERIA, pesca: PESCA, agricultura: AGRICULTURA };
export const ENCARGOS = Object.freeze(E.encargos);
export const encargoDe = (id) => ENCARGOS.find((e) => e.id === id) ?? null;

/** Cuánto hay de un recurso en la bolsa de un oficio (todas las calidades). */
export function existencias(character, oficio, recurso) {
  const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
  let n = 0;
  for (const [k, q] of Object.entries(contenido)) if (k.split('|')[0] === recurso) n += Number(q) || 0;
  return n;
}

/** Progreso de un encargo → { encargo, req: [{ oficio, recurso, nombre, n, tiene, falta }], completo, pct } o null. */
export function progresoEncargo(character, id) {
  const encargo = encargoDe(id);
  if (!encargo) return null;
  const req = encargo.requisitos.map((r) => {
    const tiene = existencias(character, r.oficio, r.recurso);
    return { ...r, nombre: DEFS[r.oficio]?.nombreDe(r.recurso) ?? r.recurso, tiene, falta: Math.max(0, r.n - tiene) };
  });
  const total = req.reduce((t, r) => t + r.n, 0);
  const hecho = req.reduce((t, r) => t + Math.min(r.n, r.tiene), 0);
  return { encargo, req, completo: req.every((r) => r.falta === 0), pct: total ? Math.round((hecho / total) * 100) : 100 };
}

/** El encargo que sigue el PJ (progreso) o null. */
export const misionDe = (character) => (character?.oficios?.mision ? progresoEncargo(character, character.oficios.mision) : null);

/** Sigue (o deja de seguir, con null) un encargo. Devuelve una ficha nueva. */
export function seguirEncargo(character, id) {
  const c = structuredClone(character);
  c.oficios = { ...(c.oficios ?? {}) };
  if (id && encargoDe(id)) c.oficios.mision = id;
  else delete c.oficios.mision;
  return c;
}
