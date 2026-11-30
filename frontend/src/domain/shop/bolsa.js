/**
 * La bolsa de negocios (AgSt 1.65): UNA por personaje, con la ganancia total
 * de todos sus negocios. Ahí entran las ventas y de ahí salen cada día los
 * salarios, la renta de los locales alquilados y el mantenimiento.
 *
 *   world.estate.bolsas[charId] = {
 *     cash,                                   lo que hay en la bolsa (pc)
 *     deuda: { mantenimiento },              lo que no se pudo pagar
 *     periodo: { desde, salarios, … },       gastos que no son de ningún negocio (p. ej. exploradores)
 *     historial: [{ day, desde, ventas, costo, bruta, gastos, operativa, tasa, neta, retirado }]
 *   }
 *   business.periodo   = { desde, ventas, costo, salarios, renta, mantenimiento }
 *   business.pendiente = { itemId: uds }      lo vendido del catálogo, por reponer
 *
 * Las ganancias del periodo (desde la última liquidación):
 *   Bruta     = ventas − costo de lo vendido (lo del catálogo, a precio de mayorista;
 *               las creaciones propias no cuestan nada)
 *   Operativa = Bruta − salarios − renta − mantenimiento
 *   Neta      = Operativa − tasa del Gremio (un % de la operativa, si es positiva)
 *
 * Sacar dinero LIQUIDA el periodo: antes se paga lo pendiente (salarios
 * atrasados, renta, deudas, la tasa y, si quieres, reponer lo vendido).
 */

import { formatCp, receiveCoins } from '../money.js';

const HIST_MAX = 24;
const CAMPOS = ['ventas', 'costo', 'salarios', 'renta', 'mantenimiento'];
const periodoVacio = (desde = 0) => ({ desde, ventas: 0, costo: 0, salarios: 0, renta: 0, mantenimiento: 0 });

/** Bolsa del personaje (la crea si hace falta; muta `world`). */
export function ensureBolsa(world, charId) {
    world.estate ??= { properties: {} };
    world.estate.bolsas ??= {};
    const id = charId ?? '_';
    const b = (world.estate.bolsas[id] ??= { cash: 0, deuda: { mantenimiento: 0 }, periodo: periodoVacio(world.day ?? 0), historial: [] });
    b.cash = Math.max(0, Math.round(Number(b.cash) || 0));
    b.deuda ??= { mantenimiento: 0 };
    b.periodo ??= periodoVacio(world.day ?? 0);
    b.historial ??= [];
    return b;
}

/** Lectura sin mutar. */
export const bolsaDe = (world, charId) => world.estate?.bolsas?.[charId ?? '_'] ?? { cash: 0, deuda: { mantenimiento: 0 }, periodo: periodoVacio(world.day ?? 0), historial: [] };

/** Mete dinero en la bolsa. */
export function ingresar(world, charId, amount) {
    const b = ensureBolsa(world, charId);
    b.cash += Math.max(0, Math.round(amount));
    return b.cash;
}

/** Cobra de la bolsa todo o nada. → true si se pudo. */
export function cobrar(world, charId, amount) {
    const b = ensureBolsa(world, charId);
    const n = Math.max(0, Math.round(amount));
    if (b.cash < n) return false;
    b.cash -= n;
    return true;
}

/** Cobra lo que haya (hasta `amount`). → lo cobrado. */
export function cobrarHasta(world, charId, amount) {
    const b = ensureBolsa(world, charId);
    const n = Math.min(b.cash, Math.max(0, Math.round(amount)));
    b.cash -= n;
    return n;
}

/** Periodo contable de un negocio (lo crea). */
export function periodoDe(biz, day = 0) {
    biz.periodo ??= periodoVacio(day);
    for (const k of CAMPOS) biz.periodo[k] = Math.round(Number(biz.periodo[k]) || 0);
    return biz.periodo;
}

/** Apunta un importe en el periodo del negocio o, si no hay negocio, en el general de la bolsa. */
export function apuntar(world, charId, biz, campo, amount) {
    const n = Math.round(amount);
    if (!n) return;
    const p = biz ? periodoDe(biz, world.day) : ensureBolsa(world, charId).periodo;
    p[campo] = (p[campo] ?? 0) + n;
}

/** Pasa el periodo de un negocio que se cierra al general de la bolsa (para no perder las cuentas). */
export function archivarPeriodo(world, charId, biz) {
    if (!biz?.periodo) return;
    const g = ensureBolsa(world, charId).periodo;
    for (const k of CAMPOS) g[k] = (g[k] ?? 0) + (biz.periodo[k] ?? 0);
}

// ─────────────────────────── informe ───────────────────────────

/** Tasa del Gremio en % (el DM la cambia; por defecto, la de los datos). */
export const tasaPct = (world, ctx) => Math.max(0, Math.min(50, Number(world.estate?.ajustes?.tasaPct ?? ctx.estate?.negocio?.tasaPct ?? 10)));

