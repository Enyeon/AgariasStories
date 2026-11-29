/**
 * Minar Yo: la Veta. Una escena corta de «presionar la suerte».
 *
 *   1. Prospección (1 hora): revela de 1 a 3 frentes; cuanto mejor la tirada,
 *      más información.
 *   2. Excavar: cada ronda es 1 hora. Al empezar, el riesgo del frente puede
 *      traer un evento; después, una acción (golpe controlado, golpe fuerte,
 *      leer la roca, apuntalar o retirarse).
 *   3. Núcleo: al bajar las reservas a la mitad queda expuesto; es la única
 *      fuente de calidad Excepcional.
 *   4. Derrumbe (Estabilidad 0): daño, y la veta queda sellada.
 *
 * Todo es puro: recibe el estado y devuelve otro. Las tiradas usan semillas
 * (escena, ronda, propósito), así que recargar no cambia nada.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { MUESCAS_MAX } from '../core/herramienta.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { MINERIA as M, estrato, siguienteEstrato, mineral, mineralDeLista, perfil as perfilDef, rasgo as rasgoDef } from './datos.js';

const PELIGROSOS = M.rasgos.filter((r) => r.peligro).map((r) => r.id);
const BANDAS = M.prospeccion;
const TODO = ['perfil', 'mineral', 'reservas', 'rasgo', 'exacto'];

// ── Pisos y frentes ───────────────────────────────────────────────────────

/** Vetas de un piso (1d4 la primera vez que se explora). */
export function pisoDe(estado, piso, seedPj) {
  const p = estado?.pisos?.[piso];
  if (p) return p;
  return { total: dados('vetas', seedPj, piso).d(4), descubiertas: 0, frentes: [] };
}

/** Un frente nuevo. `r` = dados; `especial` = { madre, minimo: 'profunda' }. */
export function generarFrente(r, est, piso, pj, { madre = false, minimo = null, id } = {}) {
  let tirada = r.d(6);
  if (minimo === 'profunda' && tirada < 3) tirada = 3 + r.d(3) - 1; // profunda o mejor
  let perfil = tirada <= 2 ? 'segura' : tirada <= 4 ? 'profunda' : tirada === 5 ? 'peligrosa' : null;
  let oculto = false;
  let fuente = est;
  if (!perfil) {
    oculto = true;
    const s = r.d(6);
    perfil = s <= 2 ? 'segura' : s <= 4 ? 'profunda' : 'peligrosa';
    // Con 1–2, el mineral es de la lista del estrato siguiente: riesgo tentador.
    if (r.d(6) <= 2) fuente = siguienteEstrato(est.id) ?? est;
  }
  const mineralId = mineralDeLista(fuente, r.d(6), r);
  let rasgo = M.rasgos[r.d(8) - 1].id;
  if (perfil === 'peligrosa' && !PELIGROSOS.includes(rasgo)) rasgo = PELIGROSOS[r.d(PELIGROSOS.length) - 1];
  const pd = perfilDef(perfil);
  const reservas = r.roll(pd.reservas) * (madre ? 2 : 1);
  let nucleo = r.roll(pd.nucleo) + (rasgo === 'geoda' ? 2 : 0);
  if (pj?.esp?.has('gemologo') && mineral(mineralId)?.categoria === 'gema') nucleo += r.d(4);
  if (pj?.esp?.has('zahori')) nucleo += 1;
  return {
    id: id ?? `f${r.d(1e9).toString(36)}`,
    estrato: est.id, piso, perfil, oculto, mineral: mineralId, rasgo,
    reservasIniciales: reservas, reservas,
    estabilidadInicial: pd.estabilidad, estabilidad: pd.estabilidad,
    riesgo: pd.riesgo, nucleoInicial: nucleo, nucleo,
    madre, sellada: false, trabajada: false, revela: ['perfil'],
  };
}

/** Reservas aproximadas, como las ve quien prospecta. */
export const reservasAprox = (n) => (n <= 8 ? 'poca' : n <= 14 ? 'buena' : 'grande');

