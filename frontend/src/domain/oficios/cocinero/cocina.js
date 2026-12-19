/**
 * La cocina del Cocinero (AgSt 2.31). Funciones puras: reciben el personaje
 * y el perfil, y devuelven lo que pasó (lotes, lo que se gasta, la tirada…).
 * La pantalla saca lo gastado de las bolsas y aplica la recompensa.
 *
 *   · Ingredientes: de las bolsas de Caza, Pesca, Ganadero, Agricultura y
 *     Recolector, cada uno con su tipo (datos.js → tipoIngrediente).
 *   · Combustible: carbón (Minería) o leña (Leñador). Cada técnica dice qué
 *     fuego necesita; la fogata no gasta.
 *   · Rango del plato = nivel de la receta + calidad media de los
 *     ingredientes + la tirada, con el tope de la receta y el de la cocina.
 *     Un 1 natural o fallar por 5 o más lo quema todo.
 *   · Únicos: no se puede preparar otro igual mientras haya uno sin comer.
 */
import { COCINA as C, RANGOS, FUENTES, DEF, receta, tecnica, cdReceta, tipoIngrediente, nombreIngrediente, platoId, unicaDe, leerPlato, IMPROVISADO, esBebida, tipoDeReceta, TECNICAS_BEBIDA } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';
import { recursoDe } from '../etiquetas.js';
import { producto as productoArt, DEF as DEF_ART } from '../artesania/datos.js';

const CAL = C.puntos.calidad;
const OFICIOS_ING = ['caza', 'pesca', 'ganadero', 'agricultura', 'recolector'];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const nombreTipo = (t) => C.tipos[t]?.nombre.toLowerCase() ?? t;

// ── Ingredientes y combustible ─────────────────────────────────────────────

/** Ingredientes de las bolsas → [{ key 'oficio:recurso|calidad', oficio, recurso, calidad, n, tipo, nombre }] */
export function ingredientesDisponibles(character) {
  const out = [];
  for (const oficio of OFICIOS_ING) {
    for (const [k, n] of Object.entries(contenidoDe(character, oficio))) {
      if (!(n > 0)) continue;
      const [recurso, calidad] = k.split('|');
      const tipo = tipoIngrediente(oficio, recurso);
      if (!tipo) continue;
      // 2.54: ingredientes de primera (la Carne Prime) cuentan como más calidad («cocina» en su recurso).
      const extra = Math.trunc(Number(recursoDe(oficio, recurso)?.cocina) || 0);
      out.push({ key: `${oficio}:${k}`, oficio, recurso, calidad, n, tipo, nombre: nombreIngrediente(oficio, recurso, calidad), unico: Object.hasOwn(C.unicas, recurso),
        ...(extra ? { puntos: clamp((CAL[calidad] ?? 0) + extra, -1, 2) } : {}) });
    }
  }
  // 2.33: lo fermentado de tu propia Despensa (para destilar) y el agua del Mercado.
  for (const [k, n] of Object.entries(contenidoDe(character, 'cocinero'))) {
    if (!(n > 0)) continue;
    const [recurso, calidad] = k.split('|');
    const p = leerPlato(recurso);
    const tipo = p?.tipo === 'plato' ? tipoDeReceta(p.receta) : null;
    if (tipo) out.push({ key: `cocinero:${k}`, oficio: 'cocinero', recurso, calidad, n, tipo, nombre: DEF.nombreDe(recurso), puntos: clamp(Math.floor((p.idx - 1) / 2), -1, 2) });
  }
  // 2.63: lo de la Despensa del artesano (quesos, conservas, curados): un punto más de calidad.
  for (const [k, n] of Object.entries(contenidoDe(character, 'artesania'))) {
    if (!(n > 0)) continue;
    const [recurso, calidad] = k.split('|');
    const tipo = productoArt(recurso)?.cocina;
    if (tipo && C.tipos[tipo]) out.push({ key: `artesania:${k}`, oficio: 'artesania', recurso, calidad, n, tipo, nombre: `${DEF_ART.nombreDe(recurso)} (${DEF_ART.calidad(calidad).nombre})`, puntos: clamp((CAL[calidad] ?? 0) + 1, -1, 2) });
  }
  const agua = estadoCocina(character).agua ?? 0;
  if (agua > 0) out.push({ key: 'tienda:agua|comun', oficio: 'tienda', recurso: 'agua', calidad: 'comun', n: agua, tipo: 'agua', nombre: C.aguaTienda.nombre });
  return out.sort((a, b) => a.tipo.localeCompare(b.tipo) || (b.puntos ?? CAL[b.calidad] ?? 0) - (a.puntos ?? CAL[a.calidad] ?? 0) || a.nombre.localeCompare(b.nombre));
}

