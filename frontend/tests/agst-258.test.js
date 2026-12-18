// AgSt 2.58: Construcción fase 3 — muebles en tu Casa (Vivienda, Casa familiar
// o Mansión de los Terrenos). Los de guardar son inventarios de la Casa, cada
// uno aparte; el banco de trabajo y el escritorio dan su +1; vender el terreno
// devuelve los muebles y lo que guardaban.
import { describe, it, expect } from 'vitest';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import { sellPlot } from '../src/domain/shop/estate.js';
import * as F from '../src/domain/shop/furniture.js';
import { bonoMueble, normalizarMueblesColocados } from '../src/domain/oficios/carpinteria/muebles.js';
import { createCharacter } from '../src/domain/schema.js';
import CONS from '../src/data/oficios/construccion.json';
import CARP from '../src/data/oficios/carpinteria.json';

const ctx = buildShopContext({ world: 'agarias' });
const plot = [...ctx.estate.plots.values()].find((p) => !p.rental && p.parcelas >= 4);
const mundo = (buildings, extra = {}) => {
  const w = reconcileWorld(createWorld(ctx, { seed: 'c', warmupDays: 0 }), ctx);
  w.estate.properties[plot.id] = { owner: 'pj1', boughtDay: w.day, paid: 1, buildings, qualities: buildings.map(() => 'comun'), works: null, business: null, ...extra };
  return w;
};
const pj = (...items) => {
  const c = createCharacter();
  c.equipment.items = items.map((x) => ({ notes: '', ...x }));
  return c;
};
const cofre = (calidad = 'comun') => ({ name: 'Cofre de pino', quantity: 1, cat: 'equipo', carpinteria: { patron: 'cofre', madera: 'pino', calidad } });
const SP = `prop:${plot.id}`;
const casaDe = (w) => F.spacesOf(w, ctx, 'pj1').find((s) => s.id === SP);