// ── Escena ────────────────────────────────────────────────────────────────

function nuevaEscena({ seed, estrato: est, piso, dia, horasBase, practica }) {
  return {
    id: `e${seed.length}${Math.abs([...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`,
    seed, practica: practica === true, fase: 'eleccion', estrato: est.id, piso, dia, ronda: 0, horas: 0, horasBase: horasBase ?? 0,
    prospeccion: null, frentes: [], frente: null, extraido: [], dano: 0, envenenado: null, ventajas: 0,
    instinto: { usado: false, opciones: [], correcta: 0, elegida: null, extra: false },
    barreneroUsado: false, agotado: false, presagio: null, muescas: 0, rota: false, gastoCp: 0, entibos: 0,
    nucleoExtraido: 0, golpes: 0, nuevosFrentes: [], log: [], fin: null,
  };
}

/**
 * Prospección de un piso: 1 hora. Devuelve { estado, escena } o { error }.
 * `intento`: cuántas veces se prospectó hoy este piso (CD +2 cada una).
 */
export function prospectar({ estado, pj, estratoId, piso, seedPj, dia, horasBase = 0, agotado = false, practica = false }) {
  const est = estrato(estratoId);
  if (!est || piso < est.pisos[0] || piso > est.pisos[1]) return { error: 'Ese piso no pertenece a ese estrato.' };
  const info = practica ? { total: 3, descubiertas: 0, frentes: [] } : pisoDe(estado, piso, seedPj);
  const intento = practica ? 0 : intentosHoy(info, dia);
  const libres = Math.max(0, info.total - info.descubiertas);
  if (!libres) return { error: 'No quedan vetas por descubrir en este piso. Retoma un frente conocido o baja a otro piso.' };
  const seed = `${seedPj}:${dia}:${piso}:${intento}${practica ? ':practica' : ''}`;
  const r = dados(seed, 'prospeccion');
  const cd = est.cd + 2 * intento;
  const t = pruebaPj(r, practica ? null : pj, null, pj.prospeccion.valor, cd, { ventaja: pj.ventajaProspeccion, desventaja: agotado || pj.ilum?.modo === 'oscuras' });
  const banda = t.natural === 20 ? 'natural20' : t.margen >= 5 ? 'exito5' : t.exito ? 'exito' : 'fallo';
  const b = BANDAS[banda];
  const n = Math.min(libres, b.frentes + (pj.esp?.has('prospector') ? 1 : 0));
  const frentes = [];
  for (let i = 0; i < n; i += 1) {
    const f = generarFrente(dados(seed, 'frente', i), est, piso, pj, { madre: Boolean(b.vetaMadre) && i === 0, id: `f${dados(seed, 'id', i).d(1e9).toString(36)}` });
    f.revela = [...b.revela];
    frentes.push(f);
  }
  const escena = nuevaEscena({ seed, estrato: est, piso, dia, horasBase, practica });
  escena.horas = 1;
  escena.prospeccion = { tirada: t, banda };
  if (t.inspirada) escena.inspUsada = true;
  escena.frentes = frentes;
  escena.agotado = agotado;
  escena.log.push({ ronda: 0, tipo: 'prospeccion', tirada: t, texto: textoProspeccion(banda, n) });
  if (practica) return { estado, escena };
  const pisos = { ...(estado?.pisos ?? {}) };
  pisos[piso] = { total: info.total, descubiertas: info.descubiertas + n, frentes: [...info.frentes, ...frentes].slice(-10), hoy: { dia, n: intento + 1 } };
  return { estado: { ...(estado ?? {}), pisos }, escena };
}

/** Prospecciones ya hechas hoy en este piso (cada una sube la CD en 2). */
export const intentosHoy = (info, dia) => (info?.hoy?.dia === dia ? info.hoy.n : 0);