const estadoCocina = (character) => character?.oficios?.estado?.cocinero ?? {};

// ── Recipientes (2.33) ────────────────────────────────────────────────────

/** Recipientes para bebidas: los de tu Alfarería y las jarras del Mercado. → [{ oficio, recurso, calidad, n, loza, nombre }] */
export function recipientesDisponibles(character) {
  const out = [];
  for (const [k, n] of Object.entries(contenidoDe(character, 'alfareria'))) {
    const [recurso, calidad] = k.split('|');
    if (n > 0 && Object.hasOwn(C.recipientes.alfareria, recurso)) {
      out.push({ oficio: 'alfareria', recurso, calidad, n, loza: C.recipientes.alfareria[recurso] > 0, nombre: FUENTES.alfareria.nombreDe(recurso) });
    }
  }
  const jarras = estadoCocina(character).jarras ?? 0;
  if (jarras > 0) out.push({ oficio: 'tienda', recurso: 'jarra', calidad: 'comun', n: jarras, loza: false, nombre: C.recipientes.jarras.nombre });
  return out;
}

const totalRecipientes = (disp) => disp.reduce((t, r) => t + r.n, 0);
const faltanRecipientes = (n) => `Faltan recipientes: necesitas ${n} (botijos, vasijas u ollas de tu Alfarería, o jarras del Mercado).`;

/**
 * Qué recipientes se usan para `n` porciones. Para lo fermentado y lo
 * destilado se usa primero la loza (y, si alcanza para todo, sale un rango
 * mejor); para lo demás, primero el barro común. → { lotes, loza }
 */
function planRecipientes(disp, n, preferirLoza) {
  const orden = [...disp].sort((a, b) => (preferirLoza ? Number(b.loza) - Number(a.loza) : Number(a.loza) - Number(b.loza)));
  const lotes = [];
  let resta = n;
  let todoLoza = true;
  for (const r of orden) {
    if (resta <= 0) break;
    const k = Math.min(resta, r.n);
    lotes.push({ oficio: r.oficio, recurso: r.recurso, calidad: r.calidad, n: k });
    if (!r.loza) todoLoza = false;
    resta -= k;
  }
  return { lotes, loza: n > 0 && todoLoza };
}

/**
 * Si el resultado es una bebida, le pone recipientes (y quizá un rango más
 * por la loza). Muta `res`. → '' o el error.
 */
function servir(character, res, rec, pj, cocinaId) {
  const lote = res.lotes?.[0];
  if (!lote || !esBebida(rec)) return '';
  const disp = recipientesDisponibles(character);
  const total = totalRecipientes(disp);
  const n = Math.min(res.unica ? 1 : lote.n, total);
  if (n < 1) return faltanRecipientes(res.unica ? 1 : lote.n);
  const añeja = ['fermentado', 'destilado'].includes(rec.categoria);
  const plan = planRecipientes(disp, n, añeja);
  lote.n = res.unica ? 1 : n;
  res.gasta = [...res.gasta, ...plan.lotes];
  if (añeja && plan.loza && !res.unica && res.rango) {
    const tope = Math.min(rec.tope, C.cocinas[cocinaId].tope);
    const idx = Math.min(tope, RANGOS.indexOf(res.rango) + 1);
    if (RANGOS[idx] !== res.rango) {
      res.rango = RANGOS[idx];
      lote.recurso = platoId(rec.id, res.rango);
      res.log = `${res.log} 🏺 En loza fina sale un rango mejor (${res.rango}).`;
    }
  }
  if (n < (res.porcionesPedidas ?? n)) res.log = `${res.log} Sólo tenías ${n} ${n === 1 ? 'recipiente' : 'recipientes'}.`;
  return '';
}

