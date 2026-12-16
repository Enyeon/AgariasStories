/**
 * El taller de la Carpintería (AgSt 2.51). Funciones puras: reciben el
 * personaje y el perfil, y devuelven lo que pasó (lotes, lo que se gasta,
 * la tirada, la herramienta que se mella…). La pantalla saca lo gastado de
 * las bolsas y aplica la recompensa.
 *
 *   · Secar (secadero):    haces del Leñador → madera seca, en unos días. Sin tirada.
 *   · Aserrar (caballetes + sierra, Fuerza): madera seca → tablas.
 *   · Cepillar (banco + garlopa, Destreza): tablas → tablas cepilladas.
 *   · Ensamblar (banco; torno o gubias si la pieza lo pide): un patrón con sus
 *     piezas. Calidad = Común + calidad media de los materiales + la tirada
 *     (+ el minijuego de encaje). Un 1 natural o fallar por 5 o más lo echa
 *     todo a perder.
 *   · Acabar (banco): barniz, laca, cera o tinte sobre una obra.
 *
 * Al aserrar y cepillar, la calidad de lo que sale es la de lo que entra:
 * baja un punto si falla y sube uno con un éxito por 10 (al cepillar, por 5).
 * Un 1 natural o fallar por 5 pierde la mitad. Si la madera es más dura que la
 * herramienta, la tirada va con desventaja. Un 1 natural mella la herramienta.
 */
import {
  CARP as C, FUENTES, LENA, madera, maderaPorCod, sirveTabla, tiposTabla, tipoDe, acabadoDe, acabado, leer, patron,
  secaId, tablaId, cepId, obraId, nombreDe, nombreObra, nombreMaterialDe, CALIDADES_OBRA, CAL_MATERIAL,
} from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { contenidoDe } from '../core/recompensas.js';

const CAL = CAL_MATERIAL;
const PUNTOS = C.puntos.calidad;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const OFICIOS = Object.keys(FUENTES);
const OFICIO = 'carpinteria';

// ── Materiales disponibles ────────────────────────────────────────────────

/**
 * Todo lo que el carpintero puede usar.
 * → [{ key, oficio, recurso, calidad, n, nombre, etapa?, madera?, tipos[], acabado? }]
 *   key = 'oficio:recurso|calidad' ('tienda:<insumo>' para lo comprado en el Mercado)
 *   etapa: 'haz' (madera del Leñador), 'seca', 'tabla', 'cep' u 'obra' (del Banco)
 */
export function materialesDe(character) {
  const out = [];
  for (const oficio of OFICIOS) {
    for (const [k, n] of Object.entries(contenidoDe(character, oficio))) {
      if (!(n > 0)) continue;
      const [recurso, calidad] = k.split('|');
      const m = oficio === 'lenador' ? madera(recurso) : null;
      const tipo = tipoDe(oficio, recurso);
      const acab = acabadoDe(oficio, recurso);
      if (!m && !tipo && !acab) continue;
      out.push({
        key: `${oficio}:${k}`, oficio, recurso, calidad, n, nombre: nombreMaterialDe(oficio, recurso, calidad),
        tipos: tipo ? [tipo] : [], ...(m ? { etapa: 'haz', madera: m } : {}), ...(acab ? { acabado: acab } : {}),
      });
    }
  }
  for (const [k, n] of Object.entries(contenidoDe(character, OFICIO))) {
    if (!(n > 0)) continue;
    const [recurso, calidad] = k.split('|');
    const x = leer(recurso);
    if (!x) continue;
    const nombre = x.tipo === 'obra' ? nombreDe(recurso, calidad) : `${nombreDe(recurso)} (${C.calidades[calidad]?.nombre ?? calidad})`;
    out.push({ key: `${OFICIO}:${k}`, oficio: OFICIO, recurso, calidad, n, nombre, etapa: x.tipo, madera: x.madera, tipos: x.tipo === 'cep' ? tiposTabla(x.madera) : [], ...(x.tipo === 'obra' ? { obra: x } : {}) });
  }
  const insumos = character?.oficios?.estado?.carpinteria?.insumos ?? {};
  for (const [id, n] of Object.entries(insumos)) {
    if (!(n > 0)) continue;
    const t = C.tipos[id]?.tienda ? C.tipos[id] : null;
    const a = acabado(id)?.tienda ? acabado(id) : null;
    if (!t && !a) continue;
    out.push({ key: `tienda:${id}`, oficio: 'tienda', recurso: id, calidad: 'comun', n, nombre: (t ?? a).tienda.nombre, tipos: t ? [id] : [], ...(a ? { acabado: id } : {}) });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre) || CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad));
}

