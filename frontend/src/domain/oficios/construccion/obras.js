/**
 * Trabajar en las obras de los Terrenos personales (AgSt 2.55).
 *
 * Cada jornada de 4 h es una tirada (Fuerza + herramientas de albañil) contra
 * CD 10 + 1 por cada 10 días que dura la obra. Si sale bien, la obra termina
 * 1 día antes (2 si se acierta por 5 o más; +1 con Maestro de obras). Cada 3
 * éxitos sube un punto su calidad (hasta Excelente). Un 1 natural es un golpe
 * (1d6) y una muesca en la herramienta.
 *
 * Límites (se comprueban otra vez al guardar en el mercado, estate.js):
 *   · entre todos, como mucho la mitad de los días que duraba la obra;
 *   · cada PJ, como mucho 2 días por día del mundo;
 *   · la obra termina, como pronto, al amanecer siguiente.
 * Las obras de más de 10 días piden andamio.
 *
 * Lo trabajado se guarda en la obra (world.estate.properties[id].works):
 *   dias0   lo que duraba al empezar a ayudar
 *   ayuda   { quitados, exitos, porPj: { [pjId]: { dia, n } } }
 */
import { CONS as C, CAL_OBRA } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';

const O = C.obras;

/** Lo que duraba la obra (antes de que nadie ayudara). */
export const diasObra = (works) => Math.max(1, Math.trunc(Number(works?.dias0)) || Math.max(1, (works?.ends ?? 0) - (works?.start ?? 0)));
export const cdObra = (works) => O.cdBase + Math.floor(diasObra(works) / 10) * O.cdPor10Dias;
export const pideAndamio = (works) => diasObra(works) > O.andamioDias;

/** Cuánto se puede quitar todavía. → { tope, quitados, hoyPj, max, terminando } */
export function margenObra(works, { dia, pjId }) {
  const tope = Math.floor(diasObra(works) * O.tope);
  const ayuda = works?.ayuda ?? {};
  const quitados = Math.max(0, Math.trunc(Number(ayuda.quitados)) || 0);
  const mio = ayuda.porPj?.[pjId];
  const hoyPj = mio?.dia === dia ? Math.max(0, Math.trunc(Number(mio.n)) || 0) : 0;
  const terminando = (works?.ends ?? 0) <= dia + 1;
  const max = Math.max(0, Math.min(tope - quitados, O.porPjDia - hoyPj, (works?.ends ?? 0) - (dia + 1)));
  return { tope, quitados, hoyPj, max, terminando };
}

/** Siguiente calidad de obra (o la misma si ya es la mejor). */
const subir = (q) => CAL_OBRA[Math.min(CAL_OBRA.length - 1, Math.max(0, CAL_OBRA.indexOf(q)) + 1)];

/** ¿Por qué no se puede trabajar en esta obra ahora? ('' si se puede) */
export function motivoObra(pj, works, { dia, pjId }) {
  if (!works) return 'No hay obra en marcha.';
  const m = margenObra(works, { dia, pjId });
  if (m.terminando) return 'La obra ya termina al amanecer: no queda nada que adelantar.';
  if (m.max <= 0 && works.quality === CAL_OBRA[CAL_OBRA.length - 1]) {
    return m.hoyPj >= O.porPjDia ? `Hoy ya adelantaste ${O.porPjDia} días esta obra: vuelve mañana.` : 'La obra ya va todo lo rápido que puede y es Excelente.';
  }
  if (pideAndamio(works) && !pj.estaciones.has('andamio')) return `Es una obra de más de ${O.andamioDias} días: necesitas un andamio (Mercado).`;
  return '';
}

/**
 * Una jornada de trabajo en una obra. `bono` = lo del minijuego (−1…+3).
 * → { tirada, quitar, exito, horas, xp, dano, herramienta?, log } o { error }
 */
export function trabajarObra({ pj, works, dia, pjId, seed, bono = 0, nombre = 'la obra' }) {
  const motivo = motivoObra(pj, works, { dia, pjId });
  if (motivo) return { error: motivo };
  const m = margenObra(works, { dia, pjId });
  const r = dados(seed, 'obra');
  const marca = {};
  const h = pj.herramienta;
  const t = pruebaPj(r, pj, marca, pj.B + (h?.bono ?? 0) + bono, cdObra(works), { desventaja: pj.agotado === true });
  const golpe = t.natural === 1;
  const dano = golpe ? r.d(O.golpe) : 0;
  const quitarIdeal = t.exito ? (t.margen >= O.margenDoble ? 2 : 1) + (pj.esp.has('maestro-obras') ? 1 : 0) : 0;
  const quitar = Math.min(quitarIdeal, m.max);
  const tope = t.exito && quitar < quitarIdeal ? ' (no se puede adelantar más)' : '';
  return {
    tirada: t, inspUsada: marca.inspUsada === true, exito: t.exito, quitar,
    ...(golpe && h?.index >= 0 ? { herramienta: { index: h.index, muescas: 1 } } : {}),
    horas: O.horas, xp: C.xp.obra, dano,
    log: t.exito
      ? `🏗️ Buena jornada en ${nombre}: ${quitar ? `termina ${quitar} día${quitar === 1 ? '' : 's'} antes` : 'no se puede adelantar más, pero queda mejor'}${tope}.`
      : `🏗️ Jornada torcida en ${nombre}: hay que rehacer lo de hoy.${golpe ? ` Te llevas un golpe (−${dano} PG).` : ''}`,
  };
}

/**
 * Aplica una jornada a la obra (lo usa estate.js al guardar en el mercado,
 * con los límites otra vez). → { works, quitados, subio }
 */
export function aplicarTrabajo(works, { quitar = 0, exito = false, dia, pjId }) {
  const m = margenObra(works, { dia, pjId });
  const q = Math.max(0, Math.min(Math.trunc(quitar) || 0, m.max));
  const ayuda = works.ayuda ?? {};
  const exitos = (Math.trunc(Number(ayuda.exitos)) || 0) + (exito ? 1 : 0);
  const subio = exito && exitos % O.calidadCada === 0 && works.quality !== subir(works.quality);
  const porPj = { ...(ayuda.porPj ?? {}) };
  if (q) porPj[pjId] = { dia, n: m.hoyPj + q };
  return {
    works: {
      ...works, dias0: diasObra(works), ends: works.ends - q,
      ...(subio ? { quality: subir(works.quality) } : {}),
      ayuda: { quitados: m.quitados + q, exitos, porPj },
    },
    quitados: q, subio,
  };
}
