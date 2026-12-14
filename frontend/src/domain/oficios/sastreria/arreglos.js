/**
 * Arreglos de la Sastrería (AgSt 2.37): remendar y ajustar ropa, bolsas y
 * armaduras ligeras del inventario (las de la Tienda también).
 *
 *   · Una prenda se marca «rota» cuando se rompe en juego (lo dice el DM).
 *     Rota no sirve: una armadura rota no da su CA hasta remendarla.
 *   · Remendar: 1 hora, una pieza de tela (o de cuero, si es de cuero) y una
 *     madeja de hilo. Si la tirada sale, queda como nueva.
 *   · Ajustar: 1 hora y una madeja de hilo; la deja a tu talla.
 *
 * Lo que cambia en el objeto va en item.costura = { rota?, ajuste?, … }.
 */
import { SASTRE as S, patron } from './datos.js';
import { elegirPiezas } from './taller.js';
import { dados, pruebaPj } from '../core/dados.js';

const RE = new RegExp(S.arreglos.re, 'i');
const RE_CUERO = /cuero|brazales|botas|bolsa|mochila|carcaj|alforjas|vaina|funda|cintur/i;
const RE_ARMADURA = /armadura|brazales|cuero tachonado/i;

/** ¿Es algo que un sastre arregla? */
export const esArreglable = (it) => Boolean(it?.costura) || RE.test(`${it?.name ?? ''} ${it?.tipo ?? ''}`);
const esArmadura = (it) => Boolean(patron(it?.costura?.patron)?.ca) || it?.cat === 'armadura' || RE_ARMADURA.test(it?.name ?? '');
/** De qué material se remienda. */
export function materialRemiendo(it) {
  const pat = patron(it?.costura?.patron);
  if (pat) return pat.piezas.some((p) => p.tipo === 'cuero') ? 'cuero' : pat.piezas.some((p) => p.tipo === 'pelaje') ? 'pelaje' : 'tela';
  return RE_CUERO.test(it?.name ?? '') ? 'cuero' : 'tela';
}

/** Lo del inventario que se puede arreglar. → [{ index, item, rota, ajuste, armadura, material }] */
export function arreglables(character) {
  return (character?.equipment?.items ?? []).map((item, index) => ({ item, index }))
    .filter(({ item }) => esArreglable(item) && (Number(item.quantity) || 0) > 0)
    .map(({ item, index }) => ({ index, item, rota: item.costura?.rota === true, ajuste: item.costura?.ajuste ?? '', armadura: esArmadura(item), material: materialRemiendo(item) }));
}

/** Marca (o desmarca) una prenda como rota. → character */
export function marcarRota(character, index, rota = true) {
  const c = structuredClone(character);
  const it = c.equipment?.items?.[index];
  if (!it || !esArreglable(it)) return { error: 'Eso no es ropa ni una armadura ligera.' };
  const costura = { ...(it.costura ?? {}) };
  if (rota) costura.rota = true;
  else delete costura.rota;
  it.costura = costura;
  return { character: c };
}

const prueba = (pj, seed, que, cd) => {
  const marca = {};
  const t = pruebaPj(dados(seed, que), pj, marca, pj.B, cd, { ventaja: pj.esp?.has('remendon') === true, desventaja: pj.agotado === true });
  return { t, inspUsada: marca.inspUsada === true };
};
const gastoDe = (usados) => usados.map((u) => ({ oficio: u.oficio, recurso: u.recurso, calidad: u.calidad, n: u.n }));

/**
 * Remendar. → { index, costura, gasta, tirada, horas, xp, log, exito } o { error }
 * La pantalla saca lo gastado y pone `costura` en el objeto.
 */
export function remendar({ character, pj, index, seed }) {
  const it = character?.equipment?.items?.[index];
  if (!it || !esArreglable(it)) return { error: 'Eso no es ropa ni una armadura ligera.' };
  if (it.costura?.rota !== true) return { error: `${it.name} no está rota.` };
  const mat = materialRemiendo(it);
  const ing = elegirPiezas(character, { piezas: [{ tipo: mat, n: 1 }, { tipo: 'hilo', n: 1 }] });
  if (ing.error) return { error: ing.error };
  const cd = esArmadura(it) ? S.arreglos.remendar.cdArmadura : S.arreglos.remendar.cd;
  const { t, inspUsada } = prueba(pj, seed, 'remendar', cd);
  const costura = { ...(it.costura ?? {}) };
  if (t.exito) delete costura.rota;
  return {
    index, costura, exito: t.exito, gasta: gastoDe(ing.usados), tirada: t, inspUsada, horas: S.arreglos.remendar.horas, xp: S.xp.arreglo,
    log: t.exito ? `🪡 Remiendas ${it.name.toLowerCase()}: queda como nueva.` : `🪡 El remiendo no aguanta: ${it.name.toLowerCase()} sigue rota.`,
  };
}

/** Ajustar a la talla del PJ. → { index, costura, gasta, tirada, horas, xp, log, exito } o { error } */
export function ajustar({ character, pj, index, seed, raza = '' }) {
  const it = character?.equipment?.items?.[index];
  if (!it || !esArreglable(it)) return { error: 'Eso no es ropa ni una armadura ligera.' };
  const para = `${pj.nombre}${raza ? ` (${raza})` : ''}`.slice(0, 80);
  if (it.costura?.ajuste === para) return { error: `${it.name} ya está ajustada a tu talla.` };
  const ing = elegirPiezas(character, { piezas: [{ tipo: 'hilo', n: 1 }] });
  if (ing.error) return { error: ing.error };
  const { t, inspUsada } = prueba(pj, seed, 'ajustar', S.arreglos.ajustar.cd);
  const costura = { ...(it.costura ?? {}), ...(t.exito ? { ajuste: para } : {}) };
  return {
    index, costura, exito: t.exito, gasta: gastoDe(ing.usados), tirada: t, inspUsada, horas: S.arreglos.ajustar.horas, xp: S.xp.arreglo,
    log: t.exito ? `📏 Ajustas ${it.name.toLowerCase()} a tu talla.` : `📏 No consigues que ${it.name.toLowerCase()} te quede bien.`,
  };
}