const porKey = (character, key) => materialesDe(character).find((m) => m.key === key) ?? null;
const gasto = (m, n) => ({ oficio: m.oficio, recurso: m.recurso, calidad: m.calidad, n });
const arruina = (t) => t.natural === 1 || t.margen <= -C.puntos.arruinaSiFallasPor;

/** Cómo sale la calidad de un proceso. → { calidad, pierdeMitad } */
function resultadoProceso(t, calidad, subeCon = 10) {
  const i = Math.max(0, CAL.indexOf(calidad));
  if (arruina(t)) return { calidad: CAL[Math.max(0, i - 1)], pierdeMitad: true };
  if (!t.exito) return { calidad: CAL[Math.max(0, i - 1)], pierdeMitad: false };
  return { calidad: CAL[Math.min(CAL.length - 1, i + (t.margen >= subeCon ? 1 : 0))], pierdeMitad: false };
}

/** Tirada con una herramienta: desventaja si la madera es más dura que ella; un 1 natural la mella. */
function tiradaCon(pj, herr, B, cd, seed, que, { ventaja = false, desventaja = false } = {}) {
  const marca = {};
  const t = pruebaPj(dados(seed, que), pj, marca, B + (herr?.bono ?? 0), cd, { ventaja, desventaja: desventaja || pj.agotado === true });
  const mella = t.natural === 1 && herr && herr.index >= 0 ? { index: herr.index, muescas: 1 } : null;
  return { t, inspUsada: marca.inspUsada === true, ...(mella ? { herramienta: mella } : {}) };
}
const avisoHerr = (herr, m) => (m.dureza > herr.dureza ? `Tu ${herr.nombre.toLowerCase()} no da para una madera tan dura (${m.dureza}): desventaja.` : '');

// ── Secar ─────────────────────────────────────────────────────────────────

export const diasSecado = (pj) => Math.max(1, C.secar.dias - (pj?.esp?.has('secador') ? 1 : 0));

/** Apila haces del Leñador en el secadero. → { gasta, estado, horas, log } o { error } */
export function secar({ character, pj, estado, key, n = 1, dia }) {
  const m = porKey(character, key);
  if (m?.etapa !== 'haz') return { error: 'Elige madera del Leñador para secar.' };
  const cant = clamp(Math.trunc(n) || 1, 1, C.secar.max);
  if (m.n < cant) return { error: `Sólo tienes ${m.n}.` };
  if ((estado.secando ?? []).length >= C.secar.lotes) return { error: `El secadero está lleno (${C.secar.lotes} pilas): recoge lo que ya está seco.` };
  const dias = diasSecado(pj);
  const lote = { id: `s${dia}-${estado.tiradas ?? 0}-${m.madera.cod}`, madera: m.recurso, calidad: m.calidad, n: cant, listo: dia + dias };
  return {
    gasta: [gasto(m, cant)], horas: C.secar.horas, xp: 0, lotes: [],
    estado: { ...estado, secando: [...(estado.secando ?? []), lote] },
    log: `🌬️ Apilas ${cant} haz${cant === 1 ? '' : 'ces'} de ${m.madera.nombre} en el secadero: estará${cant === 1 ? '' : 'n'} seco${cant === 1 ? '' : 's'} el día ${lote.listo}.`,
  };
}

