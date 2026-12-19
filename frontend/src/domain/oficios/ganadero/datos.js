/**
 * Tablas del Ganadero (data/oficios/ganadero.json): especies, productos,
 * forraje y reglas del corral. Equilibrar el oficio es editar ese archivo.
 *
 * Qué animales hay depende de dónde esté el PJ:
 *   · en Agarias (sin pisos), de la región que elija (Valle, Montes…);
 *   · en Lord 100, de las criaturas de los biomas del piso alcanzado
 *     (data/shop/lord100.json → biomes[].creatures). Si el piso no tiene
 *     ninguna criable, el Tratante no vende animales allí. Las especies de
 *     Agarias con «biomas» (2.54) también salen en los pisos con esos biomas.
 */
import G from '../../../data/oficios/ganadero.json';
// 2.62: las especies del Domesticador usan el mismo motor del corral (y los animales
// que se mudan desde el Ganadero se encuentran mientras tanto).
import DOM from '../../../data/oficios/domesticacion.json';
import TORRE from '../../../data/shop/lord100.json';
import { pisoDe } from '../../lord100/atlas.js';

export const GANADERO = G;
export const ESPECIES = G.especies;
export const REGIONES = G.regiones;
/** Una especie del Ganadero o del Domesticador (mismo motor del corral). */
export const especie = (id) => G.especies.find((e) => e.id === id) ?? DOM.especies.find((e) => e.id === id) ?? null;
export const region = (id) => G.regiones.find((r) => r.id === id) ?? null;

/** CD de cuidar a un animal (sube con lo peligroso que es). */
export const cdDe = (esp) => G.cuidado.cdBase + G.cuidado.cdPorNivel * (esp?.nivel ?? 1);

/** Biomas del piso (los de sus zonas en el Atlas). */
export const biomasDePiso = (piso) => [...new Set((pisoDe(piso)?.zonas ?? []).map((z) => z.bioma).filter(Boolean))];

/** Criaturas de los biomas del piso (nombres de la Tienda: «Cabras gigantes»…). */
export function criaturasDePiso(piso) {
  return [...new Set(biomasDePiso(piso).flatMap((b) => TORRE.biomes[b]?.creatures ?? []))];
}

/**
 * Especies que se consiguen aquí → [especie]
 * { piso } en Lord 100; { region } en Agarias.
 */
export function especiesDeAqui({ piso = null, region: reg = null } = {}) {
  if (piso) {
    const hay = new Set(criaturasDePiso(piso));
    // 2.54: las especies de Agarias (sin criatura en la Torre) se crían en los pisos de sus biomas.
    const biomas = new Set(biomasDePiso(piso));
    return G.especies.filter((e) => (e.criaturas ?? []).some((c) => hay.has(c)) || (e.biomas ?? []).some((b) => biomas.has(b)));
  }
  return G.especies.filter((e) => (e.regiones ?? []).includes(reg ?? 'valle'));
}

const recurso = (id) => (Object.hasOwn(G.recursos, id ?? '') ? G.recursos[id] : null);
const calidad = (id) => G.calidades[id] ?? G.calidades.comun;
const valorPo = (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult;

export const DEF = Object.freeze({
  id: 'ganadero',
  unidad: G.unidad,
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
  bolsas: G.bolsas,
});
