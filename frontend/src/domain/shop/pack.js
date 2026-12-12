/**
 * Formato compacto del mercado para guardarlo (Supabase / navegador).
 *
 * Con la Torre entera abierta (99 pisos, ~800 negocios) el mundo se acercaba
 * al límite del servidor (1,5 MB). El 90 % del peso son las existencias y el
 * historial de precios, con claves repetidas miles de veces. Aquí se guardan
 * en listas:
 *
 *   stock    { qty, target, since, incoming: { day, qty } }  →  [qty, target, since, day, qty]
 *   history  [[d, p], [d+1, p'], …] (días seguidos)          →  { d, p: [p, p', …] }
 *
 * Las entradas con otros campos (consignas, rotativas, de evento…) se quedan
 * como objeto. `unpackWorld` deja el mundo EXACTAMENTE como estaba, y acepta
 * mundos sin empaquetar (los de antes), así que no hace falta migrar nada.
 * Funciones puras.
 */

const PACKABLE = new Set(['qty', 'target', 'since', 'incoming']);

function packStockEntry(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return e;
    if (!Object.keys(e).every((k) => PACKABLE.has(k))) return e;
    if (![e.qty, e.target, e.since].every(Number.isFinite)) return e;
    if (e.incoming === undefined || e.incoming === null) return e.incoming === null ? e : [e.qty, e.target, e.since];
    const inc = e.incoming;
    if (Object.keys(inc).length !== 2 || !Number.isFinite(inc.day) || !Number.isFinite(inc.qty)) return e;
    return [e.qty, e.target, e.since, inc.day, inc.qty];
}

function unpackStockEntry(e) {
    if (!Array.isArray(e)) return e;
    const out = { qty: e[0], target: e[1], since: e[2] };
    if (e.length >= 5) out.incoming = { day: e[3], qty: e[4] };
    return out;
}

function packHistory(list) {
    if (!Array.isArray(list) || list.length < 2) return list;
    const ok = list.every((x, i) => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && (i === 0 || x[0] === list[i - 1][0] + 1));
    return ok ? { d: list[0][0], p: list.map((x) => x[1]) } : list;
}

function unpackHistory(h) {
    if (Array.isArray(h)) return h;
    if (h && Number.isFinite(h.d) && Array.isArray(h.p)) return h.p.map((p, i) => [h.d + i, p]);
    return []; // dato roto: se empieza de cero (sólo es el gráfico de precios)
}

const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [k, fn(v)]));

/*
 * Pisos dormidos (AgSt 1.88, Torre): las tiendas generadas de los pisos que
 * están a más de DORMIR_DISTANCIA de cualquier piso «activo» (el alcanzado y
 * los pisos donde hay personajes) NO se guardan. Al cargar, reconcileWorld
 * las vuelve a crear con su surtido completo: es como volver tras mucho tiempo.
 * Nunca se duerme una tienda con algo propio de los jugadores (consignas) o
 * de un evento, ni una que aparezca en contratos, propiedades o personal.
 */
export const DORMIR_DISTANCIA = 10;
/** Campos de una existencia que son de la propia tienda (reposición, novedades): se pueden rehacer. */
const PROPIO_DE_LA_TIENDA = new Set(['qty', 'target', 'since', 'incoming', 'rotating', 'expires', 'requires', 'lockLabel', 'unlimited']);
const PISO_TIENDA = /:l100-(\d{1,2})-/;
const PISO_LUGAR = /^hb-l100-p(\d{1,2})-/;

/** Pisos activos de un mundo de la Torre: el alcanzado y donde hay personajes. */
export function pisosActivos(world) {
    const out = new Set([Math.max(1, Math.trunc(Number(world?.progress?.current) || 1))]);
    for (const loc of Object.values(world?.positions ?? {})) {
        const m = PISO_LUGAR.exec(String(loc ?? ''));
        if (m) out.add(Number(m[1]));
    }
    // 2.30: también los pisos donde eligió estar cada PJ (Oficios).
    for (const e of Object.values(world?.pisoActual ?? {})) {
        const n = Math.trunc(Number(e?.piso));
        if (n >= 1) out.add(n);
    }
    return [...out];
}

/** ¿Se puede dormir esta tienda? → true si es de un piso lejano y no tiene nada de los jugadores. */
function dormible(shopId, state, activos, referencias) {
    const m = PISO_TIENDA.exec(shopId);
    if (!m) return false; // tiendas del DM (Homebrew de la campaña): siempre se guardan
    const piso = Number(m[1]);
    if (activos.some((a) => Math.abs(a - piso) <= DORMIR_DISTANCIA)) return false;
    if (referencias.includes(shopId.split('/')[0])) return false;
    return Object.values(state?.stock ?? {}).every((e) => e && typeof e === 'object' && Object.keys(e).every((k) => PROPIO_DE_LA_TIENDA.has(k)));
}

/** Quita del mundo (para guardarlo) las tiendas dormidas de la Torre. No modifica el original. */
export function dormirPisosLejanos(world) {
    if (world?.mode !== 'torre' || !world.shops) return world;
    const activos = pisosActivos(world);
    const referencias = JSON.stringify([world.contracts ?? null, world.estate ?? null, world.staff ?? null]);
    const shops = Object.fromEntries(Object.entries(world.shops).filter(([id, st]) => !dormible(id, st, activos, referencias)));
    return { ...world, shops };
}

/** Mundo listo para guardar (más pequeño). No modifica el original. */
export function packWorld(world) {
    if (!world?.shops) return world;
    const despierto = dormirPisosLejanos(world);
    const shops = mapValues(despierto.shops, (s) => ({ ...s, stock: mapValues(s.stock, packStockEntry), history: mapValues(s.history, packHistory) }));
    return { ...despierto, shops, packed: 1 };
}

/**
 * Deshace packWorld (y deja igual un mundo sin empaquetar). Despliega SIEMPRE,
 * aunque falte la marca `packed`: así un mundo guardado a medias o por otra
 * versión de la página nunca deja listas compactas sueltas.
 */
export function unpackWorld(world) {
    if (!world?.shops || typeof world.shops !== 'object') return world;
    const { packed, ...rest } = world;
    const shops = mapValues(world.shops, (s) => ({ ...s, stock: mapValues(s.stock, unpackStockEntry), history: mapValues(s.history, unpackHistory) }));
    return { ...rest, shops };
}
