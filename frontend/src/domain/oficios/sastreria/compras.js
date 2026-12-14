/**
 * El Mercado de la Sastrería (AgSt 2.37): comprar o alquilar la rueca, el
 * telar y la tina, y comprar los tintes que no da la tierra (índigo, lejía).
 * Devuelven { estado, gastoCp, texto } o { error }; la pantalla cobra.
 */
import { SASTRE as S, color } from './datos.js';
import { formatCp } from '../../money.js';

const sinDinero = (cp, dineroCp) => (dineroCp < cp ? `No te alcanza: cuesta ${formatCp(cp)}.` : '');

export function comprarEstacion(estado, id, { dineroCp }) {
  const e = S.estaciones[id];
  if (!e || e.fija) return { error: 'Eso no se vende.' };
  if (estado.estaciones?.[id]) return { error: `Ya tienes ${e.nombre.toLowerCase()}.` };
  const err = sinDinero(e.precioCp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, estaciones: { ...estado.estaciones, [id]: true } }, gastoCp: e.precioCp, texto: `${e.icono} Compras ${e.nombre.toLowerCase()}: ya es tuya.` };
}

export function alquilarEstacion(estado, id, { dia, dineroCp }) {
  const e = S.estaciones[id];
  if (!e || e.fija) return { error: 'Eso no se alquila.' };
  if (estado.estaciones?.[id]) return { error: `Ya tienes ${e.nombre.toLowerCase()}.` };
  if (estado.alquiler?.[id] === dia) return { error: `Ya la alquilaste hoy.` };
  const err = sinDinero(e.alquilerCp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, alquiler: { ...estado.alquiler, [id]: dia } }, gastoCp: e.alquilerCp, texto: `${e.icono} Alquilas ${e.nombre.toLowerCase()} por hoy.` };
}

export function comprarTinte(estado, id, n, { dineroCp }) {
  const t = color(id)?.tienda;
  if (!t) return { error: 'Ese tinte no se vende.' };
  const cant = Math.max(1, Math.min(10, Math.trunc(n) || 1));
  const cp = t.precioCp * cant;
  const err = sinDinero(cp, dineroCp);
  if (err) return { error: err };
  return { estado: { ...estado, tintes: { ...estado.tintes, [id]: Math.min(999, (estado.tintes?.[id] ?? 0) + cant) } }, gastoCp: cp, texto: `🎨 Compras ${cant} × ${t.nombre.toLowerCase()}.` };
}
