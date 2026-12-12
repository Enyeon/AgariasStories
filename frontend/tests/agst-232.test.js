// AgSt 2.32: Rátugos (Plagueborn y Varmit), elecciones de competencia de una
// raza, y presionar en la Tienda (intimidar, embaucar, sisar: hasta un 25 %;
// con un 5 o menos te pillan; robando con un 1, la tienda cierra 3 días).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { getRace } from '../src/data/index.js';
import RACE_CATALOG from '../src/data/race-catalog.json';
import RACE_LORE from '../src/data/race-lore.json';
import { raceChoiceStatus, toggleFeatChoice, featChoiceStatus } from '../src/domain/feat-choices.js';
import { computeSheet } from '../src/domain/rules.js';
import { createWorld } from '../src/domain/shop/simulation.js';
import { startNegotiation, act, getSession, availableTactics, PRESION_MAX, DIAS_CERRADA_ROBO, CONFIANZA_TRAS_ROBO } from '../src/domain/shop/negotiation.js';
import { getRelation } from '../src/domain/shop/state.js';
import { evaluateDisposition } from '../src/domain/shop/disposition.js';
import * as talk from '../src/domain/shop/talk.js';
import { buildShopContext, characterProfile } from '../src/services/shop.js';
import { ownedUnits } from '../src/domain/shop/inventory.js';

const ctx = buildShopContext();

describe('Rátugos', () => {
  it('dos linajes con su historia; sólo el Varmit tiene conjuros', () => {
    const p = getRace('Rátugo (Plagueborn)');
    const v = getRace('Rátugo (Varmit)');
    expect(p && v).toBeTruthy();
    expect(p.linaje).toBe('ratugos');
    expect(RACE_LORE.ratugos.secciones.length).toBeGreaterThanOrEqual(2);
    expect(RACE_CATALOG.flatMap((g) => g.races)).toEqual(expect.arrayContaining(['Rátugo (Plagueborn)', 'Rátugo (Varmit)']));
    expect(p.climb).toBe(30);
    expect(p.info).toMatch(/Portador de plaga/);
    expect(p.info).toMatch(/no da conjuros/);
    expect(p.info).not.toMatch(/Reparar|Identificar|Destrozar/);
    expect(v.info).toMatch(/Reparar.*Identificar.*Destrozar/s);
    expect(v.info).not.toMatch(/Burla|Prestidigitación/); // los trucos del Varmit antiguo no son del linaje
    // El Varmit de siempre sigue igual (hay personajes que lo usan).
    expect(getRace('Varmit').info).toMatch(/Burla|burla/);
  });

  it('el Plagueborn elige Engaño o Sigilo y cuenta como competencia de la raza', () => {
    const c = createCharacter();
    c.race.key = 'Rátugo (Plagueborn)';
    const st = raceChoiceStatus(c);
    expect(st.quedan).toBe(1);
    expect(featChoiceStatus(c).some((s) => s.key === st.key)).toBe(true);
    expect(toggleFeatChoice(c, st.key, 'habilidad:Atletismo')).toMatch(/no corresponde/);
    expect(toggleFeatChoice(c, st.key, 'habilidad:Sigilo')).toBe('');
    expect(raceChoiceStatus(c).quedan).toBe(0);
    const sheet = computeSheet(c);
    const sigilo = sheet.skills.find((s) => s.name === 'Sigilo');
    expect(sigilo.proficient).toBe(true);
    expect(sigilo.sources).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'raza' })]));
    // Otra raza: no hay nada que elegir.
    c.race.key = 'Rátugo (Varmit)';
    expect(raceChoiceStatus(c)).toBeNull();
  });
});

