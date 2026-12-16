/**
 * Estado de la Carpintería guardado en la ficha (character.oficios.estado.carpinteria):
 *
 *   estaciones  { torno: true } lo que compró (para siempre)
 *   alquiler    { torno: día } lo alquilado y para qué día
 *   insumos     { herrajes: n, cuerda: n, barniz: n, … } comprados en el Mercado
 *   secando     [{ id, madera, calidad, n, listo }] haces en el secadero (listo = día)
 *   diario      [{ dia, texto }] lo último que hizo
 *   tiradas     cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { CARP as C, madera, CAL_MATERIAL } from './datos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const DIARIO_MAX = 20;
const COMPRABLES = Object.keys(C.estaciones).filter((k) => !C.estaciones[k].fija);
/** Lo que se compra suelto en el Mercado: herrajes, cuerda y acabados. */
export const INSUMOS = Object.freeze([
  ...Object.entries(C.tipos).filter(([, t]) => t.tienda).map(([id]) => id),
  ...Object.entries(C.acabados).filter(([, a]) => a.tienda).map(([id]) => id),
]);

function normSecando(v) {
  if (!isObj(v) || !madera(v.madera) || !CAL_MATERIAL.includes(v.calidad)) return null;
  const id = str(v.id, 40);
  if (!id) return null;
  return { id, madera: v.madera, calidad: v.calidad, n: int(v.n, 1, C.secar.max, 1), listo: int(v.listo, 0, DIA, 0) };
}

export function normalizarCarpinteria(raw) {
  const e = isObj(raw) ? raw : {};
  const estaciones = {};
  if (isObj(e.estaciones)) for (const k of COMPRABLES) if (e.estaciones[k] === true) estaciones[k] = true;
  const alquiler = {};
  if (isObj(e.alquiler)) for (const k of COMPRABLES) if (e.alquiler[k] !== undefined) alquiler[k] = int(e.alquiler[k], 0, DIA, 0);
  const insumos = {};
  if (isObj(e.insumos)) for (const k of INSUMOS) { const n = int(e.insumos[k], 0, 999, 0); if (n) insumos[k] = n; }
  const vistos = new Set();
  const secando = (Array.isArray(e.secando) ? e.secando : []).map(normSecando).filter((x) => x && !vistos.has(x.id) && vistos.add(x.id)).slice(0, C.secar.lotes);
  const diario = (Array.isArray(e.diario) ? e.diario : []).slice(0, DIARIO_MAX).filter(isObj)
    .map((x) => ({ dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300) })).filter((x) => x.texto);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  return { estaciones, alquiler, insumos, secando, diario, ...(tiradas ? { tiradas } : {}) };
}

export const carpinteriaVacia = () => normalizarCarpinteria({});

/** Añade una línea al diario (lo más nuevo arriba). */
export const anotar = (estado, dia, texto) => ({ ...estado, diario: [{ dia, texto: String(texto).slice(0, 300) }, ...(estado.diario ?? [])].slice(0, DIARIO_MAX) });