/** Lo seco del secadero pasa al Banco. → { estado, lotes, log } o { error } */
export function recogerSecado(estado, dia) {
  const listos = (estado.secando ?? []).filter((x) => x.listo <= dia);
  if (!listos.length) return { error: 'Todavía no hay madera seca.' };
  const lotes = listos.map((x) => ({ recurso: secaId(madera(x.madera)), calidad: x.calidad, n: x.n }));
  return {
    estado: { ...estado, secando: (estado.secando ?? []).filter((x) => x.listo > dia) },
    lotes, horas: 0, xp: 0, gasta: [],
    log: `🌬️ Recoges del secadero: ${listos.map((x) => `${x.n} × ${madera(x.madera).nombre}`).join(', ')}.`,
  };
}

// ── Aserrar y cepillar ────────────────────────────────────────────────────

export const cdAserrar = (m) => C.aserrar.cdBase + C.aserrar.cdPorDureza * m.dureza;
export const cdCepillar = (m) => C.cepillar.cdBase + C.cepillar.cdPorDureza * m.dureza;
export const tablasPorHaz = (pj) => C.aserrar.tablas + (pj?.esp?.has('aserrador') ? 1 : 0);

/** Aserrar haces secos en tablas. */
export function aserrar({ character, pj, key, n = 1, seed }) {
  if (!pj.estaciones.has('caballetes')) return { error: 'Necesitas los caballetes.' };
  const m = porKey(character, key);
  if (m?.etapa !== 'seca') return { error: 'Elige madera seca para aserrar.' };
  const cant = clamp(Math.trunc(n) || 1, 1, C.aserrar.max);
  if (m.n < cant) return { error: `Sólo tienes ${m.n}.` };
  const herr = pj.herramientas.sierra;
  const aviso = avisoHerr(herr, m.madera);
  const tr = tiradaCon(pj, herr, pj.Bfuerza, cdAserrar(m.madera), seed, 'aserrar', { desventaja: Boolean(aviso) });
  const r = resultadoProceso(tr.t, m.calidad);
  const total = cant * tablasPorHaz(pj);
  const sale = r.pierdeMitad ? Math.floor(total / 2) : total;
  return {
    tirada: tr.t, inspUsada: tr.inspUsada, ...(tr.herramienta ? { herramienta: tr.herramienta } : {}),
    horas: C.aserrar.horas * cant, xp: C.xp.aserrar * cant, gasta: [gasto(m, cant)], aviso,
    lotes: sale ? [{ recurso: tablaId(m.madera), calidad: r.calidad, n: sale }] : [], arruinado: r.pierdeMitad,
    log: r.pierdeMitad ? `🪚 Se tuerce el corte: de ${total} tablas de ${m.madera.nombre} sacas ${sale}.` : `🪚 Aserras ${sale} tabla${sale === 1 ? '' : 's'} de ${m.madera.nombre} (${C.calidades[r.calidad].nombre.toLowerCase()}).`,
  };
}

/** Cepillar tablas aserradas. */
export function cepillar({ character, pj, key, n = 1, seed }) {
  const m = porKey(character, key);
  if (m?.etapa !== 'tabla') return { error: 'Elige tablas aserradas para cepillar.' };
  const cant = clamp(Math.trunc(n) || 1, 1, C.cepillar.max);
  if (m.n < cant) return { error: `Sólo tienes ${m.n}.` };
  const herr = pj.herramientas.garlopa;
  const aviso = avisoHerr(herr, m.madera);
  const tr = tiradaCon(pj, herr, pj.B, cdCepillar(m.madera), seed, 'cepillar', { desventaja: Boolean(aviso) });
  const r = resultadoProceso(tr.t, m.calidad, 5);
  const sale = r.pierdeMitad ? Math.floor(cant / 2) : cant;
  return {
    tirada: tr.t, inspUsada: tr.inspUsada, ...(tr.herramienta ? { herramienta: tr.herramienta } : {}),
    horas: C.cepillar.horas, xp: Math.ceil((C.xp.cepillar * cant) / 2), gasta: [gasto(m, cant)], aviso,
    lotes: sale ? [{ recurso: cepId(m.madera), calidad: r.calidad, n: sale }] : [], arruinado: r.pierdeMitad,
    log: r.pierdeMitad ? `🪒 La garlopa se clava: de ${cant} tablas salen ${sale} cepilladas.` : `🪒 Cepillas ${sale} tabla${sale === 1 ? '' : 's'} de ${m.madera.nombre} (${C.calidades[r.calidad].nombre.toLowerCase()}).`,
  };
}

