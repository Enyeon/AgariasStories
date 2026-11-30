// AgSt 1.65: terrenos con parcelas y peligro, agentes de tierras en Lord 100,
// construcciones con materiales y calidad, locales en alquiler, productos
// propios, granjas, bolsa única con ganancias bruta / operativa / neta.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { createWorld, advanceDays } from '../src/domain/shop/simulation.js';
import { cloneWorld, migrateWorld } from '../src/domain/shop/state.js';
import { buildShopContext } from '../src/services/shop.js';
import * as estate from '../src/domain/shop/estate.js';
import * as staff from '../src/domain/shop/staff.js';
import { OFICIO_DEFS, propiosDe } from '../src/domain/shop/propios.js';
import { cuentas } from '../src/domain/shop/bolsa.js';
import { coinsInCp } from '../src/domain/money.js';
import { floorEstate, hasLandAgent, zonesOf } from '../src/content/lord100.js';
import estateData from '../src/data/shop/estate.json';

const ctx = buildShopContext();
const CHAR = 'pj-165';
const HERE = 'plaza-mayor';
const fresh = (c = ctx) => createWorld(c, { seed: 'agst165', warmupDays: 0 });

function hero(gp = 5000) {
  const c = createCharacter();
  c.identity.name = 'Tula';
  c.equipment.coins = { cp: 0, sp: 0, gp, pp: 0 };
  return c;
}

function hire(world, role, assignment, here = HERE, c = ctx) {
  const cand = staff.candidatesAt(world, c, here)[0];
  const res = staff.hireStaff(world, c, { charId: CHAR, candidateKey: cand.key, here });
  const w = cloneWorld(res.world);
  Object.assign(w.staff[res.result.staffId], { role, skill: 0.9, assignment });
  return { world: w, id: res.result.staffId };
}

function own(plotId, here = HERE, gp = 5000) {
  const world = fresh();
  const res = estate.buyPlot(world, ctx, { charId: CHAR, plotId, character: hero(gp), here });
  expect(res.error).toBeUndefined();
  return res;
}

describe('Datos', () => {
  it('los materiales de las construcciones y los cultivos de las granjas existen en los Oficios', () => {
    for (const b of estateData.buildings) {
      for (const m of b.materials ?? []) {
        const def = OFICIO_DEFS[m.oficio];
        expect(def, `${b.id}: ${m.oficio}`).toBeTruthy();
        expect(def.valorCp(m.recurso, 'comun'), `${b.id}: ${m.recurso}`).toBeGreaterThan(0);
      }
      for (const crop of b.effects?.farm?.crops ?? []) expect(OFICIO_DEFS.agricultura.valorCp(crop, 'comun'), crop).toBeGreaterThan(0);
    }
    for (const p of ctx.estate.plots.values()) {
      expect(p.parcelas).toBeGreaterThan(0);
      expect(ctx.location(p.location), p.id).toBeTruthy();
    }
    for (const r of ctx.estate.rentals.values()) expect(ctx.location(r.location), r.id).toBeTruthy();
  });
});

describe('Lord 100: agentes de tierras', () => {
  const tower = buildShopContext({ world: 'lord100' });
  it('hay uno de cada cuatro pisos, en una zona del piso, con terrenos más caros cuanto más arriba', () => {
    expect([1, 5, 9, 97].every(hasLandAgent)).toBe(true);
    expect([2, 3, 4, 6, 98].some(hasLandAgent)).toBe(false);
    const p1 = floorEstate(1);
    expect(p1.location).toBe(tower.startLocation); // la Pradera del Umbral (Primerpaso)
    expect(zonesOf(1).map((z) => z.name)).toContain('Pradera del Umbral');
    const p49 = floorEstate(49);
    const small = (fe) => fe.plots.find((p) => p.size === 'pequeño');
    expect(small(p49).price).toBeGreaterThan(small(p1).price);
    // Las afueras son más peligrosas que el centro.
    expect(p1.plots.find((p) => p.size === 'enorme').peligro).toBeGreaterThan(small(p1).peligro);
    for (const p of [...tower.estate.plots.values(), ...tower.estate.rentals.values()]) expect(tower.location(p.location), p.id).toBeTruthy();
    expect([...tower.estate.plots.values()].every((p) => hasLandAgent(p.floor))).toBe(true);
  });

  it('en el piso 1 se ven sus terrenos y su local en alquiler', () => {
    const world = createWorld(tower, { seed: 't165', warmupDays: 0 });
    const here = tower.startLocation;
    const list = estate.plotsAt(world, tower, here, CHAR);
    expect(list.filter((x) => !x.rental)).toHaveLength(4);
    expect(list.filter((x) => x.rental)).toHaveLength(1);
    expect(list[0].plot.agent.name).toBeTruthy();
  });
});

