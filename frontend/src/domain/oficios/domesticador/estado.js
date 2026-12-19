/**
 * Estado del Domesticador guardado en la ficha (character.oficios.estado.domesticacion):
 *
 *   region   dónde está el Campo en Agarias (como el Ganadero)
 *   campo    el corral del Domesticador (mismo formato que el del Ganadero). Una
 *            criatura sin domar lleva además
 *              salvaje { confianza, miedo, sesion (día de la última sesión) }
 *   jaulas   [{ id, especie (indomable), nombre, desde, hambre, cal }]
 *   sigJ     número para el id de la próxima jaula
 *   tiradas  cuántas tiradas hizo (entra en la semilla)
 *
 * 2.62: los animales del Ganadero de las especies que pasaron al Domesticador
 * se mudan solos a su Campo, ya domados (mudarDelGanadero).
 */
import { DOM, especieDom, indomable, sesionesDe } from './datos.js';
import { normCorral } from '../ganadero/estado.js';
import { GANADERO as G } from '../ganadero/datos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const JAULAS_MAX = 12;

/** Lo de la doma de una criatura sin domar (o null si ya está domada). */
function normSalvaje(s, esp) {
  if (!isObj(s)) return null;
  return {
    confianza: int(s.confianza, 0, Math.max(1, sesionesDe(esp)), 0),
    miedo: int(s.miedo, 0, DOM.doma.miedoMax, 0),
    sesion: s.sesion == null ? null : int(s.sesion, 0, DIA, 0),
  };
}

function normCampo(raw) {
  const c = normCorral(raw);
  if (!c) return null;
  // Sólo las especies del Domesticador; las crudas conservan su «salvaje».
  const porId = new Map((Array.isArray(raw?.animales) ? raw.animales : []).filter(isObj).map((a) => [a.id, a]));
  c.animales = c.animales.filter((a) => especieDom(a.especie)).map((a) => {
    const s = normSalvaje(porId.get(a.id)?.salvaje, especieDom(a.especie));
    return s ? { ...a, salvaje: s } : a;
  });
  return c;
}

function normJaula(j, i) {
  if (!isObj(j) || !indomable(j.especie)) return null;
  return {
    id: /^j\d{1,6}$/.test(j.id) ? j.id : `j${i + 1}`,
    especie: j.especie,
    nombre: str(j.nombre, 40) || indomable(j.especie).nombre,
    desde: int(j.desde, 0, DIA, 0),
    hambre: int(j.hambre, 0, 30, 0),
    cal: ['pobre', 'comun', 'fina', 'excepcional'].includes(j.cal) ? j.cal : 'comun',
  };
}

export function normalizarDomesticador(raw) {
  const e = isObj(raw) ? raw : {};
  const jaulas = (Array.isArray(e.jaulas) ? e.jaulas : []).slice(0, JAULAS_MAX).map(normJaula).filter(Boolean);
  const vistos = new Set();
  jaulas.forEach((j, i) => { if (vistos.has(j.id)) j.id = `j${i + 1}`; vistos.add(j.id); });
  const maxJ = jaulas.reduce((m, j) => Math.max(m, Number(j.id.slice(1))), 0);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  return {
    region: G.regiones.some((r) => r.id === e.region) ? e.region : 'valle',
    campo: normCampo(e.campo),
    jaulas,
    sigJ: Math.max(int(e.sigJ, 1, 1e6, 1), maxJ + 1),
    ...(tiradas ? { tiradas } : {}),
  };
}

export const domesticadorVacio = () => ({ region: 'valle', campo: null, jaulas: [], sigJ: 1 });

/**
 * La mudanza de la 2.62: los animales del corral del Ganadero que ahora son
 * especies del Domesticador pasan a su Campo, ya domados (con todo lo suyo).
 * Recibe y devuelve `estado` de los oficios ya normalizado. Idempotente.
 */
export function mudarDelGanadero(estado) {
  const corral = estado?.ganadero?.corral;
  const mudan = (corral?.animales ?? []).filter((a) => especieDom(a.especie));
  if (!mudan.length) return estado;
  const dom = estado.domesticacion ?? domesticadorVacio();
  const campo = dom.campo ?? { dia: corral.dia, forraje: 0, sig: 1, animales: [], log: [] };
  const animales = [...campo.animales];
  let sig = campo.sig;
  for (const a of mudan) {
    if (animales.length >= 40) break;
    animales.push({ ...a, id: `a${sig}` });
    sig += 1;
  }
  const n = animales.length - campo.animales.length;
  const texto = `🐾 ${n === 1 ? 'Llegó' : 'Llegaron'} del Ganadero ${n === 1 ? 'una criatura' : `${n} criaturas`}: ahora ${n === 1 ? 'vive' : 'viven'} en tu Campo de domador, ya ${n === 1 ? 'domada' : 'domadas'}.`;
  return {
    ...estado,
    ganadero: { ...estado.ganadero, corral: { ...corral, animales: corral.animales.filter((a) => !especieDom(a.especie)) } },
    domesticacion: {
      ...dom,
      campo: { ...campo, dia: campo.dia ?? corral.dia, sig, animales, log: [{ dia: corral.dia ?? 0, texto, bueno: true }, ...campo.log].slice(0, 30) },
    },
  };
}
