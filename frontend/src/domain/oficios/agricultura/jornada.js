/**
 * Cultivar Rápido: un jornal en la granja de otro. Una sola tirada.
 *
 *   Ef = 50 % + 10 % × B + 10 % × aperos   (la mitad si la tierra supera el nivel de los aperos)
 *   d20 + B contra la CD de la tierra → banda (cantidad y calidad)
 *   medidas = 2d6 × Ef × horas/8 × banda × factor
 *   1 natural → incidente (d6); 20 natural → hallazgo (d6)
 *
 * El dueño te paga en especie. Nunca da calidad Premiada: eso es tu huerto.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_MAX } from '../core/estado.js';
import { cansancio } from '../core/cansancio.js';
import { AGRICULTURA as A, tierra as tierraDe, siguienteTierra, cultivo } from './datos.js';

const BANDA = Object.fromEntries(A.bandasJornada.map((b) => [b.id, b]));

export const eficiencia = (pj, t) => Math.max(0.1, 0.5 + 0.1 * pj.B + 0.1 * pj.herramienta.bono) * (t && t.n > pj.nivel ? 0.5 : 1);

export function estimacion(pj, tierraId, horas) {
  const t = tierraDe(tierraId);
  const ef = eficiencia(pj, t);
  const medidas = 7 * ef * (horas / 8) * A.rapido.factor;
  return { ef, cargas: Math.round(medidas * 10) / 10, valorPo: Math.round(medidas * t.valorMedio * 10) / 10 };
}

export function cultivarRapido({ pj, tierraId, horas, seed, horasHoy = 0, agotado = false, practica = false }) {
  const t = tierraDe(tierraId);
  if (!t) return { error: 'Tierra desconocida.' };
  const h = Math.max(1, Math.min(HORAS_MAX - (practica ? 0 : horasHoy), Math.trunc(horas)));
  if (!(h >= 1)) return { error: 'No te quedan horas hoy.' };
  const r = dados(seed, 'jornada-agricultura');
  const eventos = [];
  const n = t.n;
  let cansado = agotado;
  if (!practica) {
    const c = cansancio({ pj, seed, desde: horasHoy, hasta: horasHoy + h, agotado });
    if (c.agotado && !agotado) eventos.push({ tipo: 'cansancio', texto: 'El cansancio te alcanza (desventaja hasta mañana).', tirada: c.tirada, malo: true });
    cansado = c.agotado;
  }
  const ef = eficiencia(pj, t);
  const tr = pruebaPj(r, practica ? null : pj, null, pj.B, t.cd, { desventaja: cansado });
  const banda = tr.natural === 1 ? 'incidente' : tr.natural === 20 ? 'hallazgo' : tr.margen <= -5 ? 'grave' : tr.margen < 0 ? 'fallo' : tr.margen >= 5 ? 'fina' : 'exito';
  const b = BANDA[banda];
  let medidas = Math.max(1, Math.round((r.d(6) + r.d(6)) * ef * (h / 8) * b.cargas * A.rapido.factor));
  let dano = 0;
  let muescas = 0;
  const extra = [];

  if (banda === 'incidente') {
    // Pifia: los aperos ganan una muesca (y además pasa un incidente).
    if (pj.herramienta.id !== 'improvisada') muescas += 1;
    const inc = A.incidentes[r.d(6) - 1];
    const x = dados(seed, 'incidente-agricultura');
    switch (inc.id) {
      case 'herida':
        dano += x.roll('1d4') * n;
        eventos.push({ tipo: 'incidente', texto: `${inc.nombre}: ${dano} de daño.`, malo: true });
        break;
      case 'insolacion': {
        const s = x.prueba(pj.salvacion.constitucion, t.cd);
        if (!s.exito) dano += x.roll('1d4') * n;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${inc.nombre}: buscas sombra a tiempo.` : `${inc.nombre}: ${dano} de daño.`, tirada: s, malo: !s.exito });
        break;
      }
      case 'apero':
        eventos.push({ tipo: 'incidente', texto: `${inc.nombre}: tus aperos ganan una muesca.`, malo: true });
        break;
      case 'avispas': {
        const s = x.prueba(pj.salvacion.destreza, t.cd);
        if (!s.exito) dano += x.roll('1d6') * n;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${inc.nombre}: te apartas a tiempo.` : `${inc.nombre}: ${dano} de daño.`, tirada: s, malo: !s.exito });
        break;
      }
      default:
        medidas = Math.max(1, Math.floor(medidas / 2));
        eventos.push({ tipo: 'incidente', texto: `${inc.nombre}: la jornada rinde la mitad.`, malo: true });
    }
  }

  if (banda === 'hallazgo') {
    const cara = r.d(6);
    const hz = A.hallazgos.find((x) => cara >= x.d6[0] && cara <= x.d6[1]);
    const x = dados(seed, 'hallazgo-agricultura');
    if (hz.id === 'buena-cosecha') {
      const id = t.lista[x.d(t.lista.length) - 1];
      const k = x.d(4);
      extra.push({ recurso: id, calidad: 'fina', n: k });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +${k} ${cultivo(id)?.nombre} Selectas.`, bueno: true });
    } else if (hz.id === 'esqueje') {
      const sig = siguienteTierra(t.id) ?? t;
      const id = sig.lista[x.d(sig.lista.length) - 1];
      extra.push({ recurso: id, calidad: 'comun', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +1 ${cultivo(id)?.nombre}.`, bueno: true });
    } else {
      const id = t.lista[x.d(t.lista.length) - 1];
      extra.push({ recurso: id, calidad: 'excepcional', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: ¡una medida Premiada de ${cultivo(id)?.nombre.toLowerCase()}!`, bueno: true });
    }
  }

  const a = t.lista[r.d(t.lista.length) - 1];
  const c = t.lista[r.d(t.lista.length) - 1];
  const primera = Math.ceil(medidas / 2);
  const lotes = agrupar([
    { recurso: a, calidad: b.calidad, n: primera },
    { recurso: c, calidad: b.calidad, n: medidas - primera },
    ...extra,
  ]);
  return {
    ...(tr.inspirada ? { inspUsada: true } : {}),
    tirada: tr, banda, ef, horas: practica ? 0 : h, lotes, eventos,
    dano: practica ? 0 : dano, gastoCp: 0, muescas: practica ? 0 : muescas,
    agotado: cansado, xp: practica ? 0 : A.xp.jornadaPorHoraYTierra * h * n, practica,
  };
}