function textoProspeccion(banda, n) {
  const que = n === 1 ? 'un frente' : `${n} frentes`;
  return {
    fallo: `La roca apenas habla: encuentras ${que}, sin mucha información.`,
    exito: `Lees bien la galería: ${que}, con una idea de sus reservas.`,
    exito5: `Prospección excelente: ${que}, con sus rasgos a la vista.`,
    natural20: `¡Instinto perfecto! ${que}, y uno es una veta madre.`,
  }[banda];
}

/** Elegir un frente (de la prospección o uno conocido del piso) y empezar a excavar. */
export function elegirFrente(escena, frente, pj, { desescombrar = false } = {}) {
  const e = structuredClone(escena);
  const f = structuredClone(frente);
  f.oculto = false;
  f.revela = TODO;
  if (desescombrar && f.sellada) {
    f.sellada = false;
    f.estabilidad = f.estabilidadInicial;
    e.horas += HORAS_DIA;
    e.log.push({ ronda: e.ronda, tipo: 'desescombro', texto: 'Una jornada entera apartando escombros: la galería vuelve a estar abierta.' });
  }
  if (!f.trabajada && f.rasgo === 'falla') f.estabilidad = Math.max(1, f.estabilidad - 1);
  e.frente = f;
  e.fase = 'excavando';
  e.frentes = [];
  const pool = [...M.instinto];
  const r = dados(e.seed, 'instinto', f.id);
  const opciones = [];
  while (opciones.length < 3 && pool.length) opciones.push(pool.splice(r.d(pool.length) - 1, 1)[0]);
  e.instinto = { usado: false, opciones, correcta: r.d(3) - 1, elegida: null, extra: false };
  e.log.push({ ronda: e.ronda, tipo: 'frente', texto: `Empiezas a excavar ${f.madre ? 'una veta madre' : 'el frente'} de ${mineral(f.mineral)?.nombre ?? f.mineral}${f.rasgo !== 'limpia' ? ` (${rasgoDef(f.rasgo).nombre})` : ''}.` });
  return e;
}

/** Escena para retomar un frente conocido (sin prospectar). */
export function retomar({ frente, pj, seedPj, dia, horasBase = 0, agotado = false, desescombrar = false }) {
  const est = estrato(frente.estrato);
  const seed = `${seedPj}:${dia}:${frente.id}:${frente.reservas}:${frente.nucleo}`;
  const e = nuevaEscena({ seed, estrato: est, piso: frente.piso, dia, horasBase, practica: false });
  e.agotado = agotado;
  return elegirFrente(e, frente, pj, { desescombrar });
}

// ── Excavar ───────────────────────────────────────────────────────────────

export const nucleoVisible = (e, pj) => Boolean(e.frente) && (pj?.esp?.has('zahori') || e.frente.reservas <= Math.floor(e.frente.reservasIniciales / 2));
export const cdDe = (e) => estrato(e.frente.estrato).cd + (e.frente.rasgo === 'roca-dura' ? 2 : 0);
const herramienta = (e, pj) => (e.rota ? M.herramientas[0] : pj.herramienta);
export const sobreDureza = (e, pj) => estrato(e.frente.estrato).n > herramienta(e, pj).dureza;

/** ¿Habrá evento en esta ronda? (lo usa también el presagio de «leer la roca») */
export function eventoDeRonda(e, ronda) {
  const r = dados(e.seed, 'riesgo', ronda);
  const hay = r.d(6) <= e.frente.riesgo;
  return hay ? dados(e.seed, 'evento', ronda).d(8) : 0;
}

