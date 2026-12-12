/**
 * Tablas del Cocinero (data/oficios/cocinero.json): técnicas, cocinas,
 * utensilios, combustible, recetas, efectos y platos Únicos (AgSt 2.31).
 *
 * Los ingredientes son los recursos de los demás oficios (Caza, Pesca,
 * Ganadero, Agricultura, Recolector): cada uno tiene un TIPO (carne, cereal,
 * hierba…) según su oficio y su categoría. Lo venenoso no se cocina.
 *
 * Los platos se guardan en la Despensa del cocinero como recursos con el
 * rango en el id, así se apilan y se venden como cualquier material:
 *   plato-<receta>-<rango>   «plato-asado-espeton-B»
 *   unica-ing-<ingrediente>  plato Único de un ingrediente exótico
 *   unica-rec-<receta>       plato Único de una receta de maestro
 *   unica-leyenda-<receta>   porción de leyenda (SSS con 20 natural)
 */
import C from '../../../data/oficios/cocinero.json';
import { recursoDe, etiquetasDe } from '../etiquetas.js';
import { DEF as CAZA } from '../caza/datos.js';
import { DEF as PESCA } from '../pesca/datos.js';
import { DEF as AGRICULTURA } from '../agricultura/datos.js';
import { DEF as GANADERO } from '../ganadero/datos.js';
import { DEF as MINERIA } from '../mineria/datos.js';
import { crearDef } from '../faena/datos.js';
import RECOLECTOR from '../../../data/oficios/recolector.json';
import LENADOR from '../../../data/oficios/lenador.json';
import ALFARERIA from '../../../data/oficios/alfareria.json';

export const COCINA = C;
export const RANGOS = C.rangos;
/** Definiciones de los oficios de donde salen ingredientes y combustible. */
export const FUENTES = Object.freeze({ caza: CAZA, pesca: PESCA, agricultura: AGRICULTURA, ganadero: GANADERO, recolector: crearDef(RECOLECTOR), mineria: MINERIA, lenador: crearDef(LENADOR), alfareria: crearDef(ALFARERIA) });

export const receta = (id) => C.recetas.find((r) => r.id === id) ?? null;
export const tecnica = (id) => (Object.hasOwn(C.tecnicas, id ?? '') ? C.tecnicas[id] : null);
export const rangoIdx = (r) => RANGOS.indexOf(r);
export const cdReceta = (rec) => C.cd.base + C.cd.porNivel * (rec?.nivel ?? 0);

/** Qué tipo de ingrediente es «oficio:recurso» (o null si no se cocina). */
const POR_FUENTE = new Map();
const POR_RECURSO = new Map();
for (const [tipo, t] of Object.entries(C.tipos)) {
  for (const f of t.de ?? []) POR_FUENTE.set(f, { tipo, sin: new Set(t.sin ?? []) });
  for (const f of t.recursos ?? []) POR_RECURSO.set(f, tipo);
}
export function tipoIngrediente(oficio, recurso) {
  const r = recursoDe(oficio, recurso);
  if (!r) return null;
  if (POR_RECURSO.has(`${oficio}:${recurso}`)) return POR_RECURSO.get(`${oficio}:${recurso}`);
  const m = POR_FUENTE.get(`${oficio}:${r.categoria}`);
  if (!m || m.sin.has(recurso)) return null;
  if (etiquetasDe(oficio, recurso).includes('venenoso')) return null;
  return m.tipo;
}

/** «Trigo (Selecta)». */
export function nombreIngrediente(oficio, recurso, calidad) {
  const def = FUENTES[oficio];
  const nombre = def?.nombreDe(recurso) ?? recursoDe(oficio, recurso)?.nombre ?? recurso;
  return calidad && def ? `${nombre} (${def.calidad(calidad).nombre})` : nombre;
}

// ── Platos ────────────────────────────────────────────────────────────────

/** Técnicas de bodega: lo que sale va en recipientes (Alfarería o jarras). */
export const TECNICAS_BEBIDA = Object.freeze(['exprimir', 'fermentar', 'destilar']);
/** ¿La receta es una bebida? (jugos, infusiones, fermentados, destilados) */
export const esBebida = (rec) => ['bebida', 'fermentado', 'destilado'].includes(rec?.categoria);
/** Tipo de ingrediente que da una receta de la propia Despensa («fermentado»), o null. */
const TIPO_COCINA = new Map(Object.entries(C.tipos).flatMap(([tipo, t]) => (t.cocina ?? []).map((cat) => [cat, tipo])));
export const tipoDeReceta = (rec) => TIPO_COCINA.get(rec?.categoria) ?? null;

