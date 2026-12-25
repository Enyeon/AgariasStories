// AgSt 2.60: Construcción fase 4 — carretas y barcos (obra con piezas de la
// Carpintería; terminados, son inventarios del PJ), el bono de los barcos en
// la Pesca, y el camino y el puente de los Terrenos.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import * as V from '../src/domain/oficios/construccion/vehiculos.js';
import { normalizarConstruccion } from '../src/domain/oficios/construccion/estado.js';
import { margenObra } from '../src/domain/oficios/construccion/obras.js';
import { perfilPescador } from '../src/domain/oficios/pesca/perfil.js';
import { computeSheet } from '../src/domain/rules.js';
import { patron } from '../src/domain/oficios/carpinteria/datos.js';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import { quoteWorks, effectsOf } from '../src/domain/shop/estate.js';
import CONS from '../src/data/oficios/construccion.json';
import ALIANZAS from '../src/data/alianzas/alianzas.json';

const SQL = readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '20261222000000_vehiculos.sql'), 'utf8');

/** PJ con piezas en el Banco de carpintero, madera, hierro y dinero. */
function constructor({ xp = 2000, piezas = {}, ficha = [] } = {}) {
  const c = createCharacter();
  c.equipment.coins = { cp: 0, sp: 0, gp: 1000, pp: 0, system: 'dnd' };
  c.oficios = {
    maestria: { construccion: { xp, especialidades: [] } },
    bolsas: {
      carpinteria: { contenido: Object.fromEntries(Object.entries(piezas).map(([k, n]) => [k, n])) },
      lenador: { contenido: { 'pino|comun': 200, 'roble|comun': 200 } },
      mineria: { contenido: { 'hierro|comun': 100 } },
    },
  };
  c.equipment.items = ficha;
  return c;
}
const est = (c) => normalizarConstruccion(c.oficios?.estado?.construccion);

describe('datos', () => {
  it('la Carpintería tiene las piezas que piden los vehículos', () => {
    for (const t of CONS.vehiculos.tipos) for (const p of t.piezas) expect(patron(p.patron), `${t.id}: ${p.patron}`).toBeTruthy();
  });
  it('las casillas del servidor son las mismas que las de construccion.json', () => {
    // 2.74: la lista vigente de tipos es la de la migración de los caminantes.
    const KINDS = readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '20261226000000_vehiculos_caminantes.sql'), 'utf8');
    const m = /select '(\{"carretilla".*?\})'::jsonb/.exec(KINDS);
    const sql = JSON.parse(m[1]);
    for (const t of CONS.vehiculos.tipos) expect(sql[t.id], t.id).toEqual([t.clase, t.objetos, t.armas]);
    expect(Object.keys(sql)).toHaveLength(CONS.vehiculos.tipos.length);
    for (const [cal, mult] of Object.entries(CONS.vehiculos.calidad)) {
      if (mult !== 1) expect(SQL, cal).toContain(`when '${cal}' then ${mult}`);
    }
    expect(SQL).toContain('>= 6 then perform agarias.fail(\'vehicle_limit\')');
    expect(CONS.vehiculos.max).toBe(6);
    expect(ALIANZAS.contenedores.barco).toBeTruthy();
  });
});

