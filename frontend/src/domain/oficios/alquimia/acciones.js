/**
 * Lo que hace el Alquimista (AgSt 1.84, fase E1). Todo es determinista con la
 * semilla y no toca la ficha: devuelve resultados que la pantalla aplica.
 *
 *  extraer     ingrediente → frasco de una de sus esencias (1 h)
 *  preparar    receta + frascos → pociones al inventario
 *  experimentar 2–3 frascos sin receta → receta nueva, nada o un accidente
 */
import { dados, pruebaPj } from '../core/dados.js';
import { createItem } from '../../schema.js';
import { formatCp } from '../../money.js';
import { ALQUIMIA as CFG, PUREZAS, PUREZA_IDS, frascoDe, esenciasDe, nivelIngrediente, catalogoRecetas } from './datos.js';
import { recursoDe } from '../etiquetas.js';
import { recursoBio, recursoVital } from './biomancia.js';
import { DEF as COCINERO } from '../cocinero/datos.js';

const sube = (cal, pasos) => PUREZA_IDS[Math.max(0, Math.min(PUREZA_IDS.length - 1, PUREZA_IDS.indexOf(cal) + pasos))];

function accidente(r, pj) {
  const a = r.pick(CFG.accidentes);
  const dano = a.dano && !pj.efectos.sinDano ? r.roll(a.dano) : 0;
  return { id: a.id, nombre: a.nombre, texto: a.texto, dano };
}

// ── Extraer ────────────────────────────────────────────────────────────

/** CD de extraer la esencia de un ingrediente. */
export const cdExtraer = (oficio, recurso) => CFG.extraer.cdBase + CFG.extraer.cdPorNivel * nivelIngrediente(oficio, recurso);

/**
 * Extrae una esencia de 1 unidad de un ingrediente.
 * → { tirada, cd, lote: { recurso, calidad, n } | null, accidente, dano, xp, texto } o { error }
 *   1 natural o fallo por 5+: se pierde el ingrediente (con un 1, accidente).
 *   Fallo por menos: frasco Turbio. Éxito: la pureza del ingrediente; +1 con
 *   éxito por 5 o más; 20 natural: Perfecta.
 */
export function extraer({ pj, oficio, recurso, calidad, esencia, seed, practica = false }) {
  // Biomancia (1.87): de la sangre de una presa se saca su ESENCIA VITAL (CD +4).
  const vital = esencia === 'vital' && oficio === 'caza' && /^sangre-/.test(recurso) ? recursoBio(recurso)?.presa : null;
  if (!vital && !esenciasDe(oficio, recurso).includes(esencia)) return { error: 'Ese ingrediente no tiene esa esencia.' };
  const cd = cdExtraer(oficio, recurso) + (vital ? CFG.biomancia.cdVital : 0);
  const r = dados(seed, 'extraer', oficio, recurso, esencia);
  const marca = {};
  const t = pruebaPj(r, practica ? { ...pj, inspiracion: false } : pj, marca, pj.B, cd, { ventaja: Boolean(vital && pj.efectos?.biomancia) });
  const out = { tirada: t, cd, lote: null, accidente: null, dano: 0, xp: practica ? 0 : CFG.extraer.xp, inspUsada: Boolean(marca.inspUsada) };
  const nombre = recursoDe(oficio, recurso)?.nombre ?? recursoBio(recurso)?.nombre ?? (oficio === 'cocinero' ? COCINERO.nombreDe(recurso) : recurso);
  if (t.natural === 1 || t.margen <= -5) {
    if (t.natural === 1) { out.accidente = accidente(r, pj); out.dano = out.accidente.dano; }
    out.texto = `Se echa a perder ${nombre.toLowerCase()}: no sacas nada.${out.accidente ? ` ${out.accidente.nombre}: ${out.accidente.texto}` : ''}`;
    return out;
  }
  // AgSt 1.94 (equilibrio): con éxito sale la pureza del ingrediente; sube UN escalón
  // sólo con un 20 natural o éxito por 10+; el frasco de más es sólo del Destilador.
  let pureza = PUREZA_IDS.includes(calidad) ? calidad : 'comun';
  if (!t.exito) pureza = 'pobre';
  else if (t.natural === 20 || t.margen >= 10) pureza = sube(pureza, 1);
  const n = 1 + (t.exito ? pj.efectos.frascoExtra : 0);
  out.lote = { recurso: vital ? `vital-${vital}` : frascoDe(esencia), calidad: pureza, n };
  out.texto = vital
    ? `${n} frasco${n === 1 ? '' : 's'} de ${recursoVital(`vital-${vital}`).nombre.toLowerCase()} (${PUREZAS[pureza].nombre}).`
    : `${n} frasco${n === 1 ? '' : 's'} de ${CFG.esencias[esencia].nombre.toLowerCase()} (${PUREZAS[pureza].nombre}).`;
  return out;
}

// ── Preparar ───────────────────────────────────────────────────────────