// ── Ensamblar ─────────────────────────────────────────────────────────────

/** Elige las piezas de un patrón. `elegidos`: { [casilla]: key } → { usados } o { error } */
export function elegirPiezas(character, pat, elegidos = {}) {
  const disp = materialesDe(character).filter((x) => x.etapa !== 'obra').map((x) => ({ ...x }));
  const mapa = new Map(disp.map((x) => [x.key, x]));
  const usados = [];
  const faltan = [];
  pat.piezas.forEach((pz, i) => {
    let resta = pz.n;
    const pedido = mapa.get(elegidos?.[i]);
    const vale = (x) => x.tipos.includes(pz.tipo);
    // Lo pedido primero; después lo mejor que haya.
    // Tablas: primero la madera más barata que sirva (no se gasta el ébano en un taburete); después, la mejor calidad.
    const orden = (a, b) => (pz.tipo.startsWith('tabla') ? (a.madera?.precio ?? 0) - (b.madera?.precio ?? 0) : 0) || CAL.indexOf(b.calidad) - CAL.indexOf(a.calidad);
    const candidatos = [...(pedido && vale(pedido) ? [pedido] : []), ...disp.filter((x) => vale(x) && x !== pedido).sort(orden)];
    for (const x of candidatos) {
      if (resta <= 0) break;
      const n = Math.min(resta, x.n);
      if (n <= 0) continue;
      x.n -= n;
      resta -= n;
      usados.push({ ...x, n, slot: i });
    }
    if (resta > 0) faltan.push(`${resta} × ${C.tipos[pz.tipo].nombre.toLowerCase()}`);
  });
  return faltan.length ? { usados: [], error: `Faltan materiales: ${faltan.join(', ')}.` } : { usados };
}

/** La madera de la obra: la de la que más tablas lleva. */
export function maderaPrincipal(usados) {
  const cuenta = new Map();
  for (const u of usados) if (u.etapa === 'cep') cuenta.set(u.madera.cod, (cuenta.get(u.madera.cod) ?? 0) + u.n);
  const [cod] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  return cod ? maderaPorCod(cod) : null;
}

function puntosCalidad(usados) {
  const n = usados.reduce((t, u) => t + u.n, 0);
  return n ? Math.round(usados.reduce((t, u) => t + (PUNTOS[u.calidad] ?? 0) * u.n, 0) / n) : 0;
}
function puntosTirada(t) {
  if (t.natural === 20) return C.puntos.natural20;
  if (!t.exito) return C.puntos.fallo;
  if (t.margen >= 10) return C.puntos.margen10;
  if (t.margen >= 5) return C.puntos.margen5;
  return 0;
}
function bonoEspecialidad(pj, pat) {
  let b = 0;
  if (pj.esp?.has('ebanista') && pat.categoria === 'mueble') b += 1;
  if (pj.esp?.has('arquero') && pat.arco) b += 1;
  return b;
}
export const xpPatron = (pat) => C.xp.base + C.xp.porNivel * pat.maestria;

/** Lo que bloquea ensamblar ese patrón (o ''). */
export function motivoPatron(character, pj, patronId, elegidos = {}) {
  const pat = patron(patronId);
  if (!pat || !pj.patrones.some((p) => p.id === pat.id)) return 'No conoces ese patrón.';
  if (pat.torno && !pj.estaciones.has('torno')) return 'Esta pieza pasa por el torno: cómpralo o alquílalo en el Mercado.';
  return elegirPiezas(character, pat, elegidos).error ?? '';
}

/**
 * Ensambla una obra. → { obra, calidad, lotes, gasta, tirada, horas, xp, log, arruinado, herramienta? } o { error }
 *   elegidos: { [casilla]: key } · bono: lo que dio el minijuego de encaje (−1 a +3)
 */
