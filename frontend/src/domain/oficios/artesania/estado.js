/**
 * Estado de la Artesanía guardado en la ficha (character.oficios.estado.artesania):
 *
 *   puestos   { cuba: true, … } los que compró (para siempre; la olla y el banco siempre están)
 *   insumos   { sal: n, vinagre: n, lejia: n, mecha: n } lo comprado en el Mercado
 *   cava      [{ id, receta, calidad, n, desde, listo }] lo que se cura o madura
 *   encargos  [{ id, cliente, recurso, calidad, n, hasta, pagoCp }] aceptados
 *   ofertas   { dia, tomadas: [id] } qué ofertas de hoy ya tomó o rechazó
 *   diario    [{ dia, texto }] lo último que hizo
 *   tiradas   cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { ART as A, receta, producto } from './datos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const DIARIO_MAX = 20;
/** Tope de estantes que se guardan (la cava más grande posible). */
export const CAVA_MAX = A.cava.estantes + A.cava.especialidad + 8;
const COMPRABLES = Object.keys(A.puestos).filter((k) => !A.puestos[k].fija);
const CALS = Object.keys(A.calidades);

function normCava(v) {
  if (!isObj(v)) return null;
  const id = str(v.id, 60);
  if (!id || !receta(v.receta)?.curado || !CALS.includes(v.calidad)) return null;
  const desde = int(v.desde, 0, DIA, 0);
  return { id, receta: v.receta, calidad: v.calidad, n: int(v.n, 1, 99, 1), desde, listo: int(v.listo, desde, DIA, desde) };
}

function normEncargo(v) {
  if (!isObj(v)) return null;
  const id = str(v.id, 60);
  if (!id || !producto(v.recurso) || !CALS.includes(v.calidad)) return null;
  return {
    id, cliente: str(v.cliente, 80) || 'Un cliente', recurso: v.recurso, calidad: v.calidad,
    n: int(v.n, 1, 20, 1), hasta: int(v.hasta, 0, DIA, 0), pagoCp: int(v.pagoCp, 1, 10_000_000, 1),
  };
}

const unicos = (lista, norm, max) => {
  const vistos = new Set();
  return (Array.isArray(lista) ? lista : []).map(norm).filter((x) => x && !vistos.has(x.id) && vistos.add(x.id)).slice(0, max);
};

export function normalizarArtesania(raw) {
  const e = isObj(raw) ? raw : {};
  const puestos = {};
  if (isObj(e.puestos)) for (const k of COMPRABLES) if (e.puestos[k] === true) puestos[k] = true;
  const insumos = {};
  if (isObj(e.insumos)) for (const k of Object.keys(A.insumos)) { const n = int(e.insumos[k], 0, A.insumosMax, 0); if (n) insumos[k] = n; }
  const ofertas = isObj(e.ofertas) ? { dia: int(e.ofertas.dia, 0, DIA, 0), tomadas: [...new Set((Array.isArray(e.ofertas.tomadas) ? e.ofertas.tomadas : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 60)))].slice(0, 20) } : null;
  const diario = (Array.isArray(e.diario) ? e.diario : []).slice(0, DIARIO_MAX).filter(isObj)
    .map((x) => ({ dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300) })).filter((x) => x.texto);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  return {
    puestos, insumos,
    cava: unicos(e.cava, normCava, CAVA_MAX),
    encargos: unicos(e.encargos, normEncargo, A.encargos.max),
    diario,
    ...(ofertas ? { ofertas } : {}),
    ...(tiradas ? { tiradas } : {}),
  };
}

export const artesaniaVacia = () => normalizarArtesania({});

/** Añade una línea al diario (lo más nuevo arriba). */
export const anotar = (estado, dia, texto) => ({ ...estado, diario: [{ dia, texto: String(texto).slice(0, 300) }, ...(estado.diario ?? [])].slice(0, DIARIO_MAX) });
