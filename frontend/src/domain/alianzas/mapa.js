// Mapa de un terreno de Alianza (AgSt 1.71, Fase 5): rejilla de casillas de 2 m,
// edificios con huella (rotables), caminos, acceso desde la entrada y presupuesto
// de obras. Lógica pura: el servidor repite las comprobaciones que importan
// (que nada se pise, salirse del terreno, costes y límites), así que esto sirve
// para mostrar y sugerir antes de pedir.

import CATALOGO from '../../data/alianzas/construcciones.json';
import { MEJ, mejorableAlianza } from '../oficios/construccion/mejoras.js';
import ALIANZAS from '../../data/alianzas/alianzas.json';
import TERRENOS from '../../data/alianzas/terrenos.json';

export { CATALOGO };
export const CELDA = CATALOGO.celda;
export const EDIFICIOS = Object.freeze(Object.fromEntries(CATALOGO.edificios.map((b) => [b.id, b])));
export const ESPECIALES = Object.freeze(TERRENOS.especiales);
export const ROTACIONES = [0, 90, 180, 270];

/** Lo que el servidor necesita del catálogo (la migración lleva una copia exacta). */
export function catalogoServidor() {
    const { $comment, ...rest } = CATALOGO; // eslint-disable-line no-unused-vars
    return {
        ...rest,
        // 2.52: el «mueble» no es de ningún edificio (lo crea furniture_place): no va en la copia del servidor.
        contenedores: Object.fromEntries(Object.entries(ALIANZAS.contenedores).filter(([, v]) => !v.soloMueble)),
        especiales: Object.fromEntries(Object.entries(TERRENOS.especiales).map(([k, v]) => [k, { edificio: v.edificio, reparar: v.reparar, dias: v.dias, materiales: v.materiales, label: v.label, icon: v.icon, tarea: v.tarea }])),
        peligro: Object.fromEntries(Object.entries(TERRENOS.seguridad).map(([k, v]) => [k, v.peligro])),
    };
}

/** Columnas × filas de un terreno según su tamaño. */
export const rejillaDe = (size) => CATALOGO.rejilla[size] ?? CATALOGO.rejilla.mediano;

const key = (x, y) => `${x},${y}`;

/** Ancho y largo de un edificio tal como está girado. */
export function dims(b) {
    const turned = b.rot === 90 || b.rot === 270;
    return { w: turned ? b.h : b.w, h: turned ? b.w : b.h };
}

/** Casillas que ocupa. */
export function celdasDe(b) {
    const { w, h } = dims(b);
    const out = [];
    for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) out.push([b.x + dx, b.y + dy]);
    return out;
}

/** Casilla delante de la puerta (abajo al centro sin girar; gira con el edificio). */
export function puertaDe(b) {
    const { w, h } = dims(b);
    switch (b.rot) {
        case 90: return [b.x + w, b.y + Math.floor(h / 2)];
        case 180: return [b.x + Math.floor(w / 2), b.y - 1];
        case 270: return [b.x - 1, b.y + Math.floor(h / 2)];
        default: return [b.x + Math.floor(w / 2), b.y + h];
    }
}

const dentro = (layout, x, y) => x >= 0 && y >= 0 && x < layout.cols && y < layout.rows;

/** Qué hay en cada casilla: 'roca', 'entrada', 'camino' o el uid del edificio. */
export function ocupacion(layout, { ignorar = null } = {}) {
    const map = new Map();
    for (const [x, y] of layout.blocked ?? []) map.set(key(x, y), 'roca');
    for (const [x, y] of layout.roads ?? []) map.set(key(x, y), 'camino');
    if (layout.entrance) map.set(key(...layout.entrance), 'entrada');
    for (const b of layout.buildings ?? []) {
        if (b.uid === ignorar) continue;
        for (const [x, y] of celdasDe(b)) map.set(key(x, y), b.uid);
    }
    return map;
}

/** ¿Cabe aquí? Los caminos se pueden pisar (se quitan al construir encima). → { ok, motivo } */
export function encaja(layout, cand, { ignorar = null } = {}) {
    const occ = ocupacion(layout, { ignorar });
    for (const [x, y] of celdasDe(cand)) {
        if (!dentro(layout, x, y)) return { ok: false, motivo: 'Se sale del terreno.' };
        const v = occ.get(key(x, y));
        if (v === 'roca') return { ok: false, motivo: 'Hay rocas en el medio.' };
        if (v === 'entrada') return { ok: false, motivo: 'Taparía la entrada.' };
        if (v && v !== 'camino') return { ok: false, motivo: 'Choca con otra construcción.' };
    }
    return { ok: true, motivo: null };
}

