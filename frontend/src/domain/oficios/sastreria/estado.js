/**
 * Estado de la Sastrería guardado en la ficha (character.oficios.estado.sastreria):
 *
 *   estaciones  { rueca: true, … } las que compró (para siempre)
 *   alquiler    { rueca: día, … } lo alquilado y para qué día
 *   tintes      { azul: n, blanco: n } tintes comprados en el Mercado
 *   encargos    [{ id, cliente, patron, calidad, color?, n?, hasta, pagoCp }] aceptados (n: uniformes en lote, 2.39)
 *   patrones    ids de los patrones que descubrió experimentando (2.39)
 *   patronarios ids de los patronarios que compró a Elsa Pato (2.39)
 *   ofertas     { dia, tomadas: [id] } qué ofertas de hoy ya tomó o rechazó
 *   diario      [{ dia, texto }] lo último que hizo
 *   tiradas     cuántas tiradas hizo (entra en la semilla: nunca se repite una)
 *
 * Normaliza lo que venga de un archivo o de otro dispositivo: nunca confía en él.
 */
import { SASTRE as S, patron, calidadPrenda, color } from './datos.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const DIA = 100_000;
export const DIARIO_MAX = 20;
const COMPRABLES = Object.keys(S.estaciones).filter((k) => !S.estaciones[k].fija);
const TINTES_TIENDA = Object.keys(S.colores).filter((k) => S.colores[k].tienda);

function normEncargo(v) {
  if (!isObj(v)) return null;
  const id = str(v.id, 60);
  if (!id || !patron(v.patron) || !calidadPrenda(v.calidad)) return null;
  return {
    id, cliente: str(v.cliente, 80) || 'Un cliente', patron: v.patron, calidad: v.calidad,
    ...(color(v.color) ? { color: v.color } : {}),
    ...(int(v.n, 1, 10, 1) > 1 ? { n: int(v.n, 1, 10, 1) } : {}),
    hasta: int(v.hasta, 0, DIA, 0), pagoCp: int(v.pagoCp, 1, 10_000_000, 1),
  };
}

export function normalizarSastreria(raw) {
  const e = isObj(raw) ? raw : {};
  const estaciones = {};
  if (isObj(e.estaciones)) for (const k of COMPRABLES) if (e.estaciones[k] === true) estaciones[k] = true;
  const alquiler = {};
  if (isObj(e.alquiler)) for (const k of COMPRABLES) if (e.alquiler[k] !== undefined) alquiler[k] = int(e.alquiler[k], 0, DIA, 0);
  const tintes = {};
  if (isObj(e.tintes)) for (const k of TINTES_TIENDA) { const n = int(e.tintes[k], 0, 999, 0); if (n) tintes[k] = n; }
  const vistos = new Set();
  const encargos = (Array.isArray(e.encargos) ? e.encargos : []).map(normEncargo).filter((x) => x && !vistos.has(x.id) && vistos.add(x.id)).slice(0, S.encargos.max);
  const ofertas = isObj(e.ofertas) ? { dia: int(e.ofertas.dia, 0, DIA, 0), tomadas: [...new Set((Array.isArray(e.ofertas.tomadas) ? e.ofertas.tomadas : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 60)))].slice(0, 20) } : null;
  const diario = (Array.isArray(e.diario) ? e.diario : []).slice(0, DIARIO_MAX).filter(isObj)
    .map((x) => ({ dia: int(x.dia, 0, DIA, 0), texto: str(x.texto, 300) })).filter((x) => x.texto);
  const tiradas = int(e.tiradas, 0, 1e9, 0);
  const patrones = [...new Set((Array.isArray(e.patrones) ? e.patrones : []).filter((id) => patron(id)?.fuente === 'descubrir').map((id) => patron(id).id))];
  const patronarios = [...new Set((Array.isArray(e.patronarios) ? e.patronarios : []).filter((id) => S.patronarios.some((x) => x.id === id)))];
  return {
    estaciones, alquiler, tintes, encargos, diario, patrones, patronarios,
    ...(ofertas ? { ofertas } : {}),
    ...(tiradas ? { tiradas } : {}),
  };
}

export const sastreriaVacia = () => normalizarSastreria({});

/** Añade una línea al diario (lo más nuevo arriba). */
export const anotar = (estado, dia, texto) => ({ ...estado, diario: [{ dia, texto: String(texto).slice(0, 300) }, ...(estado.diario ?? [])].slice(0, DIARIO_MAX) });
