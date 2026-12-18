/**
 * Pescar Yo: la salida de pesca. Una escena de tensión en dos tiempos.
 *
 *   1. Lanzar (1 hora): puede traer un evento de la zona; después, la picada
 *      (d20 + leer el agua contra la CD de la zona). Cuanto mejor la tirada,
 *      mayor el pez: Pequeño, Normal, Grande o Trofeo.
 *   2. La pelea (dentro de esa hora): el pez está a cierta distancia y tira
 *      del sedal. Recoger y tirar fuerte lo acercan pero tensan el sedal;
 *      aflojar lo cansa. Si la tensión supera lo que aguanta el sedal, se
 *      rompe y el pez se escapa. A distancia 0, capturado.
 *      Cada ronda el pez muestra qué hace (POSTURAS): corre, se queda quieto
 *      o sacude la cabeza. Leerlo es la clave: tirar cuando corre rompe el
 *      sedal; dar sedal cuando está quieto lo aleja; con el sedal flojo
 *      mientras sacude la cabeza, escupe el anzuelo.
 *
 * Todo es puro y con semilla (escena, ronda, propósito): recargar no cambia nada.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { MUESCAS_MAX } from '../core/herramienta.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { PESCA as P, zona as zonaDe, especie } from './datos.js';

const CAL_FUERZA = { pobre: -1, comun: 0, fina: 1, excepcional: 2 };

/** Lo que hace el pez esta ronda (se ve antes de elegir). */
export const POSTURAS = Object.freeze({
  corre: { nombre: 'Corre', icono: '💨', texto: 'Tira con fuerza: tirar ahora tensa mucho el sedal. Dale sedal para cansarlo.' },
  quieto: { nombre: 'Quieto', icono: '🪨', texto: 'Descansa: es el momento de recoger o tirar fuerte.' },
  sacude: { nombre: 'Sacude la cabeza', icono: '〰️', texto: 'Intenta soltarse: no dejes el sedal flojo.' },
  agotado: { nombre: 'Agotado', icono: '😮‍💨', texto: 'Ya no lucha: recógelo.' },
});

/** Siguiente postura del pez (los fuertes corren más). */
function nuevaPostura(p, r) {
  if (p.aguante <= 0) return 'agotado';
  const d = r.d(6) + (p.fuerza >= 4 ? 1 : 0);
  return d >= 5 ? 'corre' : d >= 3 ? 'sacude' : 'quieto';
}

export function nuevaSalida({ seed, zonaId, dia, horasBase = 0, agotado = false, practica = false }) {
  if (!zonaDe(zonaId)) return { error: 'Zona desconocida.' };
  return {
    id: `p${Math.abs([...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`,
    seed, practica: practica === true, fase: 'espera', zona: zonaId, dia, ronda: 0, horas: 0, horasBase,
    pez: null, capturas: [], pescadas: 0, perdidos: 0, trofeos: 0, dano: 0, agotado, muescas: 0, rota: false,
    bonoPicada: 0, ventajaPicada: false, log: [], fin: null, peces: [], objetos: [],
  };
}

/** En las zonas oscuras (el abismo), sin luz ni visión en la oscuridad la picada va a ciegas. */
export const necesitaLuz = (z, pj) => z.oscura === true && pj.ilum?.modo === 'oscuras';

/** Bonificador al pelear con el pez: B + el bono de la caña (si se rompió, la improvisada). */
export const bonoPelea = (e, pj) => pj.B + (e.rota ? P.herramientas[0].bono : pj.herramienta.bono);
/** ¿La zona supera la resistencia de la caña? (el sedal aguanta menos) */
export const sobreResistencia = (e, pj) => zonaDe(e.zona).n > (e.rota ? P.herramientas[0].resistencia : pj.resistencia);

/** Acciones disponibles → { accion: { ok, razon } } */
export function acciones(e) {
  const sinHoras = !e.practica && e.horasBase + e.horas >= HORAS_MAX;
  if (e.fase === 'espera') {
    return {
      lanzar: { ok: !sinHoras, razon: sinHoras ? 'No te quedan fuerzas por hoy.' : '' },
      volver: { ok: true, razon: '' },
    };
  }
  if (e.fase === 'pelea') {
    return {
      recoger: { ok: true, razon: '' },
      tirar: { ok: true, razon: '' },
      aflojar: { ok: e.pez.tension > 0 || e.pez.aguante > 0, razon: '' },
      cortar: { ok: true, razon: '' },
    };
  }
  return {};
}

