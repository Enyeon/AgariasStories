/**
 * Encargos de clientes de la Carpintería (AgSt 2.52), como en la Sastrería:
 * cada día llegan unas ofertas (una obra de un patrón que conoces, con una
 * calidad mínima y a veces un acabado) con un plazo. Se entrega desde el
 * Banco antes de que venza; el cliente paga más que el Carpintero del gremio
 * (y un 20 % más por cada calidad por encima de lo pedido). Si vence, se va.
 */
import { CARP as C, CALIDADES_OBRA, idxObra, patron, acabado, leer, valorCp, obraId, nombreObra } from './datos.js';
import { createRng } from '../../shop/rng.js';
import { contenidoDe } from '../core/recompensas.js';

const E = C.encargos;
const ACABADOS = Object.keys(C.acabados);

/** Precio que paga el cliente (con una madera común: el pino). */
export const pagoDe = (pat, calidad, acab) => Math.round(valorCp(obraId({ patron: pat.id, madera: 'pino', acabado: acab }), calidad) * E.pago);

/** Las ofertas de hoy (las mismas todo el día). → [{ id, cliente, patron, calidad, acabado?, hasta, pagoCp }] */
export function ofertasDelDia({ seed, dia, patrones, estado }) {
  if (!patrones?.length) return [];
  const rng = createRng(String(seed), 'encargos-carp', String(dia));
  const tomadas = new Set(estado?.ofertas?.dia === dia ? estado.ofertas.tomadas : []);
  const out = [];
  for (let i = 0; i < E.ofertas; i += 1) {
    const pat = rng.pick(patrones);
    const sube = pat.maestria >= 2 && rng.chance(0.3) ? 2 : pat.maestria >= 1 && rng.chance(0.5) ? 1 : 0;
    const calidad = CALIDADES_OBRA[1 + sube].id;
    const acab = rng.chance(0.3) ? rng.pick(ACABADOS) : null;
    const id = `carp-${dia}-${i}`;
    if (tomadas.has(id)) continue;
    out.push({ id, cliente: rng.pick(E.clientes), patron: pat.id, calidad, ...(acab ? { acabado: acab } : {}), hasta: dia + rng.int(E.plazo[0], E.plazo[1]), pagoCp: pagoDe(pat, calidad, acab) });
  }
  return out;
}

const marcarTomada = (estado, dia, id) => {
  const prev = estado.ofertas?.dia === dia ? estado.ofertas.tomadas : [];
  return { ...estado, ofertas: { dia, tomadas: [...new Set([...prev, id])] } };
};

export function aceptar(estado, oferta, dia) {
  if ((estado.encargos ?? []).length >= E.max) return { error: `Ya tienes ${E.max} encargos: entrega alguno primero.` };
  if (!oferta || !patron(oferta.patron)) return { error: 'Esa oferta ya no está.' };
  const e = marcarTomada(estado, dia, oferta.id);
  return { estado: { ...e, encargos: [...(estado.encargos ?? []), oferta] }, texto: `📜 Aceptas el encargo de ${oferta.cliente}: ${textoEncargo(oferta)}.` };
}

export const rechazar = (estado, id, dia) => ({ estado: marcarTomada(estado, dia, id), texto: 'Rechazas la oferta.' });

/** «Cofre, al menos Buena, con barniz» */
export function textoEncargo(e) {
  const pat = patron(e.patron);
  return [pat?.nombre ?? e.patron, `al menos ${CALIDADES_OBRA[idxObra(e.calidad)]?.nombre.toLowerCase()}`, e.acabado ? `con ${acabado(e.acabado)?.nombre.toLowerCase()}` : ''].filter(Boolean).join(', ');
}

export function vencidos(estado, dia) {
  const lista = estado.encargos ?? [];
  return { vigentes: lista.filter((e) => e.hasta >= dia), vencidos: lista.filter((e) => e.hasta < dia) };
}

/** La obra del Banco que sirve (la de menor calidad que cumple). → { recurso, calidad } o null */
export function obraPara(character, e) {
  const min = idxObra(e.calidad);
  return Object.entries(contenidoDe(character, 'carpinteria'))
    .filter(([, n]) => n > 0)
    .map(([k]) => { const [recurso, calidad] = k.split('|'); return { recurso, calidad, x: leer(recurso) }; })
    .filter(({ x, calidad }) => x?.tipo === 'obra' && x.patron.id === e.patron && idxObra(calidad) >= min && (!e.acabado || x.acabado === e.acabado))
    .sort((a, b) => idxObra(a.calidad) - idxObra(b.calidad))[0] ?? null;
}

/** Entrega un encargo. → { estado, gasta, pagoCp, xp, log } o { error } */
export function entregar(character, estado, id, dia) {
  const e = (estado.encargos ?? []).find((x) => x.id === id);
  if (!e) return { error: 'Ese encargo ya no está.' };
  if (e.hasta < dia) return { error: `El plazo venció: ${e.cliente} ya no lo quiere.` };
  const o = obraPara(character, e);
  if (!o) return { error: `No tienes en el Banco ${textoEncargo(e)}.` };
  const extra = Math.max(0, idxObra(o.calidad) - idxObra(e.calidad));
  return {
    estado: { ...estado, encargos: estado.encargos.filter((y) => y.id !== id) },
    gasta: [{ oficio: 'carpinteria', recurso: o.recurso, calidad: o.calidad, n: 1 }],
    pagoCp: Math.round(e.pagoCp * (1 + 0.2 * extra)), xp: E.xp + 2 * extra,
    log: `📜 Entregas a ${e.cliente} ${nombreObra({ ...o.x, calidad: o.calidad })}${extra ? ': mejor de lo que pidió, paga de más' : ''}.`,
  };
}
