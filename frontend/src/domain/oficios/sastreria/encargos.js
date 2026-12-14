/**
 * Encargos de clientes (AgSt 2.37). Cada día llegan unas ofertas: una prenda
 * de un patrón que conoces, con una calidad mínima, a veces de un color, y
 * un plazo. Aceptada, se entrega desde el Costurero antes de que venza; el
 * cliente paga más que el Sastre del gremio (y un poco más si la calidad
 * supera lo pedido). Si vence, el cliente se va y no paga nada.
 */
import { SASTRE as S, CALIDADES_PRENDA, COLORES, idxPrenda, patron, color, prendaId, valorCp, leer, nombrePrenda } from './datos.js';
import { createRng } from '../../shop/rng.js';
import { contenidoDe } from '../core/recompensas.js';

const E = S.encargos;

/** Precio que paga el cliente. */
export const pagoDe = (pat, calidad, conColor) => Math.round(valorCp(prendaId({ patron: pat.id }), calidad) * E.pago * (conColor ? 1.15 : 1));

/** Las ofertas de hoy (las mismas todo el día). → [{ id, cliente, patron, calidad, color?, hasta, pagoCp }] */
export function ofertasDelDia({ seed, dia, patrones, estado }) {
  if (!patrones?.length) return [];
  const rng = createRng(String(seed), 'encargos', String(dia));
  const tomadas = new Set(estado?.ofertas?.dia === dia ? estado.ofertas.tomadas : []);
  const out = [];
  for (let i = 0; i < E.ofertas; i += 1) {
    const pat = rng.pick(patrones);
    const sube = pat.maestria >= 2 && rng.chance(0.3) ? 2 : pat.maestria >= 1 && rng.chance(0.5) ? 1 : 0;
    const calidad = CALIDADES_PRENDA[1 + sube].id;
    const conColor = pat.piezas.some((p) => p.tipo.startsWith('tela')) && rng.chance(0.35);
    const c = conColor ? rng.pick(COLORES) : null;
    const plazo = rng.int(E.plazo[0], E.plazo[1]);
    const id = `enc-${dia}-${i}`;
    if (tomadas.has(id)) continue;
    out.push({ id, cliente: rng.pick(E.clientes), patron: pat.id, calidad, ...(c ? { color: c } : {}), hasta: dia + plazo, pagoCp: pagoDe(pat, calidad, Boolean(c)) });
  }
  return out;
}

const marcarTomada = (estado, dia, id) => {
  const prev = estado.ofertas?.dia === dia ? estado.ofertas.tomadas : [];
  return { ...estado, ofertas: { dia, tomadas: [...new Set([...prev, id])] } };
};

/** Acepta una oferta. → { estado, texto } o { error } */
export function aceptar(estado, oferta, dia) {
  if ((estado.encargos ?? []).length >= E.max) return { error: `Ya tienes ${E.max} encargos: entrega alguno primero.` };
  if (!oferta || !patron(oferta.patron)) return { error: 'Esa oferta ya no está.' };
  const e = marcarTomada(estado, dia, oferta.id);
  return { estado: { ...e, encargos: [...(estado.encargos ?? []), oferta] }, texto: `📜 Aceptas el encargo de ${oferta.cliente}: ${textoEncargo(oferta)}.` };
}

/** Rechaza una oferta (no vuelve a salir hoy). */
export const rechazar = (estado, id, dia) => ({ estado: marcarTomada(estado, dia, id), texto: 'Rechazas la oferta.' });

/** «Capa de viaje, al menos Buena, carmesí». */
export function textoEncargo(e) {
  const pat = patron(e.patron);
  return [pat?.nombre ?? e.patron, `al menos ${CALIDADES_PRENDA[idxPrenda(e.calidad)]?.nombre.toLowerCase()}`, e.color ? color(e.color)?.nombre : ''].filter(Boolean).join(', ');
}

/** Separa los vencidos. → { vigentes, vencidos } */
export function vencidos(estado, dia) {
  const lista = estado.encargos ?? [];
  return { vigentes: lista.filter((e) => e.hasta >= dia), vencidos: lista.filter((e) => e.hasta < dia) };
}

/** La prenda del Costurero que sirve para un encargo (la de menor calidad que cumple). → { recurso, calidad } o null */
export function prendaPara(character, e) {
  const min = idxPrenda(e.calidad);
  const ok = Object.entries(contenidoDe(character, 'sastreria'))
    .filter(([, n]) => n > 0)
    .map(([k]) => { const [recurso, calidad] = k.split('|'); return { recurso, calidad, x: leer(recurso) }; })
    .filter(({ x, calidad }) => x?.tipo === 'prenda' && x.patron.id === e.patron && idxPrenda(calidad) >= min && (!e.color || x.color === e.color))
    .sort((a, b) => idxPrenda(a.calidad) - idxPrenda(b.calidad));
  return ok[0] ? { recurso: ok[0].recurso, calidad: ok[0].calidad } : null;
}

/** Entrega un encargo. → { estado, gasta, pagoCp, xp, log } o { error } */
export function entregar(character, estado, id, dia) {
  const e = (estado.encargos ?? []).find((x) => x.id === id);
  if (!e) return { error: 'Ese encargo ya no está.' };
  if (e.hasta < dia) return { error: `El plazo venció: ${e.cliente} ya no lo quiere.` };
  const r = prendaPara(character, e);
  if (!r) return { error: `No tienes en el Costurero ${textoEncargo(e)}.` };
  const x = { ...leer(r.recurso), calidad: r.calidad };
  const extra = Math.max(0, idxPrenda(x.calidad) - idxPrenda(e.calidad));
  const pagoCp = Math.round(e.pagoCp * (1 + 0.2 * extra));
  return {
    estado: { ...estado, encargos: estado.encargos.filter((y) => y.id !== id) },
    gasta: [{ oficio: 'sastreria', recurso: r.recurso, calidad: r.calidad, n: 1 }],
    pagoCp, xp: E.xp + 2 * extra,
    log: `📜 Entregas a ${e.cliente} ${nombrePrenda(x)}${extra ? ': mejor de lo que pidió, paga de más' : ''}.`,
  };
}
