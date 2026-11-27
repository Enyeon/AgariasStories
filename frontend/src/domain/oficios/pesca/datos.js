/**
 * Acceso a las tablas de Pesca (data/oficios/pesca.json). Equilibrar el
 * oficio es editar ese archivo: aquí sólo hay consultas.
 */
import P from '../../../data/oficios/pesca.json';

export const PESCA = P;
export const ZONAS = P.zonas;
export const ORDEN_CALIDAD = ['pobre', 'comun', 'fina', 'excepcional'];

export const zona = (id) => P.zonas.find((z) => z.id === id) ?? null;
export const siguienteZona = (id) => {
  const i = P.zonas.findIndex((z) => z.id === id);
  return i >= 0 ? P.zonas[i + 1] ?? null : null;
};
export const especie = (id) => P.especies[id] ?? null;
export const calidad = (id) => P.calidades[id] ?? P.calidades.comun;

/** PO por pieza de una especie en una calidad. */
export const valorPo = (recurso, cal = 'comun') => (especie(recurso)?.precio ?? 0) * calidad(cal).mult;
export const valorCp = (recurso, cal = 'comun') => Math.round(valorPo(recurso, cal) * 100);

/** Lo que necesita el núcleo común (bolsas, recompensas, comprador). */
export const DEF = Object.freeze({
  id: 'pesca',
  unidad: P.unidad,
  pesoLb: P.unidad.pesoLb ?? 2,
  /** Cada especie pesa lo suyo al pasarla al inventario. */
  pesoDe: (recurso) => especie(recurso)?.pesoLb ?? P.unidad.pesoLb ?? 2,
  stackOf: (recurso) => P.apilado[especie(recurso)?.categoria ?? 'pez'] ?? 15,
  valorDe: (recurso, cal) => valorPo(recurso, cal),
  valorCp,
  nombreDe: (recurso) => especie(recurso)?.nombre ?? recurso,
  categoriaDe: (recurso) => especie(recurso)?.categoria ?? 'pez',
  calidad,
  recurso: (id) => especie(id),
  recursos: P.especies,
  apilado: P.apilado,
  categorias: P.categorias,
  calidades: P.calidades,
  bolsas: P.bolsas,
});