/** Combustible de las bolsas → { carbon: [lotes], lena: [lotes], total: { carbon, lena } } */
export function combustibleDisponible(character) {
  const out = { carbon: [], lena: [], total: { carbon: 0, lena: 0 } };
  for (const [tipo, cfg] of Object.entries(C.combustible)) {
    for (const f of cfg.fuentes) {
      const def = FUENTES[f.oficio];
      for (const [k, n] of Object.entries(contenidoDe(character, f.oficio))) {
        if (!(n > 0)) continue;
        const [recurso, calidad] = k.split('|');
        const vale = f.recursos ? f.recursos.includes(recurso) : f.categorias.includes(def?.categoriaDe(recurso));
        if (!vale) continue;
        out[tipo].push({ oficio: f.oficio, recurso, calidad, n, nombre: def?.nombreDe(recurso) ?? recurso });
        out.total[tipo] += n;
      }
    }
    // Lo más barato primero (la leña seca antes que el roble).
    out[tipo].sort((a, b) => (FUENTES[a.oficio]?.valorCp(a.recurso, a.calidad) ?? 0) - (FUENTES[b.oficio]?.valorCp(b.recurso, b.calidad) ?? 0));
  }
  return out;
}

/** Por qué no se puede usar una técnica en una cocina ('' si se puede). */
export function motivoTecnica(tecId, cocinaId, pj) {
  const t = tecnica(tecId);
  const cocina = C.cocinas[cocinaId];
  if (!t || !cocina) return 'Esa técnica no existe.';
  if (!pj.cocinas.includes(cocinaId)) {
    return cocinaId === 'propia' ? 'Necesitas una Posada en tus Terrenos para tener cocina propia.' : `Alquila los ${cocina.nombre.toLowerCase()} para hoy (${C.cocinas.alquilada.cpPorDia} pc).`;
  }
  if (cocina.tecnicas) {
    const conUt = cocina.conUtensilio?.[tecId];
    if (!cocina.tecnicas.includes(tecId) && !(conUt && pj.utensilios.has(conUt))) {
      return conUt ? `En la fogata no se puede ${t.verbo} sin tu ${conUt === 'olla' ? 'olla de hierro' : 'sartén'} (Tienda).` : `En la fogata no se puede ${t.verbo}.`;
    }
  }
  if (t.utensilio && !pj.utensilios.has(t.utensilio)) return `Necesitas ${C.utensilios[t.utensilio].un} (cómpralo o alquílalo en el Mercado).`;
  return '';
}

/**
 * Cuánto combustible hace falta y de cuál. → { tipo: 'carbon'|'lena'|null, unidades } o { error }
 * La leña va primero cuando sirve cualquiera (es más barata).
 */
export function planCombustible(tecId, horas, cocinaId, combustible, pj) {
  const t = tecnica(tecId);
  if (!t || !C.cocinas[cocinaId]?.combustible || t.fuego === 'ninguno' || !t.consumo) return { tipo: null, unidades: 0 };
  let consumo = t.consumo;
  if (pj?.esp?.has('guisandero') && (tecId === 'lento' || tecId === 'hervir')) consumo /= 2;
  const necesita = (tipo) => Math.max(1, Math.ceil((horas * consumo) / C.combustible[tipo].horasPorUnidad));
  const opciones = t.fuego === 'cualquiera' ? ['lena', 'carbon'] : [t.fuego];
  for (const tipo of opciones) {
    if ((combustible.total?.[tipo] ?? 0) >= necesita(tipo)) return { tipo, unidades: necesita(tipo) };
  }
  const falta = opciones.map((tipo) => `${necesita(tipo)} de ${C.combustible[tipo].nombre.toLowerCase()}`).join(' o ');
  return { error: `Falta combustible: necesitas ${falta}.` };
}

/** Lotes de combustible a gastar. */
function gastoCombustible(combustible, plan) {
  if (!plan.tipo) return [];
  const out = [];
  let resta = plan.unidades;
  for (const l of combustible[plan.tipo]) {
    if (resta <= 0) break;
    const n = Math.min(resta, l.n);
    out.push({ oficio: l.oficio, recurso: l.recurso, calidad: l.calidad, n });
    resta -= n;
  }
  return out;
}

/**
 * Elige los ingredientes de una receta: los que pidió el jugador (por casilla)
 * si los tiene, si no los mejores de ese tipo. → { usados: [ing con n], error? }
 */
