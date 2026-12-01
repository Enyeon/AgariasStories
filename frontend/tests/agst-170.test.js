// AgSt 1.70: terrenos por piso (tabla del Manual, el DM abre o cierra), vendedores
// con historia, estados, regateo, terrenos especiales que se reparan y terrenos de Alianza.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { createWorld, advanceDays } from '../src/domain/shop/simulation.js';
import { buildShopContext } from '../src/services/shop.js';
import * as estate from '../src/domain/shop/estate.js';
import { plotState, stateMult, haggleRoll } from '../src/domain/shop/land.js';
import { floorLand, floorEstate, legacyFloorEstate, tramoBasePo, floorSeller } from '../src/content/lord100.js';

const tower = buildShopContext({ world: 'lord100' });
const CHAR = 'pj-170';
const fresh = () => createWorld(tower, { seed: 'agst170', warmupDays: 0 });
const plot = (id) => tower.estate.plots.get(id);

function hero(gp = 200000) {
  const c = createCharacter();
  c.identity.name = 'Brisa';
  c.equipment.coins = { cp: 0, sp: 0, gp, pp: 0 };
  return c;
}

afterEach(() => { delete tower.estate.claims; });

describe('tabla de pisos', () => {
  it('sigue el Manual en 1–30 y el patrón después', () => {
    expect(floorLand(1).disp).toBe('no');
    expect(floorLand(2)).toMatchObject({ disp: 'si', cantidad: 4, fuente: 'manual' });
    expect(floorLand(8).especial).toBe('ruinas');
    expect(floorLand(45).fuente).toBe('patron');
    expect(tramoBasePo(40)).toBeGreaterThan(tramoBasePo(10));
  });

  it('genera terrenos con m², seguridad y un vendedor con historia', () => {
    const f2 = floorEstate(2);
    expect(f2.plots).toHaveLength(4);
    expect(f2.plots[0].id).toBe('l100-p2-t1');
    expect(f2.plots[0].m2).toBe(f2.plots[0].parcelas * 100);
    expect(f2.plots.every((p) => p.price >= 400 * 100 && p.price <= 900 * 100)).toBe(true);
    const s = floorSeller(2);
    expect(s.name).toBeTruthy();
    expect(s.motivo).toBeTruthy();
    expect(s.problema).toBeTruthy();
    expect(tower.location(f2.location)).toBeTruthy();
  });

  it('conserva los terrenos viejos (legacy) para lo ya comprado', () => {
    const old = legacyFloorEstate(1);
    expect(old.map((p) => p.id)).toContain('l100-p1-mediano');
    expect(plot('l100-p1-mediano')?.legacy).toBe(true);
    expect(legacyFloorEstate(2)).toEqual([]);
  });
});

describe('estado de un terreno', () => {
  it('piso cerrado: sólo lo ve el DM; el DM puede abrirlo', () => {
    let world = fresh();
    const p = floorEstate(1)?.plots?.[0] ?? plot('l100-p1-t1');
    expect(plotState(world, tower, p, { charId: CHAR })).toMatchObject({ estado: 'bloqueado', visible: false, comprable: false });
    expect(plotState(world, tower, p, { dm: true }).visible).toBe(true);
    world = estate.setFloorLand(world, { floor: 1, abierto: true }).world;
    expect(plotState(world, tower, p, { charId: CHAR }).comprable).toBe(true);
    world = estate.setFloorLand(world, { floor: 1, abierto: null }).world;
    expect(plotState(world, tower, p, { charId: CHAR }).comprable).toBe(false);
  });

  it('con condición (limitado): bloqueado hasta que el DM la da por cumplida', () => {
    let world = fresh();
    const p = plot('l100-p3-t1');
    expect(plotState(world, tower, p, { charId: CHAR })).toMatchObject({ estado: 'bloqueado', visible: true, comprable: false });
    world = estate.setFloorLand(world, { floor: 3, cumplida: true }).world;
    expect(plotState(world, tower, p, { charId: CHAR }).comprable).toBe(true);
  });

  it('el DM cambia el estado y el precio lo refleja', () => {
    let world = fresh();
    const p = plot('l100-p2-t1');
    const base = estate.askingPrice(world, tower, p, CHAR);
    world = estate.setPlotLandState(world, { plotId: p.id, estado: 'abandonado' }).world;
    expect(estate.askingPrice(world, tower, p, CHAR)).toBe(Math.round(base * stateMult('abandonado')));
    world = estate.setPlotLandState(world, { plotId: p.id, estado: 'bloqueado' }).world;
    expect(plotState(world, tower, p, { charId: CHAR }).comprable).toBe(false);
    world = estate.setPlotLandState(world, { plotId: p.id, estado: null }).world;
    expect(estate.askingPrice(world, tower, p, CHAR)).toBe(base);
  });

  it('un terreno de una Alianza sale ocupado y no se puede comprar', () => {
    const world = fresh();
    tower.estate.claims = new Map([['l100-p2-t1', { plotId: 'l100-p2-t1', label: 'Los Halcones' }]]);
    const st = plotState(world, tower, plot('l100-p2-t1'), { charId: CHAR });
    expect(st).toMatchObject({ estado: 'ocupado', comprable: false });
    expect(st.ocupadoPor).toContain('Los Halcones');
    const res = estate.buyPlot(world, tower, { charId: CHAR, plotId: 'l100-p2-t1', character: hero(), here: plot('l100-p2-t1').location });
    expect(res.error).toContain('Los Halcones');
  });
});

