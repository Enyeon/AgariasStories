/**
 * Estado del Alquimista (character.oficios.estado.alquimia):
 *   recetas    ids aprendidas (además de las iniciales)
 *   alquilado  día del mercado en que pagó la mesa del boticario
 *   probadas   mezclas que ya probó sin resultado (para no repetirlas a ciegas)
 *   vitales    lotes de esencias vitales con su día (caducan; AgSt 1.93):
 *              [{ recurso: 'vital-<presa>', calidad, n, dia }]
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
  return { recetas, alquilado, probadas, vitales };
}
