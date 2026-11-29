/**
 * Estado de Caza: la salida en curso (escena) y los contratos ya hechos hoy.
 * La escena se guarda tal cual tras cada acción (sus tiradas tienen semilla).
 */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const cazaVacia = () => ({ escena: null, hechos: { dia: 0, ids: [] } });

export function normalizarCaza(raw) {
  const d = cazaVacia();
  if (!isObj(raw)) return d;
  const e = raw.escena;
  if (isObj(e) && ['caceria', 'contrato'].includes(e.modo) && typeof e.zona === 'string' && JSON.stringify(e).length < 60_000) {
    d.escena = { ...e, log: Array.isArray(e.log) ? e.log.slice(-60) : [], lotes: Array.isArray(e.lotes) ? e.lotes.slice(0, 200) : [] };
  }
  if (isObj(raw.hechos)) d.hechos = { dia: Math.trunc(Number(raw.hechos.dia) || 0), ids: (Array.isArray(raw.hechos.ids) ? raw.hechos.ids : []).filter((x) => typeof x === 'string').slice(0, 10) };
  return d;
}
