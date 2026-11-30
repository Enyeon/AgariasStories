// AgSt 1.62: Forja fase 2 — saberes (qué pide cada diseño, penalización, práctica y Maestros del Gremio).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';
import * as guild from '../src/domain/shop/guild.js';
import * as maestros from '../src/domain/shop/maestros.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { saberesConocidos, saberesNecesarios, practicar, precioSaber, SABERES } from '../src/domain/oficios/forja/saberes.js';
import { normalizarForja } from '../src/domain/oficios/forja/estado.js';
import { formaDe } from '../src/domain/oficios/forja/datos.js';

const disenoDe = (texto, extra = {}) => {
  const r = interpretar(texto);
  return nuevoDiseno({ forma: r.forma, componentes: r.componentes, efectos: r.efectos, ...extra });
};
function pj({ race = null, gp = 0, cls = 'guerrero' } = {}) {
  const c = createCharacter();
  c.identity.name = 'Aria';
  c.race.key = race;
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: cls, hpRoll: 10, improvement: null, featureChoices: {} }];
  return c;
}

describe('Qué saberes pide un diseño', () => {
  const ids = (texto, extra) => calcular(disenoDe(texto, extra), { rango: 2 }).saberes.map((s) => s.id);
  it('según la forma, los componentes, los materiales y la magia', () => {
    expect(ids('clavos')).toEqual(['herrajes']);
    expect(ids('espada larga')).toEqual(['armas']);
    expect(ids('gafas con mecanismo')).toEqual(['optica', 'mecanismos-simples']);
    expect(ids('armadura de placas')).toContain('armaduras-pesadas');
    expect(ids('espada larga', { materiales: { hoja: 'mineria:mithril' } })).toContain('metales-exoticos');
    expect(ids('gafas de visión nocturna', { fuente: 'propia' })).toContain('encantamiento');
    expect(saberesNecesarios({ forma: formaDe('automata') }).map((s) => s.id)).toEqual(['maquinas']);
  });
  it('cada saber que falta suma +3 a la CD (máximo +6); con un encantador no hace falta saber encantar', () => {
    const d = disenoDe('espada larga');
    const sin = calcular(d, { rango: 2, saberes: new Set() });
    const con = calcular(d, { rango: 2, saberes: new Set(['armas']) });
    expect(sin.cd - con.cd).toBe(3);
    expect(sin.faltanSaberes).toEqual(['armas']);
    expect(calcular(d, { rango: 2 }).penSaberes).toBe(0); // sin conocer los saberes, no se comprueban
    const magia = disenoDe('espada larga de mithril +1', { materiales: { hoja: 'mineria:mithril' } });
    const tercero = calcular({ ...magia, fuente: 'tercero' }, { rango: 2, saberes: new Set() });
    expect(tercero.faltanSaberes).not.toContain('encantamiento');
    expect(tercero.penSaberes).toBe(6);
  });
});

describe('Saberes conocidos y práctica', () => {
  it('los de Novato se saben al ser Novato; los demás vienen de la ficha o del mundo', () => {
    const c = pj();
    expect(saberesConocidos(c, { rangoIndice: -1 }).size).toBe(0);
    expect([...saberesConocidos(c, { rangoIndice: 0 })].sort()).toEqual(['herrajes', 'tallado', 'utensilios']);
    c.oficios = { estado: { forja: { saberes: { armas: { via: 'practica', dia: 3 } } } } };
    const mundo = { saberes: { a: { optica: { maestro: 'x', nombre: 'X', dia: 2 } } } };
    const s = saberesConocidos(c, { rangoIndice: 2, maestros: mundo, charId: 'a' });
    expect(s.has('armas') && s.has('optica')).toBe(true);
  });
  it(`tras 3 obras que lo pedían, se aprende si el rango llega`, () => {
    const f = normalizarForja({});
    expect(practicar(f, ['armas'], { rangoIndice: 2, dia: 1 })).toEqual([]);
    expect(practicar(f, ['armas'], { rangoIndice: 2, dia: 2 })).toEqual([]);
    expect(practicar(f, ['armas'], { rangoIndice: 2, dia: 3 })).toEqual(['armas']);
    expect(f.saberes.armas.via).toBe('practica');
    const g = normalizarForja({});
    for (let i = 0; i < 5; i++) practicar(g, ['artefactos'], { rangoIndice: 2 });
    expect(g.saberes.artefactos).toBeUndefined(); // te queda grande
    expect(g.practica.artefactos).toBe(5);
    expect(normalizarForja(JSON.parse(JSON.stringify(g))).practica.artefactos).toBe(5);
  });
});

