/**
 * El Campo del Domesticador (AgSt 2.62). Usa el motor del corral del Ganadero
 * (comida, cuidado, descuido, escapes, crías, porte, pasar a la ficha) y le
 * suma:
 *
 *   · la DOMA: una criatura sin domar lleva `salvaje { confianza, miedo, sesion }`.
 *     Una sesión al día por criatura (1 h, tiene que haber comido hoy):
 *     Trato con animales + maestría + el minijuego contra CD 10 + 2 × nivel +
 *     su miedo. Éxito: +1 de confianza (+2 por 5 o más) y −1 de miedo. Fallo:
 *     −1 de confianza (salvo Paciente) y +1 de miedo; por 5 o más, te hiere
 *     (nivel × d6); un 1 natural o fallar por 10 o más, escapa. Con la
 *     confianza que pide su especie, queda domada.
 *   · Las sin domar no se sueltan, no crían y valen la mitad. Las crías de
 *     las domadas nacen con media confianza.
 *   · Las JAULAS para las indomables: comen solas de la comida del Campo cada
 *     noche; con 3 noches de hambre rompen la jaula (salvo Carcelero). Se
 *     liberan, se venden o se matan (1 h) para sacar piezas de Caza.
 *
 * Todo es puro y con semilla: recargar no cambia nada.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { DOM, especieDom, indomable, cdDoma, sesionesDe, deLaCaza } from './datos.js';
import { presa as presaCaza } from '../caza/datos.js';
import { especie } from '../ganadero/datos.js';
import { avanzar, comprarAnimal, traerDeCaza, venderAnimal, precioVenta, pasarACriatura, racionesDe, esCria, lugaresUsados } from '../ganadero/corral.js';
import { JAULAS_MAX } from './estado.js';

const D = DOM.doma;
export const campoVacio = (dia) => ({ dia, forraje: 0, sig: 1, animales: [], log: [] });

function anotar(c, entradas) {
  c.log = [...entradas.slice().reverse(), ...c.log].slice(0, 30);
}

export const esSalvaje = (a) => Boolean(a?.salvaje);
/** ¿Hay un guardián domado y adulto? (también cuida el corral del Ganadero) */
export const guardianDomado = (campo) => (campo?.animales ?? []).some((a) => !esSalvaje(a) && !esCria(a) && especie(a.especie)?.uso === 'guardian');
/** Guardián domado en la ficha (para el corral del Ganadero). */
export const guardianDeFicha = (character) => guardianDomado(character?.oficios?.estado?.domesticacion?.campo);

/**
 * Los días que pasaron: las criaturas viven con el motor del Ganadero y las
 * enjauladas comen solas. → { estado, novedades }
 */
export function avanzarCampo(est, dia, pj) {
  const campo0 = est.campo ?? campoVacio(dia);
  const c = structuredClone(campo0);
  const novedades = [];
  // Las jaulas primero: comen de la comida del Campo.
  const jaulas = [];
  const desde = c.dia ?? dia;
  const hasta = Math.min(dia, desde + 30);
  let lista = structuredClone(est.jaulas ?? []);
  for (let d = desde; d < hasta; d += 1) {
    const quedan = [];
    for (const j of lista) {
      const e = indomable(j.especie);
      if (c.forraje >= e.comida) { c.forraje -= e.comida; j.hambre = 0; } else j.hambre += 1;
      if (j.hambre >= DOM.jaulas.hambreEscapa && !pj.esp.has('carcelero')) {
        novedades.push({ dia: d + 1, texto: `💥 ${j.nombre} pasó hambre, rompió la jaula y escapó.`, malo: true });
        continue;
      }
      if (j.hambre === 1) novedades.push({ dia: d + 1, texto: `🍽️ ${j.nombre} no tuvo qué comer en su jaula: compra comida.`, malo: true });
      quedan.push(j);
    }
    lista = quedan;
  }
  jaulas.push(...lista);
  const r = avanzar(c, dia, {
    lugares: pj.lugares,
    criable: (a) => !esSalvaje(a),
    alNacer: (cria) => ({ salvaje: { confianza: Math.floor(sesionesDe(especie(cria.especie)) * D.criaConfianza), miedo: 0, sesion: null } }),
  });
  if (novedades.length) anotar(r.corral, novedades);
  return { estado: { ...est, campo: r.corral, jaulas }, novedades: [...novedades, ...r.novedades] };
}

// ── Domar ───────────────────────────────────────────────────────────────

/** ¿Se puede domar hoy a esta criatura? → '' o el motivo */
export function motivoDoma(a, { dia, horasLibres }) {
  if (!a) return 'Elige una criatura.';
  if (!esSalvaje(a)) return 'Ya está domada.';
  if (a.salvaje.sesion === dia) return 'Ya tuvo su sesión hoy: vuelve mañana.';
  if (racionesDe(a) && a.comido !== dia) return 'Con hambre no se deja domar: dale de comer primero.';
  if (horasLibres < D.horas) return 'No te quedan horas hoy.';
  return '';
}