export function elegirIngredientes(character, rec, elegidos = {}) {
  const disp = ingredientesDisponibles(character).map((x) => ({ ...x }));
  const porKey = new Map(disp.map((x) => [x.key, x]));
  const usados = [];
  const faltan = [];
  rec.ingredientes.forEach((ing, i) => {
    let resta = ing.n;
    const pedido = porKey.get(elegidos?.[i]);
    const candidatos = [...(pedido && pedido.tipo === ing.tipo ? [pedido] : []), ...disp.filter((x) => x.tipo === ing.tipo && x !== pedido)];
    for (const x of candidatos) {
      if (resta <= 0) break;
      const n = Math.min(resta, x.n);
      if (n <= 0) continue;
      x.n -= n;
      resta -= n;
      usados.push({ ...x, n, slot: i });
    }
    if (resta > 0) faltan.push(`${resta} de ${nombreTipo(ing.tipo)}`);
  });
  return faltan.length ? { usados: [], error: `Faltan ingredientes: ${faltan.join(', ')}.` } : { usados };
}

/** Calidad media de los ingredientes en puntos (−1 a +2), redondeada. */
function puntosCalidad(usados) {
  const n = usados.reduce((t, u) => t + u.n, 0);
  if (!n) return 0;
  return Math.round(usados.reduce((t, u) => t + (u.puntos ?? CAL[u.calidad] ?? 0) * u.n, 0) / n);
}

/** Puntos de la tirada: −2 si falla, +1 por 5, +2 por 10, +3 con un 20 natural. */
function puntosTirada(t) {
  if (t.natural === 20) return C.puntos.natural20;
  if (!t.exito) return C.puntos.fallo;
  if (t.margen >= 10) return C.puntos.margen10;
  if (t.margen >= 5) return C.puntos.margen5;
  return 0;
}
const arruina = (t) => t.natural === 1 || t.margen <= -C.puntos.arruinaSiFallasPor;

/** ¿Tiene ya ese plato Único sin comer (en la Despensa o en el inventario)? */
export function hayUnica(character, id) {
  if ((contenidoDe(character, 'cocinero')[`${id}|comun`] ?? 0) > 0) return true;
  return (character?.equipment?.items ?? []).some((it) => it?.ref === `oficio-cocinero-${id}-comun` && (Number(it.quantity) || 0) > 0);
}

/** +1 rango por la especialidad que toca. */
function bonoEspecialidad(pj, tecId) {
  if (pj.esp?.has('panadero') && tecId === 'horno') return 1;
  if (pj.esp?.has('asador') && ['brasa', 'plancha', 'alto'].includes(tecId)) return 1;
  return 0;
}

const gastaIngredientes = (usados) => usados.map((u) => ({ oficio: u.oficio, recurso: u.recurso, calidad: u.calidad, n: u.n }));
const xpDe = (rec) => C.xp.base + C.xp.porNivel * (rec.nivel ?? 0);

/** Prepara el plato de una receta con esos ingredientes (ya elegidos) y esa tirada. */
function resolverPlato({ rec, usados, t, pj, cocinaId, tecId }) {
  if (arruina(t)) return { arruinado: true, rango: null, lotes: [] };
  const tope = Math.min(rec.tope, C.cocinas[cocinaId].tope);
  const idx = clamp((rec.nivel ?? 0) + puntosCalidad(usados) + puntosTirada(t) + bonoEspecialidad(pj, tecId), 0, tope);
  const rango = RANGOS[idx];
  const porciones = rec.porciones + (pj.esp?.has('ahumador') && tecId === 'ahumar' ? 1 : 0) + (t.natural === 20 ? 1 : 0);
  return { arruinado: false, rango, idx, lotes: [{ recurso: platoId(rec.id, rango), calidad: 'comun', n: porciones }] };
}

