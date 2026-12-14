/**
 * El taller de la Sastrería (AgSt 2.37). Funciones puras: reciben el
 * personaje y el perfil, y devuelven lo que pasó (lotes, lo que se gasta,
 * la tirada…). La pantalla saca lo gastado de las bolsas y aplica la
 * recompensa.
 *
 *   · Hilar (rueca):   fibra → madejas de hilo (una por fibra).
 *   · Tejer (telar):   3 madejas → una pieza de tela.
 *   · Teñir (tina):    tela + tinte → tela teñida.
 *   · Confeccionar (mesa de corte + bastidor): un patrón con sus piezas.
 *     Calidad = Común + calidad media de los materiales + la tirada (+ el
 *     minijuego de puntadas, que suma a la tirada). Un 1 natural o fallar
 *     por 5 o más lo echa todo a perder.
 *
 * En hilar, tejer y teñir la calidad de lo que sale es la de lo que entra:
 * baja un punto si falla y sube uno con un éxito por 10 (por 5 con la
 * especialidad Hilandera). Un 1 natural o fallar por 5 pierde la mitad.
 */
import { SASTRE as S, FUENTES, fibra, fibraDe, tinteDe, propiedadDe, sirveDeTipo, leer, hiloId, telaId, prendaId, patron, color, talla as tallaDe, CALIDADES_PRENDA, nombreDe, nombreMaterialDe, nombrePrenda } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';

const CAL = ['pobre', 'comun', 'fina', 'excepcional'];
const PUNTOS = S.puntos.calidad;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const OFICIOS = Object.keys(FUENTES);

// ── Materiales disponibles ────────────────────────────────────────────────

/**
 * Todo lo que el sastre puede usar. → [{ key, oficio, recurso, calidad, n, nombre, fibra?, tinte?, prop?, tipos[] }]
 *   key = 'oficio:recurso|calidad' ('tienda:<color>' para los tintes del Mercado)
 */
export function materialesDe(character) {
  const out = [];
  for (const oficio of OFICIOS) {
    for (const [k, n] of Object.entries(contenidoDe(character, oficio))) {
      if (!(n > 0)) continue;
      const [recurso, calidad] = k.split('|');
      const tipos = Object.keys(S.tipos).filter((t) => sirveDeTipo(t, oficio, recurso));
      const x = { fibra: fibraDe(oficio, recurso), tinte: tinteDe(oficio, recurso), prop: propiedadDe(oficio, recurso) };
      if (!tipos.length && !x.fibra && !x.tinte && !x.prop) continue;
      out.push({ key: `${oficio}:${k}`, oficio, recurso, calidad, n, nombre: nombreMaterialDe(oficio, recurso, calidad), tipos, ...x });
    }
  }
  // Lo del propio Costurero: hilos y telas.
  for (const [k, n] of Object.entries(contenidoDe(character, 'sastreria'))) {
    if (!(n > 0)) continue;
    const [recurso, calidad] = k.split('|');
    const x = leer(recurso);
    if (!x || x.tipo === 'prenda') continue;
    // 2.39: pieles y telas de la Torre (cubren su pieza y dan su propiedad fuerte).
    if (x.tipo === 'torre') {
      out.push({ key: `sastreria:${k}`, oficio: 'sastreria', recurso, calidad, n, nombre: `🗼 ${nombreDe(recurso)} (${S.calidades[calidad]?.nombre ?? calidad})`, tipos: x.atlas.tipos, prop: x.atlas.prop, torre: true });
      continue;
    }
    out.push({ key: `sastreria:${k}`, oficio: 'sastreria', recurso, calidad, n, nombre: `${nombreDe(recurso)} (${S.calidades[calidad]?.nombre ?? calidad})`, tipos: tiposCostura(x), [x.tipo]: x.fibra, color: x.color ?? null });
  }
  // Tintes del Mercado.
  const tintes = character?.oficios?.estado?.sastreria?.tintes ?? {};
  for (const [c, n] of Object.entries(tintes)) {
    if (n > 0 && color(c)?.tienda) out.push({ key: `tienda:${c}`, oficio: 'tienda', recurso: c, calidad: 'comun', n, nombre: color(c).tienda.nombre, tipos: [], tinte: c });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre) || CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad));
}