/** Una acción: lanzar | volver | recoger | tirar | aflojar | cortar. */
export function actuar(escena, accion, pj) {
  const e = structuredClone(escena);
  if (e.fin) return e;
  const log = (tipo, texto, extra = {}) => e.log.push({ ronda: e.ronda, tipo, texto, ...extra });
  if (accion === 'volver' && e.fase === 'espera') return terminar(e, 'retirada');
  if (!acciones(e)[accion]?.ok) return e;
  if (e.fase === 'espera' && accion === 'lanzar') lanzar(e, pj, log);
  else if (e.fase === 'pelea') pelear(e, accion, pj, log);
  e.log = e.log.slice(-80);
  return e;
}

function mella(e, pj, log, motivo = '') {
  if (e.rota || pj.herramienta.id === 'improvisada') return;
  e.muescas = Math.min(MUESCAS_MAX, e.muescas + 1);
  e.rota = pj.herramienta.muescas + e.muescas >= MUESCAS_MAX;
  log('herramienta', e.rota ? `${motivo}Tu caña se parte: sigues con una improvisada.` : `${motivo}Tu caña gana una muesca (${pj.herramienta.muescas + e.muescas}/${MUESCAS_MAX}).`, { malo: true });
}

function lanzar(e, pj, log) {
  const z = zonaDe(e.zona);
  e.ronda += 1;
  e.horas += 1;
  const horasHoy = e.horasBase + e.horas;
  if (!e.practica && horasHoy > HORAS_DIA && !e.agotado) {
    const t = dados(e.seed, 'cansancio', e.ronda).prueba(pj.salvacion.constitucion, 10 + (horasHoy - HORAS_DIA));
    if (!t.exito) { e.agotado = true; log('cansancio', 'Llevas demasiadas horas: el cansancio te pesa (desventaja hasta mañana).', { tirada: t, malo: true }); }
    else log('cansancio', 'Fuerzas la jornada y aguantas.', { tirada: t });
  }

  // Evento de la hora.
  const hay = dados(e.seed, 'riesgo', e.ronda).d(6) <= z.riesgo;
  if (hay) {
    const pierde = evento(e, pj, z, dados(e.seed, 'evento', e.ronda).d(8), log);
    if (finPorPg(e, pj)) return;
    if (pierde) return;
  }

  // La picada.
  const r = dados(e.seed, 'lance', e.ronda);
  const ventaja = pj.ventajaLectura || (z.n === 1 && pj.ventajaLecturaZonaI) || e.ventajaPicada;
  const t = pruebaPj(r, e.practica ? null : pj, e, pj.lectura.valor + e.bonoPicada + (z.barca ? pj.barco?.bono ?? 0 : 0), z.cd, { ventaja, desventaja: e.agotado || necesitaLuz(z, pj) });
  e.bonoPicada = 0;
  e.ventajaPicada = false;
  // Con un 1 natural, a veces se engancha algo que no es un pez.
  if (t.natural === 1) mella(e, pj, log, 'Pifia al lanzar. ');
  if (t.natural === 1 && enganche(e, z, r, t, log)) return;
  if (!t.exito && t.margen <= -5 && t.natural !== 20) {
    log('picada', 'Pasa la hora y nada pica. El agua está quieta.', { tirada: t });
    return;
  }
  let cal = t.natural === 20 || t.margen >= 10 || (pj.esp?.has('trofeos') && t.margen >= 7) ? 'excepcional'
    : t.margen >= 5 ? 'fina' : t.exito ? 'comun' : 'pobre';
  if (cal === 'pobre' && pj.esp?.has('cebador')) cal = 'comun';
  const id = t.natural === 20 && r.d(6) === 6 ? z.especial : z.lista[r.d(6) - 1];
  const sp = especie(id);
  const F = Math.max(1, Math.min(7, (sp?.fuerza ?? 1) + CAL_FUERZA[cal]));
  const max = Math.max(2, pj.sedal - (sobreResistencia(e, pj) ? 2 : 0));
  const aguante = F + r.d(F);
  const dist = 3 + F;
  e.pez = { especie: id, calidad: cal, fuerza: F, distancia: dist, distanciaInicial: dist, aguante, aguanteInicial: aguante, tension: 0, tensionMax: max, rondas: 0, postura: 'quieto' };
  e.pez.postura = nuevaPostura(e.pez, dados(e.seed, 'postura', e.ronda, 0));
  e.fase = 'pelea';
  log('picada', `¡Pica! ${F >= 5 ? 'Algo enorme' : F >= 3 ? 'Algo con fuerza' : 'Algo'} tira del sedal.`, { tirada: t, bueno: true });
}

