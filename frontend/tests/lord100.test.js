// Lord 100: Torre por pisos, zonas, economía local, negocios y campañas.
import { describe, it, expect, afterEach } from 'vitest';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld, computeAssortment, advanceDays } from '../src/domain/shop/simulation.js';
import { packWorld } from '../src/domain/shop/pack.js';
import { HISTORY_DAYS } from '../src/domain/shop/state.js';
import { merchantsAt, visibleMap, canTravel, availability } from '../src/domain/shop/presence.js';
import { quoteBuy, quoteSell } from '../src/domain/shop/pricing.js';
import * as floors from '../src/domain/shop/floors.js';
import { lord100Content, zonesOf, floorEconomy, realmOf, floorRegionId, zoneLocationId, floorOficios } from '../src/content/lord100.js';
import { installPack, resetRegistry } from '../src/content/registry.js';
import { validateContent } from '../src/content/schema.js';
import tower from '../src/data/shop/lord100.json';

afterEach(() => resetRegistry());

const ctx = buildShopContext({ world: 'lord100' });
function at(floor) {
  let w = createWorld(ctx, { seed: 'torre', warmupDays: 0 });
  return reconcileWorld(floors.setFloor(w, ctx, floor).world, ctx);
}
const shopsOn = (w, floor) => ctx.regions.get(floorRegionId(floor)).locations.flatMap((l) => merchantsAt(w, ctx, l.id, null));

describe('Estructura de la Torre', () => {
  it('respeta los 20 tramos y los pisos 1–99', () => {
    expect(tower.realms.map((r) => [r.name, r.from, r.to])).toEqual([
      ['Tierra Salvaje', 1, 5], ['Tierra de Monstruos', 6, 10], ['Las Criptas Silenciosas', 11, 15], ['El Sustrato', 16, 20],
      ['El Foso Profano', 21, 25], ['Las Fraguas Elementales', 26, 30], ['Los Peldaños de los Gigantes', 31, 35], ['El Velo Feérico', 36, 40],
      ['La Cripta de los Reyes', 41, 45], ['El Abismo Devorador', 46, 50], ['Las Cámaras Aberrantes', 51, 55], ['El Nido de Dragones', 56, 60],
      ['La Ciudadela de Hierro', 61, 65], ['El Salón de las Tormentas', 66, 70], ['El Trono Infernal', 71, 75], ['El Corazón del Abismo', 76, 80],
      ['El Firmamento Astral', 81, 85], ['El Reino de los Dragones Ancestrales', 86, 90], ['El Vacío Primigenio', 91, 95], ['El Trono del Olvido', 96, 99],
    ]);
    expect(ctx.regions.size).toBe(99);
  });

  it('cada piso tiene las tres zonas del Atlas (AgSt 1.59)', () => {
    expect(zonesOf(1).map((z) => z.name)).toEqual(['Pradera del Umbral', 'Hayedo de Primerpaso', 'Arroyo de los Molinos']);
    expect(zonesOf(4).map((z) => z.biome)).toEqual(['rio', 'bosque', 'cuevas']);
    for (let f = 1; f <= 99; f++) {
      expect(ctx.regions.get(floorRegionId(f)).locations).toHaveLength(3);
      for (const z of zonesOf(f)) expect(tower.biomes[z.biome]).toBeTruthy();
    }
    expect(realmOf(22).name).toBe('El Señorío de la Llama Negra');
  });

  it('es determinista: mismos ids siempre', () => {
    const a = lord100Content();
    expect(a.mercader.length).toBeGreaterThan(400);
    expect(new Set(a.mercader.map((m) => m.ref)).size).toBe(a.mercader.length);
    expect(ctx.startLocation).toBe(zoneLocationId(1, 'Pradera del Umbral'));
  });
});