/** Primer hueco libre, lo más cerca posible de la entrada. → { x, y, rot } o null */
export function primerHueco(layout, def, { rot = null, ignorar = null } = {}) {
    const [ex, ey] = layout.entrance ?? [0, layout.rows - 1];
    let best = null;
    for (const r of rot === null ? [0, 90] : [rot]) {
        for (let y = 0; y < layout.rows; y += 1) {
            for (let x = 0; x < layout.cols; x += 1) {
                const cand = { x, y, rot: r, w: def.ancho ?? def.w, h: def.largo ?? def.h };
                if (!encaja(layout, cand, { ignorar }).ok) continue;
                const [px, py] = puertaDe(cand);
                if (!dentro(layout, px, py)) continue;
                const d = Math.abs(px - ex) + Math.abs(py - ey);
                if (!best || d < best.d) best = { x, y, rot: r, d };
            }
        }
    }
    return best ? { x: best.x, y: best.y, rot: best.rot } : null;
}

const VECINOS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Casillas a las que se llega por camino desde la entrada. */
function alcanzables(layout) {
    const roads = new Set((layout.roads ?? []).map(([x, y]) => key(x, y)));
    const start = layout.entrance;
    const seen = new Set();
    if (!start) return seen;
    const queue = [start];
    seen.add(key(...start));
    while (queue.length) {
        const [x, y] = queue.shift();
        for (const [dx, dy] of VECINOS) {
            const k = key(x + dx, y + dy);
            if (!seen.has(k) && roads.has(k)) { seen.add(k); queue.push([x + dx, y + dy]); }
        }
    }
    return seen;
}

/** ¿Llega un camino desde la entrada hasta la puerta de cada edificio? → Map uid → boolean */
export function accesos(layout) {
    const reach = alcanzables(layout);
    const out = new Map();
    for (const b of layout.buildings ?? []) out.set(b.uid, reach.has(key(...puertaDe(b))));
    return out;
}

/**
 * Traza caminos (los más cortos) hasta las puertas que no tienen acceso, sin pisar
 * edificios ni rocas. Respeta los caminos que ya hay. → { roads, sinRuta: [uid] }
 */
export function trazarCaminos(layout) {
    const roads = new Set((layout.roads ?? []).map(([x, y]) => key(x, y)));
    const sinRuta = [];
    const occ = ocupacion({ ...layout, roads: [] });
    for (const b of layout.buildings ?? []) {
        const cur = { ...layout, roads: [...roads].map((k) => k.split(',').map(Number)) };
        if (accesos({ ...cur, buildings: [b] }).get(b.uid)) continue;
        const goal = key(...puertaDe(b));
        const [gx, gy] = puertaDe(b);
        const goalFree = dentro(layout, gx, gy) && (!occ.get(goal) || occ.get(goal) === 'entrada');
        if (!goalFree) { sinRuta.push(b.uid); continue; }
        // BFS desde todo lo alcanzable (entrada + caminos conectados).
        const reach = alcanzables(cur);
        const prev = new Map();
        const queue = [...reach].map((k) => k.split(',').map(Number));
        const seen = new Set(reach);
        let found = reach.has(goal);
        while (queue.length && !found) {
            const [x, y] = queue.shift();
            for (const [dx, dy] of VECINOS) {
                const nx = x + dx;
                const ny = y + dy;
                const k = key(nx, ny);
                if (seen.has(k) || !dentro(layout, nx, ny)) continue;
                const v = occ.get(k);
                if (v && v !== 'entrada') continue;
                seen.add(k);
                prev.set(k, key(x, y));
                if (k === goal) { found = true; break; }
                queue.push([nx, ny]);
            }
        }
        if (!found) { sinRuta.push(b.uid); continue; }
        for (let k = goal; k && !reach.has(k); k = prev.get(k)) roads.add(k);
    }
    const entrada = layout.entrance ? key(...layout.entrance) : null;
    return { roads: [...roads].filter((k) => k !== entrada).map((k) => k.split(',').map(Number)), sinRuta };
}

/** Quita los caminos que quedaron debajo de un edificio. */
export function limpiarCaminos(layout) {
    const occ = ocupacion({ ...layout, roads: [] });
    return (layout.roads ?? []).filter(([x, y]) => {
        const v = occ.get(key(x, y));
        return dentro(layout, x, y) && !v;
    });
}

/** Multiplicador de coste por piso (el mismo que los terrenos personales). */
export const pisoMult = (floor) => Math.round((1 + (Math.max(1, Number(floor) || 1) - 1) / CATALOGO.pisoMult) * 100) / 100;
/** Peligro 0–3 según la seguridad del terreno. */
export const peligroDe = (seguridad) => TERRENOS.seguridad[String(seguridad)]?.peligro ?? 1;

/** Existencias de materiales de Oficios en los inventarios de la Alianza: { 'oficio|recurso': n } */
export function existenciasDe(containers, allianceId) {
    const out = {};
    for (const c of containers ?? []) {
        if (c.allianceId !== allianceId) continue;
        for (const s of c.stacks ?? []) {
            const m = /^oficio-([a-z]+)-([a-z0-9-]+)-(pobre|comun|fina|excepcional)$/.exec(String(s.item?.ref ?? ''));
            if (!m) continue;
            const k = `${m[1]}|${m[2]}`;
            out[k] = (out[k] ?? 0) + (Number(s.qty) || 0);
        }
    }
    return out;
}

