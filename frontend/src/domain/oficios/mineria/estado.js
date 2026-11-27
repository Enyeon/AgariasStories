/**
 * Estado de Minería guardado en la ficha (character.oficios.estado.mineria):
 *   pisos   { [piso]: { total, descubiertas, frentes: [frente] } }
 *           Vetas finitas: cada piso tiene 1d4 vetas la primera vez; los
 *           frentes conocidos (sin agotar) se pueden retomar.
 *   escena  la veta en curso (Minar Yo), para seguir donde se dejó.
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { MINERIA as M, ESTRATOS, ORDEN_CALIDAD } from './datos.js';

const PERFILES = Object.keys(M.perfiles);
const RASGOS = M.rasgos.map((r) => r.id);
const REVELA = ['perfil', 'mineral', 'reservas', 'rasgo', 'exacto'];
const FASES = ['eleccion', 'excavando', 'fin'];

const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const estratoId = (v) => (ESTRATOS.some((e) => e.id === v) ? v : null);
const mineralId = (v) => (Object.hasOwn(M.minerales, v) ? v : null);

export function normFrente(f) {
  if (!isObj(f)) return null;
  const perfil = PERFILES.includes(f.perfil) ? f.perfil : null;
  const mineral = mineralId(f.mineral);
  const estrato = estratoId(f.estrato);
  if (!perfil || !mineral || !estrato) return null;
  const reservasIniciales = int(f.reservasIniciales, 1, 200, 1);
  const nucleoInicial = int(f.nucleoInicial, 0, 30, 0);
  return {
    id: str(f.id, 40) || `f${Math.random().toString(36).slice(2, 9)}`,
    estrato,
    piso: int(f.piso, 1, 200, 1),
    perfil,
    oculto: f.oculto === true,
    mineral,
    rasgo: RASGOS.includes(f.rasgo) ? f.rasgo : 'limpia',
    reservasIniciales,
    reservas: int(f.reservas, 0, 400, reservasIniciales),
    estabilidadInicial: int(f.estabilidadInicial, 0, 8, 3),
    estabilidad: int(f.estabilidad, 0, 9, int(f.estabilidadInicial, 0, 8, 3)),
    riesgo: int(f.riesgo, 0, 6, 1),
    nucleoInicial,
    nucleo: int(f.nucleo, 0, 40, nucleoInicial),
    madre: f.madre === true,
    sellada: f.sellada === true,
    trabajada: f.trabajada === true,
    revela: Array.isArray(f.revela) ? [...new Set(f.revela.filter((x) => REVELA.includes(x)))] : ['perfil'],
  };
}

const normLote = (l) => (isObj(l) && mineralId(l.recurso) && ORDEN_CALIDAD.includes(l.calidad)
  ? { recurso: l.recurso, calidad: l.calidad, n: int(l.n, 0, 9999, 0) } : null);
const lotes = (arr, max = 40) => (Array.isArray(arr) ? arr.map(normLote).filter((l) => l && l.n > 0).slice(0, max) : []);

function normTirada(t) {
  if (!isObj(t)) return null;
  return {
    dados: Array.isArray(t.dados) ? t.dados.slice(0, 2).map((x) => int(x, 1, 20, 1)) : [1],
    natural: int(t.natural, 1, 20, 1), bono: int(t.bono, -20, 60, 0), total: int(t.total, -20, 80, 0),
    cd: int(t.cd, 0, 40, 10), exito: t.exito === true, margen: int(t.margen, -60, 80, 0),
    modo: ['normal', 'ventaja', 'desventaja'].includes(t.modo) ? t.modo : 'normal',
  };
}

export function normEscena(e) {
  if (!isObj(e) || !FASES.includes(e.fase) || !estratoId(e.estrato)) return null;
  if (JSON.stringify(e).length > 60_000) return null;
  return {
    id: str(e.id, 40) || 'escena',
    seed: str(e.seed, 80) || 'semilla',
    practica: e.practica === true,
    fase: e.fase,
    estrato: e.estrato,
    piso: int(e.piso, 1, 200, 1),
    dia: int(e.dia, 0, 100_000, 0),
    ronda: int(e.ronda, 0, 200, 0),
    horas: int(e.horas, 0, 24, 0),
    horasBase: int(e.horasBase, 0, 24, 0),
    prospeccion: isObj(e.prospeccion) ? { tirada: normTirada(e.prospeccion.tirada), banda: str(e.prospeccion.banda, 20) } : null,
    frentes: Array.isArray(e.frentes) ? e.frentes.map(normFrente).filter(Boolean).slice(0, 8) : [],
    frente: normFrente(e.frente),
    extraido: lotes(e.extraido),
    dano: int(e.dano, 0, 999, 0),
    envenenado: e.envenenado === null || e.envenenado === undefined ? null : int(e.envenenado, 0, 200, 0),
    ventajas: int(e.ventajas, 0, 5, 0),
    instinto: isObj(e.instinto) ? {
      usado: e.instinto.usado === true,
      opciones: Array.isArray(e.instinto.opciones) ? e.instinto.opciones.slice(0, 3).map((x) => str(x, 160)) : [],
      correcta: int(e.instinto.correcta, 0, 2, 0),
      elegida: e.instinto.elegida === null || e.instinto.elegida === undefined ? null : int(e.instinto.elegida, 0, 2, 0),
      extra: e.instinto.extra === true,
      cobrado: e.instinto.cobrado === true,
    } : { usado: false, opciones: [], correcta: 0, elegida: null, extra: false, cobrado: false },
    barreneroUsado: e.barreneroUsado === true,
    agotado: e.agotado === true,
    presagio: isObj(e.presagio) ? { ronda: int(e.presagio.ronda, 0, 200, 0), evento: e.presagio.evento === true } : null,
    muescas: int(e.muescas, 0, 3, 0),
    rota: e.rota === true,
    gastoCp: int(e.gastoCp, 0, 1_000_000, 0),
    entibos: int(e.entibos, 0, 50, 0),
    nucleoExtraido: int(e.nucleoExtraido, 0, 99, 0),
    nucleoVisto: e.nucleoVisto === true,
    golpes: int(e.golpes, 0, 200, 0),
    nuevosFrentes: Array.isArray(e.nuevosFrentes) ? e.nuevosFrentes.map(normFrente).filter(Boolean).slice(0, 6) : [],
    log: Array.isArray(e.log) ? e.log.slice(-80).filter(isObj).map((x) => ({
      ronda: int(x.ronda, 0, 200, 0),
      tipo: str(x.tipo, 24),
      texto: str(x.texto, 400),
      ...(x.tirada ? { tirada: normTirada(x.tirada) } : {}),
      ...(x.bueno === true ? { bueno: true } : {}),
      ...(x.malo === true ? { malo: true } : {}),
      ...(Array.isArray(x.lotes) ? { lotes: lotes(x.lotes, 6) } : {}),
    })) : [],
    fin: isObj(e.fin) ? { motivo: ['retirada', 'agotada', 'derrumbe', 'inconsciente', 'cansancio'].includes(e.fin.motivo) ? e.fin.motivo : 'retirada' } : null,
  };
}

export function normalizarMineria(raw) {
  const src = isObj(raw) ? raw : {};
  const pisos = {};
  if (isObj(src.pisos)) {
    for (const [k, p] of Object.entries(src.pisos).slice(0, 60)) {
      const piso = int(k, 1, 200, 0);
      if (!piso || !isObj(p)) continue;
      pisos[piso] = {
        total: int(p.total, 0, 12, 0),
        descubiertas: int(p.descubiertas, 0, 12, 0),
        frentes: Array.isArray(p.frentes) ? p.frentes.map(normFrente).filter(Boolean).slice(0, 10) : [],
        ...(isObj(p.hoy) ? { hoy: { dia: int(p.hoy.dia, 0, 100_000, 0), n: int(p.hoy.n, 0, 20, 0) } } : {}),
      };
    }
  }
  return { pisos, escena: normEscena(src.escena) };
}

export const mineriaVacia = () => ({ pisos: {}, escena: null });
