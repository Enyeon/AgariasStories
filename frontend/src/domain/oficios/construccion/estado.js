/**
 * Estado de la Construcción guardado en la ficha (character.oficios.estado.construccion):
 *
 *   estaciones  { 'banco-cantero': true, andamio: true } lo comprado (para siempre)
 *   alquiler    { andamio: día } lo alquilado y para qué día
 *   encargos    [{ id, cliente, trabajo, dias, hasta, pagoCp, avance, exitos, fallos, puestos }]
 *               avance = días de trabajo hechos; puestos = ya llevó los materiales
 *   ofertas     { dia, tomadas: [id] } qué ofertas de hoy ya tomó o rechazó
 *   diario      [{ dia, texto }] lo último que hizo
 *   tiradas     cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *   vehiculos   [{ uid, tipo, nombre, calidad, obra?, contents }] carretas y barcos (2.60, vehiculos.js)
 *
 * Lo que se trabaja en las obras de los Terrenos se guarda en el mercado de
 * la Tienda (world.estate), no aquí. Normaliza lo que venga de un archivo o
 * de otro dispositivo: nunca confía en él.
 */
import { CONS as C } from './datos.js';
import { normalizarVehiculos } from './vehiculos-estado.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const DIARIO_MAX = 20;
const COMPRABLES = Object.keys(C.estaciones).filter((k) => !C.estaciones[k].fija);
export const trabajo = (id) => C.encargos.trabajos.find((t) => t.id === id) ?? null;

function normEncargo(v) {
  if (!isObj(v)) return null;
  const id = str(v.id, 60);
  const t = trabajo(v.trabajo);
  if (!id || !t) return null;
  const dias = int(v.dias, t.dias[0], t.dias[1], t.dias[0]);
  return {
    id, cliente: str(v.cliente, 80) || 'Un cliente', trabajo: t.id, dias,
    hasta: int(v.hasta, 0, DIA, 0), pagoCp: int(v.pagoCp, 1, 10_000_000, 1),
    avance: int(v.avance, 0, dias, 0), exitos: int(v.exitos, 0, 99, 0), fallos: int(v.fallos, 0, 99, 0),
    ...(v.puestos === true ? { puestos: true } : {}),
  };
}

export function normalizarConstruccion(raw) {
  const e = isObj(raw) ? raw : {};
  const estaciones = {};
  if (isObj(e.estaciones)) for (const k of COMPRABLES) if (e.estaciones[k] === true) estaciones[k] = true;
  const alquiler = {};
  if (isObj(e.alquiler)) for (const k of COMPRABLES) if (e.alquiler[k] !== undefined) alquiler[k] = int(e.alquiler[k], 0, DIA, 0);
  const vistos = new Set();
  const encargos = (Array.isArray(e.encargos) ? e.encargos : []).map(normEncargo).filter((x) => x && !vistos.has(x.id) && vistos.add(x.id)).slice(0, C.encargos.max);
  const ofertas = isObj(e.ofertas) ? { dia: int(e.ofertas.dia, 0, DIA, 0), tomadas: [...new Set((Array.isArray(e.ofertas.tomadas) ? e.ofertas.tomadas : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 60)))].slice(0, 20) } : null;
  const diario = (Array.isArray(e.diario) ? e.diario : []).slice(0, DIARIO_MAX).filter(isObj)
    .map((x) => ({ dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300) })).filter((x) => x.texto);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  const vehiculos = normalizarVehiculos(e.vehiculos);
  return { estaciones, alquiler, encargos, diario, ...(ofertas ? { ofertas } : {}), ...(tiradas ? { tiradas } : {}), ...(vehiculos.length ? { vehiculos } : {}) };
}

export const construccionVacia = () => normalizarConstruccion({});

/** Añade una línea al diario (lo más nuevo arriba). */
export const anotar = (estado, dia, texto) => ({ ...estado, diario: [{ dia, texto: String(texto).slice(0, 300) }, ...(estado.diario ?? [])].slice(0, DIARIO_MAX) });
