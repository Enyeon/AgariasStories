/**
 * Forja · ⚙️ Armamentística (AgSt 2.47): pólvora y cartuchos.
 *
 *   🧪 Polvorería   pólvora negra (salitre, carbón, azufre) en un bol de piedra;
 *                   pólvora blanca (lino, salitre, azufre, resina) en uno de
 *                   piedra noble. Sale como «cargas» en el inventario.
 *   🔩 Cartuchería  las balas por categorías (pólvora negra: rifle o
 *                   pistola/revólver; pólvora blanca: pistola, intermedio,
 *                   poderoso, sin casquillo; escopeta; granadas y cohetes).
 *                   Gasta cargas de pólvora, plomo, cobre, papel… y sale
 *                   munición de verdad (con su referencia «mun:…»).
 *
 * Los materiales salen de las bolsas de los oficios (y de sus objetos en el
 * inventario). Una tirada (Destreza o Juego de Manos + herramientas, proceso
 * «mecanismo») contra la CD; el minijuego suma de −1 a +3. Atómico: trabaja
 * sobre una copia. Números en data/oficios/armamentistica.json (PROPUESTA).
 */
import A from '../../../data/oficios/armamentistica.json';
import MINERIA from '../../../data/oficios/mineria.json';
import CANTERA from '../../../data/oficios/cantera.json';
import LENADOR from '../../../data/oficios/lenador.json';
import AGRICULTURA from '../../../data/oficios/agricultura.json';
import RECOLECTOR from '../../../data/oficios/recolector.json';
import { sacar, keyOf } from '../core/bolsas.js';
import { refMaterial } from '../core/recompensas.js';
import { dados, pruebaPj } from '../core/dados.js';
import { createItem } from '../../schema.js';
import { municionValida, crearMunicion, nombreMunicion, calibreDe, balaDe, puntaDe, polvoraDe, refMunicion } from '../../armas-fuego.js';

export const ARMERIA = A;
const CALIDADES = ['pobre', 'comun', 'fina', 'excepcional'];

// ── Materiales de otros oficios ────────────────────────────────────────

const NOMBRES = {
  mineria: MINERIA.minerales, cantera: CANTERA.recursos, lenador: LENADOR.recursos, agricultura: AGRICULTURA.cultivos, recolector: RECOLECTOR.recursos,
};
/** «Galena (plomo)» para «mineria:galena». */
export function nombreRecurso(id) {
  const [oficio, recurso] = String(id).split(':');
  return NOMBRES[oficio]?.[recurso]?.nombre ?? recurso;
}
const OFICIO = { mineria: 'Minería', cantera: 'Cantera', lenador: 'Leñador', agricultura: 'Agricultura', recolector: 'Recolector' };
export const oficioDe = (id) => OFICIO[String(id).split(':')[0]] ?? '';

/** Cuántas unidades hay de un recurso (bolsa del oficio + objetos del inventario, todas las calidades). */
export function existencias(character, id) {
  const [oficio, recurso] = String(id).split(':');
  const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
  let n = 0;
  for (const cal of CALIDADES) {
    n += Number(contenido[keyOf(recurso, cal)]) || 0;
    const ref = refMaterial(oficio, recurso, cal);
    for (const it of character?.equipment?.items ?? []) if (it.ref === ref) n += Number(it.quantity) || 0;
  }
  return n;
}

/** Saca `n` unidades (de la peor calidad primero). Muta `c`. → sacadas */
function gastarRecurso(c, id, n) {
  const [oficio, recurso] = String(id).split(':');
  let falta = n;
  for (const cal of CALIDADES) {
    if (falta <= 0) break;
    const b = c.oficios?.bolsas?.[oficio];
    if (b?.contenido) {
      const s = sacar(b.contenido, recurso, cal, falta);
      b.contenido = s.contenido;
      falta -= s.sacado;
    }
    const ref = refMaterial(oficio, recurso, cal);
    for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
      const it = c.equipment.items[i];
      if (it.ref !== ref) continue;
      const q = Number(it.quantity) || 0;
      const quita = Math.min(q, falta);
      falta -= quita;
      if (q - quita > 0) it.quantity = q - quita;
      else c.equipment.items.splice(i, 1);
    }
  }
  return n - falta;
}

/**
 * Un insumo con alternativas ({ nombre, ids, n }) → { nombre, n, id (el que se usará), hay, ok, opciones }.
 * Se usa la primera alternativa que alcanza; si ninguna alcanza, la que más tiene.
 */
function resolver(character, ins) {
  const opciones = ins.ids.map((id) => ({ id, nombre: nombreRecurso(id), oficio: oficioDe(id), hay: existencias(character, id) }));
  const elegida = opciones.find((o) => o.hay >= ins.n) ?? [...opciones].sort((a, b) => b.hay - a.hay)[0];
  return { nombre: ins.nombre ?? elegida.nombre, n: ins.n, id: elegida.id, hay: elegida.hay, ok: elegida.hay >= ins.n, opciones };
}

// ── Bol y pólvora en el inventario ─────────────────────────────────────

