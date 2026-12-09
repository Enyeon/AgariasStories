/**
 * Ciclotecnia (AgSt 2.07): definición del oficio para el núcleo de Oficios.
 * No tiene bolsa: lo suyo se guarda en grimorios (ver grimorio.js).
 */
export { CICLO, CIRCULOS, circuloDe } from './hoja.js';

export const DEF = Object.freeze({
  id: 'ciclotecnia',
  bolsas: [{ id: 'grimorio', nombre: 'Grimorio', casillas: 0 }],
  stackOf: () => 1,
  valorDe: () => 0,
  valorCp: () => 0,
  nombreDe: (r) => r,
  calidad: () => ({ id: 'comun', nombre: 'Común', mult: 1 }),
  categoriaDe: () => '',
  categorias: [],
  compradores: [],
  calidades: {},
});
