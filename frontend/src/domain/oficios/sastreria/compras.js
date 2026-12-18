/**
 * El Mercado de la Sastrería (AgSt 2.37): comprar o alquilar la rueca, el
 * telar y la tina, y comprar los tintes que no da la tierra (índigo, lejía).
 * 2.39: los patronarios de Elsa Pato y el puesto de pieles y telas del piso
 * de la Torre donde está el PJ.
 * 2.56: los materiales básicos (hilos, telas, fibras, cuero, pieles, plumas y
 * hierro para los avíos), al precio de tabla con recargo.
 * Devuelven { estado, gastoCp, texto } o { error }; la pantalla cobra.
 */
import { SASTRE as S, color, deLaTorre, patron, DEF, FUENTES } from './datos.js';
import { formatCp } from '../../money.js';
import { recursosDePiso } from '../../lord100/atlas.js';
import { RANGOS } from '../core/maestria.js';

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

/** Comprar un patronario a Elsa Pato (pide su rango de maestría). */
export function comprarPatronario(estado, id, { dineroCp, rangoIndice = 0, dm = false }) {
  const p = S.patronarios.find((x) => x.id === id);
  if (!p) return { error: 'Ese patronario no existe.' };
  if (estado.patronarios?.includes(id)) return { error: `Ya tienes el ${p.nombre.toLowerCase()}.` };
  if (!dm && rangoIndice < p.maestria) return { error: `${S.maestra.nombre} no te lo vende todavía: hace falta ser ${RANGOS[p.maestria]?.nombre ?? ''}.` };
  const err = sinDinero(p.precioCp, dineroCp);
  if (err) return { error: err };
  return {
    estado: { ...estado, patronarios: [...(estado.patronarios ?? []), id] }, gastoCp: p.precioCp,
    texto: `${p.icono} ${S.maestra.nombre} te vende el ${p.nombre.toLowerCase()}: ${p.patrones.map((x) => patron(x)?.nombre).join(', ')}.`,
  };
}

/** Lo que vende el puesto del piso: las pieles y telas del Atlas. → [{ id, nombre, nivel, precioCp, calidad, tipos, prop }] */
export function puestoTorre(piso) {
  if (!piso) return [];
  return recursosDePiso(piso)
    .map((r) => deLaTorre(r.id))
    .filter(Boolean)
    .map((r) => ({ ...r, precioCp: S.torre.precioCp[r.nivel] ?? 400, calidad: S.torre.calidad[r.nivel] ?? 'comun' }));
}

/** Comprar n unidades en el puesto del piso. → { lotes, gastoCp, texto } o { error } (la pantalla cobra y guarda en el Costurero). */
export function comprarTorre(piso, id, n, { dineroCp }) {
  const r = puestoTorre(piso).find((x) => x.id === id);
  if (!r) return { error: 'Eso no se vende en este piso.' };
  const cant = Math.max(1, Math.min(r.nivel === 'unico' ? 1 : 10, Math.trunc(n) || 1));
  const cp = r.precioCp * cant;
  const err = sinDinero(cp, dineroCp);
  if (err) return { error: err };
  return { lotes: [{ recurso: r.id, calidad: r.calidad, n: cant }], gastoCp: cp, texto: `🗼 Compras ${cant} × ${r.nombre.toLowerCase()}.` };
}

// ── Materiales (2.56) ─────────────────────────────────────────────────────

const defDe = (oficio) => (oficio === 'sastreria' ? DEF : FUENTES[oficio] ?? null);

/** Lo que se vende en el Mercado. → [{ id, oficio, recurso, nombre, precioCp }] (calidad común) */
export function materialesMercado() {
  return (S.mercado?.materiales ?? []).map(({ oficio, recurso }) => {
    const def = defDe(oficio);
    const base = def?.valorCp?.(recurso, 'comun') ?? 0;
    if (!def || !base) return null;
    return { id: `${oficio}:${recurso}`, oficio, recurso, nombre: def.nombreDe(recurso), precioCp: Math.max(1, Math.round(base * (S.mercado.recargo ?? 1.5))) };
  }).filter(Boolean);
}

/**
 * Comprar n unidades (comunes) de un material. → { meter: { oficio, def, recurso, calidad, n }, gastoCp, texto } o { error }
 * La pantalla cobra y lo mete en la bolsa de su oficio (hilos y telas, en el Costurero).
 */
export function comprarMaterial(id, n, { dineroCp }) {
  const m = materialesMercado().find((x) => x.id === id);
  if (!m) return { error: 'Eso no se vende aquí.' };
  const cant = Math.max(1, Math.min(20, Math.trunc(n) || 1));
  const cp = m.precioCp * cant;
  const err = sinDinero(cp, dineroCp);
  if (err) return { error: err };
  return { meter: { oficio: m.oficio, def: defDe(m.oficio), recurso: m.recurso, calidad: 'comun', n: cant }, gastoCp: cp, texto: `🧵 Compras ${cant} × ${m.nombre.toLowerCase()}.` };
}