/** Acciones disponibles ahora → { accion: { ok, razon } } */
export function acciones(e, pj) {
  const f = e.frente;
  const horasHoy = e.horasBase + e.horas;
  const sinHoras = !e.practica && horasHoy >= HORAS_MAX;
  const veta = f && (f.reservas > 0 || (nucleoVisible(e, pj) && f.nucleo > 0));
  const coste = M.entibo.precioPc;
  const puedePagar = e.practica || pj.dineroCp - e.gastoCp >= coste;
  const maxEst = f ? f.estabilidadInicial + 1 : 0;
  return {
    controlado: { ok: !sinHoras && veta, razon: sinHoras ? 'No te quedan fuerzas por hoy.' : '' },
    fuerte: { ok: !sinHoras && veta, razon: sinHoras ? 'No te quedan fuerzas por hoy.' : '' },
    leer: { ok: !sinHoras, razon: sinHoras ? 'No te quedan fuerzas por hoy.' : '' },
    apuntalar: { ok: !sinHoras && f && f.estabilidad < maxEst && puedePagar, razon: !puedePagar ? 'No te alcanza para un entibo.' : f && f.estabilidad >= maxEst ? 'La galería ya está todo lo firme que puede estar.' : '' },
    instinto: { ok: !e.instinto.usado, razon: e.instinto.usado ? 'Ya seguiste tu instinto en esta veta.' : '' },
    retirarse: { ok: true, razon: '' },
  };
}

/**
 * Una acción. `accion`: controlado | fuerte | leer | apuntalar | retirarse | instinto.
 * opts: { objetivo: 'veta'|'nucleo', eleccion (índice del instinto) }
 */
export function actuar(escena, accion, pj, { objetivo = 'veta', eleccion = 0 } = {}) {
  const e = structuredClone(escena);
  if (e.fase !== 'excavando' || e.fin) return e;
  const f = e.frente;
  const est = estrato(f.estrato);
  const E = est.n;
  const log = (tipo, texto, extra = {}) => e.log.push({ ronda: e.ronda, tipo, texto, ...extra });

  if (accion === 'retirarse') return terminar(e, 'retirada', pj);
  if (accion === 'instinto') {
    if (e.instinto.usado) return e;
    const i = Math.max(0, Math.min(2, Math.trunc(eleccion)));
    e.instinto.usado = true;
    e.instinto.elegida = i;
    e.instinto.extra = i === e.instinto.correcta;
    e.ventajas = Math.max(e.ventajas, 1);
    log('instinto', e.instinto.extra
      ? `Sigues tu instinto: «${e.instinto.opciones[i]}». ¡Era por ahí! Ventaja y +1 carga en tu próximo golpe.`
      : `Sigues tu instinto: «${e.instinto.opciones[i]}». Tienes ventaja en tu próximo golpe.`, { bueno: true });
    return e;
  }
  if (!acciones(e, pj)[accion]?.ok) return e;

  // Una hora más.
  e.ronda += 1;
  e.horas += 1;
  const r = dados(e.seed, 'accion', e.ronda, accion, objetivo);
  const horasHoy = e.horasBase + e.horas;
  if (!e.practica && horasHoy > HORAS_DIA && !e.agotado) {
    const t = dados(e.seed, 'cansancio', e.ronda).prueba(pj.salvacion.constitucion, 10 + (horasHoy - HORAS_DIA));
    if (!t.exito) {
      e.agotado = true;
      log('cansancio', 'Llevas demasiadas horas: el cansancio te pesa (desventaja hasta mañana).', { tirada: t, malo: true });
    } else log('cansancio', 'Fuerzas la jornada y aguantas.', { tirada: t });
  }

  // Evento de la ronda.
  let pierdeHora = false;
  const ev = eventoDeRonda(e, e.ronda);
  if (ev) {
    pierdeHora = resolverEvento(e, ev, pj, E, log);
    if (e.fin) return e;
  }
  if (e.presagio && e.presagio.ronda < e.ronda) e.presagio = null;
  if (comprobarFin(e, pj)) return e;
  if (pierdeHora) return e;

  const malas = { desventaja: e.agotado || (e.envenenado !== null && e.envenenado >= e.ronda) };
  if (accion === 'controlado' || accion === 'fuerte') golpe(e, accion, pj, r, objetivo, malas, log);
  else if (accion === 'leer') leer(e, pj, r, malas, log);
  else if (accion === 'apuntalar') apuntalar(e, pj, r, log);
  comprobarFin(e, pj);
  return e;
}