/** Qué tipos de pieza cubre un hilo o una tela del Costurero. */
function tiposCostura(x) {
  if (x.tipo === 'hilo') return ['hilo', ...(x.fibra === 'seda' ? ['hilo-seda'] : [])];
  return ['tela', `tela-${x.fibra}`, ...(['lino', 'seda'].includes(x.fibra) ? ['tela-fina'] : [])];
}

const porKey = (character, key) => materialesDe(character).find((m) => m.key === key) ?? null;

// ── Tiradas de proceso (hilar, tejer, teñir) ──────────────────────────────

const arruina = (t) => t.natural === 1 || t.margen <= -S.puntos.arruinaSiFallasPor;

/** Cómo sale la calidad de un proceso. → { calidad, pierdeMitad } */
function resultadoProceso(t, calidad, pj) {
  const i = Math.max(0, CAL.indexOf(calidad));
  if (arruina(t)) return { calidad: CAL[Math.max(0, i - 1)], pierdeMitad: true };
  if (!t.exito) return { calidad: CAL[Math.max(0, i - 1)], pierdeMitad: false };
  const sube = t.margen >= 10 || (pj.esp?.has('hilandera') && t.margen >= 5);
  return { calidad: CAL[Math.min(CAL.length - 1, i + (sube ? 1 : 0))], pierdeMitad: false };
}

const gasto = (m, n) => ({ oficio: m.oficio, recurso: m.recurso, calidad: m.calidad, n });
const tirada = (pj, seed, que, cd) => {
  const marca = {};
  const t = pruebaPj(dados(seed, que), pj, marca, pj.B, cd, { desventaja: pj.agotado === true });
  return { t, inspUsada: marca.inspUsada === true };
};
const sinEstacion = (pj, est) => (pj.estaciones.has(est) ? '' : `Necesitas ${S.estaciones[est].nombre.toLowerCase()}: cómprala o alquílala en el Mercado.`);

/** Hilar: n fibras (de una misma bolsa y calidad) en n madejas. */
export function hilar({ character, pj, key, n = 1, seed }) {
  const err = sinEstacion(pj, 'rueca');
  if (err) return { error: err };
  const m = porKey(character, key);
  if (!m?.fibra) return { error: 'Elige una fibra para hilar.' };
  const cant = clamp(Math.trunc(n) || 1, 1, S.hilar.max);
  if (m.n < cant) return { error: `Sólo tienes ${m.n}.` };
  const f = fibra(m.fibra);
  const { t, inspUsada } = tirada(pj, seed, 'hilar', f.cd);
  const r = resultadoProceso(t, m.calidad, pj);
  const sale = r.pierdeMitad ? Math.floor(cant / 2) : cant;
  const nombre = `hilo de ${f.nombre}`;
  return {
    tirada: t, inspUsada, horas: S.hilar.horas, xp: S.xp.hilar * cant, gasta: [gasto(m, cant)],
    lotes: sale ? [{ recurso: hiloId(m.fibra), calidad: r.calidad, n: sale }] : [], arruinado: r.pierdeMitad,
    log: r.pierdeMitad ? `🧶 Se te enreda la rueca: de ${cant} sacas ${sale} madeja${sale === 1 ? '' : 's'} de ${nombre}.` : `🧶 Hilas ${cant} madeja${cant === 1 ? '' : 's'} de ${nombre} (${S.calidades[r.calidad].nombre.toLowerCase()}).`,
  };
}

/** Tejer: 3 madejas por pieza de tela (de una misma madeja del Costurero). */
export function tejer({ character, pj, key, piezas = 1, seed }) {
  const err = sinEstacion(pj, 'telar');
  if (err) return { error: err };
  const m = porKey(character, key);
  const x = m?.oficio === 'sastreria' ? leer(m.recurso) : null;
  if (x?.tipo !== 'hilo') return { error: 'Elige un hilo para tejer.' };
  const cant = clamp(Math.trunc(piezas) || 1, 1, S.tejer.max);
  const madejas = cant * S.tejer.madejas;
  if (m.n < madejas) return { error: `Para ${cant} pieza${cant === 1 ? '' : 's'} hacen falta ${madejas} madejas; tienes ${m.n}.` };
  const f = fibra(x.fibra);
  const { t, inspUsada } = tirada(pj, seed, 'tejer', f.cd);
  const r = resultadoProceso(t, m.calidad, pj);
  const sale = r.pierdeMitad ? Math.floor(cant / 2) : cant;
  const nombre = nombreDe(telaId(x.fibra)).toLowerCase();
  return {
    tirada: t, inspUsada, horas: S.tejer.horas * cant, xp: S.xp.tejer * cant, gasta: [gasto(m, madejas)],
    lotes: sale ? [{ recurso: telaId(x.fibra), calidad: r.calidad, n: sale }] : [], arruinado: r.pierdeMitad,
    log: r.pierdeMitad ? `🪟 Se cruza la trama: de ${cant} pieza${cant === 1 ? '' : 's'} de ${nombre} sale${sale === 1 ? '' : 'n'} ${sale}.` : `🪟 Tejes ${cant} pieza${cant === 1 ? '' : 's'} de ${nombre} (${S.calidades[r.calidad].nombre.toLowerCase()}).`,
  };
}

