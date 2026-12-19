/**
 * Encargos de clientes de la Artesanía (AgSt 2.63). Cada día llegan unas
 * ofertas: unas piezas de lo que sabes hacer, con una calidad mínima y un
 * plazo. Aceptada, se entrega desde la Despensa del artesano antes de que
 * venza; el cliente paga más que el Tendero (y un poco más si la calidad
 * supera lo pedido). Si vence, el cliente se va y no paga nada.
 */
import { ART as A, CAL, DEF, producto } from './datos.js';
import { createRng } from '../../shop/rng.js';
import { contenidoDe } from '../core/recompensas.js';

const E = A.encargos;
const idx = (c) => CAL.indexOf(c);

/** Las ofertas de hoy (las mismas todo el día). → [{ id, cliente, recurso, calidad, n, hasta, pagoCp }] */
export function ofertasDelDia({ seed, dia, recetas, estado }) {
  if (!recetas?.length) return [];
  const rng = createRng(String(seed), 'artesania-encargos', String(dia));
  const tomadas = new Set(estado?.ofertas?.dia === dia ? estado.ofertas.tomadas : []);
  const out = [];
  for (let i = 0; i < E.ofertas; i += 1) {
    const rec = rng.pick(recetas);
    const calidad = rec.rango >= 1 && rng.chance(0.4) ? 'fina' : 'comun';
    const n = Math.max(1, Math.min(rec.sale.n * 2, rng.int(1, Math.max(1, rec.sale.n + 1))));
    const id = `art-${dia}-${i}`;
    if (tomadas.has(id)) continue;
    out.push({ id, cliente: rng.pick(E.clientes), recurso: rec.sale.recurso, calidad, n, hasta: dia + rng.int(E.plazo[0], E.plazo[1]), pagoCp: Math.round(DEF.valorCp(rec.sale.recurso, calidad) * n * E.pago) });
  }
  return out;
}

const marcarTomada = (estado, dia, id) => {
  const prev = estado.ofertas?.dia === dia ? estado.ofertas.tomadas : [];
  return { ...estado, ofertas: { dia, tomadas: [...new Set([...prev, id])] } };
};

/** «3 × Queso curado, al menos fina». */
export function textoEncargo(e) {
  return `${e.n > 1 ? `${e.n} × ` : ''}${producto(e.recurso)?.nombre ?? e.recurso}, al menos ${A.calidades[e.calidad]?.nombre.toLowerCase()}`;
}

/** Acepta una oferta. → { estado, texto } o { error } */
export function aceptar(estado, oferta, dia) {
  if ((estado.encargos ?? []).length >= E.max) return { error: `Ya tienes ${E.max} encargos: entrega alguno primero.` };
  if (!oferta || !producto(oferta.recurso)) return { error: 'Esa oferta ya no está.' };
  return { estado: { ...marcarTomada(estado, dia, oferta.id), encargos: [...(estado.encargos ?? []), oferta] }, texto: `📜 Aceptas el encargo de ${oferta.cliente}: ${textoEncargo(oferta)}.` };
}

/** Rechaza una oferta (no vuelve a salir hoy). */
export const rechazar = (estado, id, dia) => ({ estado: marcarTomada(estado, dia, id), texto: 'Rechazas la oferta.' });

/** Quita los vencidos. → { estado, vencidos } */
export function quitarVencidos(estado, dia) {
  const lista = estado.encargos ?? [];
  const vencidos = lista.filter((e) => e.hasta < dia);
  return { estado: vencidos.length ? { ...estado, encargos: lista.filter((e) => e.hasta >= dia) } : estado, vencidos };
}

/** Lo que se entregaría (las de menor calidad que cumplen), o null si no alcanza. → [{ recurso, calidad, n }] */
export function piezasPara(character, e) {
  const cands = Object.entries(contenidoDe(character, 'artesania'))
    .filter(([k, n]) => n > 0 && k.split('|')[0] === e.recurso && idx(k.split('|')[1]) >= idx(e.calidad))
    .map(([k, n]) => ({ recurso: e.recurso, calidad: k.split('|')[1], n }))
    .sort((a, b) => idx(a.calidad) - idx(b.calidad));
  let falta = e.n;
  const out = [];
  for (const c of cands) {
    if (falta <= 0) break;
    const n = Math.min(falta, c.n);
    out.push({ ...c, n });
    falta -= n;
  }
  return falta > 0 ? null : out;
}

/** Entrega un encargo. → { estado, gasta, pagoCp, xp, log } o { error } */
export function entregar(character, estado, id, dia) {
  const e = (estado.encargos ?? []).find((x) => x.id === id);
  if (!e) return { error: 'Ese encargo ya no está.' };
  if (e.hasta < dia) return { error: `El plazo venció: ${e.cliente} ya no lo quiere.` };
  const l = piezasPara(character, e);
  if (!l) return { error: `No tienes en tu Despensa ${textoEncargo(e)}.` };
  // De más, el 20 % por cada calidad por encima de lo pedido (de media).
  const extra = l.reduce((t, r) => t + Math.max(0, idx(r.calidad) - idx(e.calidad)) * r.n, 0) / e.n;
  return {
    estado: { ...estado, encargos: estado.encargos.filter((y) => y.id !== id) },
    gasta: l.map((r) => ({ oficio: 'artesania', recurso: r.recurso, calidad: r.calidad, n: r.n })),
    pagoCp: Math.round(e.pagoCp * (1 + 0.2 * extra)),
    xp: A.xp.encargo + Math.round(2 * extra),
    log: `📜 Entregas a ${e.cliente} ${textoEncargo(e).replace(/, al menos.*$/, '').toLowerCase()}${extra ? ': mejor de lo que pidió, paga de más' : ''}.`,
  };
}
