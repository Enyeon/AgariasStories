/**
 * Acceso a las tablas de Agricultura (data/oficios/agricultura.json).
 * Equilibrar el oficio es editar ese archivo: aquí sólo hay consultas.
 */
import A from '../../../data/oficios/agricultura.json';
import { cultivoPropio } from './semillas.js';

export const AGRICULTURA = A;
export const TIERRAS = A.tierras;
export const ORDEN_CALIDAD = ['pobre', 'comun', 'fina', 'excepcional'];

export const tierra = (id) => A.tierras.find((t) => t.id === id) ?? null;
export const siguienteTierra = (id) => {
  const i = A.tierras.findIndex((t) => t.id === id);
  return i >= 0 ? A.tierras[i + 1] ?? null : null;
};
/** Un cultivo de la tabla o uno propio (semilla del inventario, «propio-…»). */
export const cultivo = (id) => (Object.hasOwn(A.cultivos, id ?? '') ? A.cultivos[id] : cultivoPropio(id));
export const calidad = (id) => A.calidades[id] ?? A.calidades.comun;

export const valorPo = (recurso, cal = 'comun') => (cultivo(recurso)?.precio ?? 0) * calidad(cal).mult;
export const valorCp = (recurso, cal = 'comun') => Math.round(valorPo(recurso, cal) * 100);

export const DEF = Object.freeze({
  id: 'agricultura',
  unidad: A.unidad,
  pesoLb: A.unidad.pesoLb ?? 2,
  pesoDe: (recurso) => cultivo(recurso)?.pesoLb ?? A.unidad.pesoLb ?? 2,
  stackOf: (recurso) => A.apilado[cultivo(recurso)?.categoria ?? 'hortaliza'] ?? 20,
  valorDe: (recurso, cal) => valorPo(recurso, cal),
  valorCp,
  nombreDe: (recurso) => cultivo(recurso)?.nombre ?? recurso,
  categoriaDe: (recurso) => cultivo(recurso)?.categoria ?? 'hortaliza',
  calidad,
  recurso: (id) => cultivo(id),
  recursos: A.cultivos,
  apilado: A.apilado,
  categorias: A.categorias,
  calidades: A.calidades,
  bolsas: A.bolsas,
});