describe('Tienda · presionar', () => {
  const inStock = (world, shopId, filter) => Object.keys(world.shops[shopId].stock).find((id) => world.shops[shopId].stock[id].qty > 0 && filter(ctx.item(id)));
  const abrir = () => {
    const world = createWorld(ctx, { seed: 'presion' });
    const itemId = inStock(world, 'yunque', (i) => i.price >= 1000 && i.price <= 5000);
    const s = startNegotiation(world, ctx, { charId: 'pj', shopId: 'yunque', itemId, side: 'buy', qty: 1 });
    return { world: s.world, id: s.session.id, list: s.session.list };
  };
  const pj = (mods = {}) => ({ skills: { intimidation: 0, deception: 0, sleight: 0, ...mods } });

  it('un éxito rebaja entre un 10 y un 25 %; nunca más del 25 % en total', () => {
    const { world, id, list } = abrir();
    let r = act(world, ctx, id, { type: 'tactic', id: 'deceive', roll: 20 }, pj());
    expect(r.session.presion).toBe(PRESION_MAX);
    expect(r.session.ask).toBeLessThanOrEqual(Math.ceil(list * 0.76));
    expect(r.session.ask).toBeGreaterThanOrEqual(Math.floor(list * 0.7));
    r = act(r.world, ctx, id, { type: 'tactic', id: 'pilfer', roll: 18 }, pj({ sleight: 10 }));
    expect(r.session.presion).toBe(PRESION_MAX);
    // El límite oculto baja con el precio: se puede cerrar el trato ahí.
    expect(getSession(r.world, id).reservation).toBeLessThanOrEqual(r.session.ask);
  });

  it('con un 5 o menos falla aunque el total alcance, y baja la confianza según lo que hagas', () => {
    const { world, id } = abrir();
    const intim = act(world, ctx, id, { type: 'tactic', id: 'intimidate', roll: 4 }, pj({ intimidation: 30 }));
    expect(intim.session.status).toBe('failed');
    expect(getRelation(intim.world, 'pj', intim.session.keeperId).rep).toBeLessThanOrEqual(-20);
    const eng = act(world, ctx, id, { type: 'tactic', id: 'deceive', roll: 5 }, pj({ deception: 30 }));
    expect(eng.session.status).toBe('failed');
    expect(getRelation(eng.world, 'pj', eng.session.keeperId).memory.lied.n).toBe(1);
    // Fallar con más de 5 no te delata (embaucar): sigue la conversación.
    const flojo = act(world, ctx, id, { type: 'tactic', id: 'deceive', roll: 6 }, pj({ deception: -10 }));
    expect(flojo.session.status).toBe('open');
  });

  it('sisar con un 1: la tienda cierra 3 días y la confianza queda casi negativa', () => {
    const { world, id } = abrir();
    const r = act(world, ctx, id, { type: 'tactic', id: 'pilfer', roll: 1 }, pj({ sleight: 30 }));
    const keeperId = r.session.keeperId;
    const rel = getRelation(r.world, 'pj', keeperId);
    expect(rel.banUntil).toBe(world.day + DIAS_CERRADA_ROBO);
    expect(rel.rep).toBeLessThanOrEqual(CONFIANZA_TRAS_ROBO);
    expect(rel.memory.stole.n).toBe(1);
    const sigue = evaluateDisposition(r.world, ctx, { keeper: ctx.keepers.get(keeperId), charId: 'pj' });
    expect(sigue.refuses).toMatch(/robando/);
    const vuelve = evaluateDisposition({ ...r.world, day: world.day + DIAS_CERRADA_ROBO + 1 }, ctx, { keeper: ctx.keepers.get(keeperId), charId: 'pj' });
    expect(vuelve.refuses ?? '').not.toMatch(/robando/);
    // Con 2–5 te pilla, pero no cierra.
    const r2 = act(world, ctx, id, { type: 'tactic', id: 'pilfer', roll: 3 }, pj({ sleight: 30 }));
    expect(getRelation(r2.world, 'pj', keeperId).banUntil).toBeLessThan(world.day);
  });

  it('embaucar y sisar sólo al comprar', () => {
    const { world, id } = abrir();
    const venta = { ...getSession(world, id), side: 'sell' };
    const t = availableTactics(world, ctx, venta, pj());
    expect(t.find((x) => x.id === 'deceive').disabled).toMatch(/comprar/);
    expect(t.find((x) => x.id === 'pilfer').disabled).toMatch(/comprar/);
    expect(t.find((x) => x.id === 'intimidate').disabled).toBeNull();
  });
});

describe('Tienda · robar del mostrador', () => {
  const hero = () => {
    const c = createCharacter();
    c.identity.name = 'Rata';
    c.equipment.coins = { cp: 0, sp: 0, gp: 50, pp: 0 };
    return { ...c, skills: { sleight: 30, persuasion: 0, deception: 0, insight: 0, investigation: 0, performance: 0 } };
  };
  const base = () => {
    const w = { ...createWorld(ctx, { seed: 'robo' }), phase: 1 };
    const itemId = Object.keys(w.shops.linterna.stock).find((id) => ctx.item(id).price < 500 && w.shops.linterna.stock[id].qty > 0 && !w.shops.linterna.stock[id].unlimited);
    return { w, itemId };
  };
  const robar = (w, c, itemId, roll) => talk.steal(w, ctx, { charId: 'c1', keeperId: 'marla', profile: characterProfile(c), character: c, itemId, roll });

  it('con 6 o más y fallando, no te pilla; con 2–5 te pilla; con un 1 cierra 3 días', () => {
    const { w, itemId } = base();
    const c = hero();
    const flojo = robar(w, { ...c, skills: { ...c.skills, sleight: -20 } }, itemId, 10);
    expect(getRelation(flojo.world, 'c1', 'marla').memory.stole).toBeUndefined();
    const pillado = robar(w, c, itemId, 4); // aunque 4 + 30 alcance la CD
    expect(ownedUnits(pillado.character ?? c, ctx.item(itemId))).toBe(0);
    expect(getRelation(pillado.world, 'c1', 'marla').memory.stole.n).toBe(1);
    expect(getRelation(pillado.world, 'c1', 'marla').banUntil).toBeLessThan(w.day);
    const uno = robar(w, c, itemId, 1);
    const rel = getRelation(uno.world, 'c1', 'marla');
    expect(rel.banUntil).toBe(w.day + DIAS_CERRADA_ROBO);
    expect(rel.rep).toBeLessThanOrEqual(CONFIANZA_TRAS_ROBO);
    const limpio = robar(w, c, itemId, 15);
    expect(ownedUnits(limpio.character, ctx.item(itemId))).toBe(1);
  });
});

