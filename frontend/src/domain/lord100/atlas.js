/**
 * Atlas de Lord 100 (AgSt 1.58): las fichas de los 99 pisos del rediseño
 * («Lord 100 — Auditoría y rediseño integral de los pisos»): zonas,
 * criaturas, recursos (abundantes, comunes, escasos y el único del piso),
 * oficios y economía. Lo usan los Oficios para saber qué hay en el piso.
 * Todavía NO cambia el mapa de la Tienda (data/shop/lord100.json).
 */
import A from '../../data/lord100/atlas.json';

export const ATLAS = A;
export const TRAMOS = A.tramos;
export const pisoDe = (n) => A.pisos[Math.trunc(Number(n)) - 1] ?? null;
export const tramoDe = (n) => {
  const p = pisoDe(n);
  return p ? A.tramos[p.tramo] ?? null : null;
};

/** «Madera de tejo» → «madera-de-tejo» (para ids). */
export const slugAtlas = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');

const mayus = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/**
 * Recursos de un piso que encajan con un oficio (por palabras clave).
 * → [{ id: 'p4-madera-de-tejo', nombre, nivel: 'abundante'|'comun'|'escaso'|'unico', texto? }]
 */
export function recursosDePiso(n, { palabras, excluir } = {}) {
  const p = pisoDe(n);
  if (!p) return [];
  const si = palabras ? new RegExp(palabras, 'i') : null;
  const no = excluir ? new RegExp(excluir, 'i') : null;
  const ok = (nombre) => (!si || si.test(nombre)) && !(no && no.test(nombre));
  const out = [];
  const add = (nombre, nivel, texto) => {
    if (!ok(nombre)) return;
    const id = `p${p.piso}-${slugAtlas(nombre)}`;
    if (!out.some((x) => x.id === id)) out.push({ id, nombre: mayus(nombre), nivel, ...(texto ? { texto } : {}) });
  };
  for (const r of p.recursos.abundantes) add(r, 'abundante');
  for (const r of p.recursos.comunes) add(r, 'comun');
  for (const r of p.recursos.escasos) add(r, 'escaso');
  if (p.recursos.unico) add(p.recursos.unico.nombre, 'unico', p.recursos.unico.texto);
  return out;
}

/** Recurso de un piso por su id («p4-madera-de-tejo»), venga del oficio que venga. */
export function recursoAtlas(id) {
  const m = /^p(\d{1,2})-(.+)$/.exec(String(id ?? ''));
  if (!m) return null;
  return recursosDePiso(Number(m[1])).find((r) => r.id === id) ?? null;
}
