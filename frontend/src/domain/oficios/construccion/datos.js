/**
 * Tablas de la Construcción (data/oficios/construccion.json, AgSt 2.55).
 *
 * Lo que hace el constructor:
 *   · Prepara materiales para las obras: sillares (de la piedra de la
 *     Cantera), vigas (de la madera del Leñador) y argamasa (caliza con yeso o
 *     arcilla). En una obra, cada sillar o viga cuenta como 3 unidades de su
 *     piedra o madera y suma calidad; 10 baldes de argamasa la acortan.
 *   · Trabaja en las obras de sus Terrenos (las acorta y les sube la calidad).
 *   · Hace encargos de varias jornadas para clientes.
 *
 * Lo preparado va al Acopio de obra (la bolsa del oficio), con claves
 * «recurso|calidad» («sillar-granito|fina», «viga-pino|comun», «argamasa|comun»).
 */
import C from '../../../data/oficios/construccion.json';
import { crearDef } from '../faena/datos.js';

export const CONS = C;
export const DEF = crearDef(C);
export const CAL_MATERIAL = ['pobre', 'comun', 'fina', 'excepcional'];
/** Calidades de una obra de los Terrenos (las de domain/shop/estate.js). */
export const CAL_OBRA = C.calidadesObra;

/** El preparado de una piedra o madera en bruto («cantera:granito» → «sillar-granito»). → id o null */
const PREPARADO_DE = new Map(Object.entries(C.recursos).filter(([, r]) => r.de).map(([id, r]) => [`${r.de.oficio}:${r.de.recurso}`, id]));
export const preparadoDe = (oficio, recurso) => PREPARADO_DE.get(`${oficio}:${recurso}`) ?? null;

/** Tipo de un preparado: 'sillar', 'viga' o 'argamasa' (o null). */
export function tipoPreparado(recurso) {
  const r = C.recursos[recurso];
  if (!r) return null;
  return r.categoria === 'mezcla' ? 'argamasa' : r.categoria;
}

/** Recursos de un tipo («sillar» → ['sillar-caliza', …]). */
export const recursosDeTipo = (tipo) => Object.keys(C.recursos).filter((id) => tipoPreparado(id) === tipo);

/** «2 sillares, 4 baldes de argamasa» */
export function textoMateriales(materiales = {}) {
  const nombres = { sillar: ['sillar', 'sillares'], viga: ['viga', 'vigas'], argamasa: ['balde de argamasa', 'baldes de argamasa'] };
  return Object.entries(materiales).map(([t, n]) => `${n} ${nombres[t]?.[n === 1 ? 0 : 1] ?? t}`).join(', ');
}

export const estacion = (id) => C.estaciones[id] ?? null;
