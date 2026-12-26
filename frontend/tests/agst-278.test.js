// AgSt 2.78: asistente de eventos. Plantillas, pisos afectados, comerciantes
// que huyen, criaturas hostiles que atacan (encuentro para el DM), peligro de
// los terrenos y eventos que terminan con una misión o cuando lo diga el DM.
import { describe, it, expect } from 'vitest';
import { validateContent, emptyContent } from '../src/content/schema.js';
import { eventReaches } from '../src/domain/shop/world-events.js';
import { simularPeligros, peligroPorEventos, cierrePorEvento, resumenEvento, PELIGROS } from '../src/domain/shop/eventos-peligro.js';
import * as mp from '../src/domain/shop/misiones-principales.js';
import PLANTILLAS from '../src/data/shop/plantillas-eventos.json';
import MONSTRUOS from '../src/data/bestiario/monstruos.json';

const NOMBRES = new Set(MONSTRUOS.criaturas.map((c) => c.nombre));
const evento = (over) => ({ ...emptyContent('evento'), name: 'Prueba', durationMin: 3, durationMax: 6, ...over });

// Un contexto mínimo: tres regiones, de los pisos 1, 2 y 5.
const regions = new Map([['r1', { id: 'r1', name: 'Pradera', floor: 1 }], ['r2', { id: 'r2', name: 'Bosque', floor: 2 }], ['r5', { id: 'r5', name: 'Volcán', floor: 5 }]]);
const locs = { l1: 'r1', l2: 'r2', l5: 'r5' };
const def = {
  id: 'clorofula', name: 'La Clorofula', pisos: [1, 3], cierraTodo: true, peligroTerrenos: 2,
  hostiles: { criaturas: ['Rana esporalomo', 'Perro de musgo'], peligro: 'mortal' }, terminaCon: 'dm',
};
const ctx = { regions, events: new Map([[def.id, def]]), location: (id) => (locs[id] ? { id, name: id, regionId: locs[id] } : null) };
const mundo = (over = {}) => ({ seed: 's278', day: 10, events: [{ id: def.id, start: 5, end: 5000 }], positions: { ana: 'l1', beto: 'l5' }, nombres: { ana: 'Ana' }, ...over });

describe('plantillas', () => {
  it('todas se pueden guardar tal cual y sus criaturas existen en el Bestiario', () => {
    for (const p of PLANTILLAS.plantillas) {
      if (p.id === 'en-blanco') continue;
      const r = validateContent('evento', evento({ name: p.nombre, ...p.evento }));
      expect(r.errors, p.id).toEqual([]);
      for (const c of p.evento.hostiles ?? []) expect(NOMBRES.has(c), `${p.id}: ${c}`).toBe(true);
    }
  });
  it('la de la planta parásita es el evento de la Clorofula: pisos 1–3, tiendas cerradas, criaturas', () => {
    const p = PLANTILLAS.plantillas.find((x) => x.id === 'plaga-planta');
    const texto = resumenEvento(evento({ ...p.evento, modifiers: [] }), { regions });
    expect(texto).toMatch(/Hasta que el DM lo termine, en los pisos 1 a 3: todas las tiendas cierran/);
    expect(texto).toMatch(/Rana esporalomo/);
  });
  it('un evento sin efectos no se guarda; con sólo criaturas, sí; con misión, pide cuál', () => {
    expect(validateContent('evento', evento({})).errors.join(' ')).toMatch(/cambiar algo/);
    expect(validateContent('evento', evento({ hostiles: ['Lobo'] })).errors).toEqual([]);
    expect(validateContent('evento', evento({ hostiles: ['Lobo'], terminaCon: 'mision' })).errors.join(' ')).toMatch(/misión principal/);
  });
});

describe('zona', () => {
  it('por pisos (y por regiones si las hay)', () => {
    expect(eventReaches(def, 'r1', ctx)).toBe(true);
    expect(eventReaches(def, 'r2', ctx)).toBe(true);
    expect(eventReaches(def, 'r5', ctx)).toBe(false);
    expect(eventReaches({ ...def, regions: ['r5'] }, 'r5', ctx)).toBe(true);
    expect(eventReaches({ regions: [] }, 'r5', ctx)).toBe(true);
  });
  it('cierran las tiendas y sube el peligro sólo dentro', () => {
    const w = mundo();
    expect(cierrePorEvento(w, ctx, 'r2')?.id).toBe('clorofula');
    expect(cierrePorEvento(w, ctx, 'r5')).toBeNull();
    expect(peligroPorEventos(w, ctx, 'r1')).toBe(2);
    expect(peligroPorEventos(w, ctx, 'r5')).toBe(0);
  });
});

describe('ataques', () => {
  it('atacan a quien está en la zona (con nombre) y nunca fuera', () => {
    let atacada = 0;
    for (let day = 10; day < 40; day += 1) {
      const w = mundo({ day });
      const report = [];
      simularPeligros(w, ctx, report);
      for (const r of report.filter((x) => x.type === 'event-attack')) {
        expect(r.charId).toBe('ana');
        expect(r.nombre).toBe('Ana');
        const n = r.criaturas.reduce((t, c) => t + c.n, 0);
        expect(n).toBeGreaterThanOrEqual(PELIGROS.mortal.min);
        expect(n).toBeLessThanOrEqual(PELIGROS.mortal.max);
        atacada += 1;
      }
      expect(w.ataques?.length ?? 0).toBe(report.filter((x) => x.type === 'event-attack').length);
    }
    expect(atacada).toBeGreaterThan(15); // 75 % de 30 días
  });
  it('un evento que termina con una misión se acaba al cumplirla', () => {
    let w = { ...mundo(), progress: {} };
    w = mp.guardarMision(w, { piso: 1, mision: { titulo: 'Quemar la raíz madre', pasos: [{ tipo: 'otro', texto: 'Quemarla' }] } }).world;
    const m = mp.misionesDePiso(w, 1)[0];
    const d2 = { ...def, terminaCon: 'mision', misionId: m.id };
    const c2 = { ...ctx, events: new Map([[d2.id, d2]]) };
    let report = [];
    simularPeligros(w, c2, report);
    expect(w.events[0].end).toBe(5000);
    w = mp.marcarPaso(w, { piso: 1, misionId: m.id, pasoId: m.pasos[0].id }).world;
    report = [];
    simularPeligros(w, c2, report);
    expect(w.events[0].end).toBe(w.day - 1);
    expect(report.some((r) => r.type === 'event-mission-done')).toBe(true);
  });
});
