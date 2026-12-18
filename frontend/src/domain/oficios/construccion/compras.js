/**
 * El Mercado de la Construcción (AgSt 2.55): comprar o alquilar el banco de
 * cantero y el andamio, y comprar herramientas de albañil (van al inventario y
 * se mellan como las demás). Devuelven { estado?, item?, gastoCp, texto } o
 * { error }; la pantalla cobra.
 */
import { CONS as C } from './datos.js';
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

/** Herramientas a la venta (las que tienen precio). → [{ id, nombre, bono, precioCp, icono }] */
export function herramientasTienda() {
  const f = C.herramientas.albanil;
  return f.lista.filter((h) => h.precio).map((h) => ({ icono: f.icono, ...h, precioCp: Math.round(h.precio * 100) }));
}

/** Comprar herramientas de albañil: van al inventario. → { item, gastoCp, texto } o { error } */
export function comprarHerramienta(id, { dineroCp }) {
  const h = herramientasTienda().find((x) => x.id === id);
  if (!h) return { error: 'Esa herramienta no se vende.' };
  const err = sinDinero(h.precioCp, dineroCp);
  if (err) return { error: err };
  return {
    item: createItem({
      name: h.nombre, quantity: 1, ref: h.id, cat: 'herramienta', weight: 8, valueCp: h.precioCp,
      notes: `Oficios · Construcción: paleta, plomada, nivel y mazo. Bono ${h.bono >= 0 ? `+${h.bono}` : h.bono}. Con 5 muescas se rompe.`,
    }),
    gastoCp: h.precioCp, texto: `${h.icono} Compras ${h.nombre.toLowerCase()}: están en tu inventario.`,
  };
}