describe('Construcciones', () => {
  it('respetan las parcelas del terreno', () => {
    const { world, character } = own('fraguas-cobertizo', 'barrio-fraguas'); // pequeño: 2 parcelas
    const q = estate.quoteWorks(world, ctx, { charId: CHAR, plotId: 'fraguas-cobertizo', buildingId: 'posada', character });
    expect(q.error).toMatch(/No cabe/);
    expect(estate.quoteWorks(world, ctx, { charId: CHAR, plotId: 'fraguas-cobertizo', buildingId: 'forja', character }).error).toBeNull();
  });

  it('los materiales salen de las bolsas de los Oficios; lo que falta se compra más caro', () => {
    const { world, character } = own('plaza-esquina');
    const sin = estate.quoteWorks(world, ctx, { charId: CHAR, plotId: 'plaza-esquina', buildingId: 'local', character });
    expect(sin.plan.compraCp).toBeGreaterThan(0);
    const rico = structuredClone(character);
    rico.oficios = { bolsas: { lenador: { contenido: { 'pino|fina': 40 } }, cantera: { contenido: { 'caliza|fina': 30 } } } };
    const con = estate.quoteWorks(world, ctx, { charId: CHAR, plotId: 'plaza-esquina', buildingId: 'local', character: rico });
    expect(con.plan.compraCp).toBe(0);
    expect(con.quality).toBe('buena'); // materiales finos
    const res = estate.startWorks(world, ctx, { charId: CHAR, plotId: 'plaza-esquina', buildingId: 'local', character: rico, here: HERE });
    expect(res.error).toBeUndefined();
    expect(res.character.oficios.bolsas.lenador.contenido['pino|fina']).toBe(20);
    expect(coinsInCp(rico.equipment.coins) - coinsInCp(res.character.equipment.coins)).toBe(con.cost);
    const later = advanceDays(res.world, ctx, 10).world;
    expect(estate.propertyOf(later, 'plaza-esquina').qualities).toEqual(['buena']);
  });

  it('el peligro alrededor alarga la obra y baja su calidad; la empalizada lo reduce', () => {
    const safe = own('plaza-patio');
    const risky = own('veta-solar', 'campamento-minero'); // peligro 2
    const a = estate.quoteWorks(safe.world, ctx, { charId: CHAR, plotId: 'plaza-patio', buildingId: 'casa', character: safe.character });
    const b = estate.quoteWorks(risky.world, ctx, { charId: CHAR, plotId: 'veta-solar', buildingId: 'casa', character: risky.character });
    expect(b.days).toBeGreaterThan(a.days);
    expect(['precaria', 'comun']).toContain(b.quality);
    expect(estate.QUALITY[b.quality].value).toBeLessThanOrEqual(estate.QUALITY[a.quality].value);
    const w = cloneWorld(risky.world);
    w.estate.properties['veta-solar'].buildings = ['empalizada'];
    w.estate.properties['veta-solar'].qualities = ['comun'];
    expect(estate.quoteWorks(w, ctx, { charId: CHAR, plotId: 'veta-solar', buildingId: 'casa', character: risky.character }).danger).toBe(1);
  });

  it('una forja construida se usa como tu forja en el oficio', () => {
    const { world, character } = own('fraguas-nave', 'barrio-fraguas');
    expect(estate.installForge(world, ctx, { charId: CHAR, character }).error).toMatch(/Primero/);
    const w = cloneWorld(world);
    w.estate.properties['fraguas-nave'].buildings = ['forja'];
    const res = estate.installForge(w, ctx, { charId: CHAR, character });
    expect(res.character.oficios.estado.forja.taller.montado).toBe(true);
  });
});

describe('Locales en alquiler', () => {
  it('se alquilan para abrir negocio sin terreno; la renta sale cada día de la bolsa y, si no alcanza, el casero cierra', () => {
    let world = fresh();
    const res = estate.rentLocal(world, ctx, { charId: CHAR, plotId: 'alquiler-plaza', character: hero(), here: HERE });
    expect(res.error).toBeUndefined();
    world = estate.openBusiness(res.world, ctx, { charId: CHAR, plotId: 'alquiler-plaza', name: 'Puesto Tula', here: HERE }).world;
    expect(estate.propertyOf(world, 'alquiler-plaza').business).toBeTruthy();
    const w = cloneWorld(world);
    w.estate.bolsas[CHAR].cash = 300;
    world = advanceDays(w, ctx, 2).world;
    expect(estate.bolsaDe(world, CHAR).cash).toBe(0);
    world = advanceDays(world, ctx, 8).world;
    const prop = estate.propertyOf(world, 'alquiler-plaza');
    expect(prop.rentOwed).toBeGreaterThan(0);
    expect(prop.business.closed).toBe(true);
    expect(estate.leaveRental(world, ctx, { charId: CHAR, plotId: 'alquiler-plaza', character: hero(), here: HERE }).error).toMatch(/renta/);
    expect(estate.buyPlot(fresh(), ctx, { charId: CHAR, plotId: 'alquiler-plaza', character: hero(), here: HERE }).error).toMatch(/alquila/);
  });
});

