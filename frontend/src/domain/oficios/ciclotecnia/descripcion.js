/**
 * AgSt 2.44 · Lo que hace un círculo conocido.
 *
 * Un diseño con efecto (los canon y el catálogo de diseños ocultos) dice qué
 * hace en cuanto se reconoce, aunque la página o el círculo se hayan guardado
 * antes de que ese diseño existiera o con un texto genérico: el efecto se
 * resuelve por el diseño (página) o por su firma (círculo en un soporte).
 * Se resuelve al mostrar: no cambia los datos guardados (las páginas guardan
 * hasta 300 caracteres, y un efecto largo quedaría cortado).
 */
import { CICLO, canonDe, firmaDe, hojasCanon } from './hoja.js';

// Los textos que se guardaban cuando nadie sabía qué hacía el círculo.
const GENERICOS = [
  /^Funciona: la estructura es estable\. Nadie sabe todavía qué hace: el DM dirá su efecto\.\s*/,
  /^Funciona: [^\n]{1,80}?\. Su efecto aún es un misterio: el DM dirá qué hace\.\s*/,
];

/** Diseño canon (o del catálogo) con efecto que coincide con la hoja, o null. */
export function conocidoDe(hoja) {
  if (!hoja?.base) return null;
  const t = canonDe(hoja);
  return t?.efecto ? t : null;
}

let porFirma = null;
/** Diseño con efecto que deja un círculo de esa firma, o null. */
export function conocidoPorFirma(firma) {
  if (!firma) return null;
  porFirma ??= new Map(CICLO.canon.filter((t) => t.efecto).flatMap((t) => hojasCanon(t).filter((h) => h.base).map((h) => [firmaDe(h), t])).reverse());
  return porFirma.get(firma) ?? null;
}

/** «Funciona: …» con el nombre y el efecto del diseño (conserva lo demás: turbinas, tornados…). */
export function textoConEfecto(texto, t) {
  const actual = String(texto ?? '');
  if (!t?.efecto || actual.includes(t.efecto)) return actual;
  const cab = `Funciona: ${t.nombre}. ${t.efecto}`;
  for (const re of GENERICOS) {
    if (re.test(actual)) {
      const resto = actual.replace(re, '').trim();
      return resto ? `${cab} ${resto}` : cab;
    }
  }
  // Ya lo nombraba, pero el efecto quedó cortado al guardarse.
  if (actual.startsWith(`Funciona: ${t.nombre}. `)) return cab;
  return actual ? `${cab} ${actual.replace(/^Funciona:\s*/, '')}`.trim() : cab;
}

/**
 * Una página de Éxitos con lo que hace su círculo, si se sabe:
 * → la página con `nombre` (si no tenía) y `res.texto` resueltos, o la misma página.
 */
export function paginaConEfecto(p) {
  if (!p || p.tipo !== 'exito' || p.res?.tipo !== 'exito') return p;
  const t = conocidoDe(p.hoja);
  if (!t) return p;
  const texto = textoConEfecto(p.res.texto, t);
  const nombre = p.nombre || t.nombre;
  if (texto === p.res.texto && nombre === p.nombre) return p;
  return { ...p, nombre, res: { ...p.res, texto } };
}

/** El efecto de un círculo en su soporte: el suyo o, si no tiene, el de su diseño. */
export const efectoDeCirculo = (circ) => circ?.efecto || conocidoPorFirma(circ?.firma)?.efecto || '';
