/**
 * Estado de Pesca guardado en la ficha (character.oficios.estado.pesca):
 *   escena  la salida en curso (Pescar Yo), para seguir donde se dejó.
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { PESCA as P, ZONAS, ORDEN_CALIDAD } from './datos.js';

const FASES = ['espera', 'pelea', 'fin'];
const MOTIVOS = ['retirada', 'inconsciente'];

const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const especieId = (v) => (Object.hasOwn(P.especies, v) ? v : null);
const calId = (v) => (ORDEN_CALIDAD.includes(v) ? v : 'comun');

function lotes(list, max = 60) {
  return (Array.isArray(list) ? list : []).filter(isObj).slice(0, max)
    .map((l) => ({ recurso: especieId(l.recurso), calidad: calId(l.calidad), n: int(l.n, 0, 999, 0) }))
    .filter((l) => l.recurso && l.n > 0);
}

function normTirada(t) {
  if (!isObj(t)) return null;
  return {
    dados: Array.isArray(t.dados) ? t.dados.slice(0, 2).map((x) => int(x, 1, 20, 1)) : [1],
    natural: int(t.natural, 1, 20, 1), bono: int(t.bono, -20, 60, 0), total: int(t.total, -20, 80, 0),
    cd: int(t.cd, 0, 40, 10), exito: t.exito === true, margen: int(t.margen, -60, 80, 0),
    modo: ['normal', 'ventaja', 'desventaja'].includes(t.modo) ? t.modo : 'normal',
  };
}

function normPez(p) {
  if (!isObj(p) || !especieId(p.especie)) return null;
  return {
    especie: p.especie, calidad: calId(p.calidad), fuerza: int(p.fuerza, 1, 7, 1),
    distancia: int(p.distancia, 0, 20, 3), distanciaInicial: int(p.distanciaInicial, 1, 20, 3),
    aguante: int(p.aguante, 0, 30, 0), aguanteInicial: int(p.aguanteInicial, 0, 30, 0),
    tension: int(p.tension, 0, 20, 0), tensionMax: int(p.tensionMax, 1, 12, 5), rondas: int(p.rondas, 0, 50, 0),
    postura: ['corre', 'quieto', 'sacude', 'agotado'].includes(p.postura) ? p.postura : (int(p.aguante, 0, 30, 0) ? 'quieto' : 'agotado'),
  };
}

export function normEscena(e) {
  if (!isObj(e) || !FASES.includes(e.fase) || !ZONAS.some((z) => z.id === e.zona)) return null;
  if (JSON.stringify(e).length > 60_000) return null;
  const pez = normPez(e.pez);
  return {
    id: str(e.id, 40) || 'salida',
    seed: str(e.seed, 120) || 'semilla',
    practica: e.practica === true,
    fase: e.fase === 'pelea' && !pez ? 'espera' : e.fase,
    zona: e.zona,
    dia: int(e.dia, 0, 100_000, 0),
    ronda: int(e.ronda, 0, 200, 0),
    horas: int(e.horas, 0, 24, 0),
    horasBase: int(e.horasBase, 0, 24, 0),
    pez,
    capturas: lotes(e.capturas),
    pescadas: int(e.pescadas, 0, 200, 0),
    perdidos: int(e.perdidos, 0, 200, 0),
    trofeos: int(e.trofeos, 0, 200, 0),
    dano: int(e.dano, 0, 999, 0),
    agotado: e.agotado === true,
    muescas: int(e.muescas, 0, 3, 0),
    rota: e.rota === true,
    bonoPicada: int(e.bonoPicada, 0, 5, 0),
    ventajaPicada: e.ventajaPicada === true,
    log: Array.isArray(e.log) ? e.log.slice(-80).filter(isObj).map((x) => ({
      ronda: int(x.ronda, 0, 200, 0),
      tipo: str(x.tipo, 24),
      texto: str(x.texto, 400),
      ...(x.tirada ? { tirada: normTirada(x.tirada) } : {}),
      ...(x.bueno === true ? { bueno: true } : {}),
      ...(x.malo === true ? { malo: true } : {}),
      ...(Array.isArray(x.lotes) ? { lotes: lotes(x.lotes, 6) } : {}),
    })) : [],
    fin: isObj(e.fin) ? { motivo: MOTIVOS.includes(e.fin.motivo) ? e.fin.motivo : 'retirada' } : null,
  };
}

export function normalizarPesca(raw) {
  const src = isObj(raw) ? raw : {};
  return { escena: normEscena(src.escena) };
}

export const pescaVacia = () => ({ escena: null });
