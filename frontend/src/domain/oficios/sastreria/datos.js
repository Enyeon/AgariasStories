/**
 * Tablas de la Sastrería (data/oficios/sastreria.json, AgSt 2.37).
 *
 * El camino de una prenda: fibra (lana o seda del Ganadero, lino de la
 * Agricultura) → hilo (rueca) → tela (telar) → tela teñida (tina) → prenda
 * (mesa de corte y bastidor). El cuero y el pelaje de la Caza y del Ganadero
 * se cortan y se cosen directamente.
 *
 * Lo que sale va al Costurero (la bolsa del oficio), así se apila, se vende
 * y se pasa al inventario como cualquier material. Las claves de las bolsas
 * son «recurso|calidad», con el recurso en [a-z0-9-]{1,40}:
 *   hilo-<fibra>|<pobre…excepcional>             «hilo-lana|fina»
 *   tela-<fibra>[-<color>]|<pobre…excepcional>   «tela-seda-carmesi|comun»
 *   <patrón>-<color|x>-<propiedad|x>|<tosca…maestra>   «capa-viaje-rojo-abrigo|buena»
 */
import S from '../../../data/oficios/sastreria.json';
import { recursoDe } from '../etiquetas.js';
import { DEF as CAZA } from '../caza/datos.js';
import { DEF as AGRICULTURA } from '../agricultura/datos.js';
import { DEF as GANADERO } from '../ganadero/datos.js';
import { DEF as MINERIA } from '../mineria/datos.js';
import { crearDef } from '../faena/datos.js';
import RECOLECTOR from '../../../data/oficios/recolector.json';

export const SASTRE = S;
/** Oficios de donde salen materiales (fibras, pieles, rellenos, avíos, tintes y propiedades). */
export const FUENTES = Object.freeze({ caza: CAZA, agricultura: AGRICULTURA, ganadero: GANADERO, mineria: MINERIA, recolector: crearDef(RECOLECTOR) });
export const CALIDADES_PRENDA = S.calidadesPrenda;
export const FIBRAS = Object.keys(S.fibras);
export const COLORES = Object.keys(S.colores);
export const PROPIEDADES = Object.keys(S.propiedades);

export const patron = (id) => S.patrones.find((p) => p.id === id) ?? null;
export const calidadPrenda = (id) => CALIDADES_PRENDA.find((c) => c.id === id) ?? null;
export const idxPrenda = (id) => CALIDADES_PRENDA.findIndex((c) => c.id === id);
export const color = (id) => (Object.hasOwn(S.colores, id ?? '') ? S.colores[id] : null);
export const propiedad = (id) => (Object.hasOwn(S.propiedades, id ?? '') ? S.propiedades[id] : null);
export const fibra = (id) => (Object.hasOwn(S.fibras, id ?? '') ? S.fibras[id] : null);

/** «oficio:recurso» de cada material de entrada → qué es. */
const FIBRA_DE = new Map(FIBRAS.map((f) => [S.fibras[f].de, f]));
const TINTE_DE = new Map(COLORES.flatMap((c) => (S.colores[c].de ?? []).map((d) => [d, c])));
const PROP_DE = new Map(PROPIEDADES.flatMap((p) => S.propiedades[p].de.map((d) => [d, p])));
export const fibraDe = (oficio, recurso) => FIBRA_DE.get(`${oficio}:${recurso}`) ?? null;
export const tinteDe = (oficio, recurso) => TINTE_DE.get(`${oficio}:${recurso}`) ?? null;
export const propiedadDe = (oficio, recurso) => PROP_DE.get(`${oficio}:${recurso}`) ?? null;
/** ¿Ese material de otro oficio sirve para una pieza de tipo cuero, pelaje, relleno o avíos? */
export const sirveDeTipo = (tipo, oficio, recurso) => (S.tipos[tipo]?.de ?? []).includes(`${oficio}:${recurso}`);

// ── Ids de lo que hay en el Costurero ─────────────────────────────────────

export const hiloId = (f) => `hilo-${f}`;
export const telaId = (f, c = null) => (c ? `tela-${f}-${c}` : `tela-${f}`);
/** Id de una prenda (sin la calidad, que va en la bolsa): «capa-viaje-rojo-x». */
export const prendaId = ({ patron: p, color: c = null, prop = null }) => `${p}-${c || 'x'}-${prop || 'x'}`;

/** Lee un id del Costurero. → { tipo: 'hilo', fibra } | { tipo: 'tela', fibra, color } | { tipo: 'prenda', patron, color, prop } | null */
export function leer(id) {
  const s = String(id ?? '');
  let m = /^hilo-([a-z]+)$/.exec(s);
  if (m && fibra(m[1])) return { tipo: 'hilo', fibra: m[1] };
  m = /^tela-([a-z]+)(?:-([a-z]+))?$/.exec(s);
  if (m && fibra(m[1]) && (!m[2] || color(m[2]))) return { tipo: 'tela', fibra: m[1], color: m[2] ?? null };
  m = /^([a-z0-9-]+)-([a-z]+)-([a-z]+)$/.exec(s);
  const pat = m ? patron(m[1]) : null;
  if (!pat || (m[2] !== 'x' && !color(m[2])) || (m[3] !== 'x' && !propiedad(m[3]))) return null;
  return { tipo: 'prenda', patron: pat, color: m[2] === 'x' ? null : m[2], prop: m[3] === 'x' ? null : m[3] };
}