const NOBLE = /m[aá]rmol|alabastro|obsidiana|p[oó]rfido|granito real|tit[aá]nica|noble/i;
/** ¿Qué boles tiene el PJ? → { piedra, noble } */
export function bolesDe(character) {
  const out = { piedra: false, noble: false };
  for (const it of character?.equipment?.items ?? []) {
    if (!(Number(it.quantity) > 0)) continue;
    const nombre = String(it.name ?? '');
    const esBol = it.ref === 'armeria:bol-piedra' || it.ref === 'armeria:bol-noble' || /\b(bol|cuenco|mortero)\b/i.test(nombre);
    if (!esBol) continue;
    out.piedra = true;
    if (it.ref === 'armeria:bol-noble' || NOBLE.test(nombre)) out.noble = true;
  }
  return out;
}

export const refPolvora = (id) => `armeria:polvora-${id}`;
/** Cargas de pólvora que lleva el PJ. */
export const cargasDe = (character, id) => (character?.equipment?.items ?? []).filter((it) => it.ref === refPolvora(id)).reduce((t, it) => t + (Number(it.quantity) || 0), 0);

function sumarPolvora(c, id, n) {
  const it = c.equipment.items.find((x) => x.ref === refPolvora(id));
  if (it) { it.quantity = Math.min(99999, (Number(it.quantity) || 0) + n); return; }
  const p = polvoraDe(id);
  c.equipment.items.push(createItem({
    name: `${p.nombre} (cargas)`, quantity: n, ref: refPolvora(id), cat: 'material', weight: 0.1,
    notes: `Armamentística: una carga alcanza para un lote de balas ligeras. ${p.regla}`,
  }));
}

function gastarPolvora(c, id, n) {
  let falta = n;
  for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
    const it = c.equipment.items[i];
    if (it.ref !== refPolvora(id)) continue;
    const q = Number(it.quantity) || 0;
    const quita = Math.min(q, falta);
    falta -= quita;
    if (q - quita > 0) it.quantity = q - quita;
    else c.equipment.items.splice(i, 1);
  }
}

// ── Tirada ─────────────────────────────────────────────────────────────

function rendimiento(t) {
  const R = A.rendimiento;
  if (t.natural === 1 || (!t.exito && t.margen <= -5)) return { k: 'pifia', f: R.pifia };
  if (!t.exito) return { k: 'fallo', f: R.fallo };
  if (t.natural === 20 || t.margen >= 10) return { k: 'excelente', f: R.excelente };
  return { k: 'exito', f: R.exito };
}
const rangoNombre = ['Novato', 'Aprendiz', 'Oficial', 'Experto', 'Maestro', 'Gran maestro', 'Leyenda'];

// ── 🧪 Polvorería ──────────────────────────────────────────────────────

export const recetaPolvora = (id) => A.polvoras.find((p) => p.id === id) ?? null;

/** Plan de una pólvora. → { receta, insumos, bol, horas, cd, faltan: [texto] } */
export function planPolvora(character, id, { rango = 0 } = {}) {
  const r = recetaPolvora(id);
  if (!r) return null;
  const insumos = r.insumos.map((x) => resolver(character, x));
  const bol = bolesDe(character)[r.bol];
  const faltan = [
    ...insumos.filter((x) => !x.ok).map((x) => `${x.n} ${x.nombre.toLowerCase()} (tienes ${x.hay})`),
    ...(bol ? [] : [A.bol[r.bol].nombre.toLowerCase()]),
    ...(!r.rango || rango >= r.rango ? [] : [`rango ${rangoNombre[r.rango]} en la Forja`]),
  ];
  return { receta: r, insumos, bol, horas: r.horas, cd: r.cd, faltan };
}

/**
 * Mezcla una tanda de pólvora. → { character, cargas, tirada, texto, horas, inspUsada } o { error }
 * opts = { id, bono, seed, pj, rango }
 */
export function hacerPolvora(character, { id, bono = 0, seed = '', pj = null, rango = 0 }) {
  const plan = planPolvora(character, id, { rango });
  if (!plan) return { error: 'Esa pólvora no existe.' };
  if (plan.faltan.length) return { error: `Te falta: ${plan.faltan.join(', ')}.` };
  const c = structuredClone(character);
  const marca = {};
  const t = pruebaPj(dados(seed || `polvora:${id}`, 'armeria', id), pj ?? { inspiracion: false }, marca, bono, plan.cd);
  const ren = rendimiento(t);
  for (const x of plan.insumos) gastarRecurso(c, x.id, x.n);
  const cargas = Math.floor(plan.receta.rinde * ren.f);
  if (cargas > 0) sumarPolvora(c, id, cargas);
  const nombre = plan.receta.nombre.toLowerCase();
  const texto = ren.k === 'pifia' ? `💥 ¡La mezcla se prende en el bol! Pierdes los materiales y una llamarada te alcanza (el DM puede pedirte 1d6 de fuego).`
    : ren.k === 'fallo' ? `🧪 La mezcla sale grumosa: sólo aprovechas ${cargas} cargas de ${nombre}.`
      : `🧪 ${ren.k === 'excelente' ? '¡Una mezcla perfecta! ' : ''}Sacas ${cargas} cargas de ${nombre}.`;
  return { character: c, cargas, tirada: t, texto, horas: plan.horas, inspUsada: Boolean(marca.inspUsada), exito: t.exito };
}