export const IMPROVISADO = Object.freeze({ id: 'improvisado', nombre: 'Plato improvisado', icono: '🥄', tecnica: null, ingredientes: [], nivel: 0, tope: C.experimentar.tope, efecto: 'vigor', porciones: 1, valor: 0.3, fuente: 'improvisado' });
const recetaOImprovisado = (id) => (id === 'improvisado' ? IMPROVISADO : receta(id));

export const platoId = (recetaId, rango) => `plato-${recetaId}-${rango}`;

/** El plato Único de una clave «ing-<ingrediente>», «rec-<receta>» o «leyenda-<receta>». */
export function unicaDe(clave) {
  const m = /^(ing|rec|leyenda)-(.+)$/.exec(String(clave ?? ''));
  if (!m) return null;
  const [, tipo, id] = m;
  if (tipo === 'ing') {
    const u = C.unicas[id];
    return u && Object.hasOwn(C.unicas, id) ? { id: `unica-${clave}`, tipo, base: id, ...u, valor: 40 } : null;
  }
  const rec = receta(id);
  if (!rec) return null;
  if (tipo === 'rec') {
    const u = C.unicasReceta[id];
    return u ? { id: `unica-${clave}`, tipo, base: id, nombre: rec.nombre, icono: rec.icono, ...u, efecto: rec.efecto, valor: rec.valor } : null;
  }
  return { id: `unica-${clave}`, tipo, base: id, nombre: `${rec.nombre} de leyenda`, icono: '🌟', ...C.leyenda, efecto: rec.efecto, valor: rec.valor * C.rangoMult.at(-1) * C.leyenda.valorMult };
}

/** Lee el id de un plato. → { tipo: 'plato', receta, rango, idx } | { tipo: 'unica', unica } | null */
export function leerPlato(id) {
  const s = String(id ?? '');
  if (s.startsWith('unica-')) {
    const unica = unicaDe(s.slice(6));
    return unica ? { tipo: 'unica', unica } : null;
  }
  const m = /^plato-(.+)-(F|E|D|C|B|A|S|SS|SSS)$/.exec(s);
  const rec = m ? recetaOImprovisado(m[1]) : null;
  return rec ? { tipo: 'plato', receta: rec, rango: m[2], idx: rangoIdx(m[2]) } : null;
}

/** Texto del beneficio de un plato de una receta y un rango. */
export function textoEfecto(efectoId, idx) {
  const e = C.efectos[efectoId];
  if (!e) return '';
  if (e.tipo === 'pgTemp') return `${e.valores[idx]} PG temporales`;
  if (e.tipo === 'cura') return `Recuperas ${e.valores[idx]} PG`;
  if (idx < e.desde) return `${C.efectos.vigor.valores[idx]} PG temporales (desde rango ${RANGOS[e.desde]}: ${e.texto.charAt(0).toLowerCase()}${e.texto.slice(1)})`;
  return `${e.texto.replace(/\.$/, '')} y ${C.efectos.vigor.valores[Math.max(0, idx - 2)]} PG temporales`;
}

const nombrePlato = (p) => (p.tipo === 'unica' ? `${p.unica.nombre} (Único)` : `${p.receta.nombre} (rango ${p.rango})`);
const valorPo = (id) => {
  const p = leerPlato(id);
  if (!p) return 0;
  return p.tipo === 'unica' ? p.unica.valor : p.receta.valor * C.rangoMult[p.idx];
};

export const DEF = Object.freeze({
  id: 'cocinero',
  cfg: C,
  unidad: C.unidad,
  pesoLb: C.unidad.pesoLb,
  stackOf: (r) => C.apilado[leerPlato(r)?.tipo] ?? 10,
  valorDe: (r) => valorPo(r),
  valorCp: (r) => Math.round(valorPo(r) * 100),
  nombreDe: (r) => {
    const p = leerPlato(r);
    return p ? nombrePlato(p) : r;
  },
  /** En el inventario un plato no lleva calidad: «Asado al espetón (rango B)». */
  nombreMaterial: (r) => {
    const p = leerPlato(r);
    return p ? nombrePlato(p) : r;
  },
  categoriaDe: (r) => {
    const p = leerPlato(r);
    if (!p) return 'plato';
    return p.tipo === 'plato' && esBebida(p.receta) ? 'bebida' : p.tipo;
  },
  calidad: () => C.calidades.comun,
  recurso: (r) => {
    const p = leerPlato(r);
    return p ? { nombre: nombrePlato(p), categoria: p.tipo, precio: valorPo(r) } : null;
  },
  // Los platos se generan (receta × rango): no hay una tabla fija que recorrer.
  recursos: {},
  apilado: C.apilado,
  categorias: Object.fromEntries(Object.entries(C.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: C.calidades,
  bolsas: C.bolsas,
});