describe('Progresión y viaje', () => {
  it('en la Torre los pisos están activos desde el principio y los superiores no existen', () => {
    const w = createWorld(ctx, { seed: 't', warmupDays: 0 });
    expect(floors.currentFloor(w)).toBe(1);
    expect(canTravel(w, ctx, null, zoneLocationId(2, 'Robledal de las Lindes')).ok).toBe(false);
    // El mercado sólo crea los negocios de los pisos alcanzados.
    expect(Object.keys(w.shops).length).toBeLessThan(12);
    const w4 = at(4);
    expect(canTravel(w4, ctx, null, zoneLocationId(4, 'Cuevas Calizas')).ok).toBe(true);
    expect(visibleMap(w4, ctx, null, { floor: 4 }).flatMap((r) => r.locations.map((l) => l.name))).toEqual(['Río Ancho y el Vado', 'Bosque de Tejos', 'Cuevas Calizas']);
    expect(visibleMap(w4, ctx, null, { floor: 5 })).toEqual([]);
  });

  it('cada piso tiene su tienda de oficios con las herramientas de sus biomas', () => {
    expect(floorOficios(1).oficios).toEqual(expect.arrayContaining(['agricultura', 'caza', 'lenador', 'pesca']));
    expect(floorOficios(1).items).toEqual(expect.arrayContaining(['azada', 'cana-pesca', 'hacha-lenador']));
    expect(floorOficios(1).items).not.toContain('pico-minero');
    expect(floorOficios(4).items).toContain('pico-minero');
    expect(floorOficios(4).items).not.toContain('pico-calidad');
    expect(floorOficios(17).items).toContain('pico-calidad');
    expect(floorOficios(15).items).toEqual([]); // osarios y cementerios: nada que trabajar
    const w = at(3);
    const tienda = shopsOn(w, 3).find((m) => m.keeper.profession === 'oficios');
    expect(tienda).toBeTruthy();
    const surtido = Object.keys(computeAssortment(tienda.shop, ctx, { region: ctx.regions.get(floorRegionId(3)) }));
    expect(surtido).toEqual(expect.arrayContaining(['cana-pesca']));
    expect(surtido).not.toContain('pico-minero');
  });

  it('cada zona lista sus negocios; no todos los pisos tienen todos', () => {
    const w = at(5);
    const names = (f) => shopsOn(w, f).map((m) => m.keeper.profession);
    expect(names(1)).toContain('general');
    expect(names(4)).toContain('minerales');
    expect(names(1)).not.toContain('minerales');
    const zone = visibleMap(w, ctx, null, { floor: 4 })[0].locations.find((l) => l.name === 'Cuevas Calizas');
    expect(zone.shops.map((s) => s.name)).toEqual(expect.arrayContaining(['Tienda de minerales · Cuevas Calizas']));
  });

  it('los especiales piden su requisito y guardan lo exclusivo', () => {
    const w = at(90);
    const special = shopsOn(w, 90).find((m) => m.keeper.special);
    expect(special.status.open).toBe(false);
    expect(special.status.reason).toMatch(/dragón ancestral/);
    const done = reconcileWorld(floors.setRequirementDone(w, special.keeper.id, true).world, ctx);
    expect(Object.keys(done.shops[special.shop.id].stock)).toContain('escama-dragon-ancestral');
    // Lo legendario no aparece en ninguna tienda normal.
    for (const s of ctx.shopList) {
      if (ctx.keepers.get(s.keeperId)?.special) continue;
      expect(Object.keys(computeAssortment(s, ctx, { region: ctx.regions.get(ctx.location(ctx.keepers.get(s.keeperId).presence.location).regionId) }))).not.toContain('escama-dragon-ancestral');
    }
  });
});

describe('Economía local', () => {
  it('la materia prima sólo está donde el piso la produce o le llega', () => {
    const w = at(30);
    const stockOf = (f, prof) => Object.keys(w.shops[shopsOn(w, f).find((m) => m.keeper.profession === prof)?.shop.id]?.stock ?? {});
    expect(stockOf(4, 'minerales')).not.toContain('obsidiana');
    expect(stockOf(28, 'minerales')).toContain('obsidiana'); // piso 28: volcán
    expect(stockOf(28, 'minerales')).not.toContain('perla');
  });

  it('el hierro es barato donde abunda (Fraguas) y caro donde escasea; se puede comerciar entre pisos con margen limitado', () => {
    expect(floorEconomy(27).abundant).toContain('#hierro');
    expect(floorEconomy(3).scarce).toContain('#hierro');
    const w = at(30);
    // Mismo oficio (herrero) en las Fraguas del piso 27 (hierro abundante) y en otro piso sin hierro de sobra.
    const forge = shopsOn(w, 27).find((m) => m.keeper.profession === 'herrero');
    const cheap = quoteBuy(w, ctx, { shopId: forge.shop.id, itemId: 'lingote-hierro' }).unit;
    // Un herrero de un piso donde el hierro no abunda.
    const elsewhere = Array.from({ length: 30 }, (_, i) => i + 1).filter((f) => !floorEconomy(f).abundant.includes('#hierro'))
      .map((f) => shopsOn(w, f).find((m) => m.keeper.profession === 'herrero')).find(Boolean);
    const normal = quoteBuy(w, ctx, { shopId: elsewhere.shop.id, itemId: 'lingote-hierro' }).unit;
    expect(cheap).toBeLessThan(normal);
    const resale = quoteSell(w, ctx, { shopId: elsewhere.shop.id, itemId: 'lingote-hierro' }).unit;
    expect(resale).toBeGreaterThan(0);
    expect(resale).toBeLessThan(normal); // el comerciante siempre se queda margen
  });

  // El servidor (agarias.check_market) rechaza más de 1.500.000 bytes del texto
  // de jsonb (con espacios tras «:» y «,»). Se mide lo que de verdad se guarda:
  // el mundo EMPAQUETADO (packWorld), con el historial de precios ya lleno
  // (14 días), y se exige dejar un 10 % de margen.
  it('el mercado de la Torre entera cabe en el servidor (con margen)', () => {
    const jsonbText = (v) => (Array.isArray(v) ? `[${v.map(jsonbText).join(', ')}]`
      : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}: ${jsonbText(x)}`).join(', ')}}`
        : JSON.stringify(v));
    // Peor caso: personajes repartidos por toda la Torre (ningún piso se duerme).
    const w = { ...advanceDays(at(99), ctx, HISTORY_DAYS).world, positions: { a: 'hb-l100-p10-x', b: 'hb-l100-p30-x', c: 'hb-l100-p50-x', d: 'hb-l100-p70-x', e: 'hb-l100-p85-x' } };
    const bytes = new TextEncoder().encode(jsonbText(JSON.parse(JSON.stringify(packWorld(w))))).length;
    expect(bytes).toBeLessThan(1_350_000);
  }, 60_000);
});