/** Cocina una receta, sin recipientes (los pone cocinar()). */
function cocinarBase({ character, pj, recetaId, cocinaId, elegidos = {}, seed }) {
  const rec = receta(recetaId);
  if (!rec || !pj.recetas.some((r) => r.id === recetaId)) return { error: 'No conoces esa receta.' };
  const motivo = motivoTecnica(rec.tecnica, cocinaId, pj);
  if (motivo) return { error: motivo };
  const ing = elegirIngredientes(character, rec, elegidos);
  if (ing.error) return { error: ing.error };
  const unicaRec = rec.fuente === 'maestro' ? unicaDe(`rec-${rec.id}`) : null;
  if (unicaRec && hayUnica(character, unicaRec.id)) return { error: `Ya tienes ${unicaRec.nombre} sin comer: es Único, no puedes preparar otro hasta comértelo (o venderlo).` };
  const t0 = tecnica(rec.tecnica);
  const fuel = combustibleDisponible(character);
  const plan = planCombustible(rec.tecnica, t0.horas, cocinaId, fuel, pj);
  if (plan.error) return { error: plan.error };
  const r = dados(seed, 'cocinar', rec.id);
  const marca = {};
  const tirada = pruebaPj(r, pj, marca, pj.B, cdReceta(rec), { desventaja: pj.agotado === true });
  const gasta = [...gastaIngredientes(ing.usados), ...gastoCombustible(fuel, plan)];
  const base = { gasta, tirada, horas: t0.horas, combustible: plan, inspUsada: marca.inspUsada === true, usados: ing.usados };
  const p = resolverPlato({ rec, usados: ing.usados, t: tirada, pj, cocinaId, tecId: rec.tecnica });
  if (p.arruinado) {
    return { ...base, arruinado: true, rango: null, lotes: [], xp: Math.ceil(xpDe(rec) / 2), log: `🔥 Se te quema: ${rec.nombre.toLowerCase()} acaba en la basura.` };
  }
  // Receta de maestro: sale su plato Único (si la tirada acompaña).
  if (unicaRec) {
    if (!tirada.exito) return { ...base, arruinado: false, rango: p.rango, lotes: p.lotes, xp: xpDe(rec), log: `${rec.icono} No te sale como al maestro: queda un ${rec.nombre.toLowerCase()} de rango ${p.rango}, sin nada de especial.` };
    return { ...base, arruinado: false, rango: null, unica: unicaRec, lotes: [{ recurso: unicaRec.id, calidad: 'comun', n: 1 }], xp: C.xp.unica, log: `✨ ¡${unicaRec.nombre}! Un plato Único.` };
  }
  // Un SSS con 20 natural: porción de leyenda (si no tienes ya una).
  const leyenda = p.rango === 'SSS' && tirada.natural === 20 ? unicaDe(`leyenda-${rec.id}`) : null;
  if (leyenda && !hayUnica(character, leyenda.id)) {
    return { ...base, arruinado: false, rango: p.rango, leyenda, unica: leyenda, lotes: [...p.lotes, { recurso: leyenda.id, calidad: 'comun', n: 1 }], xp: xpDe(rec) + C.xp.unica, log: `🌟 ¡Perfecto! ${rec.nombre} de rango SSS… y una porción de leyenda.` };
  }
  return { ...base, arruinado: false, rango: p.rango, lotes: p.lotes, xp: xpDe(rec), log: `${rec.icono} ${rec.nombre}: rango ${p.rango} (${p.lotes[0].n} porciones).` };
}

/**
 * Experimenta: una técnica y de 2 a 5 ingredientes («keys» repetibles).
 *   · si la combinación es la de una receta por descubrir, la descubre (y la cocina);
 *   · si lleva un ingrediente exótico y sale bien (por 5 o más), un plato Único;
 *   · si no, algo improvisado (como mucho rango D).
 * → { descubre?, unica?, rango, arruinado, lotes, gasta, tirada, horas, xp, log } o { error }
 */
