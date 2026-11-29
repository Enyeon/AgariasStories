/**
 * Pescar Rápido: una jornada con una sola tirada (como Minar Rápido).
 *
 *   Ef = 50 % + 10 % × B + 10 % × H   (la mitad si la zona supera la resistencia de la caña)
 *   d20 + B contra la CD de la zona → banda (cantidad y calidad)
 *   piezas = 2d6 × Ef × horas/8 × banda × factor
 *   1 natural → incidente (d6); 20 natural → hallazgo (d6)
 *
 * Fallar nunca deja con las manos vacías. Nunca da Trofeos: eso es Pescar Yo.
 */
import { dados, pruebaPj } from '../core/dados.js';
import { agrupar } from '../core/bolsas.js';
import { HORAS_DIA, HORAS_MAX } from '../core/estado.js';
import { PESCA as P, zona as zonaDe, siguienteZona, especie } from './datos.js';

const BANDA = Object.fromEntries(P.bandasJornada.map((b) => [b.id, b]));

export const eficiencia = (pj, z) => Math.max(0.1, 0.5 + 0.1 * pj.B + 0.1 * pj.herramienta.bono) * (z && z.n > pj.resistencia ? 0.5 : 1);

/** Piezas esperadas (para mostrarlas antes de empezar). */
export function estimacion(pj, zonaId, horas) {
  const z = zonaDe(zonaId);
  const ef = eficiencia(pj, z);
  const piezas = 7 * ef * (horas / 8) * P.rapido.factor;
  return { ef, cargas: Math.round(piezas * 10) / 10, valorPo: Math.round(piezas * z.valorMedio * 10) / 10 };
}

export function pescarRapido({ pj, zonaId, horas, seed, horasHoy = 0, agotado = false, practica = false }) {
  const z = zonaDe(zonaId);
  if (!z) return { error: 'Zona desconocida.' };
  const h = Math.max(1, Math.min(HORAS_MAX - (practica ? 0 : horasHoy), Math.trunc(horas)));
  if (!(h >= 1)) return { error: 'No te quedan horas hoy.' };
  const r = dados(seed, 'jornada-pesca');
  const eventos = [];
  const n = z.n;

  let cansado = agotado;
  if (!practica) {
    for (let k = 1; k <= h; k += 1) {
      const total = horasHoy + k;
      if (total <= HORAS_DIA || cansado) continue;
      const t = dados(seed, 'cansancio', k).prueba(pj.salvacion.constitucion, 10 + (total - HORAS_DIA));
      if (!t.exito) { cansado = true; eventos.push({ tipo: 'cansancio', texto: 'El cansancio te alcanza (desventaja hasta mañana).', tirada: t, malo: true }); }
    }
  }

  const ef = eficiencia(pj, z);
  const t = pruebaPj(r, practica ? null : pj, null, pj.B, z.cd, { desventaja: cansado || (z.oscura === true && pj.ilum?.modo === 'oscuras') });
  const banda = t.natural === 1 ? 'incidente' : t.natural === 20 ? 'hallazgo' : t.margen <= -5 ? 'grave' : t.margen < 0 ? 'fallo' : t.margen >= 5 ? 'fina' : 'exito';
  const b = BANDA[banda];
  let piezas = Math.max(1, Math.round((r.d(6) + r.d(6)) * ef * (h / 8) * b.cargas * P.rapido.factor));
  let dano = 0;
  let muescas = 0;
  const extra = [];

  if (banda === 'incidente') {
    // Pifia: la caña gana una muesca (y además pasa un incidente).
    if (pj.herramienta.id !== 'improvisada') muescas += 1;
    const tipo = P.incidentes[r.d(6) - 1];
    const tr = dados(seed, 'incidente-pesca');
    switch (tipo.id) {
      case 'sedal':
        eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: tu caña gana una muesca.`, malo: true });
        break;
      case 'chubasco': {
        const s = tr.prueba(pj.salvacion.constitucion, z.cd, { ventaja: pj.ventajaSalvAgua });
        if (!s.exito) dano += tr.roll('1d4') * n;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: te refugias a tiempo.` : `${tipo.nombre}: el frío te cala (${dano} de daño).`, tirada: s, malo: !s.exito });
        break;
      }
      case 'corriente': {
        const s = tr.prueba(pj.salvacion.fuerza, z.cd, { ventaja: pj.ventajaSalvAgua });
        if (!s.exito) dano += tr.roll('1d6') * n;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: resistes el empuje del agua.` : `${tipo.nombre}: el agua te arrastra (${dano} de daño).`, tirada: s, malo: !s.exito });
        break;
      }
      case 'anzuelo':
        dano += tr.roll('1d4') * n;
        eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: ${dano} de daño.`, malo: true });
        break;
      case 'criatura': {
        const s = tr.prueba(pj.sigilo.valor, z.cd);
        if (!s.exito) dano += tr.roll('1d6') * n;
        eventos.push({ tipo: 'incidente', texto: s.exito ? `${tipo.nombre}: evitas a una criatura de la zona.` : `${tipo.nombre}: una criatura te ataca (${dano} de daño).`, tirada: s, malo: !s.exito });
        break;
      }
      case 'maldia':
        piezas = Math.max(1, Math.floor(piezas / 2));
        eventos.push({ tipo: 'incidente', texto: `${tipo.nombre}: los peces no pican y la jornada rinde la mitad.`, malo: true });
        break;
      default: break;
    }
  }

  if (banda === 'hallazgo') {
    const cara = r.d(6);
    const hz = P.hallazgos.find((x) => cara >= x.d6[0] && cara <= x.d6[1]);
    const tr = dados(seed, 'hallazgo-pesca');
    if (hz.id === 'pieza-grande') {
      const fuente = siguienteZona(z.id) ?? z;
      const id = fuente.lista[tr.d(6) - 1];
      const k = tr.d(2);
      extra.push({ recurso: id, calidad: 'fina', n: k });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +${k} ${especie(id)?.nombre} ${k === 1 ? 'Grande' : 'Grandes'}.`, bueno: true });
    } else if (hz.id === 'cardumen') {
      const id = z.lista[tr.d(6) - 1];
      const k = tr.d(4);
      extra.push({ recurso: id, calidad: 'comun', n: k });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: +${k} ${especie(id)?.nombre}.`, bueno: true });
    } else {
      extra.push({ recurso: z.hallazgo, calidad: 'comun', n: 1 });
      eventos.push({ tipo: 'hallazgo', texto: `${hz.nombre}: ¡una ${especie(z.hallazgo)?.nombre.toLowerCase()}!`, bueno: true });
    }
  }

  let cal = b.calidad;
  if (cal === 'pobre' && pj.esp?.has('cebador')) cal = 'comun';
  const a = z.lista[r.d(6) - 1];
  const c = z.lista[r.d(6) - 1];
  const primera = Math.ceil(piezas / 2);
  const lotes = agrupar([
    { recurso: a, calidad: cal, n: primera },
    { recurso: c, calidad: cal, n: piezas - primera },
    ...extra,
  ]);
  const xp = practica ? 0 : P.xp.jornadaPorHoraYZona * h * n;
  return {
    ...(t.inspirada ? { inspUsada: true } : {}),
    tirada: t, banda, ef, horas: practica ? 0 : h, lotes, eventos,
    dano: practica ? 0 : dano, gastoCp: 0, muescas: practica ? 0 : muescas,
    agotado: cansado, xp, practica,
  };
}