/**
 * Una sesión de doma. `bonoJuego` (−1 a +3) es lo del minijuego.
 * → { campo, horas, tirada, xp, dano, domada, escapo, log } o { error }
 */
export function domar(campo, i, pj, { dia, horasLibres, agotado = false, seed = '', bonoJuego = 0 }) {
  const a = campo.animales[i];
  const no = motivoDoma(a, { dia, horasLibres });
  if (no) return { error: no };
  const e = especie(a.especie);
  const c = structuredClone(campo);
  const q = c.animales[i];
  const out = { campo: c, horas: D.horas, xp: 0, dano: 0, domada: false, escapo: false, log: '' };
  const r = dados(seed, 'domar', a.id, dia);
  const cd = cdDoma(e, pj.esp) + q.salvaje.miedo;
  const t = pruebaPj(r, pj, out, pj.B + Math.max(-1, Math.min(3, Math.trunc(bonoJuego) || 0)), cd, { ventaja: pj.esp.has('susurrador'), desventaja: agotado });
  out.tirada = t;
  const margen = t.total - cd;
  const falta = sesionesDe(e);
  q.salvaje = { ...q.salvaje, sesion: dia };
  out.xp = D.xpSesion + D.xpPorNivel * e.nivel;
  if (t.exito) {
    q.salvaje.confianza = Math.min(falta, q.salvaje.confianza + (margen >= D.exitoPor ? 2 : 1));
    q.salvaje.miedo = Math.max(0, q.salvaje.miedo - 1);
    if (q.salvaje.confianza >= falta) {
      delete q.salvaje;
      out.domada = true;
      out.xp += D.xpDomada + D.xpDomadaPorNivel * e.nivel;
      out.log = `🫶 ¡${q.nombre} confía en ti! Queda domada.`;
    } else out.log = `🤝 ${q.nombre} se deja acercar: confianza ${q.salvaje.confianza}/${falta}.`;
  } else {
    out.xp = Math.round(out.xp / 2);
    if (!pj.esp.has('paciente')) q.salvaje.confianza = Math.max(0, q.salvaje.confianza - 1);
    q.salvaje.miedo = Math.min(D.miedoMax, q.salvaje.miedo + 1);
    if (margen <= -D.hiereSiFallasPor || t.natural === 1) out.dano = r.roll(`${e.nivel}d6`);
    if (t.natural === 1 || margen <= -D.escapaSiFallasPor) {
      c.animales.splice(i, 1);
      out.escapo = true;
      out.log = `💨 ${q.nombre} se revuelve, rompe la cuerda y escapa${out.dano ? ` (te deja ${out.dano} de daño)` : ''}.`;
    } else out.log = `😾 ${q.nombre} se asusta${out.dano ? ` y te ataca (${out.dano} de daño)` : ''}: confianza ${q.salvaje.confianza}/${falta}, miedo ${q.salvaje.miedo}.`;
  }
  anotar(c, [{ dia, texto: out.log, ...(out.domada ? { bueno: true } : {}), ...(out.escapo ? { malo: true } : {}) }]);
  return out;
}

// ── De dónde salen ──────────────────────────────────────────────────────

const salvajeNueva = (miedo) => ({ confianza: 0, miedo, sesion: null });

/** Compra una criatura sin domar al Tratante de bestias → { campo, gastoCp, log } o { error } */
export function comprarSalvaje(campo, especieId, pj, { dia, oferta, sexo = 'h' }) {
  if (!especieDom(especieId)) return { error: 'El Tratante de bestias no tiene esa criatura.' };
  const r = comprarAnimal(campo, especieId, pj, { dia, oferta, sexo });
  if (r.error) return r;
  r.corral.animales.at(-1).salvaje = salvajeNueva(1);
  r.corral.log[0].texto = `🤝 Compras ${especieDom(especieId).nombre.toLowerCase()} sin domar al Tratante de bestias.`;
  return { campo: r.corral, gastoCp: r.gastoCp, log: r.corral.log[0].texto };
}

/** Una presa viva de la Caza que se puede domar entra al Campo, sin domar y muy asustada. */
export function traerSalvaje(campo, especieId, pj, { dia, sexo = 'h', calidad = 'comun' }) {
  if (!especieDom(especieId)) return { error: 'Esa criatura no se puede domar.' };
  const r = traerDeCaza(campo, especieId, pj, { dia, sexo, calidad });
  if (r.error) return r;
  r.corral.animales.at(-1).salvaje = salvajeNueva(2);
  const log = r.log.replace('entra al corral', 'entra a tu Campo, sin domar').replace(': aliméntala y cuídala hoy.', ': dale de comer antes de su primera sesión.');
  r.corral.log[0] = { ...r.corral.log[0], texto: log };
  return { campo: r.corral, log };
}

