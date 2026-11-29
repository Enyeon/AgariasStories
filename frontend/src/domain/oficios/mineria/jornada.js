/**
 * Minar Rápido: la Jornada (el motor común de la auditoría; Minar NPC lo
 * usará igual en la fase 2).
 *
 *   Ef = 50 % + 10 % × B + 10 % × H   (la mitad si la roca supera la dureza del pico)
 *   d20 + B contra la CD del estrato → banda (cantidad y calidad)
 *   cargas = 2d6 × Ef × horas/8 × banda
 *   1 natural → incidente (d6); 20 natural → hallazgo (d6)
 *
 * Fallar nunca deja con las manos vacías. Nunca da calidad Excepcional ni
 * explota vetas: un «indicio de veta» se guarda para Minar Yo.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { MUESCAS_MAX } from '../core/herramienta.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { MINERIA as M, estrato, siguienteEstrato, mineral, mineralDeLista } from './datos.js';
import { generarFrente } from './veta.js';

const BANDA = Object.fromEntries(M.bandasJornada.map((b) => [b.id, b]));

export const eficiencia = (pj) => Math.max(0.1, 0.5 + 0.1 * pj.B + 0.1 * pj.herramienta.bono);

/** Cargas esperadas (para mostrarlas antes de empezar). */
export function estimacion(pj, estratoId, horas) {
  const est = estrato(estratoId);
  const ef = eficiencia(pj) * (est.n > pj.herramienta.dureza ? 0.5 : 1);
  return { ef, cargas: Math.round(7 * ef * (horas / 8) * 10) / 10, valorPo: Math.round(7 * ef * (horas / 8) * est.valorMedio * 10) / 10 };
}

/**
 * Una jornada (1–12 h en total en el día). → { error } o
 * { tirada, banda, lotes, eventos: [{ tipo, texto, … }], dano, gastoCp,
 *   muescas, rota, horas, agotado, indicio (frente|null), xp }
 */