/** Teñir: piezas de tela sin teñir con un tinte (la Tintorería: un tinte, dos piezas). */
export function tenir({ character, pj, key, tinteKey, piezas = 1, seed }) {
  const err = sinEstacion(pj, 'tina');
  if (err) return { error: err };
  const m = porKey(character, key);
  const x = m?.oficio === 'sastreria' ? leer(m.recurso) : null;
  if (x?.tipo !== 'tela' || x.color) return { error: 'Elige una tela sin teñir.' };
  const tn = porKey(character, tinteKey);
  if (!tn?.tinte) return { error: 'Elige un tinte.' };
  const cant = clamp(Math.trunc(piezas) || 1, 1, S.tenir.max);
  if (m.n < cant) return { error: `Sólo tienes ${m.n} pieza${m.n === 1 ? '' : 's'} de esa tela.` };
  const porTinte = pj.esp?.has('tintorero') ? 2 : 1;
  const tintes = Math.ceil(cant / porTinte);
  if (tn.n < tintes) return { error: `Hacen falta ${tintes} de ${tn.nombre.toLowerCase()}; tienes ${tn.n}.` };
  const { t, inspUsada } = tirada(pj, seed, 'tenir', S.tenir.cd);
  const r = resultadoProceso(t, m.calidad, pj);
  const sale = r.pierdeMitad ? Math.floor(cant / 2) : cant;
  const nuevo = telaId(x.fibra, tn.tinte);
  return {
    tirada: t, inspUsada, horas: S.tenir.horas, xp: S.xp.tenir * cant, gasta: [gasto(m, cant), gasto(tn, tintes)],
    lotes: sale ? [{ recurso: nuevo, calidad: r.calidad, n: sale }] : [], arruinado: r.pierdeMitad,
    log: r.pierdeMitad ? `🛁 El tinte se corta: sólo salen ${sale} de ${cant}.` : `🛁 Tiñes ${cant} pieza${cant === 1 ? '' : 's'}: ${nombreDe(nuevo).toLowerCase()}${t.exito ? '' : ', con manchas'}.`,
  };
}

// ── Confeccionar ──────────────────────────────────────────────────────────

/** Las piezas de un patrón en una talla (2.39: Grande, el doble; monturas y mascotas no tienen talla). */
export function piezasDe(pat, t = 'mediana') {
  const mult = pat.criatura ? 1 : tallaDe(t)?.piezas ?? 1;
  return pat.piezas.map((p) => ({ ...p, n: p.n * mult }));
}

/** Elige las piezas de un patrón. `elegidos`: { [casilla]: key } → { usados } o { error } */
export function elegirPiezas(character, pat, elegidos = {}) {
  const disp = materialesDe(character).map((x) => ({ ...x }));
  const mapa = new Map(disp.map((x) => [x.key, x]));
  const usados = [];
  const faltan = [];
  pat.piezas.forEach((pz, i) => {
    let resta = pz.n;
    const pedido = mapa.get(elegidos?.[i]);
    const valeEl = (x) => x.tipos.includes(pz.tipo);
    // Lo pedido primero; después lo mejor que haya.
    const candidatos = [...(pedido && valeEl(pedido) ? [pedido] : []), ...disp.filter((x) => valeEl(x) && x !== pedido).sort((a, b) => CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad))];
    for (const x of candidatos) {
      if (resta <= 0) break;
      const n = Math.min(resta, x.n);
      if (n <= 0) continue;
      x.n -= n;
      resta -= n;
      usados.push({ ...x, n, slot: i });
    }
    if (resta > 0) faltan.push(`${resta} de ${S.tipos[pz.tipo].nombre.toLowerCase()}`);
  });
  return faltan.length ? { usados: [], error: `Faltan materiales: ${faltan.join(', ')}.` } : { usados };
}