describe('regateo', () => {
  it('una tirada por día; el resultado cambia el precio', () => {
    let world = fresh();
    const p = plot('l100-p2-t1');
    const base = estate.askingPrice(world, tower, p, CHAR);
    const r = estate.haggleLand(world, tower, { charId: CHAR, plotId: p.id, bonus: 30, here: p.location });
    expect(r.error).toBeUndefined();
    expect(r.result.pct).toBeGreaterThan(0);
    world = r.world;
    expect(estate.askingPrice(world, tower, p, CHAR)).toBeLessThan(base);
    expect(estate.haggleLand(world, tower, { charId: CHAR, plotId: p.id, bonus: 30, here: p.location }).error).toMatch(/mañana/);
    // es determinista
    expect(haggleRoll(fresh(), p, CHAR, 3)).toEqual(haggleRoll(fresh(), p, CHAR, 3));
  });

  it('no se regatea por un terreno cerrado', () => {
    const p = plot('l100-p3-t1');
    expect(estate.haggleLand(fresh(), tower, { charId: CHAR, plotId: p.id, here: p.location }).error).toBeTruthy();
  });
});

describe('terrenos especiales', () => {
  it('se compran con ruinas que se reparan en vez de construir de cero', () => {
    const p = plot('l100-p8-t1');
    expect(p.especial).toBe('ruinas');
    let world = fresh();
    const buy = estate.buyPlot(world, tower, { charId: CHAR, plotId: p.id, character: hero(), here: p.location });
    expect(buy.error).toBeUndefined();
    world = buy.world;
    const prop = world.estate.properties[p.id];
    expect(prop.ruinas).toHaveLength(1);
    const q = estate.quoteWorks(world, tower, { charId: CHAR, plotId: p.id, character: buy.character, repair: 0 });
    expect(q.error).toBeNull();
    expect(q.building.label).toMatch(/Reparar/);
    const st = estate.startWorks(world, tower, { charId: CHAR, plotId: p.id, character: buy.character, here: p.location, repair: 0 });
    expect(st.error).toBeUndefined();
    world = advanceDays(st.world, tower, q.days + 1).world;
    const done = world.estate.properties[p.id];
    expect(done.works).toBeFalsy();
    expect(done.ruinas).toHaveLength(0);
    expect(done.buildings).toContain(prop.ruinas[0].buildingId);
  });

  it('las ruinas cuentan como parcelas ocupadas', () => {
    const p = plot('l100-p8-t1');
    const buy = estate.buyPlot(fresh(), tower, { charId: CHAR, plotId: p.id, character: hero(), here: p.location });
    const free = estate.quoteWorks(buy.world, tower, { charId: CHAR, plotId: p.id, character: buy.character, repair: 0 }).free;
    expect(free).toBeLessThan(p.parcelas);
  });
});

describe('servidor (migración)', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261204000000_alianzas_terrenos.sql'), 'utf8');
  it('crea land_claims y la compra atómica con votación', () => {
    expect(sql).toMatch(/create table if not exists agarias\.land_claims/i);
    expect(sql).toMatch(/function public\.alliance_land_buy/);
    expect(sql).toMatch(/'terreno'/);
    expect(sql).toMatch(/level_limit/);
    expect(sql).toMatch(/grant execute on function public\.%s to anon, authenticated/);
    expect(sql).toMatch(/land_claims_list/);
  });
});