/**
 * ¿Qué se engancha con un 1 natural? Casi siempre basura; muy de vez en
 * cuando, algo bueno (pero sólo cosas que un anzuelo pueda enganchar: con
 * asa, aro, cordón o correa; nunca una gema suelta). → true si enganchó algo.
 */
function enganche(e, z, r, t, log) {
  const E = P.enganches;
  if (!E || r.d(6) <= 2) return false;
  const tesoros = E.tesoros.filter((x) => (x.zona ?? 1) <= z.n);
  const bueno = tesoros.length && r.d(20) >= E.tesoroDesde;
  const lista = bueno ? tesoros : E.basura;
  const o = lista[r.d(lista.length) - 1];
  e.objetos = [...(e.objetos ?? []), { id: o.id, nombre: o.nombre, desc: o.desc, peso: o.peso ?? 0, valorCp: o.valorCp ?? 0, bueno: Boolean(bueno) }].slice(-20);
  const frase = bueno ? o.frase ?? '¡Algo brilla en el anzuelo!' : E.frases[r.d(E.frases.length) - 1];
  log('enganche', `${o.icono ?? '🪝'} ${frase.replace('{objeto}', o.nombre.toLowerCase())}`, { tirada: t, bueno: Boolean(bueno), objeto: o.nombre });
  return true;
}

function evento(e, pj, z, ev, log) {
  const def = P.eventos[ev - 1];
  const r = dados(e.seed, 'resolver', e.ronda);
  const n = z.n;
  switch (def.id) {
    case 'enganchon':
      log('evento', `${def.nombre}: pierdes la hora soltando el anzuelo.`, { malo: true });
      return true;
    case 'chubasco': {
      const t = r.prueba(pj.salvacion.constitucion, z.cd, { ventaja: pj.ventajaSalvAgua });
      if (t.exito) { log('evento', `${def.nombre}: te cubres a tiempo.`, { tirada: t }); return false; }
      const d = r.roll('1d4') * n;
      e.dano += d;
      log('evento', `${def.nombre}: el agua helada te castiga (${d} de daño).`, { tirada: t, malo: true });
      return false;
    }
    case 'corriente': {
      const t = r.prueba(pj.salvacion.fuerza, z.cd, { ventaja: pj.ventajaSalvAgua });
      if (t.exito) { log('evento', `${def.nombre}: plantas los pies y resistes.`, { tirada: t }); return false; }
      const d = r.roll('1d4') * n;
      e.dano += d;
      log('evento', `${def.nombre}: el agua te arrastra (${d} de daño) y pierdes la hora.`, { tirada: t, malo: true });
      return true;
    }
    case 'criatura': {
      const t = r.prueba(pj.sigilo.valor, z.cd);
      if (t.exito) { log('evento', `${def.nombre}: una sombra pasa de largo (${pj.sigilo.fuente}).`, { tirada: t }); return false; }
      const d = r.roll('1d6') * n;
      e.dano += d;
      log('evento', `${def.nombre}: ¡te ataca! ${d} de daño.`, { tirada: t, malo: true });
      return false;
    }
    case 'deshilacha':
      mella(e, pj, log);
      return false;
    case 'banco': {
      e.ventajaPicada = true;
      const id = z.lista[r.d(6) - 1];
      const cal = pj.esp?.has('cebador') ? 'comun' : 'pobre';
      e.capturas.push({ recurso: id, calidad: cal, n: 1 });
      log('evento', `${def.nombre}: el agua hierve de peces. Sacas un ${especie(id)?.nombre} con la mano y la picada tendrá ventaja.`, { bueno: true, lotes: [{ recurso: id, calidad: cal, n: 1 }] });
      return false;
    }
    case 'brillo':
      e.capturas.push({ recurso: z.hallazgo, calidad: 'comun', n: 1 });
      log('evento', `${def.nombre}: ¡una ${especie(z.hallazgo)?.nombre.toLowerCase()}!`, { bueno: true, lotes: [{ recurso: z.hallazgo, calidad: 'comun', n: 1 }] });
      return false;
    case 'calma':
      e.bonoPicada = 2;
      log('evento', `${def.nombre}: el agua se aquieta (+2 a la picada).`, { bueno: true });
      return false;
    default:
      return false;
  }
}

