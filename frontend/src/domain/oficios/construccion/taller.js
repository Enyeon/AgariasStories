/**
 * Preparar materiales de obra (AgSt 2.55). Funciones puras: reciben el
 * personaje y el perfil y devuelven lo que pasó (lotes, lo que se gasta, la
 * tirada, la herramienta que se mella). La pantalla saca lo gastado de las
 * bolsas y aplica la recompensa.
 *
 *   · Sillar (banco de cantero): 2 piedras de la Cantera → 1 sillar.
 *   · Viga: 2 maderas del Leñador → 1 viga.
 *   · Argamasa (artesa): 1 caliza + 1 yeso o arcilla → 2 baldes (3 con Argamasero).
 *
 * Calidad: la de la piedra o madera que entra; baja un punto si la tirada
 * falla y sube uno con un éxito por 10. Un 1 natural o fallar por 5 o más
 * echa a perder la mitad. Un 1 natural mella la herramienta.
 */
import { CONS as C, CAL_MATERIAL as CAL, preparadoDe, tipoPreparado } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';
import { recursoDe } from '../etiquetas.js';

const P = C.preparar;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const nombreBruto = (oficio, recurso) => recursoDe(oficio, recurso)?.nombre ?? recurso;
const nombreCal = (cal) => C.calidades[cal]?.nombre ?? cal;

/**
 * Lo que se puede preparar con lo que hay en las bolsas.
 * → [{ key, tipo, oficio, recurso, calidad, n, piezas, nombre, sale }]
 *   piezas = cuántas piezas salen como mucho con eso.
 */
export function brutosDe(character) {
  const out = [];
  for (const oficio of ['cantera', 'lenador']) {
    for (const [k, n] of Object.entries(contenidoDe(character, oficio))) {
      if (!(n > 0)) continue;
      const [recurso, calidad] = k.split('|');
      const sale = preparadoDe(oficio, recurso);
      if (!sale) continue;
      out.push({ key: `${oficio}:${k}`, tipo: tipoPreparado(sale), oficio, recurso, calidad, n, piezas: Math.floor(n / P[tipoPreparado(sale)].gasta), sale, nombre: `${nombreBruto(oficio, recurso)} (${nombreCal(calidad)})` });
    }
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre) || CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad));
}

/** Ingredientes de la argamasa que tiene. → { cal: [...], liga: [...] } (cada uno { oficio, recurso, calidad, n }) */
export function ingredientesArgamasa(character) {
  const [cal, liga] = P.argamasa.gasta;
  const lista = (oficio, recursos) => Object.entries(contenidoDe(character, oficio))
    .filter(([k, n]) => n > 0 && recursos.includes(k.split('|')[0]))
    .map(([k, n]) => ({ oficio, recurso: k.split('|')[0], calidad: k.split('|')[1], n }))
    // Lo común primero: la argamasa no gana nada con piedra fina.
    .sort((a, b) => Math.abs(CAL.indexOf(a.calidad) - 1) - Math.abs(CAL.indexOf(b.calidad) - 1));
  return { cal: lista(cal.oficio, [cal.recurso]), liga: lista(liga.oficio, liga.uno) };
}

/** CD de preparar un recurso (sillar-granito, viga-pino, argamasa). */
export const cdPreparar = (recurso) => C.recursos[recurso]?.cd ?? 10;

/** Cuántos baldes da una tanda de argamasa. */
export const baldesPorTanda = (pj) => P.argamasa.rinde + (pj?.esp?.has('argamasero') ? 1 : 0);

function tirada(pj, B, cd, seed, que) {
  const marca = {};
  const h = pj.herramienta;
  const t = pruebaPj(dados(seed, que), pj, marca, B + (h?.bono ?? 0), cd, { desventaja: pj.agotado === true });
  const mella = t.natural === 1 && h && h.index >= 0 ? { index: h.index, muescas: 1 } : null;
  return { t, inspUsada: marca.inspUsada === true, ...(mella ? { herramienta: mella } : {}) };
}
const arruina = (t) => t.natural === 1 || t.margen <= -5;

/**
 * Labra sillares o desbasta vigas. `key` = 'oficio:recurso|calidad' de brutosDe.
 * → { tirada, gasta, lotes, horas, xp, log, … } o { error }
 */
