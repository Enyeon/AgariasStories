/**
 * Tablas de la Artesanía (data/oficios/artesania.json, AgSt 2.63): dos
 * talleres —la Despensa (lácteos, conservas, encurtidos, salazones,
 * ahumados, velas y jabón) y el Banco de tallar (hueso, asta, cuerno, nácar,
 * perla, marfil y madera noble)—, sus puestos, los insumos del Mercado, las
 * recetas y los productos.
 *
 * Los ingredientes salen de las bolsas de los otros oficios. Cada uno se
 * pide con una lista de fuentes («de»):
 *   tipo:<tipo>             un tipo de ingrediente de la Cocina (fruta, lacteo…)
 *   <oficio>:<recurso>      un recurso concreto («ganadero:cera»)
 *   cat:<oficio>:<categoría> cualquier recurso de esa categoría («cat:lenador:lena»)
 *   insumo:<id>             lo comprado en el Mercado (sal, vinagre, lejía, mecha)
 *
 * Los productos se guardan en la Despensa del artesano; al pasarlos al
 * inventario llevan su efecto en las notas (y las conservas cuentan como
 * raciones que no se echan a perder).
 */
import A from '../../../data/oficios/artesania.json';
import { recursoDe } from '../etiquetas.js';
import { tipoIngrediente, FUENTES } from '../cocinero/datos.js';

export const ART = A;
export const RECETAS = A.recetas;
export const PRODUCTOS = A.productos;
export const CAL = ['pobre', 'comun', 'fina', 'excepcional'];
/** Oficios de donde salen los ingredientes. */
export const OFICIOS_FUENTE = Object.freeze(['ganadero', 'agricultura', 'caza', 'pesca', 'recolector', 'lenador']);

export const receta = (id) => RECETAS.find((r) => r.id === id) ?? null;
export const producto = (id) => (Object.hasOwn(PRODUCTOS, id ?? '') ? PRODUCTOS[id] : null);
export const puesto = (id) => (Object.hasOwn(A.puestos, id ?? '') ? A.puestos[id] : null);
export const tallerDe = (rec) => A.talleres[puesto(rec?.puesto)?.taller] ?? null;
export const insumo = (id) => (Object.hasOwn(A.insumos, id ?? '') ? A.insumos[id] : null);
export const cdReceta = (rec) => A.cd.base + A.cd.porNivel * (rec?.nivel ?? 0);
export const xpReceta = (rec) => A.xp.base + A.xp.porNivel * (rec?.nivel ?? 0);
export const calidad = (id) => A.calidades[id] ?? A.calidades.comun;

const categoriaDe = (oficio, recurso) => recursoDe(oficio, recurso)?.categoria ?? null;

/** ¿Sirve «oficio:recurso» para la fuente `f`? (sin los insumos, que no están en las bolsas) */
export function sirve(f, oficio, recurso) {
  if (f.startsWith('tipo:')) return tipoIngrediente(oficio, recurso) === f.slice(5);
  if (f.startsWith('cat:')) {
    const [, o, c] = f.split(':');
    return o === oficio && categoriaDe(oficio, recurso) === c;
  }
  return f === `${oficio}:${recurso}`;
}

/** Nombre de un ingrediente de una bolsa: «Jarra de leche (Fina)». */
export function nombreIngrediente(oficio, recurso, cal) {
  const def = FUENTES[oficio];
  const nombre = def?.nombreDe?.(recurso) ?? recursoDe(oficio, recurso)?.nombre ?? recurso;
  return cal && def ? `${nombre} (${def.calidad(cal).nombre})` : nombre;
}

const valorPo = (r, cal = 'comun') => (producto(r)?.precio ?? 0) * calidad(cal).mult;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Notas del objeto en el inventario: qué es, su efecto y si cuenta como ración. */
export function notasProducto(id, cal = 'comun') {
  const p = producto(id);
  if (!p) return '';
  return [
    p.texto ?? '',
    p.racion ? `Cuenta como ${p.racion === 1 ? '1 día' : `${p.racion} días`} de raciones y no se echa a perder.` : '',
    p.efecto ?? '',
    p.cocina ? 'En la Cocina vale como ingrediente de un punto más de calidad.' : '',
    `Calidad ${calidad(cal).nombre} · ${Math.round(valorPo(id, cal) * 100) / 100} PO.`,
  ].filter(Boolean).join(' ');
}

export const DEF = Object.freeze({
  id: 'artesania',
  cfg: A,
  unidad: A.unidad,
  pesoLb: A.unidad.pesoLb,
  pesoDe: (r) => producto(r)?.peso ?? A.unidad.pesoLb,
  stackOf: (r) => A.apilado[producto(r)?.categoria] ?? 10,
  valorDe: valorPo,
  valorCp: (r, cal = 'comun') => Math.round(valorPo(r, cal) * 100),
  nombreDe: (r) => producto(r)?.nombre ?? r,
  categoriaDe: (r) => producto(r)?.categoria ?? 'conserva',
  calidad,
  recurso: producto,
  recursos: PRODUCTOS,
  apilado: A.apilado,
  categorias: Object.fromEntries(Object.entries(A.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: A.calidades,
  bolsas: A.bolsas,
  /** Al pasar al inventario: las notas con su efecto (y «consumible» si se come). */
  itemDe: (r, cal) => {
    const p = producto(r);
    if (!p) return {};
    return { notes: notasProducto(r, cal), ...(p.racion || p.categoria === 'cereria' ? { consumable: true } : {}) };
  },
  cap,
});
