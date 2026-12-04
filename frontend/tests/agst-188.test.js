// AgSt 1.88: pisos dormidos de la Torre (no se guardan las tiendas de los pisos lejanos).
import { describe, it, expect } from 'vitest';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld, advanceDays } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';
import { packWorld, pisosActivos, dormirPisosLejanos, DORMIR_DISTANCIA } from '../src/domain/shop/pack.js';
import { migrateWorld } from '../src/domain/shop/state.js';

const ctx = buildShopContext({ world: 'lord100' });
const w99 = advanceDays(reconcileWorld(floors.setFloor(createWorld(ctx, { seed: 'd', warmupDays: 0 }), ctx, 99).world, ctx), ctx, 3).world;
const piso = (id) => Number(/:l100-(\d+)-/.exec(id)?.[1] ?? 0);

describe('pisos dormidos', () => {
  it('pisos activos: el alcanzado y donde hay personajes', () => {
    expect(pisosActivos({ progress: { current: 40 }, positions: { a: 'hb-l100-p3-pradera', b: 'otra' } }).sort((a, b) => a - b)).toEqual([3, 40]);
  });
  it('sólo se guardan las tiendas a 10 pisos o menos de un piso activo', () => {
    const d = dormirPisosLejanos(w99);
    const pisos = new Set(Object.keys(d.shops).map(piso));
    expect([...pisos].every((p) => p >= 99 - DORMIR_DISTANCIA)).toBe(true);
    expect(Object.keys(d.shops).length).toBeLessThan(Object.keys(w99.shops).length / 4);
    expect(JSON.stringify(packWorld(w99)).length).toBeLessThan(300_000);
    // Un personaje en el piso 5 despierta los pisos 1–15.
    const con = dormirPisosLejanos({ ...w99, positions: { a: 'hb-l100-p5-x' } });
    expect(Object.keys(con.shops).some((id) => piso(id) === 1)).toBe(true);
    expect(Object.keys(con.shops).some((id) => piso(id) === 20)).toBe(false);
  });
  it('al cargar, las tiendas dormidas vuelven con su surtido completo', () => {
    const cargado = reconcileWorld(migrateWorld(JSON.parse(JSON.stringify(packWorld(w99)))), ctx);
    expect(Object.keys(cargado.shops).sort()).toEqual(Object.keys(w99.shops).sort());
    const id = Object.keys(w99.shops).find((x) => piso(x) === 2);
    expect(Object.keys(cargado.shops[id].stock).sort()).toEqual(Object.keys(w99.shops[id].stock).sort());
    for (const e of Object.values(cargado.shops[id].stock)) expect(e.qty).toBe(e.target);
  });
  it('nunca duerme una tienda con algo de los jugadores', () => {
    const id = Object.keys(w99.shops).find((x) => piso(x) === 2);
    const w = structuredClone(w99);
    const item = Object.keys(w.shops[id].stock)[0];
    w.shops[id].stock[item].consigned = { charId: 'a', price: 100 };
    expect(dormirPisosLejanos(w).shops[id]).toBeTruthy();
    const w2 = structuredClone(w99);
    w2.contracts = [{ keeperId: id.split('/')[0] }];
    expect(dormirPisosLejanos(w2).shops[id]).toBeTruthy();
  });
  it('fuera de la Torre no se duerme nada', () => {
    const ag = buildShopContext({ world: 'agarias' });
    const w = reconcileWorld(createWorld(ag, { seed: 'a', warmupDays: 0 }), ag);
    expect(dormirPisosLejanos(w)).toBe(w);
  });
});