describe('encargar un vehículo', () => {
  it('sin piezas no se puede; con ellas gasta piezas, madera, hierro y empieza la obra', () => {
    expect(V.presupuesto(constructor(), 'carreta').error).toMatch(/piezas/);
    const c = constructor({ piezas: { 'rueda-roble-x|buena': 2, 'eje-roble-x|comun': 1 } });
    const q = V.presupuesto(c, 'carreta');
    expect(q.error).toBeNull();
    expect(q.piezas.every((p) => !p.faltan)).toBe(true);
    const r = V.encargar(c, 'carreta', { dia: 10, uid: 'veh00001' });
    expect(r.error).toBeUndefined();
    expect(r.character.oficios.bolsas.carpinteria.contenido).toEqual({});
    expect(r.character.oficios.bolsas.lenador.contenido['pino|comun']).toBe(180);
    expect(r.character.oficios.bolsas.mineria.contenido['hierro|comun']).toBe(96);
    const v = est(r.character).vehiculos[0];
    expect(v).toMatchObject({ uid: 'veh00001', tipo: 'carreta', obra: { start: 10, ends: 14 } });
    // Una obra de vehículo a la vez.
    expect(V.presupuesto(r.character, 'carretilla').error).toMatch(/en obra/);
  });

  it('las piezas pueden venir de la ficha', () => {
    const rueda = { name: 'Rueda de roble', quantity: 2, carpinteria: { patron: 'rueda', madera: 'roble', calidad: 'comun' } };
    const eje = { name: 'Eje de carro de roble', quantity: 1, carpinteria: { patron: 'eje', madera: 'roble', calidad: 'comun' } };
    const r = V.encargar(constructor({ ficha: [rueda, { name: 'Cuerda', quantity: 1 }, eje] }), 'carreta', { dia: 1, uid: 'veh00002' });
    expect(r.error).toBeUndefined();
    expect(r.character.equipment.items.map((i) => i.name)).toEqual(['Cuerda']);
  });

  it('pide rango en Construcción (salvo el Personaje DM)', () => {
    const c = constructor({ xp: 0, piezas: { 'cuaderna-pino-x|comun': 24, 'mastil-roble-x|comun': 3 } });
    expect(V.presupuesto(c, 'galeon').error).toMatch(/Maestro/);
    c.settings.personajeDm = true;
    expect(V.presupuesto(c, 'galeon').error).toBeNull();
  });

  it('lo que falta de madera o hierro se compra con recargo', () => {
    const c = constructor({ piezas: { 'rueda-pino-x|comun': 1 } });
    c.oficios.bolsas.mineria.contenido = {};
    const q = V.presupuesto(c, 'carretilla');
    expect(q.error).toBeNull();
    expect(q.compraCp).toBeGreaterThan(0);
    const r = V.encargar(c, 'carretilla', { dia: 1, uid: 'veh00003' });
    expect(r.character.equipment.coins.gp).toBeLessThan(1000);
  });

  it('piezas mejores dan mejor calidad (y más casillas)', () => {
    const malo = V.presupuesto(constructor({ piezas: { 'rueda-pino-x|tosca': 2, 'eje-pino-x|tosca': 1 } }), 'carreta');
    const bueno = V.presupuesto(constructor({ piezas: { 'rueda-pino-x|maestra': 2, 'eje-pino-x|maestra': 1 } }), 'carreta');
    expect(CONS.calidadesObra.indexOf(bueno.calidad)).toBeGreaterThan(CONS.calidadesObra.indexOf(malo.calidad));
    expect(V.casillasVehiculo('carreta', 'excelente').objetos).toBe(60);
    expect(V.casillasVehiculo('carreta', 'precaria').objetos).toBe(30);
  });
});

describe('la obra y el inventario', () => {
  const hecho = () => V.encargar(constructor({ piezas: { 'rueda-roble-x|comun': 2, 'eje-roble-x|comun': 1 } }), 'carreta', { dia: 10, uid: 'veh00001' }).character;

  it('trabajar la adelanta con los límites de las obras; al llegar el día queda lista', () => {
    const c = hecho();
    const e = est(c);
    expect(V.obrasVehiculos(e, 10)).toHaveLength(1);
    const r = V.trabajarVehiculo(e, 'veh00001', { quitar: 5, exito: true, dia: 10, pjId: 'pj' });
    const obra = r.estado.vehiculos[0].obra;
    expect(obra.ends).toBe(14 - margenObra(e.vehiculos[0].obra, { dia: 10, pjId: 'pj' }).max);
    expect(V.vehiculosDe(r.estado, obra.ends)[0].obra).toBeUndefined();
    expect(V.obrasVehiculos(r.estado, obra.ends)).toHaveLength(0);
  });

  it('en obra no guarda nada; terminado, guarda y saca desde la ficha', () => {
    let c = hecho();
    c.equipment.items = [{ name: 'Antorcha', quantity: 5, notes: '' }, { name: 'Espada larga', quantity: 1, cat: 'arma', equipped: true }];
    let e = est(c);
    expect(V.guardarEnVehiculo(c, e, { uid: 'veh00001', index: 0, qty: 5, dia: 11 }).error).toMatch(/obra/);
    let r = V.guardarEnVehiculo(c, e, { uid: 'veh00001', index: 0, qty: 5, dia: 14 });
    expect(r.error).toBeUndefined();
    c = r.character; e = r.estado;
    r = V.guardarEnVehiculo(c, e, { uid: 'veh00001', index: 0, dia: 14 });
    c = r.character; e = r.estado;
    expect(c.equipment.items).toHaveLength(0);
    expect(V.casillasUsadas(e.vehiculos[0].contents)).toEqual({ objetos: 1, armas: 1 });
    expect(e.vehiculos[0].contents[1].equipped).toBeUndefined();
    // Con cosas dentro no se desarma.
    expect(V.desarmarVehiculo(e, { uid: 'veh00001', dia: 14 }).error).toMatch(/vacíalo/);
    r = V.sacarDeVehiculo(c, e, { uid: 'veh00001', stack: 0, qty: 2, dia: 14 });
    expect(r.character.equipment.items[0]).toMatchObject({ name: 'Antorcha', quantity: 2 });
    expect(r.estado.vehiculos[0].contents[0].quantity).toBe(3);
    // Se guarda bien en la ficha (normalizado).
    expect(normalizarConstruccion(r.estado).vehiculos[0].contents).toHaveLength(2);
  });

  it('un vehículo se llena: no caben más pilas que sus casillas', () => {
    let c = hecho();
    let e = est(c);
    c.equipment.items = Array.from({ length: 41 }, (_, i) => ({ name: `Gema ${i}`, quantity: 1, notes: '' }));
    for (let i = 0; i < 40; i += 1) ({ character: c, estado: e } = V.guardarEnVehiculo(c, e, { uid: 'veh00001', index: 0, dia: 20 }));
    expect(V.guardarEnVehiculo(c, e, { uid: 'veh00001', index: 0, dia: 20 }).error).toMatch(/lleno/);
  });

  it('se renombra y se desarma vacío', () => {
    const e = est(hecho());
    const r = V.renombrarVehiculo(e, { uid: 'veh00001', nombre: '  La Tortuga ' });
    expect(r.estado.vehiculos[0].nombre).toBe('La Tortuga');
    expect(V.desarmarVehiculo(r.estado, { uid: 'veh00001', dia: 20 }).estado.vehiculos).toHaveLength(0);
  });

  it('el normalizador descarta lo inválido y respeta el tope', () => {
    const n = normalizarConstruccion({ vehiculos: [{ uid: 'abcd1', tipo: 'nave-espacial' }, { uid: 'MAL', tipo: 'bote' }, ...Array.from({ length: 9 }, (_, i) => ({ uid: `ok${i}aa`, tipo: 'bote', contents: [{ name: 'X', quantity: 2 }, { name: '', quantity: 1 }] }))] });
    expect(n.vehiculos).toHaveLength(CONS.vehiculos.max);
    expect(n.vehiculos[0].contents).toEqual([{ name: 'X', quantity: 2 }]);
  });
});

