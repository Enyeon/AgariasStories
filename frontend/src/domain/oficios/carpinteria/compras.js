/**
 * El Mercado de la Carpintería (AgSt 2.51): comprar o alquilar el torno,
 * comprar herrajes, cuerda y acabados, y comprar las herramientas (sierras,
 * garlopas y gubias, que van al inventario y se mellan como las demás).
 * Devuelven { estado?, item?, gastoCp, texto } o { error }; la pantalla cobra.
 */
import { CARP as C, acabado } from './datos.js';
import { formatCp } from '../../money.js';
import { createItem } from '../../schema.js';

const sinDinero = (cp, dineroCp) => (dineroCp < cp ? `No te alcanza: cuesta ${formatCp(cp)}.` : '');

export function comprarEstacion(estado, id, { dineroCp }) {
  const e = C.estaciones[id];
  if (!e || e.fija) return { error: 'Eso no se vende.' };
  if (estado.estaciones?.[id]) return { error: `Ya tienes ${e.nombre.toLowerCase()}.` };
  const err = sinDinero(e.precioCp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, estaciones: { ...estado.estaciones, [id]: true } }, gastoCp: e.precioCp, texto: `${e.icono} Compras el ${e.nombre.toLowerCase()}: ya es tuyo.` };
}

export function alquilarEstacion(estado, id, { dia, dineroCp }) {
  const e = C.estaciones[id];
  if (!e || e.fija) return { error: 'Eso no se alquila.' };
  if (estado.estaciones?.[id]) return { error: `Ya tienes ${e.nombre.toLowerCase()}.` };
  if (estado.alquiler?.[id] === dia) return { error: 'Ya lo alquilaste hoy.' };
  const err = sinDinero(e.alquilerCp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, alquiler: { ...estado.alquiler, [id]: dia } }, gastoCp: e.alquilerCp, texto: `${e.icono} Alquilas el ${e.nombre.toLowerCase()} por hoy.` };
}

/** Lo que se vende suelto: herrajes, cuerda y acabados. → { id, nombre, icono, precioCp } */
export function insumosTienda() {
  return [
    ...Object.entries(C.tipos).filter(([, t]) => t.tienda).map(([id, t]) => ({ id, nombre: t.tienda.nombre, icono: t.icono, precioCp: t.tienda.precioCp, texto: '' })),
    ...Object.entries(C.acabados).filter(([, a]) => a.tienda).map(([id, a]) => ({ id, nombre: a.tienda.nombre, icono: a.icono, precioCp: a.tienda.precioCp, texto: a.texto })),
  ];
}

export function comprarInsumo(estado, id, n, { dineroCp }) {
  const t = insumosTienda().find((x) => x.id === id);
  if (!t) return { error: 'Eso no se vende.' };
  const cant = Math.max(1, Math.min(20, Math.trunc(n) || 1));
  const cp = t.precioCp * cant;
  const err = sinDinero(cp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, insumos: { ...estado.insumos, [id]: Math.min(999, (estado.insumos?.[id] ?? 0) + cant) } }, gastoCp: cp, texto: `${t.icono} Compras ${cant} × ${t.nombre.toLowerCase()}.` };
}

/** Herramientas a la venta (las que tienen precio). → [{ familia, id, nombre, bono, dureza, precioCp }] */
export function herramientasTienda() {
  return Object.entries(C.herramientas).flatMap(([familia, f]) => f.lista.filter((h) => h.precio).map((h) => ({ familia, icono: f.icono, ...h, precioCp: Math.round(h.precio * 100) })));
}

/** Comprar una herramienta: va al inventario. → { item, gastoCp, texto } o { error } */
export function comprarHerramienta(id, { dineroCp }) {
  const h = herramientasTienda().find((x) => x.id === id);
  if (!h) return { error: 'Esa herramienta no se vende.' };
  const err = sinDinero(h.precioCp, dineroCp);
  if (err) return { error: err };
  const para = { sierra: 'aserrar', garlopa: 'cepillar', gubias: 'tallar' }[h.familia];
  return {
    item: createItem({
      name: h.nombre, quantity: 1, ref: h.id, cat: 'herramienta', weight: h.familia === 'gubias' ? 2 : 3, valueCp: h.precioCp,
      notes: `Oficios · Carpintería: para ${para}. Bono ${h.bono >= 0 ? `+${h.bono}` : h.bono}, madera de dureza hasta ${h.dureza}. Con 5 muescas se rompe.`,
    }),
    gastoCp: h.precioCp, texto: `${h.icono} Compras ${h.nombre.toLowerCase()}: está en tu inventario.`,
  };
}

export { acabado };
