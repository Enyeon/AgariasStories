// Editor del mapa de un terreno (AgSt 1.75, Fase 9): historial para deshacer y
// rehacer, pintar caminos arrastrando, arrastrar edificios y la cuenta del zoom.
// Lógica pura (sin DOM) para poder probarla; la vista sólo traduce gestos.

import { dims, encaja } from './mapa.js';

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 3;
export const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** Lo que cambia al editar: posición y giro de cada edificio, y los caminos. */
export function snapshot(layout) {
    return JSON.stringify({
        b: (layout.buildings ?? []).map((x) => [x.uid, x.x, x.y, x.rot]),
        r: (layout.roads ?? []).map(([x, y]) => [x, y]),
    });
}

/** Devuelve el mapa a una foto anterior (sin tocar lo que no se edita). */
export function restore(layout, snap) {
    const s = JSON.parse(snap);
    const pos = new Map(s.b.map(([uid, x, y, rot]) => [uid, { x, y, rot }]));
    for (const b of layout.buildings ?? []) Object.assign(b, pos.get(b.uid) ?? {});
    layout.roads = s.r.map(([x, y]) => [x, y]);
    return layout;
}

/** Historial de deshacer / rehacer (hasta `limit` pasos). */
export function createHistory(limit = 60) {
    let past = [];
    let future = [];
    return {
        /** Guarda el estado ANTES de un cambio. */
        push(layout) {
            const snap = snapshot(layout);
            if (past.at(-1) === snap) return;
            past.push(snap);
            if (past.length > limit) past = past.slice(-limit);
            future = [];
        },
        undo(layout) {
            if (!past.length) return false;
            future.push(snapshot(layout));
            restore(layout, past.pop());
            return true;
        },
        redo(layout) {
            if (!future.length) return false;
            past.push(snapshot(layout));
            restore(layout, future.pop());
            return true;
        },
        get canUndo() { return past.length > 0; },
        get canRedo() { return future.length > 0; },
        get size() { return past.length; },
        clear() { past = []; future = []; },
    };
}

const hasRoad = (layout, x, y) => (layout.roads ?? []).some(([rx, ry]) => rx === x && ry === y);

/** Al empezar a pintar: si la casilla ya es camino, se borra; si no, se pone. */
export const modoPincel = (layout, x, y) => (hasRoad(layout, x, y) ? 'quitar' : 'poner');

/** Pone o quita camino en una casilla. → true si cambió algo */
export function pintarCamino(layout, x, y, modo) {
    const has = hasRoad(layout, x, y);
    if (modo === 'quitar') {
        if (!has) return false;
        layout.roads = layout.roads.filter(([rx, ry]) => rx !== x || ry !== y);
        return true;
    }
    if (has || !encaja(layout, { x, y, rot: 0, w: 1, h: 1 }).ok) return false;
    layout.roads = [...(layout.roads ?? []), [x, y]];
    return true;
}

/** Casillas entre dos (para que un trazo rápido no deje huecos). */
export function linea([x0, y0], [x1, y1]) {
    const out = [];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i += 1) {
        const t = n ? i / n : 0;
        const p = [Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t)];
        if (!out.length || out.at(-1)[0] !== p[0] || out.at(-1)[1] !== p[1]) out.push(p);
    }
    return out;
}

/** Coloca `b` con su esquina en `cell` menos el punto por donde se agarró, sin salirse. → true si se movió */
export function colocarEn(layout, b, cell, agarre = [0, 0]) {
    const { w, h } = dims(b);
    const x = Math.max(0, Math.min(layout.cols - w, cell[0] - agarre[0]));
    const y = Math.max(0, Math.min(layout.rows - h, cell[1] - agarre[1]));
    if (x === b.x && y === b.y) return false;
    b.x = x;
    b.y = y;
    return true;
}

/** Desde qué casilla del edificio se agarró (para arrastrarlo sin que salte). */
export function agarreDe(b, cell) {
    const { w, h } = dims(b);
    const dx = cell[0] - b.x;
    const dy = cell[1] - b.y;
    return dx >= 0 && dy >= 0 && dx < w && dy < h ? [dx, dy] : [Math.floor(w / 2), Math.floor(h / 2)];
}

/** Desplazamiento nuevo para que el punto bajo el dedo quede quieto al cambiar el zoom. */
export const scrollTrasZoom = (scroll, offset, ratio) => Math.max(0, (scroll + offset) * ratio - offset);