describe('barcos en la Pesca', () => {
  it('el mejor barco terminado suma a la picada', () => {
    const c = constructor();
    c.oficios.estado = { construccion: { vehiculos: [
      { uid: 'b1b1', tipo: 'bote', nombre: 'Gaviota', calidad: 'comun', contents: [] },
      { uid: 'b2b2', tipo: 'balandro', nombre: 'Viento', calidad: 'comun', obra: { start: 1, ends: 50, quality: 'comun' }, contents: [] },
    ] } };
    expect(V.barcoDe(c, 10)).toEqual({ bono: 1, nombre: 'Gaviota' });
    expect(V.barcoDe(c, 50)).toEqual({ bono: 2, nombre: 'Viento' });
    expect(perfilPescador(c, computeSheet(c), { dia: 60 }).barco.bono).toBe(2);
    expect(perfilPescador(constructor(), computeSheet(constructor())).barco).toBeNull();
  });
});

describe('camino y puente en los Terrenos', () => {
  const ctx = buildShopContext({ world: 'agarias' });
  const mundo = (plotId, buildings = []) => {
    const w = reconcileWorld(createWorld(ctx, { seed: 'v', warmupDays: 0 }), ctx);
    w.estate.properties[plotId] = { owner: 'pj1', boughtDay: w.day, paid: 1, buildings, qualities: buildings.map(() => 'comun'), works: null, business: null };
    return w;
  };
  const c = constructor();
  it('el puente pide camino y un terreno con río', () => {
    const conRio = [...ctx.estate.plots.values()].find((p) => p.rio);
    const sinRio = [...ctx.estate.plots.values()].find((p) => !p.rio && !p.rental);
    expect(quoteWorks(mundo(conRio.id), ctx, { charId: 'pj1', plotId: conRio.id, buildingId: 'puente', character: c }).error).toMatch(/Camino/);
    expect(quoteWorks(mundo(sinRio.id, ['camino']), ctx, { charId: 'pj1', plotId: sinRio.id, buildingId: 'puente', character: c }).error).toMatch(/río/);
    expect(quoteWorks(mundo(conRio.id, ['camino']), ctx, { charId: 'pj1', plotId: conRio.id, buildingId: 'puente', character: c }).error).toBeNull();
  });
  it('camino y puente suman popularidad y defensa', () => {
    const e = effectsOf(ctx, { buildings: ['camino', 'puente'], qualities: ['comun', 'comun'] });
    expect(e.defense).toBe(2);
    expect(e.popularity).toBeGreaterThan(0);
  });
});