function resolverEvento(e, ev, pj, E, log) {
  const f = e.frente;
  const est = estrato(f.estrato);
  const tipo = ev === 4 && f.rasgo === 'madriguera' ? 'criatura' : M.eventos[ev - 1].id;
  const r = dados(e.seed, 'resolver', e.ronda);
  const nombre = M.eventos.find((x) => x.id === tipo)?.nombre ?? tipo;
  switch (tipo) {
    case 'filtracion':
      f.estabilidad -= 1;
      log('evento', `${nombre}: el agua empapa los entibos (Estabilidad −1)${f.rasgo === 'filtracion' ? ' y pierdes la hora achicando agua' : ''}.`, { malo: true });
      return f.rasgo === 'filtracion';
    case 'gas':
      if (f.rasgo === 'gas') {
        const t = r.prueba(pj.salvacion.destreza, est.cd, { ventaja: pj.ventajaSalvRoca });
        const d = r.roll(`${2 * E}d6`);
        const dano = t.exito ? Math.floor(d / 2) : d;
        e.dano += dano;
        log('evento', `¡La bolsa de gas explota! ${dano} de daño de fuego.`, { tirada: t, malo: true });
      } else {
        const t = r.prueba(pj.salvacion.constitucion, est.cd);
        if (!t.exito) e.envenenado = e.ronda;
        log('evento', t.exito ? `${nombre}: contienes la respiración a tiempo.` : `${nombre}: te mareas (envenenado durante esta hora).`, { tirada: t, malo: !t.exito });
      }
      return false;
    case 'criatura': {
      const t = r.prueba(pj.sigilo.valor, est.cd);
      if (t.exito) { log('evento', `Algo se mueve en la oscuridad… consigues evitarlo (${pj.sigilo.fuente}).`, { tirada: t }); return false; }
      const dano = r.roll(`1d6`) * E;
      e.dano += dano;
      log('evento', `¡Una criatura del estrato te ataca! ${dano} de daño y pierdes la hora.`, { tirada: t, malo: true });
      return true;
    }
    case 'desprendimiento': {
      const t = r.prueba(pj.salvacion.destreza, est.cd, { ventaja: pj.ventajaSalvRoca });
      f.estabilidad -= 1;
      if (!t.exito) {
        const dano = r.roll('1d6') * E;
        e.dano += dano;
        log('evento', `${nombre}: te alcanzan las piedras (${dano} de daño). Estabilidad −1.`, { tirada: t, malo: true });
      } else log('evento', `${nombre}: te apartas a tiempo. Estabilidad −1.`, { tirada: t, malo: true });
      return false;
    }
    case 'mella':
      mella(e, pj, log);
      return false;
    case 'eco': {
      const nf = generarFrente(dados(e.seed, 'eco', e.ronda), estrato(f.estrato), f.piso, null, { id: `f${dados(e.seed, 'eco-id', e.ronda).d(1e9).toString(36)}` });
      nf.revela = ['perfil', 'mineral'];
      e.nuevosFrentes.push(nf);
      log('evento', `${nombre}: se oye otra veta detrás de la roca (${mineral(nf.mineral)?.nombre}). Queda anotada en este piso.`, { bueno: true });
      return false;
    }
    case 'geoda': {
      const sig = siguienteEstrato(f.estrato) ?? estrato(f.estrato);
      const gemas = sig.lista.filter((id) => mineral(id)?.categoria === 'gema');
      const gema = gemas.length ? gemas[r.d(gemas.length) - 1] : 'cristal-sombra';
      e.extraido.push({ recurso: gema, calidad: 'comun', n: 1 });
      log('evento', `${nombre}: ¡una geoda se abre! +1 carga de ${mineral(gema)?.nombre}.`, { bueno: true, lotes: [{ recurso: gema, calidad: 'comun', n: 1 }] });
      return false;
    }
    case 'ensancha': {
      const mas = r.d(6);
      f.reservas += mas;
      log('evento', `${nombre}: +${mas} reservas.`, { bueno: true });
      return false;
    }
    default:
      return false;
  }
}