function experimentarBase({ character, pj, tecnicaId, cocinaId, keys = [], seed }) {
  const t0 = tecnica(tecnicaId);
  if (!t0) return { error: 'Elige una técnica.' };
  if (keys.length < C.experimentar.min) return { error: `Pon al menos ${C.experimentar.min} ingredientes.` };
  if (keys.length > C.experimentar.max) return { error: `Como mucho ${C.experimentar.max} ingredientes.` };
  const motivo = motivoTecnica(tecnicaId, cocinaId, pj);
  if (motivo) return { error: motivo };
  const disp = new Map(ingredientesDisponibles(character).map((x) => [x.key, x]));
  const cuenta = new Map();
  for (const k of keys) cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  const usados = [];
  for (const [k, n] of cuenta) {
    const x = disp.get(k);
    if (!x || x.n < n) return { error: 'Te faltan algunos de esos ingredientes.' };
    usados.push({ ...x, n });
  }
  const fuel = combustibleDisponible(character);
  const plan = planCombustible(tecnicaId, t0.horas, cocinaId, fuel, pj);
  if (plan.error) return { error: plan.error };
  const r = dados(seed, 'experimentar', tecnicaId, keys.join(','));
  const marca = {};
  const tirada = pruebaPj(r, pj, marca, pj.B, C.experimentar.cd, { ventaja: pj.esp?.has('inventor'), desventaja: pj.agotado === true });
  const base = { gasta: [...gastaIngredientes(usados), ...gastoCombustible(fuel, plan)], tirada, horas: t0.horas, combustible: plan, inspUsada: marca.inspUsada === true, usados };
  if (arruina(tirada)) return { ...base, arruinado: true, rango: null, lotes: [], xp: C.xp.base, log: '💥 El experimento acaba en humo y cenizas.' };

  // ¿La combinación es la de una receta? (misma técnica y los mismos tipos)
  const firma = (lista) => lista.flatMap((i) => Array(i.n).fill(i.tipo)).sort().join(',');
  const mia = firma(usados);
  const coincide = C.recetas.find((rec) => rec.fuente === 'descubrir' && rec.tecnica === tecnicaId && firma(rec.ingredientes) === mia);
  if (coincide && tirada.exito) {
    const ya = pj.recetas.some((x) => x.id === coincide.id);
    const p = resolverPlato({ rec: coincide, usados, t: tirada, pj, cocinaId, tecId: tecnicaId });
    return {
      ...base, arruinado: false, rango: p.rango, lotes: p.lotes, descubre: ya ? null : coincide.id, receta: coincide,
      xp: ya ? xpDe(coincide) : C.xp.descubrir,
      log: ya ? `${coincide.icono} Te sale ${coincide.nombre.toLowerCase()} (rango ${p.rango}): ya conocías la receta.` : `📜 ¡Descubres una receta: ${coincide.nombre}! (rango ${p.rango})`,
    };
  }

  // Un ingrediente exótico y un buen resultado: plato Único.
  const exotico = usados.find((u) => u.unico);
  if (exotico && tirada.exito && tirada.margen >= C.experimentar.unicaMargen) {
    const u = unicaDe(`ing-${exotico.recurso}`);
    if (u && !hayUnica(character, u.id)) {
      return { ...base, arruinado: false, rango: null, unica: u, lotes: [{ recurso: u.id, calidad: 'comun', n: 1 }], xp: C.xp.unica, log: `✨ ¡${u.nombre}! Un plato Único.` };
    }
  }

  // Algo improvisado.
  const idx = clamp(puntosCalidad(usados) + puntosTirada(tirada) + 1, 0, Math.min(C.experimentar.tope, C.cocinas[cocinaId].tope));
  const rango = RANGOS[idx];
  return {
    ...base, arruinado: false, rango, lotes: [{ recurso: platoId(IMPROVISADO.id, rango), calidad: 'comun', n: 1 }], xp: C.xp.base,
    log: `🥄 No sale nada conocido, pero se puede comer: un plato improvisado de rango ${rango}.`,
  };
}

/** Por qué no se puede servir una bebida de esta receta ('' si hay al menos un recipiente). */
export function motivoRecipientes(character, rec) {
  return esBebida(rec) && totalRecipientes(recipientesDisponibles(character)) < 1 ? faltanRecipientes(1) : '';
}

/**
 * Cocina una receta. → { rango, arruinado, lotes, gasta, tirada, horas, xp, unica?, leyenda?, log } o { error }
 * `elegidos`: { [casilla]: 'oficio:recurso|calidad' }. Las bebidas van en recipientes (2.33).
 */
export function cocinar(args) {
  const rec = receta(args.recetaId);
  const sin = rec && args.pj.recetas.some((r) => r.id === rec.id) ? motivoRecipientes(args.character, rec) : '';
  if (sin) return { error: sin };
  const r = cocinarBase(args);
  if (r.error || r.arruinado) return r;
  const err = servir(args.character, r, rec, args.pj, args.cocinaId);
  return err ? { error: err } : r;
}