/** Una indomable va a una jaula. → { estado, log } o { error } */
export function enjaular(est, especieId, pj, { dia, calidad = 'comun' }) {
  const e = indomable(especieId);
  if (!e) return { error: 'Esa criatura no va a una jaula.' };
  const jaulas = est.jaulas ?? [];
  if (jaulas.length >= Math.min(pj.jaulas, JAULAS_MAX)) return { error: `No te quedan jaulas libres (${pj.jaulas}).` };
  const sigJ = est.sigJ ?? 1;
  const iguales = jaulas.filter((j) => j.especie === e.id).length;
  const j = { id: `j${sigJ}`, especie: e.id, nombre: `${e.nombre}${iguales ? ` ${iguales + 1}` : ''}`, desde: dia, hambre: 0, cal: calidad };
  const log = `🔒 Encierras ${e.nombre.toLowerCase()} en una jaula. No se puede domar.`;
  const campo = structuredClone(est.campo ?? campoVacio(dia));
  anotar(campo, [{ dia, texto: log }]);
  return { estado: { ...est, campo, jaulas: [...jaulas, j], sigJ: sigJ + 1 }, log };
}

// ── Vender y llevar a la ficha ──────────────────────────────────────────

/** Lo que paga el Tratante de bestias: la mitad si está sin domar. */
export const precioCriatura = (a) => Math.round(precioVenta(a) * (esSalvaje(a) ? D.venderSalvaje : 1));

export function venderCriatura(campo, i, { dia }) {
  const a = campo.animales[i];
  const r = venderAnimal(campo, i, { dia });
  if (r.error) return r;
  return { ...r, ganaCp: precioCriatura(a) };
}

export function criaturaAFicha(campo, i, { dia }) {
  if (esSalvaje(campo.animales[i])) return { error: 'Primero dómala: una criatura salvaje no te sigue.' };
  const r = pasarACriatura(campo, i, { dia });
  if (r.error) return r;
  return { ...r, companion: { ...r.companion, originDetail: 'Domada por ti (Domesticador)', notes: r.companion.notes.replace('de tu granja', 'domada en tu Campo') } };
}

// ── Las jaulas ──────────────────────────────────────────────────────────

/** Lo que paga el Tratante de bestias por una indomable enjaulada (pc). */
export const precioJaula = (j) => Math.round((indomable(j.especie)?.precio ?? 0) * 100 * (j.hambre ? 0.5 : 1));

function sacarJaula(est, id) {
  const jaulas = est.jaulas ?? [];
  const j = jaulas.find((x) => x.id === id);
  if (!j) return null;
  return { j, estado: { ...est, jaulas: jaulas.filter((x) => x.id !== id) } };
}

export function liberar(est, id, { dia }) {
  const s = sacarJaula(est, id);
  if (!s) return { error: 'Esa jaula está vacía.' };
  const log = `🕊️ Abres la jaula: ${s.j.nombre} vuelve a lo salvaje.`;
  const campo = structuredClone(est.campo ?? campoVacio(dia));
  anotar(campo, [{ dia, texto: log }]);
  return { estado: { ...s.estado, campo }, log };
}

export function venderJaula(est, id, { dia }) {
  const s = sacarJaula(est, id);
  if (!s) return { error: 'Esa jaula está vacía.' };
  const ganaCp = precioJaula(s.j);
  const log = `💰 Vendes ${s.j.nombre} al Tratante de bestias.`;
  const campo = structuredClone(est.campo ?? campoVacio(dia));
  anotar(campo, [{ dia, texto: log }]);
  return { estado: { ...s.estado, campo }, ganaCp, log };
}

/** Matar a una enjaulada (1 h): sus piezas van al morral de la Caza. → { estado, horas, lotes, xp, log } */
export function matarJaula(est, id, { dia, horasLibres }) {
  if (horasLibres < D.matarHoras) return { error: 'No te quedan horas hoy.' };
  const s = sacarJaula(est, id);
  if (!s) return { error: 'Esa jaula está vacía.' };
  const e = indomable(s.j.especie);
  const cal = s.j.hambre ? 'pobre' : s.j.cal;
  const lotes = e.partes.map(([recurso, n]) => ({ recurso, calidad: cal, n }));
  const log = `🔪 Matas a ${s.j.nombre} y aprovechas sus piezas.`;
  const campo = structuredClone(est.campo ?? campoVacio(dia));
  anotar(campo, [{ dia, texto: log }]);
  return { estado: { ...s.estado, campo }, horas: D.matarHoras, lotes, xp: D.xpMatar * e.nivel, log };
}

/** Lugares libres del Campo. */
export const libresDe = (campo, pj) => pj.lugares - lugaresUsados(campo ?? campoVacio(0));

/**
 * Presas vivas del morral de la Caza que le sirven al Domesticador
 * → [{ recurso, calidad, n, nombre, tipo: 'especie'|'indomable', ref }]
 */
export function vivosParaDomar(character) {
  return Object.entries(character?.oficios?.bolsas?.caza?.contenido ?? {}).map(([k, n]) => {
    const [recurso, calidad] = k.split('|');
    const m = /^vivo-(.+)$/.exec(recurso);
    if (!m || !(n > 0)) return null;
    const p = presaCaza(m[1]);
    const q = p ? deLaCaza(p.nombre) : null;
    return q ? { recurso, calidad, n, nombre: p.nombre, ...q } : null;
  }).filter(Boolean);
}
