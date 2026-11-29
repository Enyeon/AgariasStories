/** Estado propio de un oficio de faena: si el PJ dejó preparada una lectura (ventaja en la siguiente tarea). */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function normalizarFaena(raw) {
  const e = isObj(raw) ? raw : {};
  return { ...(Number.isInteger(e.lectura) && e.lectura > 0 ? { lectura: e.lectura } : {}) };
}