/** Rango que pide una receta (y si el PJ llega). */
export const puedePreparar = (pj, receta) => pj.rango.indice >= receta.rango;

const P = CFG.preparar;

/**
 * Horas en la mesa (AgSt 1.94): la receta (máx. 8 h, cabe en una jornada) y
 * un 25 % más por cada dosis extra, sin pasar de 8 h.
 */
export const horasTanda = (receta, tanda) => Math.min(P.horasMax, Math.ceil(Math.min(P.horasMax, receta.horas) * (1 + P.tandaHoras * (tanda - 1))));

/** Reactivos (pc) que se pagan al empezar: la mitad del valor Común de la tanda. PROPUESTA */
export const reactivosCp = (receta, tanda, catalogo = null) => Math.round(valorDosis(receta, 1, catalogo) * tanda * P.reactivos);

/**
 * Días de reposo en el alambique (AgSt 1.94): 25 po de valor por día (regla de
 * D&D), un 25 % más rápido por rango. Mínimo 1, máximo 30.
 */
export function diasReposo(receta, tanda, rangoIndice = 0, catalogo = null) {
  const porDia = P.cpPorDia * (1 + P.porRango * rangoIndice);
  return Math.max(1, Math.min(P.reposoMax, Math.ceil((valorDosis(receta, 1, catalogo) * tanda) / porDia)));
}

/**
 * Elige los frascos para `tanda` dosis: por cada esencia de la receta, los de
 * mejor pureza primero. → { usos: [{ recurso, calidad, n }], nivel (0–3, media), faltan: [esencia] }
 */
export function elegirFrascos(contenido, receta, tanda) {
  const quedan = { ...contenido };
  const usos = [];
  const faltan = [];
  let suma = 0;
  let cuenta = 0;
  for (const esencia of receta.esencias) {
    let falta = tanda;
    for (const cal of [...PUREZA_IDS].reverse()) {
      const k = `${frascoDe(esencia)}|${cal}`;
      const n = Math.min(falta, quedan[k] ?? 0);
      if (!n) continue;
      quedan[k] -= n;
      falta -= n;
      usos.push({ recurso: frascoDe(esencia), calidad: cal, n });
      suma += PUREZAS[cal].nivel * n;
      cuenta += n;
      if (!falta) break;
    }
    if (falta) faltan.push(esencia);
  }
  // Mutágenos (1.89): además, una esencia vital por dosis (de cualquier presa, la más pura primero).
  if (receta.vital) {
    let falta = tanda * receta.vital;
    const vitales = Object.keys(quedan).filter((k) => /^vital-/.test(k) && quedan[k] > 0)
      .sort((a, b) => PUREZA_IDS.indexOf(b.split('|')[1]) - PUREZA_IDS.indexOf(a.split('|')[1]));
    for (const k of vitales) {
      const n = Math.min(falta, quedan[k]);
      if (!n) continue;
      const [recurso, cal] = k.split('|');
      quedan[k] -= n;
      falta -= n;
      usos.push({ recurso, calidad: cal, n });
      suma += (PUREZAS[cal]?.nivel ?? 1) * n;
      cuenta += n;
      if (!falta) break;
    }
    if (falta) faltan.push('vital');
  }
  return { usos: agrupar(usos), nivel: cuenta ? suma / cuenta : 0, faltan };
}

function agrupar(usos) {
  const m = new Map();
  for (const u of usos) {
    const k = `${u.recurso}|${u.calidad}`;
    m.set(k, { ...u, n: (m.get(k)?.n ?? 0) + u.n });
  }
  return [...m.values()];
}

/**
 * Prepara `tanda` dosis. → { tirada, calidad (índice 0–4) | null, accidente, dano, xp, horas } o { error }
 *   1 natural o fallo por 5+: se pierden los frascos (con un 1, accidente).
 *   Fallo por menos: salen Flojas.
 *   Éxito: Común; +1 con éxito por 5, +1 por 10; la pureza media de los
 *   frascos suma (Turbia −1 … Perfecta +2); Obra maestra sólo desde Experto
 *   o con un 20 natural.
 */
