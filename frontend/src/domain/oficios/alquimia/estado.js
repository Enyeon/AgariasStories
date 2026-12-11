/**
 * Estado del Alquimista (character.oficios.estado.alquimia):
 *   recetas    ids aprendidas (además de las iniciales)
 *   alquilado  día del mercado en que pagó la mesa del boticario
 *   probadas   mezclas que ya probó sin resultado (para no repetirlas a ciegas)
 *   vitales    lotes de esencias vitales con su día (caducan; AgSt 1.93):
 *              [{ recurso: 'vital-<presa>', calidad, n, dia }]
 *   alambiques mezclas en reposo (AgSt 1.94):
 *              [{ id, receta, nombre, calidad 0–4, n, valorCp, inicio, listo }]
 *   tiradas    cuántas tiradas hizo (2.25): entra en la semilla, así cada intento
 *              es una tirada nueva aunque el reloj del día no avance.
 */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ID = /^[a-z0-9-]{1,40}$/;
const PUREZA = /^(pobre|comun|fina|excepcional)$/;
const MEZCLA = /^[a-z]+(\+[a-z]+){1,3}$/;

export function normalizarAlquimia(raw) {
  const e = isObj(raw) ? raw : {};
  const recetas = [...new Set((Array.isArray(e.recetas) ? e.recetas : []).filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, 80);
  const probadas = [...new Set((Array.isArray(e.probadas) ? e.probadas : []).filter((x) => typeof x === 'string' && MEZCLA.test(x)))].slice(-120);
  const alquilado = Math.max(0, Math.min(100_000, Math.trunc(Number(e.alquilado)) || 0));
  const vitales = (Array.isArray(e.vitales) ? e.vitales : [])
    .filter((x) => isObj(x) && /^vital-[\w-]{1,60}$/.test(x.recurso ?? '') && PUREZA.test(x.calidad ?? ''))
    .map((x) => ({ recurso: x.recurso, calidad: x.calidad, n: Math.max(1, Math.min(999, Math.trunc(Number(x.n)) || 1)), dia: Math.max(0, Math.min(100_000, Math.trunc(Number(x.dia)) || 0)) }))
    .slice(-200);
  const alambiques = (Array.isArray(e.alambiques) ? e.alambiques : [])
    .filter((x) => isObj(x) && /^alb-[a-z0-9]{4,24}$/.test(x.id ?? '') && ID.test(x.receta ?? ''))
    .map((x) => ({
      id: x.id, receta: x.receta, nombre: String(x.nombre ?? '').slice(0, 80),
      calidad: Math.max(0, Math.min(4, Math.trunc(Number(x.calidad)) || 0)),
      n: Math.max(1, Math.min(10, Math.trunc(Number(x.n)) || 1)),
      valorCp: Math.max(0, Math.min(10_000_000, Math.trunc(Number(x.valorCp)) || 0)),
      inicio: Math.max(0, Math.trunc(Number(x.inicio)) || 0),
      listo: Math.max(0, Math.trunc(Number(x.listo)) || 0),
    }))
    .slice(0, 4);
  const tiradas = Math.max(0, Math.min(1e9, Math.trunc(Number(e.tiradas)) || 0));
  // Sin tiradas todavía, no se guarda la clave (los datos de antes quedan igual).
  return { recetas, alquilado, probadas, vitales, alambiques, ...(tiradas ? { tiradas } : {}) };
}