/** Cuentas de un periodo. */
export function cuentas(p, pct, { mitad = false } = {}) {
    const ventas = p.ventas ?? 0;
    const costo = p.costo ?? 0;
    const bruta = ventas - costo;
    const gastos = (p.salarios ?? 0) + (p.renta ?? 0) + (p.mantenimiento ?? 0);
    const operativa = bruta - gastos;
    const tasa = operativa > 0 ? Math.round((operativa * pct * (mitad ? 0.5 : 1)) / 100) : 0;
    const neta = operativa - tasa;
    return { ventas, costo, bruta, salarios: p.salarios ?? 0, renta: p.renta ?? 0, mantenimiento: p.mantenimiento ?? 0, gastos, operativa, tasa, neta, margen: ventas > 0 ? neta / ventas : null };
}

/**
 * Informe del periodo de todos los negocios del personaje.
 * `negocios`: [{ plotId, name, biz }]. → { negocios: [{ …cuentas }], general, total, pct, mitad }
 */
export function informe(world, ctx, charId, negocios, { mitad = false } = {}) {
    const pct = tasaPct(world, ctx);
    const b = bolsaDe(world, charId);
    const rows = negocios.map(({ plotId, name, biz }) => ({ plotId, name, ...cuentas(biz.periodo ?? periodoVacio(world.day), pct, { mitad }) }));
    const general = cuentas(b.periodo ?? periodoVacio(world.day), 0);
    const total = { ventas: 0, costo: 0, bruta: 0, salarios: 0, renta: 0, mantenimiento: 0, gastos: 0, operativa: 0, tasa: 0, neta: 0 };
    for (const r of [...rows, { ...general, tasa: 0 }]) for (const k of Object.keys(total)) total[k] += r[k] ?? 0;
    // La neta total resta la tasa de cada negocio (no se cobra tasa sobre los gastos generales).
    total.neta = total.operativa - total.tasa;
    total.margen = total.ventas > 0 ? total.neta / total.ventas : null;
    return { negocios: rows, general, total, pct: mitad ? pct / 2 : pct, mitad, desde: b.periodo?.desde ?? 0 };
}

/**
 * Lo que hay que pagar antes de sacar dinero, y lo que queda disponible.
 * `pendientes` lo calcula estate.js (salarios, renta, reposición).
 * → { cash, pagos: [{ tipo, label, cp, opcional }], obligatorio, disponible, falta }
 */
export function previewRetiro(world, ctx, charId, { salarios = [], renta = [], reposicion = 0, reponer = true, informe: inf }) {
    const b = bolsaDe(world, charId);
    const pagos = [];
    for (const s of salarios) pagos.push({ tipo: 'salario', label: `Salario atrasado de ${s.name}`, cp: s.owed, id: s.id });
    for (const r of renta) pagos.push({ tipo: 'renta', label: `Renta atrasada de «${r.name}»`, cp: r.owed, id: r.plotId });
    if (b.deuda?.mantenimiento) pagos.push({ tipo: 'mantenimiento', label: 'Mantenimiento que no se pudo pagar', cp: b.deuda.mantenimiento });
    if (inf.total.tasa > 0) pagos.push({ tipo: 'tasa', label: `Tasa del Gremio (${inf.pct} % de la ganancia operativa${inf.mitad ? ', a mitad por tu sede' : ''})`, cp: inf.total.tasa });
    if (reposicion > 0) pagos.push({ tipo: 'reposicion', label: 'Reabastecimiento de lo vendido del catálogo', cp: reponer ? reposicion : 0, opcional: true, total: reposicion });
    const obligatorio = pagos.filter((p) => !p.opcional).reduce((t, p) => t + p.cp, 0);
    const conOpcionales = pagos.reduce((t, p) => t + p.cp, 0);
    return { cash: b.cash, pagos, obligatorio, totalPagos: conOpcionales, disponible: Math.max(0, b.cash - conOpcionales), falta: Math.max(0, conOpcionales - b.cash) };
}

/** Cierra el periodo (muta `world`): guarda el resumen en el historial y empieza otro. */
export function cerrarPeriodo(world, charId, negocios, inf, retirado) {
    const b = ensureBolsa(world, charId);
    const t = inf.total;
    b.historial = [{ day: world.day, desde: inf.desde, ventas: t.ventas, costo: t.costo, bruta: t.bruta, gastos: t.gastos, operativa: t.operativa, tasa: t.tasa, neta: t.neta, retirado }, ...b.historial].slice(0, HIST_MAX);
    b.periodo = periodoVacio(world.day);
    for (const { biz } of negocios) biz.periodo = periodoVacio(world.day);
}

/** Entrega dinero de la bolsa a la ficha. */
export function entregar(character, amount) {
    const next = structuredClone(character);
    next.equipment.coins = receiveCoins(next.equipment.coins, amount);
    return next;
}

export const textoPago = (p) => `${p.label}: ${formatCp(p.cp)}`;