export function preparar({ pj, receta, nivelFrascos, tanda, seed, practica = false }) {
  if (!puedePreparar(pj, receta)) return { error: 'Todavía no tienes el rango para esta receta.' };
  if (tanda < 1 || tanda > pj.tandaMax) return { error: `Tu tanda máxima es de ${pj.tandaMax}.` };
  const r = dados(seed, 'preparar', receta.id, tanda);
  const marca = {};
  const t = pruebaPj(r, practica ? { ...pj, inspiracion: false } : pj, marca, pj.B, receta.cd);
  const horas = horasTanda(receta, tanda);
  const out = { tirada: t, calidad: null, accidente: null, dano: 0, horas, inspUsada: Boolean(marca.inspUsada) };
  const xpBase = practica ? 0 : CFG.xp.preparar + CFG.xp.porHora * horas;
  if (t.natural === 1 || t.margen <= -5) {
    if (t.natural === 1) { out.accidente = accidente(r, pj); out.dano = out.accidente.dano; }
    out.xp = Math.ceil(xpBase / 2);
    return out;
  }
  if (!t.exito) { out.calidad = 0; out.xp = xpBase; return out; }
  // AgSt 1.94: los frascos sólo suben la calidad si son casi todos Perfectos; los Turbios la bajan.
  let q = 1 + (t.margen >= 5 ? 1 : 0) + (t.margen >= 10 ? 1 : 0) + (nivelFrascos >= 2.5 ? 1 : 0) - (nivelFrascos < 1 ? 1 : 0);
  if (receta.familia === 'curativa') q += pj.efectos.curativas;
  const tope = pj.rango.indice >= 3 || t.natural === 20 ? 4 : 3;
  out.calidad = Math.max(1, Math.min(tope, q));
  out.xp = xpBase + (practica ? 0 : CFG.xp.exito);
  return out;
}

/** Efecto de una receta con su calidad (y la especialidad Envenenador). */
export function efectoDe(receta, calidad, pj = null) {
  if (!Array.isArray(receta.p)) return receta.efecto; // inventada: el efecto lo fijó el DM
  let p = receta.p[calidad];
  if (typeof p === 'number' && /CD \{p\}/.test(receta.efecto) && pj?.efectos?.cdVeneno) p += pj.efectos.cdVeneno;
  return receta.efecto.replace('{p}', String(p));
}

/** Valor en pc de una dosis (el de la Tienda si la receta saca un objeto suyo). */
export function valorDosis(receta, calidad, catalogo = null) {
  const base = receta.item ? (catalogo?.(receta.item)?.price ?? receta.precioCp ?? 1000) : (receta.precioCp ?? 1000);
  return Math.round(base * CFG.calidades[calidad].mult);
}

/** El objeto de inventario de una tanda. */
export function itemDePocion({ receta, calidad, n, valorCp, autor = '', dia = 0, pj = null }) {
  const cal = CFG.calidades[calidad];
  const comun = cal.id === 'comun';
  return createItem({
    name: `${receta.nombre}${comun ? '' : ` (${cal.nombre.toLowerCase()})`}`.slice(0, 80),
    quantity: n,
    notes: `${efectoDe(receta, calidad, pj)} · Hecha por ${autor || 'un alquimista'} el día ${dia}. Valor: ${formatCp(valorCp)}.`.slice(0, 1000),
    // La Común es igual a la de la Tienda (se apila y se vende con ella); las demás llevan su propia marca.
    ref: comun && receta.item ? receta.item : `alq-${receta.id}-${cal.id}`,
    weight: 0.5,
    cat: 'consumible',
    consumable: true,
    valueCp: valorCp,
    alquimia: { receta: receta.id, calidad: cal.id, dia },
  });
}

// ── Experimentar ───────────────────────────────────────────────────────

/** Clave de una mezcla de esencias (sin orden). */
export const claveMezcla = (esencias) => [...esencias].sort().join('+');

/** Receta que se hace con exactamente estas esencias (si hay). */
export const recetaDeMezcla = (esencias, mundo = null) => catalogoRecetas(mundo).find((r) => claveMezcla(r.esencias) === claveMezcla(esencias)) ?? null;

/**
 * Prueba una mezcla. → { tirada, receta, aprende, casi, accidente, dano, xp }
 *   Si la mezcla es una receta: con éxito la aprendes (y te sale 1 dosis
 *   Común); si fallas, notas que «reacciona» (casi). Si no es receta: nada,
 *   o un accidente con un 1 o un fallo por 5+.
 */
export function experimentar({ pj, esencias, conocidas = [], seed, practica = false, mundo = null }) {
  if (esencias.length < 2 || esencias.length > pj.frascosExperimento) return { error: `Mezcla de 2 a ${pj.frascosExperimento} frascos.` };
  const r = dados(seed, 'experimentar', claveMezcla(esencias));
  const marca = {};
  const t = pruebaPj(r, practica ? { ...pj, inspiracion: false } : pj, marca, pj.B, CFG.experimentar.cd);
  const receta = recetaDeMezcla(esencias, mundo);
  const out = { tirada: t, receta, aprende: false, casi: false, accidente: null, dano: 0, xp: practica ? 0 : CFG.experimentar.xp, inspUsada: Boolean(marca.inspUsada) };
  if (receta && !conocidas.includes(receta.id)) {
    if (t.exito) { out.aprende = true; out.xp += practica ? 0 : CFG.experimentar.xpDescubrir; } else out.casi = true;
  }
  if (t.natural === 1 || (!receta && t.margen <= -5)) {
    out.accidente = accidente(r, pj);
    out.dano = out.accidente.dano;
  }
  return out;
}

/** Paga la mesa del boticario por hoy. → { character } o { error } (la pantalla cobra). */
export const alquilerCp = () => CFG.laboratorio.alquilado.cpPorDia;