/** Una muesca en el pico (las improvisadas no se desgastan). Con MUESCAS_MAX, se rompe. */
function mella(e, pj, log, motivo = '') {
  if (e.rota || pj.herramienta.id === 'improvisada') return;
  e.muescas = Math.min(MUESCAS_MAX, e.muescas + 1);
  e.rota = pj.herramienta.muescas + e.muescas >= MUESCAS_MAX;
  log('herramienta', e.rota ? `${motivo}Tu pico se parte: sigues con lo que tengas a mano.` : `${motivo}Tu pico gana una muesca (${pj.herramienta.muescas + e.muescas}/${MUESCAS_MAX}).`, { malo: true });
}

function golpe(e, tipo, pj, r, objetivo, malas, log) {
  const f = e.frente;
  const H = herramienta(e, pj).bono;
  const alNucleo = (objetivo === 'nucleo' || f.reservas <= 0) && nucleoVisible(e, pj) && f.nucleo > 0;
  const ventaja = e.ventajas > 0;
  if (ventaja) e.ventajas -= 1;
  const t = pruebaPj(r, e.practica ? null : pj, e, pj.B, cdDe(e), { ventaja, desventaja: malas.desventaja });
  e.golpes += 1;
  f.trabajada = true;
  const fuerte = tipo === 'fuerte';
  const blanda = sobreDureza(e, pj); // la roca supera la dureza del pico: rinde la mitad
  // Pifia: el pico gana una muesca (ya no se parte de golpe, ni en roca dura).
  if (t.natural === 1 && pj.herramienta.id !== 'improvisada' && !e.rota) mella(e, pj, log, blanda ? 'Pifia contra roca demasiado dura. ' : 'Pifia. ');
  const extra = e.instinto.extra && e.instinto.elegida !== null && !e.instinto.cobrado ? 1 : 0;
  if (extra) e.instinto.cobrado = true;
  if (t.exito) {
    let n = Math.max(1, r.d(4) + H);
    if (fuerte) n = Math.ceil(n * 1.5) + pj.golpeFuerteExtra;
    if (f.rasgo === 'roca-dura') n += 1;
    n += extra;
    if (blanda) n = Math.max(1, Math.floor(n / 2));
    if (alNucleo) {
      n = Math.min(n, f.nucleo);
      f.nucleo -= n;
      e.nucleoExtraido += n;
      e.extraido.push({ recurso: f.mineral, calidad: 'excepcional', n });
      log('golpe', `${fuerte ? 'Golpe fuerte' : 'Golpe'} al núcleo: ¡${n} ${n === 1 ? 'carga Excepcional' : 'cargas Excepcionales'}!`, { tirada: t, bueno: true, lotes: [{ recurso: f.mineral, calidad: 'excepcional', n }] });
    } else {
      n = Math.min(n, f.reservas);
      f.reservas -= n;
      const cal = t.natural === 20 || t.margen >= 5 ? 'fina' : 'comun';
      e.extraido.push({ recurso: f.mineral, calidad: cal, n });
      log('golpe', `${fuerte ? 'Golpe fuerte' : 'Golpe controlado'}: ${n} ${n === 1 ? 'carga' : 'cargas'} ${cal === 'fina' ? 'Finas' : 'Comunes'}.`, { tirada: t, bueno: true, lotes: [{ recurso: f.mineral, calidad: cal, n }] });
      if (!e.nucleoVisto && nucleoVisible(e, pj) && f.nucleo > 0) {
        e.nucleoVisto = true;
        log('nucleo', '✦ ¡El núcleo de la veta queda expuesto! Brilla en lo hondo de la galería.', { bueno: true });
      }
    }
    return;
  }
  // Fallo.
  if (alNucleo) {
    f.nucleo = Math.max(0, f.nucleo - 1);
    if (fuerte) f.estabilidad -= 1;
    log('golpe', `Fallas sobre el núcleo: una carga se pierde en esquirlas${fuerte ? ' y la galería tiembla (Estabilidad −1)' : ''}.`, { tirada: t, malo: true });
    return;
  }
  if (fuerte) {
    if (pj.esp?.has('barrenero') && !e.barreneroUsado) {
      e.barreneroUsado = true;
      log('golpe', 'Golpe fuerte fallido, pero tu oficio de barrenero evita que la galería se resienta.', { tirada: t });
    } else {
      f.estabilidad -= 1;
      log('golpe', 'Golpe fuerte fallido: la roca cruje (Estabilidad −1).', { tirada: t, malo: true });
    }
    return;
  }
  if (f.reservas > 0) {
    f.reservas -= 1;
    e.extraido.push({ recurso: f.mineral, calidad: 'pobre', n: 1 });
  }
  if (t.natural === 1) f.estabilidad -= 1;
  log('golpe', `Golpe torpe: 1 carga Pobre${t.natural === 1 ? ' y la galería se resiente (Estabilidad −1)' : ''}.`, { tirada: t, malo: t.natural === 1, lotes: [{ recurso: f.mineral, calidad: 'pobre', n: 1 }] });
}