/** Calidad media de los materiales en puntos (−1 a +2), redondeada. */
function puntosCalidad(usados) {
  const n = usados.reduce((t, u) => t + u.n, 0);
  return n ? Math.round(usados.reduce((t, u) => t + (PUNTOS[u.calidad] ?? 0) * u.n, 0) / n) : 0;
}
function puntosTirada(t) {
  if (t.natural === 20) return S.puntos.natural20;
  if (!t.exito) return S.puntos.fallo;
  if (t.margen >= 10) return S.puntos.margen10;
  if (t.margen >= 5) return S.puntos.margen5;
  return 0;
}
/** +1 por la especialidad que toca. */
function bonoEspecialidad(pj, pat) {
  let b = 0;
  if (pj.esp?.has('peletero') && pat.piezas.some((p) => ['cuero', 'pelaje'].includes(p.tipo))) b += 1;
  if (pj.esp?.has('modista') && pat.categoria === 'gala') b += 1;
  return b;
}
export const xpPatron = (pat) => S.xp.base + S.xp.porNivel * pat.maestria;

/** ¿Ya tiene esa prenda única (en el Costurero o en el inventario)? */
export function tieneUnica(character, pat) {
  if (!pat?.unica) return false;
  const enBolsa = Object.entries(contenidoDe(character, 'sastreria')).some(([k, n]) => n > 0 && leer(k.split('|')[0])?.patron?.id === pat.id);
  return enBolsa || (character?.equipment?.items ?? []).some((it) => it?.costura?.patron === pat.id && (Number(it.quantity) || 0) > 0);
}

/** Lo que bloquea confeccionar ese patrón (o ''). */
export function motivoPatron(character, pj, patronId, elegidos = {}, t = 'mediana') {
  const pat = patron(patronId);
  if (!pat || !pj.patrones.some((p) => p.id === pat.id)) return 'No conoces ese patrón.';
  if (tieneUnica(character, pat)) return `Ya tienes ${pat.nombre}: es única, no puedes coser otra mientras la conserves.`;
  return elegirPiezas(character, { ...pat, piezas: piezasDe(pat, t) }, elegidos).error ?? '';
}

/**
 * Confecciona una prenda. → { prenda, calidad, lotes, gasta, tirada, horas, xp, log, arruinado } o { error }
 *   elegidos: { [casilla]: key } · extra: key de un material con propiedad (opcional)
 *   bono: lo que dio el minijuego de puntadas (−1 a +3)
 */
export function confeccionar({ character, pj, patronId, elegidos = {}, extra = null, bono = 0, seed, talla = 'mediana' }) {
  const pat = patron(patronId);
  if (!pat || !pj.patrones.some((p) => p.id === pat.id)) return { error: 'No conoces ese patrón.' };
  if (tieneUnica(character, pat)) return { error: `Ya tienes ${pat.nombre}: es única, no puedes coser otra mientras la conserves.` };
  const t = pat.criatura || !tallaDe(talla) ? 'mediana' : talla;
  const ing = elegirPiezas(character, { ...pat, piezas: piezasDe(pat, t) }, elegidos);
  if (ing.error) return { error: ing.error };
  let ex = null;
  if (extra) {
    ex = porKey(character, extra);
    if (!ex?.prop) return { error: 'Ese material no da ninguna propiedad.' };
    const yaUsado = ing.usados.filter((u) => u.key === ex.key).reduce((t, u) => t + u.n, 0);
    if (ex.n - yaUsado < 1) return { error: `No te queda ${ex.nombre.toLowerCase()} para la propiedad.` };
  }
  const marca = {};
  const tir = pruebaPj(dados(seed, 'coser', pat.id), pj, marca, pj.B + clamp(Math.trunc(bono) || 0, -1, 3), pat.cd, { desventaja: pj.agotado === true });
  const gasta = [...ing.usados.map((u) => gasto(u, u.n)), ...(ex ? [gasto(ex, 1)] : [])];
  const horas = pat.horas * (t === 'grande' ? 2 : 1);
  const base = { gasta, tirada: tir, horas, inspUsada: marca.inspUsada === true, usados: ing.usados, bono };
  // Una prenda única sólo sale si la tirada sale (2.39); si no, los materiales se pierden.
  if (arruina(tir) || (pat.unica && !tir.exito)) return { ...base, arruinado: true, lotes: [], xp: Math.ceil(xpPatron(pat) / 2), log: pat.unica && !arruina(tir) ? `✂️ No te sale como a Elsa: ${pat.nombre} no llega a ser lo que debía.` : `✂️ Se te va la tijera: ${pat.nombre.toLowerCase()} queda inservible.` };
  const idx = clamp(1 + puntosCalidad(ing.usados) + puntosTirada(tir) + bonoEspecialidad(pj, pat), 0, CALIDADES_PRENDA.length - 1);
  const calidad = CALIDADES_PRENDA[idx].id;
  const telaColor = ing.usados.find((u) => u.oficio === 'sastreria' && u.color)?.color ?? null;
  const prop = ex?.prop ?? pat.prop ?? null;
  const x = { patron: pat.id, calidad, color: telaColor, prop, talla: t };
  return {
    ...base, arruinado: false, calidad, prenda: x, lotes: [{ recurso: prendaId(x), calidad, n: 1 }], xp: xpPatron(pat),
    log: `${pat.icono} Coses ${nombrePrenda({ ...x, patron: pat })}.`,
  };
}