function pelear(e, accion, pj, log) {
  const z = zonaDe(e.zona);
  const p = e.pez;
  p.rondas += 1;
  const r = dados(e.seed, 'pelea', e.ronda, p.rondas, accion);
  const nombre = 'el pez';
  if (accion === 'cortar') {
    e.perdidos += 1;
    log('pelea', 'Cortas el sedal y dejas ir al pez.', {});
    return soltar(e, 'cortado');
  }
  const postura = p.postura ?? 'quieto';
  if (accion === 'aflojar') {
    if (postura === 'corre') {
      // Lo correcto: el pez se agota corriendo contra el carrete.
      p.tension = Math.max(0, p.tension - 3);
      p.aguante = Math.max(0, p.aguante - 1);
      p.distancia = Math.min(p.distanciaInicial + 2, p.distancia + 1);
      log('pelea', `Das sedal mientras corre: la tensión baja y ${nombre} se agota.`, { bueno: true });
    } else if (postura === 'sacude' && p.tension <= 2 && r.d(6) <= 3) {
      e.perdidos += 1;
      log('pelea', 'Con el sedal flojo, el pez sacude la cabeza y escupe el anzuelo.', { malo: true });
      return soltar(e, 'escupio');
    } else {
      // Estaba quieto (o agotado): el sedal sobra y el pez se aleja.
      p.tension = Math.max(0, p.tension - 1);
      p.distancia = Math.min(p.distanciaInicial + 2, p.distancia + 2);
      log('pelea', `Das sedal sin que tire: ${nombre} se aleja.`, { malo: true });
    }
  } else {
    const fuerte = accion === 'tirar';
    const t = pruebaPj(r, e.practica ? null : pj, e, bonoPelea(e, pj), z.cd, { ventaja: postura === 'agotado', desventaja: e.agotado });
    if (t.exito) {
      const gana = Math.max(0, (fuerte ? 2 : 1) + (t.margen >= 5 ? 1 : 0) + (postura === 'quieto' ? 1 : 0) - (postura === 'corre' ? 1 : 0));
      p.distancia = Math.max(0, p.distancia - gana);
      log('pelea', `${fuerte ? 'Tirón fuerte' : 'Recoges sedal'}: ${gana ? `${nombre} se acerca (${gana})` : `${nombre} corre y no cede`}.`, { tirada: t, bueno: gana > 0 });
    } else {
      log('pelea', fuerte ? 'Tiras con fuerza, pero el pez no cede.' : 'El carrete patina: no ganas terreno.', { tirada: t, malo: true });
      if (t.natural === 1) mella(e, pj, log, 'Pifia. ');
    }
    // Tirar contra un pez que corre castiga el sedal.
    p.tension += (fuerte ? 2 : postura === 'agotado' ? 0 : 1) + (postura === 'corre' ? (fuerte ? 2 : 1) : 0);
    if (postura === 'corre' && p.fuerza >= 4) p.distancia = Math.min(p.distanciaInicial + 2, p.distancia + 1);
  }

  // ¿Capturado?
  if (p.distancia <= 0) return capturar(e, log);

  // Mientras corre, arrastra el sedal pase lo que pase.
  if (postura === 'corre') p.tension += 1;
  // Sacudiéndose con el sedal flojo, puede escupir el anzuelo.
  if (postura === 'sacude' && p.tension <= 1 && r.d(6) <= 2) {
    e.perdidos += 1;
    log('pelea', 'El pez sacude la cabeza con el sedal flojo y escupe el anzuelo.', { malo: true });
    return soltar(e, 'escupio');
  }

  if (p.tension > p.tensionMax) {
    e.perdidos += 1;
    log('pelea', '¡El sedal se rompe! El pez se escapa.', { malo: true });
    soltar(e, 'roto');
    mella(e, pj, log);
    return e;
  }
  // Pierde fuerzas cada ronda y decide qué hace en la siguiente.
  if (p.aguante > 0) {
    p.aguante -= 1;
    if (p.aguante === 0) log('pelea', 'El pez está agotado: ya no tira (ventaja al recoger).', { bueno: true });
  }
  p.postura = nuevaPostura(p, dados(e.seed, 'postura', e.ronda, p.rondas));
  if (p.rondas >= P.pelea.rondasMax) {
    e.perdidos += 1;
    log('pelea', 'El pez escupe el anzuelo y desaparece.', { malo: true });
    soltar(e, 'cansado');
  }
}

