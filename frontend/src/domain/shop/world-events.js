/**
 * Eventos del mundo activos (los usan precios, simulación, presencia y trato).
 * Un evento entra y sale de forma gradual (intensidad 0..1).
 */

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

export function eventIntensity(evState, day, ramp = 2) {
    if (day < evState.start || day > evState.end) return 0;
    const rampIn = (day - evState.start + 1) / ramp;
    const rampOut = (evState.end - day + 1) / ramp;
    return clamp(Math.min(rampIn, rampOut), 0, 1);
}

export function activeEvents(world, ctx, day = world.day) {
    return world.events
        .map((state) => ({ state, def: ctx.events.get(state.id), intensity: eventIntensity(state, day) }))
        .filter((e) => e.def && e.intensity > 0);
}

/**
 * ¿Afecta el evento a esta región? Sin `regions` ni `pisos`, a todas. 2.78:
 * con `pisos` [desde, hasta] también a las regiones de esos pisos (hace falta `ctx`).
 */
export function eventReaches(def, regionId, ctx = null) {
    const porRegion = def.regions?.length ? Boolean(regionId && def.regions.includes(regionId)) : null;
    const piso = def.pisos && ctx ? ctx.regions.get(regionId)?.floor ?? null : null;
    const porPiso = def.pisos ? Boolean(piso && piso >= def.pisos[0] && piso <= def.pisos[1]) : null;
    if (porRegion === null && porPiso === null) return true;
    return Boolean(porRegion) || Boolean(porPiso);
}