export function ensamblar({ character, pj, patronId, elegidos = {}, bono = 0, seed }) {
  const motivo = motivoPatron(character, pj, patronId, elegidos);
  if (motivo) return { error: motivo };
  const pat = patron(patronId);
  const ing = elegirPiezas(character, pat, elegidos);
  const m = maderaPrincipal(ing.usados);
  if (!m) return { error: 'La obra necesita al menos una tabla cepillada.' };
  const gubias = pj.herramientas.gubias;
  const sinGubias = pat.talla && gubias.index < 0;
  const tr = tiradaCon(pj, pat.talla ? gubias : null, pj.B + clamp(Math.trunc(bono) || 0, -1, 3), pat.cd, `${seed}:${pat.id}`, 'ensamblar', {
    ventaja: Boolean(pat.torno && pj.esp?.has('tornero')), desventaja: Boolean(sinGubias),
  });
  const gasta = ing.usados.map((u) => gasto(u, u.n));
  const base = { gasta, tirada: tr.t, horas: pat.horas, inspUsada: tr.inspUsada, usados: ing.usados, bono, ...(tr.herramienta ? { herramienta: tr.herramienta } : {}) };
  if (arruina(tr.t)) return { ...base, arruinado: true, lotes: [], xp: Math.ceil(xpPatron(pat) / 2), log: `🔨 Se raja una pieza al encajarla: ${pat.nombre.toLowerCase()} de ${m.nombre} queda inservible.` };
  const idx = clamp(1 + puntosCalidad(ing.usados) + puntosTirada(tr.t) + bonoEspecialidad(pj, pat), 0, CALIDADES_OBRA.length - 1);
  const calidad = CALIDADES_OBRA[idx].id;
  const x = { patron: pat.id, madera: m.cod, acabado: null };
  return {
    ...base, arruinado: false, calidad, obra: x, lotes: [{ recurso: obraId(x), calidad, n: 1 }], xp: xpPatron(pat),
    log: `${pat.icono} Ensamblas ${nombreObra({ patron: pat, madera: m, calidad })}.${sinGubias ? ' (Sin gubias: con desventaja.)' : ''}`,
  };
}

// ── Acabar ────────────────────────────────────────────────────────────────

/** Da el acabado a una obra del Banco. → { lotes, gasta, tirada, horas, xp, log } o { error } */
export function acabar({ character, pj, obraKey, acabadoKey, seed }) {
  const mats = materialesDe(character);
  const o = mats.find((x) => x.key === obraKey);
  if (o?.etapa !== 'obra') return { error: 'Elige una obra del Banco.' };
  if (o.obra.acabado) return { error: 'Esa obra ya tiene su acabado.' };
  const a = mats.find((x) => x.key === acabadoKey);
  if (!a?.acabado) return { error: 'Elige con qué darle el acabado.' };
  const tr = tiradaCon(pj, null, pj.B, C.acabar.cd, `${seed}:${o.recurso}`, 'acabar');
  const info = acabado(a.acabado);
  const base = { tirada: tr.t, inspUsada: tr.inspUsada, horas: C.acabar.horas, xp: C.xp.acabar };
  if (tr.t.natural === 1) return { ...base, gasta: [gasto(a, 1)], lotes: [], arruinado: true, log: `${info.icono} Se te vuelca ${info.nombre.toLowerCase()}: la obra queda como estaba y el material se pierde.` };
  if (!tr.t.exito) return { ...base, gasta: [], lotes: [], arruinado: true, log: `${info.icono} No te queda parejo: lo lijas y lo dejas para otro momento (no se gasta nada).` };
  const nueva = obraId({ patron: o.obra.patron.id, madera: o.obra.madera.cod, acabado: a.acabado });
  return {
    ...base, arruinado: false, gasta: [gasto(o, 1), gasto(a, 1)], lotes: [{ recurso: nueva, calidad: o.calidad, n: 1 }],
    log: `${info.icono} Das ${info.nombre.toLowerCase()} a ${nombreObra({ ...o.obra, calidad: o.calidad }).replace(/ \(.*\)$/, '').toLowerCase()}.`,
  };
}

/** ¿Sirve esta madera (del Leñador) para la Carpintería? */
export const esMadera = (recurso) => Boolean(madera(recurso)) && LENA.recurso(recurso)?.categoria !== 'lena';
export { sirveTabla, tiposTabla };