function capturar(e, log) {
  const p = e.pez;
  const sp = especie(p.especie);
  const lote = { recurso: p.especie, calidad: p.calidad, n: 1 };
  e.capturas.push(lote);
  e.pescadas += 1;
  if (p.calidad === 'excepcional') e.trofeos += 1;
  const cal = P.calidades[p.calidad]?.nombre ?? '';
  log('captura', `¡Capturado! ${sp?.nombre ?? p.especie} (${cal}).`, { bueno: true, lotes: [lote] });
  return soltar(e, 'capturado');
}

/** Cómo acabó cada pelea (se ve debajo de la cesta). */
export const FINALES = Object.freeze({
  capturado: { icono: '✅', texto: 'Capturado' },
  roto: { icono: '💥', texto: 'Rompió el sedal' },
  escupio: { icono: '〰️', texto: 'Escupió el anzuelo' },
  cansado: { icono: '⌛', texto: 'Se soltó tras pelear demasiado' },
  cortado: { icono: '✂️', texto: 'Lo soltaste' },
});

/** Termina la pelea y anota cómo acabó. */
function soltar(e, final = null) {
  if (final && e.pez) {
    const p = e.pez;
    e.peces = [...(e.peces ?? []), { ronda: e.ronda, final, fuerza: p.fuerza, ...(final === 'capturado' ? { especie: p.especie, calidad: p.calidad } : {}) }].slice(-40);
  }
  e.pez = null;
  e.fase = 'espera';
  return e;
}

function finPorPg(e, pj) {
  if (e.practica || pj.hp.actual - e.dano > 0) return false;
  e.log.push({ ronda: e.ronda, tipo: 'inconsciente', texto: 'Caes inconsciente. Te sacan del agua con lo que llevabas.', malo: true });
  terminar(e, 'inconsciente');
  return true;
}

function terminar(e, motivo) {
  e.fase = 'fin';
  e.pez = null;
  e.fin = { motivo };
  return e;
}

/** Lo que deja la salida → { lotes, xp, dano, horas, muescas, motivo, capturas, trofeos } */
export function resultado(e) {
  const z = zonaDe(e.zona);
  const lotes = agrupar(e.capturas);
  // Maestría por pieza sacada con la caña (lo del banco o el fondo no cuenta).
  const pescadas = e.pescadas;
  const xp = e.practica ? 0 : pescadas * (P.xp.capturaBase + P.xp.capturaPorZona * z.n) + e.trofeos * P.xp.trofeo;
  return {
    lotes, xp, dano: e.practica ? 0 : e.dano, horas: e.practica ? 0 : e.horas, muescas: e.practica ? 0 : e.muescas,
    motivo: e.fin?.motivo ?? 'retirada', capturas: pescadas, trofeos: e.trofeos, perdidos: e.perdidos,
    objetos: e.practica ? [] : e.objetos ?? [], peces: e.peces ?? [],
  };
}
