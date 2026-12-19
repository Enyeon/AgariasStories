/**
 * Lo que los Oficios guardan dentro de la ficha (character.oficios). Viaja con
 * el PJ: dispositivo, archivo exportado y copia de campaña (Supabase).
 *
 *   jornada    { dia, horas, agotado }   horas trabajadas en el día del mercado
 *                                         (los días pasan con los de la Tienda)
 *   bolsas     { [oficio]: { contenido } } ver core/bolsas.js
 *   maestria   { [oficio]: { xp, especialidades } }
 *   comprador  { [oficio]: { dia, regateo, regateado } }
 *   estado     { [oficio]: … }           lo propio de cada oficio
 *   historial  [ … ]                      las últimas 50 actividades
 *   inspiracion boolean                   el jugador quiere gastar su Inspiración aquí
 *   mision     string                     el encargo que sigue (barra de misión)
 *
 * Añadir un oficio: registrar aquí su normalizador en NORMALIZADORES.
 */
import { normalizarMineria } from '../mineria/estado.js';
import { normalizarPesca } from '../pesca/estado.js';
import { normalizarAgricultura } from '../agricultura/estado.js';
import { normalizarFaena } from '../faena/estado.js';
import { normalizarCaza } from '../caza/estado.js';
import { normalizarForja } from '../forja/estado.js';
import { normalizarInvestigador } from '../investigador/estado.js';
import { normalizarAlquimia } from '../alquimia/estado.js';
import { normalizarCiclotecnia } from '../ciclotecnia/estado.js';
import { normalizarGanadero } from '../ganadero/estado.js';
import { normalizarCocinero } from '../cocinero/estado.js';
import { normalizarSastreria } from '../sastreria/estado.js';
import { normalizarCarpinteria } from '../carpinteria/estado.js';
import { normalizarConstruccion } from '../construccion/estado.js';
import { normalizarDomesticador, mudarDelGanadero } from '../domesticador/estado.js';
import { normalizarArtesania } from '../artesania/estado.js';
import { normalizarMueblesColocados } from '../carpinteria/muebles.js';

export const NORMALIZADORES = Object.freeze({
  mineria: normalizarMineria, pesca: normalizarPesca, agricultura: normalizarAgricultura,
  lenador: normalizarFaena, cantera: normalizarFaena, alfareria: normalizarFaena, recolector: normalizarFaena, investigador: normalizarInvestigador, alquimia: normalizarAlquimia, caza: normalizarCaza, forja: normalizarForja, ciclotecnia: normalizarCiclotecnia, ganadero: normalizarGanadero, cocinero: normalizarCocinero, sastreria: normalizarSastreria, carpinteria: normalizarCarpinteria, construccion: normalizarConstruccion,
  domesticacion: normalizarDomesticador, artesania: normalizarArtesania,
});
export const OFICIO_IDS = Object.freeze(Object.keys(NORMALIZADORES));
export const HORAS_DIA = 8;
export const HORAS_MAX = 12;
export const HISTORIAL_MAX = 50;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const KEY = /^[a-z0-9-]{1,40}\|[a-z]{3,12}$/;

export function oficiosVacios() {
  return { jornada: { dia: 0, horas: 0, agotado: false }, bolsas: {}, maestria: {}, comprador: {}, estado: {}, historial: [] };
}

function normHistorial(h) {
  if (!isObj(h)) return null;
  const oficio = OFICIO_IDS.includes(h.oficio) ? h.oficio : null;
  if (!oficio) return null;
  return {
    id: str(h.id, 40) || `h${Math.random().toString(36).slice(2, 10)}`,
    fecha: str(h.fecha, 40),
    dia: int(h.dia, 0, 100_000, 0),
    oficio,
    modo: str(h.modo, 24),
    titulo: str(h.titulo, 160),
    lugar: str(h.lugar, 120),
    lotes: Array.isArray(h.lotes) ? h.lotes.filter(isObj).slice(0, 30).map((l) => ({
      recurso: str(l.recurso, 40), calidad: str(l.calidad, 12), n: int(l.n, 0, 99_999, 0), nombre: str(l.nombre, 60),
    })).filter((l) => l.recurso && l.n > 0) : [],
    valorCp: int(h.valorCp, -100_000_000, 100_000_000, 0),
    xp: int(h.xp, 0, 10_000, 0),
    dano: int(h.dano, 0, 9_999, 0),
    estrellas: int(h.estrellas, 0, 5, 0),
    notas: str(h.notas, 400),
  };
}

export function normalizarOficios(raw) {
  const d = oficiosVacios();
  if (!isObj(raw)) return d;
  if (isObj(raw.jornada)) d.jornada = { dia: int(raw.jornada.dia, 0, 100_000, 0), horas: int(raw.jornada.horas, 0, 24, 0), agotado: raw.jornada.agotado === true };
  for (const id of OFICIO_IDS) {
    const b = raw.bolsas?.[id];
    if (isObj(b) && isObj(b.contenido)) {
      const contenido = {};
      for (const [k, n] of Object.entries(b.contenido).slice(0, 300)) {
        const q = int(n, 0, 99_999, 0);
        if (KEY.test(k) && q > 0) contenido[k] = q;
      }
      d.bolsas[id] = { contenido };
    }
    const m = raw.maestria?.[id];
    if (isObj(m)) d.maestria[id] = { xp: int(m.xp, 0, 1_000_000, 0), especialidades: [...new Set((Array.isArray(m.especialidades) ? m.especialidades : []).map((x) => str(x, 30)).filter(Boolean))].slice(0, 3) };
    const c = raw.comprador?.[id];
    if (isObj(c)) d.comprador[id] = { dia: int(c.dia, 0, 100_000, 0), regateo: Math.max(-0.05, Math.min(0.05, Number(c.regateo) || 0)), regateado: c.regateado === true };
    if (raw.estado?.[id] !== undefined) d.estado[id] = NORMALIZADORES[id](raw.estado[id]);
  }
  // 2.62: las monturas, los guardianes y los compañeros del Ganadero se mudan al Domesticador.
  d.estado = mudarDelGanadero(d.estado);
  if (typeof raw.mision === 'string' && /^[a-z0-9-]{1,40}$/.test(raw.mision)) d.mision = raw.mision;
  // 2.52: muebles que colocó en la base de su Alianza (lo anota el servidor).
  const muebles = normalizarMueblesColocados(raw.muebles);
  if (muebles.length) d.muebles = muebles;
  if (raw.inspiracion === true) d.inspiracion = true; // sólo si está preparada (no cambia la huella de fichas antiguas)
  d.historial = (Array.isArray(raw.historial) ? raw.historial : []).map(normHistorial).filter(Boolean).slice(0, HISTORIAL_MAX);
  return d;
}

/** La jornada de hoy (si cambió el día del mercado, empieza de cero). */
export function jornadaDe(character, dia) {
  const j = character?.oficios?.jornada ?? {};
  return j.dia === dia ? { dia, horas: j.horas ?? 0, agotado: j.agotado === true } : { dia, horas: 0, agotado: false };
}

/** Horas que quedan hoy sin forzar la marcha. */
export const horasLibres = (jornada) => Math.max(0, HORAS_DIA - jornada.horas);
