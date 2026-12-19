/**
 * Estado de Agricultura guardado en la ficha (character.oficios.estado.agricultura):
 *   huerto    { dia (último día procesado), parcelas[], log[] }
 *   semillas  { claveDelObjeto: ficha } fichas de las semillas del inventario
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { AGRICULTURA as A } from './datos.js';
import { esPropio, normFichas, registrarSemillas, MEDIOS } from './semillas.js';

const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const EVENTOS = A.eventos.map((e) => e.id);

function normParcela(p, i) {
  if (!isObj(p)) return null;
  const cultivo = Object.hasOwn(A.cultivos, p.cultivo ?? '') || esPropio(p.cultivo) ? p.cultivo : null;
  return {
    id: /^p\d{1,2}$/.test(p.id) ? p.id : `p${i + 1}`,
    cultivo,
    plantado: cultivo ? int(p.plantado, 0, 100_000, 0) : null,
    crecimiento: cultivo ? int(p.crecimiento, 0, 60, 0) : 0,
    salud: int(p.salud, 0, A.salud.max, A.salud.max),
    maleza: int(p.maleza, 0, 3, 0),
    plaga: cultivo ? p.plaga === true : false,
    abonada: cultivo ? p.abonada === true : false,
    regado: p.regado == null ? null : int(p.regado, 0, 100_000, 0),
    bonoRend: int(p.bonoRend, -10, 10, 0),
    bonoCosecha: int(p.bonoCosecha, -10, 10, 0),
    evento: EVENTOS.includes(p.evento) ? p.evento : null,
    medio: cultivo && Object.hasOwn(MEDIOS, p.medio) ? p.medio : 'tierra',
    riego: !cultivo || p.riego !== false,
    torre: int(p.torre, 0, A.torre.niveles.length, 0),
  };
}

export function normHuerto(h) {
  if (!isObj(h)) return null;
  const parcelas = (Array.isArray(h.parcelas) ? h.parcelas : []).slice(0, A.parcelas.max).map(normParcela).filter(Boolean);
  // Ids únicos (p1, p2…) aunque el archivo venga mal.
  const vistos = new Set();
  parcelas.forEach((p, i) => { if (vistos.has(p.id)) p.id = `p${i + 1}`; vistos.add(p.id); });
  return {
    dia: h.dia == null ? null : int(h.dia, 0, 100_000, 0),
    parcelas,
    log: (Array.isArray(h.log) ? h.log : []).slice(0, 30).filter(isObj).map((x) => ({
      dia: int(x.dia, 0, 100_000, 0), texto: str(x.texto, 300),
      ...(x.bueno === true ? { bueno: true } : {}), ...(x.malo === true ? { malo: true } : {}),
    })).filter((x) => x.texto),
  };
}

export function normalizarAgricultura(raw) {
  const src = isObj(raw) ? raw : {};
  const semillas = normFichas(src.semillas);
  registrarSemillas(semillas);
  return { huerto: normHuerto(src.huerto), semillas };
}

export const agriculturaVacia = () => ({ huerto: null, semillas: {} });