describe('la Casa de los Terrenos', () => {
  it('Vivienda, Casa familiar y Mansión son espacios para muebles; los huecos crecen con los edificios y sus niveles', () => {
    const base = F.HOME_SLOTS[plot.size];
    expect(casaDe(mundo(['vivienda'])).capacity).toBe(base);
    expect(casaDe(mundo(['casa'])).capacity).toBe(base + CONS.hogar.porEdificio.casa);
    expect(casaDe(mundo(['mansion', 'vivienda'])).capacity).toBe(base + CONS.hogar.porEdificio.mansion);
    expect(casaDe(mundo(['casa'], { niveles: [3] })).capacity).toBe(base + CONS.hogar.porEdificio.casa + 2 * CONS.mejoras.terrenos.casa.huecos);
    expect(casaDe(mundo(['establo']))).toBeUndefined();
  });

  it('un mueble de la Carpintería se coloca, su inventario guarda y saca, y se recoge sólo vacío', () => {
    let w = mundo(['casa']);
    let c = pj(cofre('buena'), { name: 'Cuerda de cáñamo', quantity: 3, cat: 'equipo' }, { name: 'Espada larga', quantity: 1, cat: 'arma', equipped: true });
    expect(F.carpentryOf(ctx, c)).toHaveLength(1);
    const r = F.placeCarpentry(w, ctx, { charId: 'pj1', character: c, index: 0, spaceId: SP });
    expect(r.error).toBeUndefined();
    w = r.world; c = r.character;
    expect(c.equipment.items.some((i) => i.carpinteria)).toBe(false);
    const p = casaDe(w).pieces[0];
    expect(p.guarda).toEqual({ objetos: CARP.patrones.find((x) => x.id === 'cofre').cap + CARP.muebles.extra.buena, armas: 2 });

    // Guardar 2 de 3 cuerdas, y la espada (va a las casillas de armas, sin «equipada»).
    let g = F.depositIn(w, ctx, { charId: 'pj1', character: c, spaceId: SP, pos: 0, index: 0, qty: 2 });
    expect(g.error).toBeUndefined();
    expect(g.character.equipment.items[0].quantity).toBe(1);
    g = F.depositIn(g.world, ctx, { charId: 'pj1', character: g.character, spaceId: SP, pos: 0, index: 1 });
    expect(g.error).toBeUndefined();
    const dentro = casaDe(g.world).pieces[0].contents;
    expect(dentro).toHaveLength(2);
    expect(F.casillasUsadas(dentro)).toEqual({ objetos: 1, armas: 1 });
    expect(dentro[1].equipped).toBeUndefined();
    // La cuerda que quedaba se apila con la guardada.
    g = F.depositIn(g.world, ctx, { charId: 'pj1', character: g.character, spaceId: SP, pos: 0, index: 0 });
    expect(casaDe(g.world).pieces[0].contents[0].quantity).toBe(3);

    // Con cosas dentro no se recoge.
    expect(F.removePiece(g.world, ctx, { charId: 'pj1', character: g.character, spaceId: SP, pos: 0 }).error).toMatch(/vacíalo/);

    // Sacar todo y recoger: el cofre vuelve a la ficha tal cual.
    let s = F.withdrawFrom(g.world, ctx, { charId: 'pj1', character: g.character, spaceId: SP, pos: 0, stack: 0, qty: 3 });
    s = F.withdrawFrom(s.world, ctx, { charId: 'pj1', character: s.character, spaceId: SP, pos: 0, stack: 0 });
    expect(s.character.equipment.items.find((i) => i.name === 'Cuerda de cáñamo').quantity).toBe(3);
    const fin = F.removePiece(s.world, ctx, { charId: 'pj1', character: s.character, spaceId: SP, pos: 0 });
    expect(fin.error).toBeUndefined();
    expect(fin.character.equipment.items.find((i) => i.carpinteria)?.carpinteria).toEqual(cofre('buena').carpinteria);
    expect(casaDe(fin.world).pieces).toHaveLength(0);
  });

  it('cada mueble de guardar es un inventario aparte, con su tope y sin armas si no las admite', () => {
    let w = mundo(['casa']);
    let c = pj(cofre(), { name: 'Estantería', quantity: 1, cat: 'equipo', carpinteria: { patron: 'estanteria', madera: 'pino', calidad: 'comun' } }, { name: 'Hacha de mano', quantity: 1, cat: 'arma' });
    let r = F.placeCarpentry(w, ctx, { charId: 'pj1', character: c, index: 0, spaceId: SP });
    r = F.placeCarpentry(r.world, ctx, { charId: 'pj1', character: r.character, index: 0, spaceId: SP });
    expect(casaDe(r.world).pieces.filter((p) => p.guarda)).toHaveLength(2);
    // La estantería (pos 1) no guarda armas.
    expect(F.depositIn(r.world, ctx, { charId: 'pj1', character: r.character, spaceId: SP, pos: 1, index: 0 }).error).toMatch(/armas/);
    // Llenar el cofre hasta su tope.
    w = r.world; c = r.character;
    const tope = casaDe(w).pieces[0].guarda.objetos;
    c.equipment.items = Array.from({ length: tope + 1 }, (_, i) => ({ name: `Gema ${i}`, quantity: 1, notes: '' }));
    for (let i = 0; i < tope; i += 1) ({ world: w, character: c } = F.depositIn(w, ctx, { charId: 'pj1', character: c, spaceId: SP, pos: 0, index: 0 }));
    expect(F.depositIn(w, ctx, { charId: 'pj1', character: c, spaceId: SP, pos: 0, index: 0 }).error).toMatch(/lleno/);
    // Lo del cofre no está en la estantería.
    expect(casaDe(w).pieces[1].contents).toHaveLength(0);
  });

  it('los muebles de guardar de la Tienda también son inventarios; los demás siguen igual', () => {
    const w = mundo(['vivienda']);
    const c = pj({ name: 'Armario', quantity: 1, ref: 'armario' }, { name: 'Alfombra tejida', quantity: 1, ref: 'alfombra-tejida' });
    let r = F.placeFurniture(w, ctx, { charId: 'pj1', character: c, itemId: 'armario', spaceId: SP });
    r = F.placeFurniture(r.world, ctx, { charId: 'pj1', character: r.character, itemId: 'alfombra-tejida', spaceId: SP });
    const list = r.world.estate.properties[plot.id].furniture;
    expect(list[0]).toMatchObject({ itemId: 'armario', contents: [] });
    expect(list[1]).toBe('alfombra-tejida');
    expect(casaDe(r.world).pieces[0].guarda.objetos).toBeGreaterThan(0);
    // Un armario colocado antes (texto) se convierte en pieza al guardar en él.
    const viejo = mundo(['vivienda'], { furniture: ['armario'] });
    const g = F.depositIn(viejo, ctx, { charId: 'pj1', character: pj({ name: 'Antorcha', quantity: 2, notes: '' }), spaceId: SP, pos: 0, index: 0, qty: 2 });
    expect(g.error).toBeUndefined();
    expect(g.world.estate.properties[plot.id].furniture[0]).toMatchObject({ itemId: 'armario', contents: [{ name: 'Antorcha', quantity: 2 }] });
  });

  it('no cabe más de lo que hay; los de la Carpintería sólo van a la Casa', () => {
    const w = mundo(['vivienda']);
    w.estate.properties[plot.id].furniture = Array.from({ length: F.HOME_SLOTS[plot.size] }, () => 'alfombra-tejida');
    expect(F.placeCarpentry(w, ctx, { charId: 'pj1', character: pj(cofre()), index: 0, spaceId: SP }).error).toMatch(/No cabe/);
    expect(F.placeCarpentry(w, ctx, { charId: 'pj1', character: pj(cofre()), index: 0, spaceId: 'lodging' }).error).toMatch(/Casa/);
  });

  it('el banco de trabajo y el escritorio colocados en la Casa dan su +1; al recogerlos, no', () => {
    const c = pj({ name: 'Banco de trabajo', quantity: 1, cat: 'equipo', carpinteria: { patron: 'banco-tal', madera: 'roble', calidad: 'comun' } });
    expect(bonoMueble(c, 'construccion')).toBe(1);
    const r = F.placeCarpentry(mundo(['casa']), ctx, { charId: 'pj1', character: c, index: 0, spaceId: SP });
    expect(r.character.equipment.items).toHaveLength(0);
    expect(r.character.oficios.muebles[0]).toMatchObject({ patron: 'banco-tal', casa: plot.id });
    expect(normalizarMueblesColocados(r.character.oficios.muebles)[0]).toMatchObject({ casa: plot.id, uid: r.character.oficios.muebles[0].uid });
    expect(bonoMueble(r.character, 'construccion')).toBe(1);
    const back = F.removePiece(r.world, ctx, { charId: 'pj1', character: r.character, spaceId: SP, pos: 0 });
    expect(back.character.oficios.muebles).toHaveLength(0);
    // El de la Tienda, colocado en la Casa, también.
    const t = F.placeFurniture(mundo(['casa']), ctx, { charId: 'pj1', character: pj({ name: 'Escritorio con cajones', quantity: 1, ref: 'escritorio' }), itemId: 'escritorio', spaceId: SP });
    expect(bonoMueble(t.character, 'investigador')).toBe(1);
  });

  it('vender el terreno devuelve los muebles y lo que guardaban', () => {
    let r = F.placeCarpentry(mundo(['casa']), ctx, { charId: 'pj1', character: pj(cofre(), { name: 'Antorcha', quantity: 5, notes: '' }), index: 0, spaceId: SP });
    r = F.depositIn(r.world, ctx, { charId: 'pj1', character: r.character, spaceId: SP, pos: 0, index: 0, qty: 5 });
    expect(r.character.equipment.items).toHaveLength(0);
    const v = sellPlot(r.world, ctx, { charId: 'pj1', plotId: plot.id, character: r.character });
    expect(v.error).toBeUndefined();
    expect(v.character.equipment.items.find((i) => i.name === 'Antorcha').quantity).toBe(5);
    expect(v.character.equipment.items.some((i) => i.carpinteria?.patron === 'cofre')).toBe(true);
    expect(v.character.oficios.muebles).toHaveLength(0);
  });

  it('un mueble de la Carpintería no se confunde con el de la Tienda que se llama igual', () => {
    const c = pj({ name: 'Banco de trabajo', quantity: 1, cat: 'equipo', carpinteria: { patron: 'banco-tal', madera: 'roble', calidad: 'excelente' } });
    const w = mundo(['casa']);
    expect(F.furnitureOf(w, ctx, 'pj1', c).find((x) => x.item.id === 'banco-trabajo')).toBeUndefined();
    expect(F.placeFurniture(w, ctx, { charId: 'pj1', character: c, itemId: 'banco-trabajo', spaceId: SP }).error).toMatch(/No tienes/);
    const ambos = pj(c.equipment.items[0], { name: 'Banco de trabajo', quantity: 1, ref: 'banco-trabajo' });
    const r = F.placeFurniture(w, ctx, { charId: 'pj1', character: ambos, itemId: 'banco-trabajo', spaceId: SP });
    expect(r.character.equipment.items).toHaveLength(1);
    expect(r.character.equipment.items[0].carpinteria.calidad).toBe('excelente');
  });

  it('sin casa (en ruinas o derribada) sólo se recogen los muebles', () => {
    const w = mundo([], { furniture: ['alfombra-tejida'] });
    const sp = casaDe(w);
    expect(sp.capacity).toBe(0);
    expect(F.placeFurniture(w, ctx, { charId: 'pj1', character: pj({ name: 'Alfombra tejida', quantity: 1, ref: 'alfombra-tejida' }), itemId: 'alfombra-tejida', spaceId: SP }).error).toMatch(/casa/);
    expect(F.removePiece(w, ctx, { charId: 'pj1', character: pj(), spaceId: SP, pos: 0 }).error).toBeUndefined();
  });
});