// ── Experimentar en la mesa (2.39) ────────────────────────────────────────

/** ¿Se pueden repartir esas unidades entre las piezas del patrón, sin que sobre ni falte nada? */
function encaja(unidades, piezas) {
  const total = unidades.reduce((t, u) => t + u.n, 0);
  if (total !== piezas.reduce((t, p) => t + p.n, 0)) return false;
  const resto = piezas.map((p) => p.n);
  const lista = unidades.flatMap((u) => Array.from({ length: u.n }, () => u));
  const ir = (i) => {
    if (i >= lista.length) return resto.every((r) => r === 0);
    for (let k = 0; k < piezas.length; k += 1) {
      if (resto[k] > 0 && lista[i].tipos.includes(piezas[k].tipo)) {
        resto[k] -= 1;
        if (ir(i + 1)) return true;
        resto[k] += 1;
      }
    }
    return false;
  };
  return ir(0);
}

/**
 * Prueba una combinación de materiales en la mesa. `keys`: claves de
 * materialesDe (repetidas = varias unidades). No se gasta nada.
 * → { descubre?, patron?, tirada?, horas, xp, log } o { error }
 */
export function experimentar({ character, pj, keys = [], seed }) {
  if (keys.length < 2) return { error: 'Pon al menos dos materiales en la mesa.' };
  if (keys.length > S.experimentar.max) return { error: `Como mucho ${S.experimentar.max} materiales.` };
  const mats = new Map(materialesDe(character).map((m) => [m.key, m]));
  const cuenta = new Map();
  for (const k of keys) cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  const unidades = [];
  for (const [k, n] of cuenta) {
    const m = mats.get(k);
    if (!m || m.n < n) return { error: `No tienes tanto de ${m?.nombre.toLowerCase() ?? 'eso'}.` };
    unidades.push({ tipos: m.tipos, n });
  }
  const conocidos = new Set(pj.patrones.map((p) => p.id));
  const pat = S.patrones.find((p) => p.fuente === 'descubrir' && !conocidos.has(p.id) && encaja(unidades, p.piezas));
  const base = { horas: S.experimentar.horas, gasta: [] };
  if (!pat) {
    const ya = S.patrones.find((p) => conocidos.has(p.id) && encaja(unidades, p.piezas));
    return { ...base, xp: S.experimentar.xp, log: ya ? `✂️ Eso ya lo sabes hacer: es ${ya.nombre.toLowerCase()}.` : '✂️ Cortas y pruebas, pero de esa combinación no sale ninguna prenda.' };
  }
  const marca = {};
  const t = pruebaPj(dados(seed, 'experimentar', pat.id), pj, marca, pj.B, pat.cd, { desventaja: pj.agotado === true });
  if (!t.exito) return { ...base, tirada: t, inspUsada: marca.inspUsada === true, xp: S.experimentar.xp, log: '✂️ Algo se intuye en esos cortes, pero no termina de encajar. Vuelve a probar otro día.' };
  return { ...base, tirada: t, inspUsada: marca.inspUsada === true, descubre: pat.id, patron: pat, xp: S.experimentar.xpDescubrir, log: `📐 ¡Descubres un patrón nuevo: ${pat.icono} ${pat.nombre}!` };
}