const NOMBRE_TELA = { lana: 'Paño de lana', lino: 'Lienzo de lino', seda: 'Tela de seda' };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Nombre de una prenda: «Capa de viaje (Buena · carmesí · Abrigo)» (x.calidad puede faltar). */
export function nombrePrenda(x) {
  const extra = [calidadPrenda(x.calidad)?.nombre, x.color ? color(x.color).nombre : '', x.prop ? propiedad(x.prop).nombre : ''].filter(Boolean);
  return extra.length ? `${x.patron.nombre} (${extra.join(' · ')})` : x.patron.nombre;
}

/** Nombre (una prenda, con su calidad si se da: es la de la bolsa). */
export function nombreDe(id, cal = null) {
  const x = leer(id);
  if (!x) return String(id ?? '');
  if (x.tipo === 'hilo') return `Hilo de ${S.fibras[x.fibra].nombre}`;
  if (x.tipo === 'tela') return `${NOMBRE_TELA[x.fibra]}${x.color ? ` ${color(x.color).nombre}` : ''}`;
  return nombrePrenda({ ...x, calidad: calidadPrenda(cal) ? cal : null });
}

/** Valor en pc según la calidad de la bolsa (en una prenda, la de la prenda). */
export function valorCp(id, cal = 'comun') {
  const x = leer(id);
  if (!x) return 0;
  const mult = S.calidades[cal]?.mult ?? 1;
  if (x.tipo === 'hilo') return Math.round(S.fibras[x.fibra].hiloCp * mult);
  if (x.tipo === 'tela') return Math.round(S.fibras[x.fibra].telaCp * mult * (x.color ? 1.2 : 1));
  const base = x.patron.valor * 100 * (calidadPrenda(cal) ?? calidadPrenda('comun')).mult;
  return Math.max(1, Math.round(base * (x.color ? 1.1 : 1) * (x.prop ? 1.25 : 1)));
}

export function pesoDe(id) {
  const x = leer(id);
  if (!x) return S.unidad.pesoLb;
  if (x.tipo === 'hilo') return 0.2;
  if (x.tipo === 'tela') return 2;
  return Math.round(x.patron.peso * (x.prop === 'ligera' ? 0.5 : 1) * 100) / 100;
}

/** Lo que dice la prenda en el inventario: calidad, color, propiedades, CA. */
export function notasPrenda(x) {
  const cal = calidadPrenda(x.calidad);
  const gala = x.patron.gala && idxPrenda(x.calidad) >= idxPrenda(S.gala.desde);
  return [
    `Prenda de sastrería · calidad ${cal.nombre.toLowerCase()}${x.color ? ` · color ${color(x.color).nombre}` : ''}.`,
    x.patron.ca ? `CA ${x.patron.ca}${x.calidad === 'maestra' ? ' (+1 por ser de maestro)' : ''}${x.patron.sigiloDesventaja ? ' · desventaja en Sigilo' : ''}.` : '',
    x.patron.nota ?? '',
    x.prop ? `${propiedad(x.prop).icono} ${propiedad(x.prop).nombre}: ${propiedad(x.prop).texto}` : '',
    gala ? S.gala.texto : '',
    x.calidad === 'tosca' ? 'Tosca: se nota hecha a la ligera.' : '',
  ].filter(Boolean).join(' ');
}

/** Lo que se añade al objeto del inventario al pasar una prenda (lo usa pasarAlInventario). */
export function itemDe(id, cal = 'comun') {
  const l = leer(id);
  if (l?.tipo !== 'prenda') return null;
  const x = { ...l, calidad: calidadPrenda(cal) ? cal : 'comun' };
  return {
    cat: x.patron.cat === 'armadura' ? 'armadura' : 'equipo',
    notes: notasPrenda(x),
    valueCp: valorCp(id, x.calidad),
    costura: { patron: x.patron.id, calidad: x.calidad, ...(x.color ? { color: x.color } : {}), ...(x.prop ? { prop: x.prop } : {}) },
    // Una armadura de maestro da +1 a la CA equipada, como las obras maestras de la Forja.
    ...(x.patron.ca && x.calidad === 'maestra' ? { effects: [{ type: 'bono', target: 'ca', value: 1 }] } : {}),
  };
}

/** Nombre de un material de entrada: «Vellón de lana (Selecta)». */
export function nombreMaterialDe(oficio, recurso, calidad) {
  const def = FUENTES[oficio];
  const nombre = def?.nombreDe?.(recurso) ?? recursoDe(oficio, recurso)?.nombre ?? recurso;
  return calidad && def ? `${nombre} (${def.calidad(calidad).nombre})` : nombre;
}

export const DEF = Object.freeze({
  id: 'sastreria',
  cfg: S,
  unidad: S.unidad,
  pesoLb: S.unidad.pesoLb,
  pesoDe,
  stackOf: (r) => S.apilado[leer(r)?.tipo] ?? 10,
  valorDe: (r, cal) => valorCp(r, cal) / 100,
  valorCp,
  nombreDe,
  /** Una prenda lleva su calidad dentro del nombre: «Capa de viaje (Buena · rojo)». */
  nombreMaterial: (r, cal) => (leer(r)?.tipo === 'prenda' ? nombreDe(r, cal) : `${nombreDe(r)} (${(S.calidades[cal] ?? S.calidades.comun).nombre})`),
  itemDe,
  categoriaDe: (r) => leer(r)?.tipo ?? 'prenda',
  calidad: (c) => S.calidades[c] ?? S.calidades.comun,
  recurso: (r) => {
    const x = leer(r);
    return x ? { nombre: nombreDe(r), categoria: x.tipo, precio: valorCp(r) / 100 } : null;
  },
  // Hilos, telas y prendas se generan (fibra × color, patrón × calidad…): no hay tabla fija.
  recursos: {},
  apilado: S.apilado,
  categorias: Object.fromEntries(Object.entries(S.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: S.calidades,
  bolsas: S.bolsas,
  cap,
});
