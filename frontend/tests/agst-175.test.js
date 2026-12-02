// AgSt 1.75: editor táctil del mapa (historial, pincel de caminos, arrastrar, zoom).
import { describe, it, expect } from 'vitest';
import {
  createHistory, snapshot, restore, modoPincel, pintarCamino, linea, colocarEn, agarreDe, clampZoom, scrollTrasZoom, ZOOM_MAX, ZOOM_MIN,
} from '../src/domain/alianzas/editor-mapa.js';

const lay = () => ({
  cols: 10, rows: 10, entrance: [5, 9], blocked: [[9, 0]], roads: [],
  buildings: [{ uid: 'c1', id: 'casa', x: 0, y: 0, rot: 0, w: 4, h: 5, state: 'operativa' }],
});

describe('historial', () => {
  it('deshace y rehace movimientos y caminos', () => {
    const l = lay();
    const h = createHistory();
    h.push(l); l.buildings[0].x = 3;
    h.push(l); l.roads = [[5, 8]];
    expect(h.canUndo).toBe(true);
    h.undo(l);
    expect(l.roads).toEqual([]);
    expect(l.buildings[0].x).toBe(3);
    h.undo(l);
    expect(l.buildings[0].x).toBe(0);
    expect(h.canUndo).toBe(false);
    h.redo(l); h.redo(l);
    expect(l.buildings[0].x).toBe(3);
    expect(l.roads).toEqual([[5, 8]]);
    h.undo(l); h.push(l);           // un cambio nuevo borra lo que se podía rehacer
    expect(h.canRedo).toBe(false);
  });
  it('no guarda dos veces lo mismo y tiene límite', () => {
    const l = lay();
    const h = createHistory(3);
    h.push(l); h.push(l);
    expect(h.size).toBe(1);
    for (let i = 1; i <= 5; i += 1) { l.buildings[0].x = i; h.push(l); }
    expect(h.size).toBe(3);
  });
  it('restaurar no toca el estado de las obras', () => {
    const l = lay();
    const snap = snapshot(l);
    l.buildings[0].x = 5; l.buildings[0].state = 'obra';
    restore(l, snap);
    expect(l.buildings[0]).toMatchObject({ x: 0, state: 'obra' });
  });
});

describe('pincel de caminos', () => {
  it('empezar sobre un camino lo borra; si no, pinta; nunca sobre edificios, rocas ni la entrada', () => {
    const l = lay();
    expect(modoPincel(l, 5, 8)).toBe('poner');
    expect(pintarCamino(l, 5, 8, 'poner')).toBe(true);
    expect(pintarCamino(l, 5, 8, 'poner')).toBe(false);
    expect(modoPincel(l, 5, 8)).toBe('quitar');
    expect(pintarCamino(l, 1, 1, 'poner')).toBe(false);   // casa
    expect(pintarCamino(l, 9, 0, 'poner')).toBe(false);   // roca
    expect(pintarCamino(l, 5, 9, 'poner')).toBe(false);   // entrada
    expect(pintarCamino(l, 5, 8, 'quitar')).toBe(true);
    expect(l.roads).toEqual([]);
  });
  it('un trazo rápido no deja huecos', () => {
    expect(linea([0, 0], [3, 0])).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
    expect(linea([2, 2], [2, 2])).toEqual([[2, 2]]);
    expect(linea([0, 0], [2, 4])).toHaveLength(5);
  });
});

describe('arrastrar', () => {
  it('se agarra por donde se toca y no se sale del terreno', () => {
    const l = lay();
    const b = l.buildings[0];
    const grip = agarreDe(b, [2, 3]);
    expect(grip).toEqual([2, 3]);
    expect(colocarEn(l, b, [5, 5], grip)).toBe(true);
    expect([b.x, b.y]).toEqual([3, 2]);
    colocarEn(l, b, [99, 99], grip);
    expect([b.x, b.y]).toEqual([6, 5]);
    expect(colocarEn(l, b, [99, 99], grip)).toBe(false);
    expect(agarreDe(b, [0, 0])).toEqual([2, 2]);   // fuera del edificio: desde el centro
  });
});

describe('zoom', () => {
  it('límites y punto fijo bajo los dedos', () => {
    expect(clampZoom(10)).toBe(ZOOM_MAX);
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(1.234)).toBe(1.23);
    // El punto a 100 px del borde, con 50 de desplazamiento, sigue bajo el dedo al duplicar.
    expect(scrollTrasZoom(50, 100, 2)).toBe(200);
    expect(scrollTrasZoom(0, 10, 0.5)).toBe(0);
  });
});