/**
 * Presupuesto de una obra (igual que el servidor).
 * `especial`: la clave de un terreno especial si se repara una ruina.
 * → { base, lineas: [{ oficio, recurso, n, usa, compra, cp }], materialesCp, total, dias }
 */
export function presupuesto(def, plot, { especial = null, existencias = {}, usar = true } = {}) {
    const esp = especial ? ESPECIALES[especial] : null;
    const mult = pisoMult(plot?.floor);
    const base = Math.round(def.cost * mult * (esp ? esp.reparar : 1));
    const lineas = (def.materiales ?? []).map((m) => {
        const n = esp ? Math.max(1, Math.ceil(m.n * esp.materiales)) : m.n;
        const usa = usar ? Math.min(n, existencias[`${m.oficio}|${m.recurso}`] ?? 0) : 0;
        const compra = n - usa;
        return { oficio: m.oficio, recurso: m.recurso, n, usa, compra, cp: Math.round(m.cp * mult * compra) };
    });
    const materialesCp = lineas.reduce((s, l) => s + l.cp, 0);
    const dias = Math.max(1, Math.round(def.days * (esp ? esp.dias : 1) * (1 + CATALOGO.peligroDias * peligroDe(plot?.seguridad))));
    return { base, lineas, materialesCp, total: base + materialesCp, dias };
}

/** ¿Se puede levantar otra de estas en el terreno? (máximo por terreno; una sola Sede) → motivo o null */
export function limiteDe(layout, def) {
    const list = (layout.buildings ?? []).filter((b) => b.state !== 'ruina');
    if (def.max && list.filter((b) => b.id === def.id).length >= def.max) return `Ya hay ${def.max === 1 ? 'una' : def.max} en este terreno (máximo ${def.max}).`;
    if (def.grupo && list.some((b) => EDIFICIOS[b.id]?.grupo === def.grupo && b.id !== def.id)) return 'Sólo puede haber una Sede por terreno.';
    return null;
}

/**
 * 2.57 · Mejorar un edificio (Construcción): sube a `nivel` (2 o 3). Igual que
 * agarias.site_upgrade_exec. → { total, dias, nivel } o null si no se puede mejorar.
 */
export function presupuestoMejora(def, plot, nivel) {
    if (!mejorableAlianza(def) || nivel < 2 || nivel > MEJ.max) return null;
    const mult = pisoMult(plot?.floor);
    const total = Math.round(def.cost * mult * MEJ.coste[nivel - 2]);
    const dias = Math.max(1, Math.round(def.days * MEJ.dias * (1 + CATALOGO.peligroDias * peligroDe(plot?.seguridad))));
    return { total, dias, nivel };
}

/** Estado legible de un edificio. */
export function estadoDe(b, day) {
    if (b.state === 'ruina') return { icon: '🏚️', label: 'En ruinas', obra: false };
    if (b.state === 'obra') {
        const left = Math.max(0, (b.ends ?? 0) - (day ?? 0));
        return { icon: '🏗️', label: b.repair ? `Reparando (${left} día${left === 1 ? '' : 's'})` : `En obra (${left} día${left === 1 ? '' : 's'})`, obra: true, left };
    }
    // 2.57: una mejora en marcha (el edificio sigue funcionando).
    if (b.mejora) {
        const left = Math.max(0, (b.mejora.ends ?? 0) - (day ?? 0));
        return { icon: '⬆️', label: `Mejorando a nivel ${b.mejora.nivel} (${left} día${left === 1 ? '' : 's'})`, obra: false, mejora: true, left };
    }
    return { icon: '✅', label: (b.nivel ?? 1) > 1 ? `Terminado · nivel ${b.nivel}` : 'Terminado', obra: false };
}

/**
 * Quién puede construir: 'directo' (DM, Líder o administradores en modo Líder),
 * 'propuesta' (Mesa redonda: se vota) o null.
 */
export function modoObra(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return 'directo';
    const m = (alianza?.members ?? []).find((x) => x.pcId === pcId);
    if (!m) return null;
    if (alianza.government === 'mesa') return 'propuesta';
    return m.role === 'lider' || m.role === 'admin' ? 'directo' : null;
}

/** Derribar: DM, o el Líder en modo Líder; en Mesa redonda, se vota. */
export function modoDerribo(alianza, pcId, { esDm = false } = {}) {
    if (esDm) return 'directo';
    const m = (alianza?.members ?? []).find((x) => x.pcId === pcId);
    if (!m) return null;
    if (alianza.government === 'mesa') return 'propuesta';
    return m.role === 'lider' ? 'directo' : null;
}
