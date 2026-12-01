/**
 * Estado de los terrenos (AgSt 1.70): si se ven, si se pueden comprar y a qué
 * precio, según lo que decide el DM y quién los ocupa.
 *
 *   world.estate.pisos[floor]   = { abierto: true|false|undefined, cumplida: bool }   (Lord 100)
 *   world.estate.terrenos[id]   = { estado }                                         (cualquier mundo)
 *   world.estate.regateos[id|pj] = { day, pct }                                      (descuento conseguido)
 *   ctx.estate.claims           = Map(plotId → { label, allianceId })               (terrenos de Alianzas, del servidor)
 *
 * Estados: disponible · en-venta · abandonado · recuperable · especial (se compran)
 *          bloqueado (condición sin cumplir) · ocupado · confiscado · destruido (no).
 */

import DATA from '../../data/alianzas/terrenos.json';
import { createRng } from './rng.js';

export const ESTADOS = Object.freeze(DATA.estados);
export const DISPONIBILIDAD = Object.freeze(DATA.disponibilidad);
export const ESPECIALES = Object.freeze(DATA.especiales);
export const SEGURIDAD = Object.freeze(DATA.seguridad);
export const M2_POR_PARCELA = DATA.m2PorParcela;

/** Lo que el DM decidió para un piso. */
export const floorOverride = (world, floor) => world.estate?.pisos?.[floor] ?? {};

/** ¿Está abierto el piso para comprar terrenos? (por defecto, lo que dice la tabla) */
export function floorOpen(world, plot) {
    if (!plot?.disp) return true;
    const o = floorOverride(world, plot.floor);
    return typeof o.abierto === 'boolean' ? o.abierto : plot.disp !== 'no';
}

/**
 * Estado de un terreno para quien mira.
 * → { estado, visible, comprable, motivo, ocupadoPor }
 */
export function plotState(world, ctx, plot, { charId = null, dm = false } = {}) {
    const prop = world.estate?.properties?.[plot.id];
    const claim = ctx.estate?.claims?.get?.(plot.id) ?? null;
    if (plot.rental) return { estado: prop?.owner ? 'ocupado' : 'disponible', visible: true, comprable: !prop?.owner };
    if (prop?.owner) {
        return { estado: 'ocupado', visible: !plot.legacy || prop.owner === (charId ?? '_') || dm, comprable: false, ocupadoPor: prop.owner === (charId ?? '_') ? 'Tú' : 'Propiedad privada' };
    }
    if (claim) return { estado: 'ocupado', visible: true, comprable: false, ocupadoPor: `Alianza «${claim.label}»` };
    if (plot.legacy) return { estado: 'disponible', visible: false, comprable: false };
    const override = world.estate?.terrenos?.[plot.id]?.estado;
    if (!floorOpen(world, plot)) return { estado: 'bloqueado', visible: dm, comprable: false, motivo: plot.condicion ?? 'El DM cerró este piso.', cerrado: true };
    if (override && ESTADOS[override]) {
        return { estado: override, visible: true, comprable: Boolean(ESTADOS[override].comprable), motivo: ESTADOS[override].comprable ? null : `${ESTADOS[override].label}.` };
    }
    if (['limitado', 'mision', 'jefe'].includes(plot.disp) && !floorOverride(world, plot.floor).cumplida) {
        return { estado: 'bloqueado', visible: true, comprable: false, motivo: plot.condicion ?? 'Hay una condición sin cumplir.' };
    }
    if (plot.especial) return { estado: 'especial', visible: true, comprable: true };
    return { estado: 'disponible', visible: true, comprable: true };
}

/** Multiplicador del precio por el estado (abandonado y recuperable salen más baratos). */
export const stateMult = (estado) => ESTADOS[estado]?.precio ?? 1;

/** Descuento (o recargo) que este personaje consiguió regateando. */
export const haggleOf = (world, plotId, charId) => world.estate?.regateos?.[`${plotId}|${charId ?? '_'}`] ?? null;

/**
 * Regatear con el vendedor: una tirada por día y terreno (Persuasión contra su CD).
 * Éxito: descuento hasta su máximo (más cuanto mejor la tirada). Fallo por 5 o más: se ofende (+5 %).
 * → { pct, total, cd, text }
 */
export function haggleRoll(world, plot, charId, bonus = 0) {
    const seller = plot.agent ?? { negocia: 0.1, cd: 15, name: 'el vendedor' };
    const rng = createRng(world.seed, 'regateo-terreno', plot.id, charId ?? '_', world.day);
    const d20 = 1 + Math.floor(rng.next() * 20);
    const total = d20 + Math.trunc(Number(bonus) || 0);
    const cd = seller.cd ?? 15;
    let pct = 0;
    let text;
    if (d20 === 20 || total >= cd) {
        pct = Math.round(Math.min(1, 0.5 + (total - cd) / 10) * (seller.negocia ?? 0.1) * 100) / 100;
        text = `${seller.name ?? 'El vendedor'} cede: ${Math.round(pct * 100)} % menos.`;
    } else if (total <= cd - 5) {
        pct = -0.05;
        text = `${seller.name ?? 'El vendedor'} se ofende: ahora pide un 5 % más.`;
    } else text = `${seller.name ?? 'El vendedor'} no se mueve de su precio.`;
    return { d20, total, cd, pct, text };
}

/** Datos de los pisos para el panel del DM (Lord 100). */
export const FLOOR_TABLE = DATA.pisos;