describe('Maestros de forja en el Gremio', () => {
  const ctx = buildShopContext({ world: 'lord100' });
  const at = (floor) => reconcileWorld(floors.setFloor(createWorld(ctx, { seed: 'agst162', warmupDays: 0 }), ctx, floor).world, ctx);
  it('Belmor enseña todos los saberes (con permiso del DM); se aprende hasta un rango por encima del tuyo', () => {
    const w = at(3);
    const shopId = guild.guildOnFloor(ctx, 3).shopId;
    const enano = pj({ race: 'Enano de las Colinas', gp: 1000 }); // Novato en la forja
    const v = maestros.maestrosView(w, ctx, { shopId, charId: 'a', character: enano });
    const belmor = v.lista.find((m) => m.id === 'belmor');
    expect(belmor.saberes).toHaveLength(SABERES.filter((s) => s.rango >= 1).length);
    expect(belmor.saberes.find((s) => s.id === 'cuero').alcance).toBe(true); // Aprendiz: uno por encima
    expect(belmor.saberes.find((s) => s.id === 'armas').alcance).toBe(false); // Oficial: dos por encima
    expect(maestros.aprenderSaberPagando(w, ctx, { shopId, maestroId: 'belmor', saberId: 'cuero', charId: 'a', character: enano }).error).toMatch(/no enseña por dinero/);
    expect(maestros.solicitarSaber(w, ctx, { shopId, maestroId: 'belmor', saberId: 'armas', charId: 'a', character: enano }).error).toMatch(/grande/);
    const sol = maestros.solicitarSaber(w, ctx, { shopId, maestroId: 'belmor', saberId: 'cuero', charId: 'a', charName: 'Aria', character: enano });
    const id = sol.world.maestros.solicitudes.at(-1).id;
    const ok = maestros.resolverSolicitud(sol.world, { id, aprobar: true, isDm: true });
    expect(ok.world.maestros.saberes.a.cuero.nombre).toBe('Belmor');
    expect(ok.message).toMatch(/Cuero y correas/);
    // Ya lo sabe.
    expect(maestros.solicitarSaber(ok.world, ctx, { shopId, maestroId: 'belmor', saberId: 'cuero', charId: 'a', character: enano }).error).toMatch(/Ya sabes/);
  });
  it('sin Herrería no se aprenden saberes; un maestro que cobra los vende', () => {
    // Busca un maestro de forja que cobre en algún piso.
    let found = null;
    for (let f = 1; f <= 60 && !found; f++) {
      const w = at(f);
      const shopId = guild.guildOnFloor(ctx, f)?.shopId;
      if (!shopId) continue;
      const v = maestros.maestrosView(w, ctx, { shopId, charId: 'a', character: pj({ race: 'Enano de las Colinas' }) });
      const m = v.lista.find((x) => x.profesion === 'forja' && x.condicion === 'pago' && x.saberes.some((s) => s.rango === 1));
      if (m) found = { w, shopId, m, f };
    }
    expect(found).toBeTruthy();
    const { w, shopId, m, f } = found;
    const humano = pj({ gp: 1000 });
    expect(maestros.aprenderSaberPagando(w, ctx, { shopId, maestroId: m.id, saberId: 'cuero', charId: 'h', character: humano }).error).toMatch(/Herrería/);
    const enano = pj({ race: 'Enano de las Colinas', gp: 1000 });
    const r = maestros.aprenderSaberPagando(w, ctx, { shopId, maestroId: m.id, saberId: 'cuero', charId: 'a', character: enano });
    expect(r.error).toBeUndefined();
    expect(r.world.maestros.saberes.a.cuero).toBeTruthy();
    expect(precioSaber('cuero', f)).toBeGreaterThan(0);
  });
});
