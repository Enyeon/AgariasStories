// Eventos del mundo con algo más que precios (AgSt 2.78): pisos afectados,
// comerciantes que huyen, criaturas hostiles que atacan a quien esté en la
// zona (el DM recibe el encuentro armado), peligro de los terrenos y eventos
// que terminan al cumplir una misión principal o cuando lo diga el DM.
//
// Campos del evento ya compilado (ctx.events):
//   pisos: [desde, hasta] | null       además de `regions`
//   cierraTodo: bool                    cierran todas las tiendas de la zona
//   hostiles: { criaturas: [nombre], peligro: 'bajo'|'medio'|'alto'|'mortal' } | null
//   peligroTerrenos: 0–3                se suma al peligro de los terrenos de la zona
//   terminaCon: 'dias' | 'mision' | 'dm', misionId?   (misión de la campaña, 2.79)

import { createRng } from './rng.js';
import { activeEvents, eventReaches } from './world-events.js';
import MONSTRUOS from '../../data/bestiario/monstruos.json';

export const PELIGROS = Object.freeze({
    bajo: { label: 'Bajo', chance: 0.2, min: 1, max: 2 },
    medio: { label: 'Medio', chance: 0.35, min: 2, max: 3 },
    alto: { label: 'Alto', chance: 0.55, min: 3, max: 4 },
    mortal: { label: 'Mortal', chance: 0.75, min: 4, max: 6 },
});
export const TERMINA = Object.freeze({ dias: 'Al pasar los días', mision: 'Al completar una misión de la campaña', dm: 'Cuando el DM lo termine' });
/** Días que dura un evento que no termina por días (se corta antes). */
export const SIN_FIN = 3650;

const regionDe = (ctx, locationId) => ctx.location(locationId)?.regionId ?? null;

/** ¿Llega el evento a este lugar? */
export const alcanzaLugar = (def, ctx, locationId) => eventReaches(def, regionDe(ctx, locationId), ctx);

/** Peligro extra de los terrenos de una región por los eventos activos. */
export function peligroPorEventos(world, ctx, regionId) {
    let extra = 0;
    for (const { def } of activeEvents(world, ctx)) if (def.peligroTerrenos && eventReaches(def, regionId, ctx)) extra = Math.max(extra, def.peligroTerrenos);
    return extra;
}

/** ¿Hay un evento que cierra todas las tiendas de esta región? → def o null */
export function cierrePorEvento(world, ctx, regionId) {
    return activeEvents(world, ctx).find(({ def }) => def.cierraTodo && eventReaches(def, regionId, ctx))?.def ?? null;
}

/** Nombres de criaturas del Bestiario (para elegir las hostiles). */
export const criaturasBestiario = () => MONSTRUOS.criaturas.map((c) => ({ id: c.id, nombre: c.nombre, vd: c.vd }));

/**
 * ¿Está completada esa misión de la campaña? El servicio copia en
 * `world.misionesCumplidas` las completadas antes de pasar el día (2.79).
 */
const misionCumplida = (world, misionId) => (world.misionesCumplidas ?? []).includes(misionId);

/**
 * Un día: termina los eventos cuya misión ya se cumplió y tira los ataques de
 * las criaturas hostiles a cada PJ que esté en una zona afectada. Muta `world`.
 */
export function simularPeligros(world, ctx, report) {
    for (const st of world.events) {
        const def = ctx.events.get(st.id);
        if (def?.terminaCon === 'mision' && def.misionId && st.end >= world.day && misionCumplida(world, def.misionId)) {
            st.end = world.day - 1; // endEvents lo retira mañana con su aviso
            report.push({ type: 'event-mission-done', eventId: def.id });
        }
    }
    const nombres = world.nombres ?? {};
    for (const { def, state } of activeEvents(world, ctx)) {
        const h = def.hostiles;
        if (!h?.criaturas?.length || world.day < state.start || world.day > state.end) continue;
        const p = PELIGROS[h.peligro] ?? PELIGROS.medio;
        for (const [charId, locationId] of Object.entries(world.positions ?? {})) {
            if (!alcanzaLugar(def, ctx, locationId)) continue;
            const rng = createRng(world.seed, 'ataque', def.id, charId, world.day);
            if (!rng.chance(p.chance)) continue;
            const total = rng.int(p.min, p.max);
            const cuenta = {};
            for (let i = 0; i < total; i += 1) { const c = rng.pick(h.criaturas); cuenta[c] = (cuenta[c] ?? 0) + 1; }
            const criaturas = Object.entries(cuenta).map(([nombre, n]) => ({ nombre, n }));
            const ataque = { dia: world.day, eventId: def.id, charId, nombre: nombres[charId] ?? null, locationId, criaturas, peligro: h.peligro ?? 'medio' };
            world.ataques = [ataque, ...(world.ataques ?? [])].slice(0, 40);
            report.push({ type: 'event-attack', ...ataque });
        }
    }
}

/** Resumen en una frase de un evento del editor (formato del asistente). */
export function resumenEvento(ev, ctx) {
    const partes = [];
    const dur = ev.terminaCon === 'mision' ? 'hasta que se cumpla la misión principal elegida'
        : ev.terminaCon === 'dm' ? 'hasta que el DM lo termine'
            : ev.durationMin === ev.durationMax ? `durante ${ev.durationMin} días` : `durante ${ev.durationMin}–${ev.durationMax} días`;
    const zona = [];
    if (ev.pisoDesde) zona.push(ev.pisoHasta && ev.pisoHasta !== ev.pisoDesde ? `los pisos ${ev.pisoDesde} a ${ev.pisoHasta}` : `el piso ${ev.pisoDesde}`);
    if (ev.regions?.length) zona.push(ev.regions.map((r) => ctx?.regions?.get(r)?.name ?? r).join(', '));
    if (ev.cierraTodo) partes.push('todas las tiendas cierran (los comerciantes huyen)');
    if (ev.closes?.length) partes.push(`cierran ${ev.closes.length} tienda${ev.closes.length === 1 ? '' : 's'}`);
    const sube = (ev.modifiers ?? []).filter((m) => m.pct > 0).map((m) => m.product);
    const baja = (ev.modifiers ?? []).filter((m) => m.pct < 0).map((m) => m.product);
    if (sube.length) partes.push(`suben los precios de ${sube.join(', ')}`);
    if (baja.length) partes.push(`bajan los precios de ${baja.join(', ')}`);
    const escasea = (ev.demand ?? []).filter((m) => m.mult > 0).map((m) => m.product);
    if (escasea.length) partes.push(`todos quieren ${escasea.join(', ')}`);
    if (ev.peligroTerrenos) partes.push(`los terrenos son más peligrosos (+${ev.peligroTerrenos})`);
    if (ev.hostiles?.length) partes.push(`quien esté ahí puede ser atacado por ${ev.hostiles.join(', ')} (peligro ${(PELIGROS[ev.peligro] ?? PELIGROS.medio).label.toLowerCase()})`);
    if (ev.stock?.length) partes.push(`llega mercancía especial`);
    const texto = `${dur.charAt(0).toUpperCase()}${dur.slice(1)}${zona.length ? `, en ${zona.join(' y ')}` : ', en todo el mundo'}: ${partes.length ? partes.join('; ') : 'no cambia nada todavía'}.`;
    return `${ev.manual ? 'Lo lanza el DM. ' : 'Puede ocurrir solo. '}${texto}`;
}
