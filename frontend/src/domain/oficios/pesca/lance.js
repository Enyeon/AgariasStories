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
 *
 * Todo es puro y con semilla (escena, ronda, propósito): recargar no cambia nada.
 */
import { dados } from '../core/dados.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { PESCA as P, zona as zonaDe, especie } from './datos.js';

const CAL_FUERZA = { pobre: -1, comun: 0, fina: 1, excepcional: 2 };

export function nuevaSalida({ seed, zonaId, dia, horasBase = 0, agotado = false, practica = false }) {
  if (!zonaDe(zonaId)) return { error: 'Zona desconocida.' };
  return {
    id: `p${Math.abs([...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`,
    seed, practica: practica === true, fase: 'espera', zona: zonaId, dia, ronda: 0, horas: 0, horasBase,
    pez: null, capturas: [], pescadas: 0, perdidos: 0, trofeos: 0, dano: 0, agotado, muescas: 0, rota: false,
    bonoPicada: 0, ventajaPicada: false, log: [], fin: null,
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

function mella(e, pj, log) {
  if (e.rota || pj.herramienta.id === 'improvisada') return;
  e.muescas = Math.min(3, e.muescas + 1);
  e.rota = pj.herramienta.muescas + e.muescas >= 3;
  log('herramienta', e.rota ? 'Tu caña se parte: sigues con una improvisada.' : `Tu caña gana una muesca (${pj.herramienta.muescas + e.muescas}/3).`, { malo: true });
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
  const t = r.prueba(pj.lectura.valor + e.bonoPicada, z.cd, { ventaja, desventaja: e.agotado || necesitaLuz(z, pj) });
  e.bonoPicada = 0;
  e.ventajaPicada = false;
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
  e.pez = { especie: id, calidad: cal, fuerza: F, distancia: 2 + F, distanciaInicial: 2 + F, aguante, aguanteInicial: aguante, tension: 0, tensionMax: max, rondas: 0 };
  e.fase = 'pelea';
  log('picada', `¡Pica! ${F >= 5 ? 'Algo enorme' : F >= 3 ? 'Algo con fuerza' : 'Algo'} tira del sedal.`, { tirada: t, bueno: true });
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
    return soltar(e);
  }
  if (accion === 'aflojar') {
    p.tension = Math.max(0, p.tension - 2);
    p.distancia = Math.min(p.distanciaInicial + 2, p.distancia + 1);
    p.aguante = Math.max(0, p.aguante - 1);
    log('pelea', `Das sedal: la tensión baja y ${nombre} se cansa, pero se aleja un poco.`, {});
  } else {
    const fuerte = accion === 'tirar';
    const t = r.prueba(bonoPelea(e, pj), z.cd, { ventaja: p.aguante === 0, desventaja: e.agotado });
    if (t.exito) {
      const gana = (fuerte ? 2 : 1) + (t.margen >= 5 ? 1 : 0);
      p.distancia = Math.max(0, p.distancia - gana);
      log('pelea', `${fuerte ? 'Tirón fuerte' : 'Recoges sedal'}: ${nombre} se acerca (${gana}).`, { tirada: t, bueno: true });
    } else {
      log('pelea', fuerte ? 'Tiras con fuerza, pero el pez no cede.' : 'El carrete patina: no ganas terreno.', { tirada: t, malo: true });
      if (fuerte && t.natural === 1) mella(e, pj, log);
    }
    p.tension += fuerte ? 2 : p.aguante > 0 ? 1 : 0;
  }

  // ¿Capturado?
  if (p.distancia <= 0) return capturar(e, log);

  // El pez reacciona mientras le quedan fuerzas.
  if (p.aguante > 0) {
    if (r.d(6) <= Math.min(5, p.fuerza)) {
      p.tension += 1;
      log('pelea', '¡Tirón! El pez se revuelve y tensa el sedal.', { malo: true });
    }
    p.aguante -= 1;
    if (p.aguante === 0) log('pelea', 'El pez está agotado: ya no tira (ventaja al recoger).', { bueno: true });
  }
  if (p.tension > p.tensionMax) {
    e.perdidos += 1;
    log('pelea', '¡El sedal se rompe! El pez se escapa.', { malo: true });
    mella(e, pj, log);
    return soltar(e);
  }
  if (p.rondas >= P.pelea.rondasMax) {
    e.perdidos += 1;
    log('pelea', 'El pez escupe el anzuelo y desaparece.', { malo: true });
    soltar(e);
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
  return soltar(e);
}

function soltar(e) {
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
  };
}