describe('Productos propios y granjas', () => {
  it('lo de tus bolsas se vende en tu negocio sin costo de reposición', () => {
    let { world, character } = own('plaza-esquina');
    const w = cloneWorld(world);
    Object.assign(w.estate.properties['plaza-esquina'], { buildings: ['local'], qualities: ['comun'] });
    world = estate.openBusiness(w, ctx, { charId: CHAR, plotId: 'plaza-esquina', name: 'Minerales Tula', here: HERE }).world;
    character = structuredClone(character);
    character.oficios = { bolsas: { mineria: { contenido: { 'hierro|comun': 12 } } } };
    const key = propiosDe(character).find((p) => p.source === 'bolsa').key;
    const dep = estate.depositOwn(world, ctx, { charId: CHAR, plotId: 'plaza-esquina', key, qty: 12, character, here: HERE });
    expect(dep.error).toBeUndefined();
    expect(dep.character.oficios.bolsas.mineria.contenido['hierro|comun'] ?? 0).toBe(0);
    const h = hire(dep.world, 'vendedor', 'plaza-esquina');
    const later = advanceDays(h.world, ctx, 25).world;
    const biz = estate.propertyOf(later, 'plaza-esquina').business;
    expect(biz.periodo.ventas).toBeGreaterThan(0);
    expect(biz.periodo.costo).toBe(0);
    expect(estate.pendingRestock(later, ctx, CHAR).cp).toBe(0);
    // Recoger lo que queda vuelve como material de oficio al inventario.
    const stockKey = Object.keys(biz.stock)[0];
    if (biz.stock[stockKey].qty > 0) {
      const back = estate.withdrawStock(later, ctx, { charId: CHAR, plotId: 'plaza-esquina', itemId: stockKey, character: dep.character, here: HERE });
      expect(back.character.equipment.items.some((i) => i.ref === 'oficio-mineria-hierro-comun')).toBe(true);
    }
  });

  it('las granjas llenan el granero (la mitad sin granjero) y se recoge en persona', () => {
    const { world } = own('puerta-campos', 'puerta-este');
    const w = cloneWorld(world);
    Object.assign(w.estate.properties['puerta-campos'], { buildings: ['granja'], qualities: ['comun'] });
    const solo = advanceDays(w, ctx, 10).world;
    const conPeon = advanceDays(hire(w, 'granjero', 'puerta-campos', 'puerta-este').world, ctx, 10).world;
    const total = (wd) => Object.values(estate.propertyOf(wd, 'puerta-campos').granero).reduce((t, n) => t + n, 0);
    expect(total(solo)).toBeGreaterThan(0);
    expect(total(conPeon)).toBeGreaterThan(total(solo));
    expect(estate.collectProduce(solo, ctx, { charId: CHAR, plotId: 'puerta-campos', character: hero(), here: HERE }).error).toMatch(/Tienes que estar/);
    const got = estate.collectProduce(solo, ctx, { charId: CHAR, plotId: 'puerta-campos', character: hero(), here: 'puerta-este' });
    expect(got.character.equipment.items.some((i) => String(i.ref).startsWith('oficio-agricultura-'))).toBe(true);
  });
});

describe('Bolsa única', () => {
  it('las cajas de cada negocio se juntan en la bolsa al cargar el mundo', () => {
    const w = fresh();
    w.estate.properties.a = { owner: CHAR, buildings: ['local'], business: { name: 'A', cash: 700, stock: {} } };
    w.estate.properties.b = { owner: CHAR, buildings: ['local'], business: { name: 'B', cash: 300, stock: {} } };
    const m = migrateWorld(structuredClone(w));
    expect(m.estate.bolsas[CHAR].cash).toBe(1000);
    expect(m.estate.properties.a.business.cash).toBeUndefined();
  });

  it('bruta, operativa y neta; la tasa sólo sobre ganancia operativa positiva', () => {
    const c = cuentas({ ventas: 10000, costo: 3000, salarios: 1000, renta: 500, mantenimiento: 500 }, 10);
    expect(c).toMatchObject({ bruta: 7000, operativa: 5000, tasa: 500, neta: 4500 });
    expect(c.margen).toBeCloseTo(0.45);
    expect(cuentas({ ventas: 100, costo: 0, salarios: 500 }, 10)).toMatchObject({ operativa: -400, tasa: 0, neta: -400 });
    expect(cuentas({ ventas: 1000 }, 10, { mitad: true }).tasa).toBe(50);
  });

  it('el DM cambia la tasa; los salarios salen de la bolsa', () => {
    let world = fresh();
    world = estate.setGuildTax(world, { pct: 20 }).world;
    expect(estate.tasaPct(world, ctx)).toBe(20);
    expect(estate.setGuildTax(world, { pct: 90 }).error).toBeTruthy();
    const h = hire(world, 'explorador', null);
    const w = cloneWorld(h.world);
    w.estate.bolsas ??= {};
    w.estate.bolsas[CHAR] = { cash: 100000, deuda: { mantenimiento: 0 }, periodo: { desde: 0, ventas: 0, costo: 0, salarios: 0, renta: 0, mantenimiento: 0 }, historial: [] };
    const later = advanceDays(w, ctx, 3).world;
    expect(later.staff[h.id].owed).toBe(0);
    expect(estate.bolsaDe(later, CHAR).cash).toBe(100000 - later.staff[h.id].wage * 3);
    expect(estate.businessReport(later, ctx, CHAR).general.salarios).toBe(later.staff[h.id].wage * 3);
  });
});