describe('Ganadero · atributos y porte de los animales', async () => {
  const { generarAtributos, principalDe, porteDeRobo, porteDeCaza, atributosDe } = await import('../src/domain/oficios/ganadero/atributos.js');
  const { especie, GANADERO: G } = await import('../src/domain/oficios/ganadero/datos.js');
  const { traerDeCaza, pasarACriatura, comprarAnimal } = await import('../src/domain/oficios/ganadero/corral.js');
  const { normalizarGanadero } = await import('../src/domain/oficios/ganadero/estado.js');
  const corral = () => ({ dia: 1, forraje: 0, sig: 1, animales: [], log: [] });
  const pjG = { lugares: 40, dineroCp: 1e6 };

  it('todas las especies que van a Criaturas tienen atributos base', () => {
    for (const e of G.especies.filter((x) => x.bloque)) expect(e.bloque.atributos, e.id).toHaveLength(6);
  });

  it('cada animal varía ±2; Élite y Alfa suben mucho su atributo principal', () => {
    const base = especie('lobo').bloque.atributos;
    const p = principalDe(base);
    for (let i = 0; i < 20; i += 1) {
      const c = generarAtributos('lobo', 'comun', `x${i}`);
      c.forEach((v, k) => expect(Math.abs(v - base[k])).toBeLessThanOrEqual(2));
      expect(generarAtributos('lobo', 'elite', `x${i}`)[p]).toBeGreaterThanOrEqual(base[p] + 2);
      expect(generarAtributos('lobo', 'alfa', `x${i}`)[p]).toBeGreaterThanOrEqual(base[p] + 4);
    }
    expect(generarAtributos('lobo', 'comun', 'fijo')).toEqual(generarAtributos('lobo', 'comun', 'fijo'));
  });

  it('el porte sale de la caza (calidad) y del robo (tirada)', () => {
    expect(porteDeCaza('excepcional')).toBe('alfa');
    expect(porteDeCaza('fina')).toBe('elite');
    expect(porteDeCaza('comun')).toBe('comun');
    expect(porteDeRobo({ exito: true, natural: 20, margen: 1 })).toBe('alfa');
    expect(porteDeRobo({ exito: true, natural: 12, margen: 6 })).toBe('elite');
    expect(porteDeRobo({ exito: false, natural: 3, margen: -4 })).toBe('comun');
  });

  it('un Alfa cazado pasa a Criaturas con sus atributos y más PG', () => {
    const r = traerDeCaza(corral(), 'lobo', pjG, { dia: 1, sexo: 'm', calidad: 'excepcional' });
    const a = r.corral.animales[0];
    expect(a.porte).toBe('alfa');
    expect(a.atr).toHaveLength(6);
    expect(normalizarGanadero({ corral: r.corral }).corral.animales[0]).toMatchObject({ porte: 'alfa', atr: a.atr });
    const out = pasarACriatura(r.corral, 0, { dia: 2 });
    expect(out.companion.custom.abilities.destreza).toBe(a.atr[1]);
    expect(out.companion.custom.hpMax).toBe(Math.round(especie('lobo').bloque.hpMax * 1.25));
    expect(out.companion.custom.text).toMatch(/Alfa/);
    expect(out.companion.custom.atributos).toBeUndefined();
  });

  it('los animales de antes de la 2.32 tienen atributos fijos; los de raza salen Élite', () => {
    const viejo = { id: 'a3', especie: 'cabra', desde: 4 };
    expect(atributosDe(viejo)).toEqual(atributosDe({ ...viejo }));
    const oferta = [{ id: 'cabra' }];
    const comprado = comprarAnimal(corral(), 'cabra', pjG, { dia: 1, oferta, sexo: 'h' });
    expect(comprado.corral.animales[0].porte).toBeUndefined();
    expect(comprado.corral.animales[0].atr).toHaveLength(6);
  });
});