function leer(e, pj, r, malas, log) {
  const f = e.frente;
  const t = pruebaPj(r, e.practica ? null : pj, e, pj.prospeccion.valor, cdDe(e), { ventaja: pj.ventajaLeer, desventaja: malas.desventaja || pj.ilum?.modo === 'oscuras' });
  if (!t.exito) { log('leer', 'La roca no te dice nada esta vez.', { tirada: t }); return; }
  e.ventajas = 2;
  if (t.margen >= 5) {
    const mas = r.d(4);
    f.reservas += mas;
    const sig = eventoDeRonda(e, e.ronda + 1);
    e.presagio = { ronda: e.ronda + 1, evento: Boolean(sig) };
    log('leer', `Lees la roca a la perfección: ventaja en tus 2 próximos golpes, +${mas} reservas y presientes que la próxima hora ${sig ? 'traerá problemas' : 'será tranquila'}.`, { tirada: t, bueno: true });
  } else log('leer', 'Encuentras las líneas de la veta: ventaja en tus 2 próximos golpes.', { tirada: t, bueno: true });
}

function apuntalar(e, pj, r, log) {
  const f = e.frente;
  const max = f.estabilidadInicial + 1;
  if (!e.practica) { e.gastoCp += M.entibo.precioPc; e.entibos += 1; }
  if (pj.esp?.has('entibador')) {
    f.estabilidad = Math.min(max, f.estabilidad + 2);
    log('apuntalar', 'Colocas el entibo como un maestro entibador: Estabilidad +2.', { bueno: true });
    return;
  }
  const t = r.prueba(pj.apuntalar.valor, 10);
  if (t.exito) { f.estabilidad = Math.min(max, f.estabilidad + 1); log('apuntalar', 'El entibo encaja firme: Estabilidad +1.', { tirada: t, bueno: true }); }
  else log('apuntalar', 'El entibo resbala y se astilla: lo pierdes.', { tirada: t, malo: true });
}