describe('Campañas y condiciones', () => {
  it('una campaña elige su mundo y suma sus tiendas propias (sólo para ella)', () => {
    const shop = validateContent('mercader', { name: 'Ilse', shopName: 'Herrería de Valoria', location: zoneLocationId(1, 'Pradera'), profession: 'herrero', floor: 1 }).item;
    installPack({ id: 'valoria', name: 'Valoria', kind: 'campaign', role: 'dm', details: { world: 'lord100' }, items: [{ ref: 'hb:valoria:mercader:herreria', type: 'mercader', version: 1, status: 'publicado', data: shop }] });
    installPack({ id: 'otra', name: 'Otra', kind: 'campaign', role: 'dm', details: { world: 'lord100' }, items: [] });
    const mine = buildShopContext({ campaignId: 'valoria' });
    expect(mine.worldKind).toBe('lord100');
    expect([...mine.shops.values()].some((s) => s.name === 'Herrería de Valoria')).toBe(true);
    expect([...buildShopContext({ campaignId: 'otra' }).shops.values()].some((s) => s.name === 'Herrería de Valoria')).toBe(false);
    expect(buildShopContext({ campaignId: 'nada' }).worldKind).toBe('agarias');
  });

  it('la reputación mínima se suma al resto de condiciones', () => {
    const item = validateContent('mercader', { name: 'Vel', shopName: 'Joyas finas', location: zoneLocationId(1, 'Pradera'), profession: 'joyero', floor: 1, minReputation: 30 }).item;
    installPack({ id: 'rep', name: 'Rep', kind: 'campaign', role: 'dm', details: { world: 'lord100' }, items: [{ ref: 'hb:rep:mercader:vel', type: 'mercader', version: 1, status: 'publicado', data: item }] });
    const c = buildShopContext({ campaignId: 'rep' });
    const keeper = [...c.keepers.values()].find((k) => k.name === 'Vel');
    const w = createWorld(c, { seed: 'r', warmupDays: 0 });
    expect(availability(w, c, keeper, { charId: 'pj' })).toMatchObject({ open: false });
    expect(availability(w, c, keeper, { charId: 'pj' }).reason).toMatch(/reputación 30/);
    w.popularity.renown = { pj: { [floorRegionId(1)]: 40 } };
    expect(availability(w, c, keeper, { charId: 'pj' }).open).toBe(true);
  });
});

describe('Aliens en la Torre (AgSt 1.32)', () => {
  const { mercader } = lord100Content();
  const aliens = mercader.filter((m) => ['varkai', 'crystali', 'miceliano', 'cthulhiano', 'selenko'].includes(m.item.race));
  const alienItems = ['camuflaje-optico-varkai', 'lanza-retractil-varkai', 'canon-plasma-varkai', 'cristal-memoria-crystali', 'esporas-micelianas'];

  it('los comerciantes aliens sólo aparecen desde el piso 50', () => {
    expect(aliens.length).toBe(tower.aliens.merchants.length);
    for (const m of aliens) expect(m.item.floor).toBeGreaterThanOrEqual(50);
    expect(tower.aliens.merchants.every((a) => a.floor >= tower.aliens.minFloor)).toBe(true);
  });

  it('su equipo es exclusivo: ninguna tienda lo tiene antes del piso 50', () => {
    for (const id of alienItems) expect(ctx.item(id)?.tags).toContain('exclusivo');
    const w = at(49);
    const shops = Object.entries(w.shops);
    expect(shops.length).toBeGreaterThan(100);
    for (const [, s] of shops) expect(Object.keys(s.stock ?? {}).filter((id) => alienItems.includes(id))).toEqual([]);
    const varkai = shopsOn(at(50), 50).find((s) => s.keeper.race === 'varkai');
    expect(Object.keys(at(50).shops[varkai.shop.id].stock)).toEqual(expect.arrayContaining(alienItems.slice(0, 3)));
  });

  it('la Armería Varkai del piso 50 vende la tecnología Varkai', () => {
    const varkai = aliens.find((m) => m.item.race === 'varkai');
    expect(varkai.item.floor).toBe(50);
    expect(varkai.item.floorItems.map((r) => r.item)).toEqual(['camuflaje-optico-varkai', 'lanza-retractil-varkai', 'canon-plasma-varkai']);
  });
});