/** Experimenta (ver experimentarBase). Con una técnica de bodega hace falta al menos un recipiente. */
export function experimentar(args) {
  if (TECNICAS_BEBIDA.includes(args.tecnicaId) && totalRecipientes(recipientesDisponibles(args.character)) < 1) return { error: faltanRecipientes(1) };
  const r = experimentarBase(args);
  if (r.error || r.arruinado) return r;
  const rec = r.receta ?? (TECNICAS_BEBIDA.includes(args.tecnicaId) ? { ...IMPROVISADO, categoria: 'bebida' } : IMPROVISADO);
  const err = servir(args.character, r, r.unica && TECNICAS_BEBIDA.includes(args.tecnicaId) ? { ...rec, categoria: 'bebida' } : rec, args.pj, args.cocinaId);
  return err ? { error: err } : r;
}

// ── Comer ─────────────────────────────────────────────────────────────────

/** Hasta cuándo dura el beneficio de un plato de ese rango. → { dia, hora } */
export function duracion(rango, { dia, hora }, { doble = false } = {}) {
  const h = C.duracionHoras[RANGOS.indexOf(rango)] ?? 1;
  if (h === 'dia') return { dia, hora: 24 };
  const abs = dia * 24 + hora + h * (doble ? 2 : 1);
  return { dia: Math.floor(abs / 24), hora: abs % 24 };
}

/** ¿Sigue activa la comida del día? */
export const comidaActiva = (comida, { dia, hora }) => Boolean(comida) && (dia < comida.hasta.dia || (dia === comida.hasta.dia && hora < comida.hasta.hora));

/**
 * Come un plato. → { pgTemp, cura, comida, texto } o { error }
 * El beneficio es «la comida del día»: comer otro plato la reemplaza.
 */
export function comer(id, { dia, hora, seed }) {
  const p = leerPlato(id);
  if (!p) return { error: 'Eso no se come.' };
  const r = dados(seed, 'comer', id);
  if (p.tipo === 'unica') {
    const u = p.unica;
    const cura = u.cura ? r.roll(u.cura) : 0;
    const hasta = { dia: dia + 1, hora };
    const slot = u.tipo === 'rec' && esBebida(receta(u.base)) ? 'bebida' : 'comida';
    return { slot, pgTemp: u.pgTemp ?? 0, cura, comida: { plato: id, nombre: u.nombre, efecto: u.texto, desde: { dia, hora }, hasta }, texto: `${u.icono} ${u.nombre}: ${u.texto} Es tu ${slot} del día durante 24 horas.` };
  }
  const { receta: rec, idx, rango } = p;
  const e = C.efectos[rec.efecto] ?? C.efectos.vigor;
  let pgTemp = 0;
  let cura = 0;
  let efecto = '';
  if (e.tipo === 'pgTemp') pgTemp = e.valores[idx];
  else if (e.tipo === 'cura') cura = r.roll(e.valores[idx]);
  else if (idx < e.desde) pgTemp = C.efectos.vigor.valores[idx];
  else {
    efecto = e.texto;
    pgTemp = C.efectos.vigor.valores[Math.max(0, idx - 2)];
  }
  const hasta = duracion(rango, { dia, hora }, { doble: rec.tecnica === 'ahumar' });
  const partes = [pgTemp ? `${pgTemp} PG temporales` : '', cura ? `recuperas ${cura} PG` : '', efecto.replace(/\.$/, '')].filter(Boolean);
  const cuando = C.duracionHoras[idx] === 'dia' ? 'hasta el final del día' : `hasta la hora ${hasta.hora}${hasta.dia > dia ? ' de mañana' : ''}`;
  // 2.33: la bebida del día va aparte de la comida del día (se puede tener una de cada).
  const slot = esBebida(rec) ? 'bebida' : 'comida';
  return {
    slot, pgTemp, cura,
    comida: { plato: id, nombre: `${rec.nombre} (${rango})`, efecto: efecto || partes.join(' · '), desde: { dia, hora }, hasta },
    texto: `${rec.icono} ${rec.nombre} (${rango}): ${partes.join(' · ') || (slot === 'bebida' ? 'te quita la sed' : 'te quita el hambre')}. Es tu ${slot} del día ${cuando}.`,
  };
}