export function minarRapido({ pj, estratoId, horas, seed, horasHoy = 0, agotado = false, practica = false }) {
  const est = estrato(estratoId);
  if (!est) return { error: 'Estrato desconocido.' };
  const h = Math.max(1, Math.min(HORAS_MAX - (practica ? 0 : horasHoy), Math.trunc(horas)));
  if (!(h >= 1)) return { error: 'No te quedan horas hoy.' };
  const r = dados(seed, 'jornada');
  const eventos = [];
  const E = est.n;

  // Horas por encima de 8: salvación de Constitución por cada una.
  let cansado = agotado;
  if (!practica) {
    for (let k = 1; k <= h; k += 1) {
      const total = horasHoy + k;
      if (total <= HORAS_DIA || cansado) continue;
      const t = dados(seed, 'cansancio', k).prueba(pj.salvacion.constitucion, 10 + (total - HORAS_DIA));
      if (!t.exito) { cansado = true; eventos.push({ tipo: 'cansancio', texto: 'El cansancio te alcanza (desventaja hasta mañana).', tirada: t, malo: true }); }
    }
  }

  const blanda = est.n > pj.herramienta.dureza;
  const ef = eficiencia(pj) * (blanda ? 0.5 : 1);
  // A oscuras (sin luz ni visión en la oscuridad), la jornada se hace a tientas.
  const t = pruebaPj(r, practica ? null : pj, null, pj.B, est.cd, { desventaja: cansado || pj.ilum?.modo === 'oscuras' });
  const banda = t.natural === 1 ? 'incidente' : t.natural === 20 ? 'hallazgo' : t.margen <= -5 ? 'grave' : t.margen < 0 ? 'fallo' : t.margen >= 5 ? 'fina' : 'exito';
  const b = BANDA[banda];
  const dos = r.d(6) + r.d(6);
  let cargas = Math.max(1, Math.round(dos * ef * (h / 8) * b.cargas));

  let dano = 0;
  let gastoCp = 0;
  let muescas = 0;
  let indicio = null;
  const extra = [];

  if (banda === 'incidente') {
    // Pifia: la herramienta gana una muesca (y además pasa un incidente).
    if (pj.herramienta.id !== 'improvisada') muescas += 1;
    const tipo = M.incidentes[r.d(6) - 1];
    const tr = dados(seed, 'incidente');
    switch (tipo.id) {
      case 'mella':
        eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: tu pico gana una muesca.`, malo: true });
        break;
      case 'agua': {
        const coste = 200 * E;
        if (practica || pj.dineroCp >= coste) { gastoCp += practica ? 0 : coste; eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: pagas ${2 * E} PO en desagüe y ventilación.`, malo: true }); }
        else { cargas = Math.max(1, Math.floor(cargas / 2)); eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: no puedes pagar el desagüe y la jornada rinde la mitad.`, malo: true }); }
        break;
      }
      case 'desprendimiento': {
        const s = tr.prueba(pj.salvacion.destreza, est.cd, { ventaja: pj.ventajaSalvRoca });
        if (!s.exito) dano += tr.roll('1d6') * E;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: te apartas a tiempo.` : `${tipo.nombre}: te alcanzan las piedras (${dano} de daño).`, tirada: s, malo: !s.exito });
        break;
      }
      case 'herida':
        dano += tr.roll('1d10') * E;
        eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: un mal golpe con la herramienta (${dano} de daño).`, malo: true });
        break;
      case 'derrumbe': {
        const s = tr.prueba(pj.salvacion.destreza, est.cd, { ventaja: pj.ventajaSalvRoca });
        if (!s.exito) dano += tr.roll('1d10') * E;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: sales justo antes de que caiga el techo.` : `${tipo.nombre}: quedas atrapado una hora y recibes ${dano} de daño.`, tirada: s, malo: !s.exito });
        break;
      }
      case 'criatura': {
        const s = tr.prueba(pj.sigilo.valor, est.cd);
        if (!s.exito) dano += tr.roll('1d6') * E;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: evitas a una criatura del estrato.` : `${tipo.nombre}: una criatura te ataca (${dano} de daño).`, tirada: s, malo: !s.exito });
        break;
      }
      default: break;
    }
  }

  if (banda === 'hallazgo') {
    const cara = r.d(6);
    const hz = M.hallazgos.find((x) => cara >= x.d6[0] && cara <= x.d6[1]);
    const tr = dados(seed, 'hallazgo');
    if (hz.id === 'bolsa-rica') {
      const id = mineralDeLista(est, tr.d(6), tr);
      const n = tr.d(4);
      extra.push({ recurso: id, calidad: 'fina', n });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +${n} ${n === 1 ? 'carga Fina' : 'cargas Finas'} de ${mineral(id)?.nombre}.`, bueno: true });
    } else if (hz.id === 'pieza-superior') {
      const sig = siguienteEstrato(est.id);
      const id = sig ? mineralDeLista(sig, tr.d(6), tr) : 'piedra-arcana';
      extra.push({ recurso: id, calidad: sig ? 'fina' : 'comun', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: ¡${sig ? `1 carga Fina de ${mineral(id)?.nombre}` : 'una piedra arcana'}!`, bueno: true });
    } else {
      const piso = est.pisos[0] + tr.d(est.pisos[1] - est.pisos[0] + 1) - 1;
      indicio = generarFrente(dados(seed, 'indicio'), est, piso, pj, { minimo: 'profunda', madre: dados(seed, 'madre').d(20) === 20, id: `f${dados(seed, 'indicio-id').d(1e9).toString(36)}` });
      indicio.revela = ['perfil', 'mineral', 'reservas'];
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: sitúas una veta de ${mineral(indicio.mineral)?.nombre} en el piso ${piso}${indicio.madre ? ' (¡una veta madre!)' : ''}. Podrás excavarla con Minar Yo.`, bueno: true });
    }
  }

  // Composición: la mitad de un mineral y el resto de otro.
  const a = mineralDeLista(est, r.d(6), r);
  const bId = mineralDeLista(est, r.d(6), r);
  const primera = Math.ceil(cargas / 2);
  const lotes = agrupar([
    { recurso: a, calidad: b.calidad, n: primera },
    { recurso: bId, calidad: b.calidad, n: cargas - primera },
    ...extra,
  ]);
  const xp = practica ? 0 : M.xp.jornadaPorHoraYEstrato * h * E;
  return {
    ...(t.inspirada ? { inspUsada: true } : {}),
    tirada: t, banda, ef, horas: practica ? 0 : h, lotes, eventos, indicio: practica ? null : indicio,
    dano: practica ? 0 : dano, gastoCp, muescas: practica ? 0 : muescas,
    rota: !practica && muescas > 0 && pj.herramienta.muescas + muescas >= MUESCAS_MAX,
    agotado: cansado, xp, practica,
  };
}
