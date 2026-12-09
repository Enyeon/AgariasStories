/**
 * Vender lo que forjas (AgSt 1.64, fase 4).
 *
 * Cada día atiende un comprador distinto (el mismo sistema que en los demás
 * oficios: raza, personalidad y experiencia; ±5 %). Paga el 60 % del valor
 * SUGERIDO de la obra según su calidad (no del que escribiste a mano), y una
 * vez al día puedes regatear. PROPUESTA: el 60 %.
 */
import { esPersonajeDm, NO_VENDE } from '../core/dm.js';
import { FORJA } from './datos.js';
import { forjaDe } from './estado.js';
import { compradorDelDia, multiplicador, regatear, porcentaje } from '../core/compradores.js';

export { compradorDelDia, porcentaje };

/** Obras forjadas que llevas en el inventario. → [{ index, item, baseCp }] */
export function obrasEnInventario(character) {
  return (character?.equipment?.items ?? [])
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => (item.forja || String(item.ref ?? '').startsWith('forja-')) && (Number(item.quantity) || 0) > 0)
    .map(({ item, index }) => ({ item, index, baseCp: Math.max(0, Math.round(item.forja?.sugeridoCp ?? item.valueCp ?? 0)) }));
}

/** Lo que ofrece el comprador por una unidad. → { unidadCp, mult } */
export function ofertaObra(obra, comprador, regateo = 0) {
  const mult = multiplicador(comprador, { categoria: obra.item.cat ?? 'equipo', calidad: obra.item.forja?.calidad === 'obra-maestra' ? 'excepcional' : 'comun' }, regateo);
  return { unidadCp: Math.max(0, Math.round(obra.baseCp * FORJA.venta.factor * mult)), mult };
}

/** Ajuste de regateo de hoy (0 si no regateaste hoy). */
export const regateoDeHoy = (character, dia) => {
  const r = forjaDe(character).regateo;
  return r && r.dia === dia ? r.ajuste : 0;
};

/**
 * Vende `qty` unidades de una obra del inventario. Las monedas las cobra
 * aplicarRecompensa (ganaCp). → { character, cp, nombre, n } o { error }
 */
export function venderObra(character, { index, qty = 1, comprador, dia }) {
  if (esPersonajeDm(character)) return { error: NO_VENDE };
  const obra = obrasEnInventario(character).find((o) => o.index === index);
  if (!obra) return { error: 'Esa obra ya no está en tu inventario.' };
  const n = Math.max(1, Math.min(Number(obra.item.quantity) || 0, Math.trunc(Number(qty) || 1)));
  const { unidadCp } = ofertaObra(obra, comprador, regateoDeHoy(character, dia));
  if (!(unidadCp > 0)) return { error: 'Nadie paga nada por eso.' };
  const c = structuredClone(character);
  const it = c.equipment.items[index];
  if ((Number(it.quantity) || 0) - n > 0) it.quantity = Number(it.quantity) - n;
  else c.equipment.items.splice(index, 1);
  return { character: c, cp: unidadCp * n, nombre: obra.item.name, n };
}

/** Regatear con el comprador de hoy (una vez al día). → { character, tirada, ajuste, texto } o { error } */
export function regatearObra(character, { comprador, bono, dia, inspiracion = false }) {
  const f = forjaDe(character);
  if (f.regateo?.dia === dia) return { error: 'Hoy ya regateaste con este comprador.' };
  const r = regatear(comprador, bono, `forja|${dia}`, { inspiracion });
  const c = structuredClone(character);
  c.oficios ??= {};
  c.oficios.estado = { ...(c.oficios.estado ?? {}), forja: { ...f, regateo: { dia, ajuste: r.ajuste } } };
  return { character: c, ...r };
}
