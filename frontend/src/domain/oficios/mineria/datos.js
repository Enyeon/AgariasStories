/**
 * Acceso a las tablas de Minería (data/oficios/mineria.json). Equilibrar el
 * oficio es editar ese archivo: aquí sólo hay consultas.
 */
import M from '../../../data/oficios/mineria.json';

export const MINERIA = M;
export const ESTRATOS = M.estratos;
export const CALIDADES = M.calidades;
export const ORDEN_CALIDAD = ['pobre', 'comun', 'fina', 'excepcional'];

export const estrato = (id) => M.estratos.find((e) => e.id === id) ?? null;
export const estratoDePiso = (piso) => M.estratos.find((e) => piso >= e.pisos[0] && piso <= e.pisos[1]) ?? null;
export const siguienteEstrato = (id) => {
  const i = M.estratos.findIndex((e) => e.id === id);
  return i >= 0 ? M.estratos[i + 1] ?? null : null;
};
export const mineral = (id) => M.minerales[id] ?? null;
export const calidad = (id) => M.calidades[id] ?? M.calidades.comun;
export const perfil = (id) => M.perfiles[id] ?? null;
export const rasgo = (id) => M.rasgos.find((r) => r.id === id) ?? M.rasgos[0];

/** PO por carga de un mineral en una calidad. */
export const valorPo = (recurso, cal = 'comun') => (mineral(recurso)?.precio ?? 0) * calidad(cal).mult;
/** Lo mismo en piezas de cobre (el sistema de dinero trabaja en pc). */
export const valorCp = (recurso, cal = 'comun') => Math.round(valorPo(recurso, cal) * 100);

/** Mineral de la lista d6 de un estrato (resuelve las tiradas especiales). */
export function mineralDeLista(est, cara, r) {
  const id = est.lista[Math.max(0, Math.min(5, cara - 1))];
  const especial = M.tiradaEspecial[id];
  return especial ? especial.d6[r.d(6) - 1] : id;
}

/** Lo que necesita el núcleo común (bolsas, recompensas, comprador). */
export const DEF = Object.freeze({
  id: 'mineria',
  unidad: M.unidad,
  pesoLb: M.unidad.pesoLb ?? 22,
  stackOf: (recurso) => M.apilado[mineral(recurso)?.categoria ?? 'mena'] ?? 20,
  valorDe: (recurso, cal) => valorPo(recurso, cal),
  valorCp,
  nombreDe: (recurso) => mineral(recurso)?.nombre ?? recurso,
  categoriaDe: (recurso) => mineral(recurso)?.categoria ?? 'mena',
  calidad,
  /** Datos de presentación de un recurso (nombre, color, brillo, categoría). */
  recurso: (id) => mineral(id),
  recursos: M.minerales,
  /** Pilas por categoría y sus nombres (para la bolsa y el comprador). */
  apilado: M.apilado,
  categorias: { mena: 'menas', gema: 'gemas', rareza: 'rarezas', unico: 'únicos' },
  calidades: M.calidades,
  bolsas: M.bolsas,
});
