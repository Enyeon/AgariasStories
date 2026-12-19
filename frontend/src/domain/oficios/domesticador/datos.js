/**
 * Tablas del Domesticador (data/oficios/domesticacion.json, AgSt 2.62):
 * especies domesticables (con su familia, que decide el minijuego de doma),
 * indomables (sólo se enjaulan), reglas de la doma, del Campo y de las jaulas.
 *
 * Las especies usan el mismo motor que el corral del Ganadero
 * (domain/oficios/ganadero/corral.js): el `especie()` del Ganadero también
 * las encuentra. Lo que producen y lo que dejan al sacrificarlas son recursos
 * del Ganadero y van a su despensa.
 */
import D from '../../../data/oficios/domesticacion.json';
import G from '../../../data/oficios/ganadero.json';
import { biomasDePiso, criaturasDePiso } from '../ganadero/datos.js';

export const DOM = D;
export const ESPECIES_DOM = D.especies;
export const INDOMABLES = D.indomables;
export const FAMILIAS = D.familias;
export const especieDom = (id) => D.especies.find((e) => e.id === id) ?? null;
export const indomable = (id) => D.indomables.find((e) => e.id === id) ?? null;
export const familiaDe = (e) => D.familias[e?.familia] ?? null;
export const esDomesticable = (id) => Boolean(especieDom(id));

/** CD de una sesión de doma (sin el miedo, que se suma aparte). */
export function cdDoma(e, esp = new Set()) {
  const base = D.doma.cdBase + D.doma.cdPorNivel * (e?.nivel ?? 1);
  return base - (esp.has('domabestias') && (e?.nivel ?? 1) >= 4 ? 2 : 0);
}
/** Confianza que hace falta para que quede domada. */
export const sesionesDe = (e) => e?.doma?.sesiones ?? D.doma.sesionesBase + D.doma.sesionesPorNivel * (e?.nivel ?? 1);

/**
 * Especies que vende hoy el Tratante de bestias → [especie]
 * { piso } en Lord 100 (las criaturas y los biomas del piso); { region } en Agarias.
 */
export function especiesDeAqui({ piso = null, region = null } = {}) {
  if (piso) {
    const hay = new Set(criaturasDePiso(piso));
    const biomas = new Set(biomasDePiso(piso));
    return D.especies.filter((e) => (e.criaturas ?? []).some((c) => hay.has(c)) || (e.biomas ?? []).some((b) => biomas.has(b)));
  }
  return D.especies.filter((e) => (e.regiones ?? []).includes(region ?? 'valle'));
}

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const PATRONES = [
  ...D.especies.map((e) => ({ tipo: 'especie', ref: e, res: (e.caza ?? []).map((p) => new RegExp(p)) })),
  ...D.indomables.map((e) => ({ tipo: 'indomable', ref: e, res: (e.caza ?? []).map((p) => new RegExp(p)) })),
];
/** Qué es para el Domesticador una presa de la Caza («Lobo» → especie lobo; «Wyvern» → indomable). */
export function deLaCaza(nombre) {
  const n = norm(nombre);
  const m = PATRONES.find((x) => x.res.some((re) => re.test(n)));
  return m ? { tipo: m.tipo, ref: m.ref } : null;
}

const recurso = (id) => (Object.hasOwn(G.recursos, id ?? '') ? G.recursos[id] : null);
const calidad = (id) => G.calidades[id] ?? G.calidades.comun;
const valorPo = (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult;

/** La bolsa del oficio (el Establo): los recursos son los del Ganadero. */
export const DEF = Object.freeze({
  id: 'domesticacion',
  unidad: { nombre: 'pieza', plural: 'piezas', pesoLb: G.unidad.pesoLb },
  pesoLb: G.unidad.pesoLb,
  stackOf: (r) => G.apilado[recurso(r)?.categoria] ?? 10,
  valorDe: valorPo,
  valorCp: (r, cal = 'comun') => Math.round(valorPo(r, cal) * 100),
  nombreDe: (r) => recurso(r)?.nombre ?? r,
  categoriaDe: (r) => recurso(r)?.categoria ?? 'carne',
  calidad,
  recurso,
  recursos: G.recursos,
  apilado: G.apilado,
  categorias: Object.fromEntries(Object.entries(G.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: G.calidades,
  bolsas: D.bolsas,
});