function comprobarFin(e, pj) {
  const f = e.frente;
  if (f.estabilidad <= 0) {
    const est = estrato(f.estrato);
    const r = dados(e.seed, 'derrumbe', e.ronda);
    const t = r.prueba(pj.salvacion.destreza, est.cd, { ventaja: pj.ventajaSalvRoca });
    const d = r.roll(`${est.n}d10`);
    const dano = t.exito ? Math.floor(d / 2) : d;
    e.dano += dano;
    f.estabilidad = 0;
    f.sellada = true;
    e.log.push({ ronda: e.ronda, tipo: 'derrumbe', texto: `¡DERRUMBE! La galería se viene abajo: ${dano} de daño. Conservas lo extraído; la veta queda sellada.`, tirada: t, malo: true });
    terminar(e, 'derrumbe', pj);
    return true;
  }
  if (!e.practica && pj.hp.actual - e.dano <= 0) {
    e.log.push({ ronda: e.ronda, tipo: 'inconsciente', texto: 'Caes inconsciente. Te sacan de la galería con lo que llevabas encima.', malo: true });
    terminar(e, 'inconsciente', pj);
    return true;
  }
  if (f.reservas <= 0 && f.nucleo <= 0) {
    e.log.push({ ronda: e.ronda, tipo: 'agotada', texto: 'La veta está agotada: no queda ni una esquirla.', bueno: true });
    if (f.rasgo === 'ramificada') {
      const nf = generarFrente(dados(e.seed, 'rama'), estrato(f.estrato), f.piso, pj, { id: `f${dados(e.seed, 'rama-id').d(1e9).toString(36)}` });
      nf.revela = ['perfil', 'mineral', 'reservas'];
      e.nuevosFrentes.push(nf);
      e.log.push({ ronda: e.ronda, tipo: 'evento', texto: `La veta se ramifica: aparece un frente nuevo de ${mineral(nf.mineral)?.nombre}.`, bueno: true });
    }
    terminar(e, 'agotada', pj);
    return true;
  }
  return false;
}

function terminar(e, motivo) {
  e.fase = 'fin';
  e.fin = { motivo };
  return e;
}

/**
 * Lo que deja la escena → { lotes, xp, dano, horas, gastoCp, muescas, frente
 * (actualizado; null si se agotó), nuevosFrentes, motivo }.
 */
export function resultado(e) {
  const est = estrato(e.estrato);
  const lotes = agrupar(e.extraido);
  const agotada = e.fin?.motivo === 'agotada';
  let xp = 0;
  if (!e.practica && e.golpes > 0) {
    xp = M.xp.vetaBase + M.xp.vetaPorEstrato * est.n;
    if (e.nucleoExtraido > 0) xp += M.xp.nucleo;
    if (agotada) xp += M.xp.agotada;
  }
  return {
    lotes, xp, dano: e.practica ? 0 : e.dano, horas: e.practica ? 0 : e.horas, gastoCp: e.practica ? 0 : e.gastoCp,
    muescas: e.practica ? 0 : e.muescas,
    frente: e.frente && !agotada ? e.frente : null,
    frenteId: e.frente?.id ?? null,
    nuevosFrentes: e.nuevosFrentes,
    motivo: e.fin?.motivo ?? 'retirada',
  };
}

/** Lleva el resultado a los pisos: actualiza o quita el frente y añade los nuevos. */
export function aplicarAPisos(estado, e) {
  if (e.practica) return estado;
  const res = resultado(e);
  const pisos = { ...(estado?.pisos ?? {}) };
  const p = pisos[e.piso] ?? { total: 0, descubiertas: 0, frentes: [] };
  let frentes = p.frentes.filter((f) => f.id !== res.frenteId);
  if (res.frente) frentes = [res.frente, ...frentes];
  frentes = [...frentes, ...res.nuevosFrentes].slice(0, 10);
  pisos[e.piso] = { ...p, total: p.total + res.nuevosFrentes.length, descubiertas: p.descubiertas + res.nuevosFrentes.length, frentes };
  return { ...(estado ?? {}), pisos };
}

/** Frentes conocidos del piso (para retomarlos). */
export const frentesDelPiso = (estado, piso) => estado?.pisos?.[piso]?.frentes ?? [];

/** Anota en su piso un frente encontrado fuera de la Veta (p. ej. el indicio de una jornada). */
export function anotarFrente(estado, frente) {
  if (!frente) return estado;
  const pisos = { ...(estado?.pisos ?? {}) };
  const p = pisos[frente.piso] ?? { total: 0, descubiertas: 0, frentes: [] };
  if (p.frentes.some((f) => f.id === frente.id)) return estado;
  pisos[frente.piso] = { ...p, total: p.total + 1, descubiertas: p.descubiertas + 1, frentes: [frente, ...p.frentes].slice(0, 10) };
  return { ...(estado ?? {}), pisos };
}