// ── 🔩 Cartuchería ─────────────────────────────────────────────────────

export const recetaCartucho = (id) => A.recetas.find((r) => r.id === id) ?? null;

/**
 * Plan de un lote. sel = { receta, opcion (índice), polvora?, punta? }
 * → { municion, nombre, lote, polvora, cargas, insumos, cd, horas, rango, faltan } o { error }
 */
export function planCartucho(character, sel, { rango = 0 } = {}) {
  const r = recetaCartucho(sel?.receta);
  if (!r) return { error: 'Elige qué munición hacer.' };
  const [calibre, bala] = r.opciones[Number(sel.opcion) || 0] ?? r.opciones[0];
  const polvora = r.polvora ?? (sel.polvora === 'blanca' ? 'blanca' : 'negra');
  const m = municionValida({ calibre, bala, polvora, punta: sel.punta ?? null });
  if (!m) return { error: 'Esa combinación de bala y pólvora no existe.' };
  const cal = calibreDe(calibre);
  const clase = A.porClase[cal.clase];
  const B = A.balas[bala];
  const P = m.punta ? A.puntas[m.punta] : null;
  const lote = A.loteCalibre[calibre] ?? clase.lote;
  const insumos = [
    ...B.pide.map((k) => resolver(character, { nombre: A.materiales[k].nombre, ids: A.materiales[k].ids, n: clase.n })),
    ...(P?.ids ? [resolver(character, { nombre: P.nombre, ids: P.ids, n: P.n })] : []),
  ];
  const cargas = clase.n;
  const hayCargas = cargasDe(character, polvora);
  const minRango = Math.max(polvora === 'blanca' ? recetaPolvora('blanca').rango : 0, B.rango ?? 0);
  const faltan = [
    ...(hayCargas >= cargas ? [] : [`${cargas} cargas de ${polvoraDe(polvora).nombre.toLowerCase()} (tienes ${hayCargas}; se hacen en la Polvorería)`]),
    ...insumos.filter((x) => !x.ok).map((x) => `${x.n} ${x.nombre.toLowerCase()} (tienes ${x.hay})`),
    ...(!minRango || rango >= minRango ? [] : [`rango ${rangoNombre[minRango]} en la Forja`]),
  ];
  return {
    receta: r, municion: m, nombre: nombreMunicion(m), lote, polvora, cargas, hayCargas, insumos,
    cd: A.cdBase + B.cd + clase.cd + (P?.cd ?? 0), horas: B.horas ?? A.horas, rango: minRango, faltan,
  };
}

/**
 * Hace un lote de munición. → { character, n, municion, tirada, texto, horas, inspUsada } o { error }
 * opts = { ...sel, bono, seed, pj, rango }
 */
export function hacerCartuchos(character, { bono = 0, seed = '', pj = null, rango = 0, ...sel }) {
  const plan = planCartucho(character, sel, { rango });
  if (plan.error) return plan;
  if (plan.faltan.length) return { error: `Te falta: ${plan.faltan.join(', ')}.` };
  const c = structuredClone(character);
  const marca = {};
  const t = pruebaPj(dados(seed || `cartucho:${refMunicion(plan.municion)}`, 'armeria', 'cartucho'), pj ?? { inspiracion: false }, marca, bono, plan.cd);
  const ren = rendimiento(t);
  gastarPolvora(c, plan.polvora, plan.cargas);
  for (const x of plan.insumos) gastarRecurso(c, x.id, x.n);
  const n = Math.floor(plan.lote * ren.f);
  if (n > 0) {
    const ref = refMunicion(plan.municion);
    const ya = c.equipment.items.find((it) => it.ref === ref);
    if (ya) ya.quantity = Math.min(99999, (Number(ya.quantity) || 0) + n);
    else c.equipment.items.push(crearMunicion(plan.municion, n));
  }
  const texto = ren.k === 'pifia' ? `💥 Un cebo salta antes de tiempo: se echa a perder todo el lote (el DM puede pedirte 1d4 de fuego).`
    : ren.k === 'fallo' ? `🔩 Varias salen torcidas: sólo sirven ${n} ${plan.nombre.toLowerCase()}.`
      : `🔩 ${ren.k === 'excelente' ? '¡Te sobró para más! ' : ''}Haces ${n} ${plan.nombre.toLowerCase()}.`;
  return { character: c, n, municion: plan.municion, tirada: t, texto, horas: plan.horas, inspUsada: Boolean(marca.inspUsada), exito: t.exito };
}

/** Texto de lo que cuesta un plan (para la pantalla). */
export function textoInsumos(plan) {
  return plan.insumos.map((x) => `${x.n} ${x.nombre.toLowerCase()}`).join(' · ');
}

/** Para la pantalla: lo que hace cada punta y bala (texto corto). */
export const reglaPunta = (id) => puntaDe(id)?.regla ?? puntaDe(id)?.descripcion ?? '';
export const reglaBala = (id) => balaDe(id)?.regla ?? '';
