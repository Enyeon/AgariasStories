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
 *   · Bordar (2.39): 1 hora y dos madejas de hilo; el emblema de tu Alianza,
 *     tu Gremio o tu casa.
 *   · El DM (2.39) puede marcar prendas rotas desde su panel o tirar el
 *     desgaste tras un combate.
 *
 * Lo que cambia en el objeto va en item.costura = { rota?, ajuste?, emblema?, … }.
 */
import { SASTRE as S, patron } from './datos.js';
import { elegirPiezas } from './taller.js';
import { dados, pruebaPj } from '../core/dados.js';
import { createRng } from '../../shop/rng.js';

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

// ── Bordados (2.39) ───────────────────────────────────────────────────────

/** Texto del emblema: «🦁 Alianza del Alba». */
export const textoEmblema = (icono, texto) => `${S.emblemas.iconos.includes(icono) ? icono : S.emblemas.iconos[0]} ${String(texto ?? '').trim().slice(0, 40)}`.trim();

/** Las notas del objeto con su bordado (sin repetir el anterior). */
export function notasConEmblema(notas, emblema) {
  const sin = String(notas ?? '').replace(/ ?🪡 Bordado: [^.]*\./g, '').trim();
  return `${sin}${sin ? ' ' : ''}🪡 Bordado: ${emblema}.`.slice(0, 1000);
}

/** Bordar un emblema. → { index, costura, notes, gasta, tirada, horas, xp, log, exito } o { error } */
export function bordar({ character, pj, index, icono, texto, seed }) {
  const it = character?.equipment?.items?.[index];
  if (!it || !esArreglable(it)) return { error: 'Eso no es ropa ni una armadura ligera.' };
  if (!String(texto ?? '').trim()) return { error: 'Escribe qué emblema bordas (el nombre de tu Alianza, tu Gremio o tu casa).' };
  const ing = elegirPiezas(character, { piezas: [{ tipo: 'hilo', n: S.emblemas.hilos }] });
  if (ing.error) return { error: ing.error };
  const { t, inspUsada } = prueba(pj, seed, 'bordar', S.emblemas.cd);
  const emblema = textoEmblema(icono, texto);
  const costura = { ...(it.costura ?? {}), ...(t.exito ? { emblema } : {}) };
  return {
    index, costura, ...(t.exito ? { notes: notasConEmblema(it.notes, emblema) } : {}), exito: t.exito,
    gasta: gastoDe(ing.usados), tirada: t, inspUsada, horas: S.emblemas.horas, xp: S.xp.arreglo,
    log: t.exito ? `🪡 Bordas ${emblema} en ${it.name.toLowerCase()}.` : `🪡 El bordado sale torcido: lo deshaces y pierdes el hilo.`,
  };
}

// ── El DM (2.39) ──────────────────────────────────────────────────────────

/**
 * El DM marca o desmarca prendas rotas. `cambios`: [{ index, name, rota }]
 * (el nombre se comprueba por si el inventario cambió mientras tanto).
 * → { character, events } o { error }
 */
export function dmPrendas(character, cambios = []) {
  const c = structuredClone(character);
  const rotas = [];
  const sanas = [];
  for (const x of cambios) {
    const it = c.equipment?.items?.[x.index];
    if (!it || it.name !== x.name || !esArreglable(it)) continue;
    const costura = { ...(it.costura ?? {}) };
    if ((costura.rota === true) === Boolean(x.rota)) continue;
    if (x.rota) { costura.rota = true; rotas.push(it.name); } else { delete costura.rota; sanas.push(it.name); }
    it.costura = costura;
  }
  if (!rotas.length && !sanas.length) return { error: 'No cambió nada.' };
  const text = [rotas.length ? `Se rompe: ${rotas.join(', ')}.` : '', sanas.length ? `Ya no está rota: ${sanas.join(', ')}.` : ''].filter(Boolean).join(' ');
  return { character: c, events: [{ kind: 'objeto', text: `🧵 ${text}`.slice(0, 480), visibility: 'privado', data: { rotas, sanas } }] };
}

/**
 * Desgaste tras un combate: cada prenda o armadura ligera equipada (y no rota)
 * se rompe con 1 en 6; 1 en 12 si es reforzada o de maestro.
 * → { character, events, rotas[] } (si no se rompe nada, sin cambios y con un evento que lo dice)
 */
export function desgasteCombate(character, seed) {
  const c = structuredClone(character);
  const rng = createRng(String(seed), 'desgaste');
  const rotas = [];
  for (const it of c.equipment?.items ?? []) {
    if (it.equipped !== true || !esArreglable(it) || it.costura?.rota === true) continue;
    const dura = it.costura?.prop === 'reforzada' || it.costura?.calidad === 'maestra';
    if (rng.int(1, dura ? S.desgaste.reforzada : S.desgaste.chance) !== 1) continue;
    it.costura = { ...(it.costura ?? {}), rota: true };
    rotas.push(it.name);
  }
  const text = rotas.length ? `🧵 Tras el combate se rompe: ${rotas.join(', ')}.` : '🧵 Tras el combate, la ropa y las armaduras aguantan.';
  return { character: rotas.length ? c : character, rotas, events: [{ kind: 'objeto', text: text.slice(0, 480), visibility: 'privado', data: { rotas } }] };
}