export function preparar({ character, pj, key, n = 1, seed }) {
  const b = brutosDe(character).find((x) => x.key === key);
  if (!b) return { error: 'Elige piedra de la Cantera o madera del Leñador.' };
  const cfg = P[b.tipo];
  if (cfg.estacion && !pj.estaciones.has(cfg.estacion)) return { error: `Necesitas el ${C.estaciones[cfg.estacion].nombre.toLowerCase()}: cómpralo o alquílalo en el Mercado.` };
  const cant = clamp(Math.trunc(n) || 1, 1, P.max);
  if (b.piezas < cant) return { error: `Con lo que tienes salen ${b.piezas} como mucho (cada una gasta ${cfg.gasta}).` };
  const tr = tirada(pj, pj.B, cdPreparar(b.sale), seed, `preparar-${b.tipo}`);
  const i = CAL.indexOf(b.calidad);
  const esp = (b.tipo === 'sillar' && pj.esp.has('cantero')) || (b.tipo === 'viga' && pj.esp.has('entibador')) ? 1 : 0;
  const mala = arruina(tr.t);
  const calidad = CAL[clamp(i + (tr.t.exito ? (tr.t.margen >= P.subeCon ? 1 : 0) : -1) + esp, 0, CAL.length - 1)];
  const sale = mala ? Math.floor(cant / 2) : cant;
  const nombre = C.recursos[b.sale].nombre.toLowerCase();
  const plural = b.tipo === 'sillar' ? 'sillares' : 'vigas';
  return {
    tirada: tr.t, inspUsada: tr.inspUsada, ...(tr.herramienta ? { herramienta: tr.herramienta } : {}),
    horas: cfg.horas * cant, xp: C.xp.preparar * cant, arruinado: mala,
    gasta: [{ oficio: b.oficio, recurso: b.recurso, calidad: b.calidad, n: cant * cfg.gasta }],
    lotes: sale ? [{ recurso: b.sale, calidad, n: sale }] : [],
    log: mala
      ? `${cfg.icono} Se raja la pieza: de ${cant} ${cant === 1 ? b.tipo : plural} sacas ${sale}.`
      : `${cfg.icono} ${b.tipo === 'sillar' ? 'Labras' : 'Desbastas'} ${sale} ${sale === 1 ? nombre : `${plural} de ${nombre.split(' de ').pop()}`} (${nombreCal(calidad).toLowerCase()}).`,
  };
}

/** Mezcla tandas de argamasa en la artesa. → { tirada, gasta, lotes, … } o { error } */
export function mezclar({ character, pj, n = 1, seed }) {
  const cfg = P.argamasa;
  if (!pj.estaciones.has(cfg.estacion)) return { error: 'Necesitas la artesa.' };
  const cant = clamp(Math.trunc(n) || 1, 1, P.max);
  const ing = ingredientesArgamasa(character);
  const sumar = (l) => l.reduce((t, x) => t + x.n, 0);
  if (sumar(ing.cal) < cant) return { error: `Te falta caliza de la Cantera (una por tanda; tienes ${sumar(ing.cal)}).` };
  if (sumar(ing.liga) < cant) return { error: `Te falta yeso o arcilla de la Cantera (uno por tanda; tienes ${sumar(ing.liga)}).` };
  const tomar = (l) => {
    const out = [];
    let falta = cant;
    for (const x of l) {
      if (!falta) break;
      const k = Math.min(falta, x.n);
      out.push({ oficio: x.oficio, recurso: x.recurso, calidad: x.calidad, n: k });
      falta -= k;
    }
    return out;
  };
  const tr = tirada(pj, pj.B, cdPreparar('argamasa'), seed, 'argamasa');
  const mala = arruina(tr.t);
  const baldes = cant * baldesPorTanda(pj);
  const sale = mala ? Math.floor(baldes / 2) : baldes;
  const calidad = tr.t.exito ? (tr.t.margen >= P.subeCon ? 'fina' : 'comun') : 'pobre';
  return {
    tirada: tr.t, inspUsada: tr.inspUsada, ...(tr.herramienta ? { herramienta: tr.herramienta } : {}),
    horas: cfg.horas * cant, xp: C.xp.preparar * cant, arruinado: mala,
    gasta: [...tomar(ing.cal), ...tomar(ing.liga)],
    lotes: sale ? [{ recurso: 'argamasa', calidad, n: sale }] : [],
    log: mala ? `🪣 Se te corta la mezcla: de ${baldes} baldes salvas ${sale}.` : `🪣 Mezclas ${sale} baldes de argamasa (${nombreCal(calidad).toLowerCase()}).`,
  };
}
