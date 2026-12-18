// AgSt 2.57: inventario y bolsas infinitos del Personaje DM. Cada material
// está una sola vez (Común) con cantidad infinita, las bolsas no se llenan
// (siempre queda una casilla libre) y nada de esto toca a un PJ normal.
import { describe, it, expect } from 'vitest';
import MINERIA from '../src/data/oficios/mineria.json';
import RECOLECTOR from '../src/data/oficios/recolector.json';
import FMAT from '../src/data/oficios/forja-materiales.json';
import { rellenar, INFINITO } from '../src/domain/oficios/core/dm.js';
import { bolsaDe, defVista, casillasVista, aplicarRecompensa, contenidoDe } from '../src/domain/oficios/core/recompensas.js';
import { casillas, usadas } from '../src/domain/oficios/core/bolsas.js';
import { inventorySlots } from '../src/domain/inventory.js';
import { DEF as MIN } from '../src/domain/oficios/mineria/datos.js';
import { createCharacter } from '../src/domain/schema.js';

const dm = () => { const c = createCharacter(); c.settings.personajeDm = true; return c; };

describe('bolsas del Personaje DM', () => {
  it('todos los materiales, una sola vez y con cantidad infinita', () => {
    const c = dm();
    rellenar(c);
    const min = contenidoDe(c, 'mineria');
    for (const r of Object.keys(MINERIA.minerales)) expect(min[`${r}|comun`], r).toBe(INFINITO);
    for (const r of Object.keys(RECOLECTOR.recursos)) expect(contenidoDe(c, 'recolector')[`${r}|comun`], r).toBe(INFINITO);
    // Una casilla por material: ninguno repetido en varias pilas.
    const cas = casillas(min, defVista(c, MIN));
    expect(new Set(cas.map((x) => x.key)).size).toBe(cas.length);
  });
  it('quita el relleno viejo repetido (Fina a 99) y respeta lo sacado trabajando', () => {
    const c = dm();
    const m = FMAT.materiales.find((x) => x.oficio === 'mineria');
    c.oficios = { bolsas: { mineria: { contenido: { [`${m.recurso}|fina`]: 99, 'oro|excepcional': 3 } } } };
    rellenar(c);
    expect(contenidoDe(c, 'mineria')[`${m.recurso}|fina`]).toBeUndefined();
    expect(contenidoDe(c, 'mineria')['oro|excepcional']).toBe(3);
  });
  it('la bolsa no se llena: siempre hay una casilla más', () => {
    const c = dm();
    rellenar(c);
    const b = bolsaDe(c, MIN);
    expect(b.infinita).toBe(true);
    const u = usadas(contenidoDe(c, 'mineria'), defVista(c, MIN));
    expect(u).toBe(Object.keys(contenidoDe(c, 'mineria')).length);
    expect(casillasVista(b, u)).toBe(u + 1);
    const r = aplicarRecompensa(c, { oficio: 'mineria', def: MIN, lotes: [{ recurso: 'oro', calidad: 'fina', n: 500 }], xp: 0, dia: 1, horas: 1, horasInicio: 0, estado: undefined, hpMax: 10 });
    expect(r.resumen.sobrante ?? []).toEqual([]);
  });
  it('un PJ normal sigue igual', () => {
    const c = createCharacter();
    const b = bolsaDe(c, MIN);
    expect(b.infinita).toBeUndefined();
    expect(Number.isFinite(b.casillas)).toBe(true);
    expect(defVista(c, MIN)).toBe(MIN);
  });
});

describe('inventario de la ficha del Personaje DM', () => {
  it('siempre queda una casilla libre de objetos y de armas', () => {
    const c = dm();
    for (let i = 0; i < 40; i += 1) c.equipment.items.push({ name: `Cosa ${i}`, quantity: 1 });
    const s = inventorySlots(c);
    expect(s.infinito).toBe(true);
    expect(s.lleno).toBe(false);
    expect(s.cap.objetos).toBe(s.objetos + 1);
  });
  it('un PJ normal sí se llena', () => {
    const c = createCharacter();
    for (let i = 0; i < 40; i += 1) c.equipment.items.push({ name: `Cosa ${i}`, quantity: 1 });
    expect(inventorySlots(c).lleno).toBe(true);
  });
});

// ── Fase 2 de la Construcción: mejorar edificios y obras de las Alianzas ──
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import CONS from '../src/data/oficios/construccion.json';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld, advanceDays } from '../src/domain/shop/simulation.js';
import { quoteUpgrade, startUpgrade, effectsOf, usedParcelas, workOnWorks } from '../src/domain/shop/estate.js';
import { presupuestoMejora, estadoDe, EDIFICIOS } from '../src/domain/alianzas/mapa.js';
import { motivoRango, costeMejora } from '../src/domain/oficios/construccion/mejoras.js';
import { RANGOS } from '../src/domain/oficios/core/maestria.js';
import { perfilGanadero } from '../src/domain/oficios/ganadero/perfil.js';
import { computeSheet } from '../src/domain/rules.js';

describe('mejorar edificios de los Terrenos', () => {
  const ctx = buildShopContext({ world: 'agarias' });
  const plot = [...ctx.estate.plots.values()].find((p) => !p.rental && p.parcelas >= 4);
  const conEstablo = () => {
    const w = reconcileWorld(createWorld(ctx, { seed: 'm', warmupDays: 0 }), ctx);
    w.estate.properties[plot.id] = { owner: 'pj1', boughtDay: w.day, paid: 1, buildings: ['establo', 'almacen'], qualities: ['comun', 'comun'], works: null, business: null };
    return w;
  };
  const pj = (xp) => {
    const c = createCharacter();
    c.equipment.coins.gp = 100000;
    c.oficios = { maestria: { construccion: { xp, especialidades: [] } } };
    return c;
  };
  it('pide rango: Oficial para el nivel 2 y Maestro para el 3', () => {
    expect(motivoRango(pj(0), 2)).toMatch(/Oficial/);
    expect(motivoRango(pj(RANGOS[2].xp), 2)).toBe('');
    expect(motivoRango(pj(RANGOS[2].xp), 3)).toMatch(/Maestro/);
    expect(quoteUpgrade(conEstablo(), ctx, { charId: 'pj1', plotId: plot.id, index: 0, character: pj(0) }).error).toMatch(/Oficial/);
  });
  it('cuesta la mitad del edificio, dura la mitad y al terminar sube de nivel con su efecto', () => {
    const w = conEstablo();
    const b = ctx.estate.buildings.get('establo');
    const q = quoteUpgrade(w, ctx, { charId: 'pj1', plotId: plot.id, index: 0, character: pj(RANGOS[2].xp) });
    expect(q.error).toBeNull();
    expect(q.cost).toBe(costeMejora(Math.round(b.cost * (Number(plot.costMult) || 1)), 2));
    const r = startUpgrade(w, ctx, { charId: 'pj1', plotId: plot.id, index: 0, character: pj(RANGOS[2].xp), here: plot.location });
    expect(r.error).toBeUndefined();
    const works = r.world.estate.properties[plot.id].works;
    expect(works).toMatchObject({ buildingId: 'establo', mejora: 0, nivel: 2 });
    // La mejora no ocupa otra parcela y se puede acelerar como cualquier obra.
    expect(usedParcelas(ctx, r.world.estate.properties[plot.id])).toBe(usedParcelas(ctx, w.estate.properties[plot.id]));
    expect(workOnWorks(r.world, ctx, { charId: 'pj1', plotId: plot.id, quitar: 1, exito: true }).world.estate.properties[plot.id].works.ends).toBe(works.ends - 1);
    const fin = advanceDays(r.world, ctx, works.ends - r.world.day).world;
    const prop = fin.estate.properties[plot.id];
    expect(prop.works).toBeNull();
    expect(prop.buildings).toEqual(['establo', 'almacen']);
    expect(prop.niveles).toEqual([2, 1]);
    expect(effectsOf(ctx, prop, plot).corral).toBe(CONS.mejoras.terrenos.establo.lugares);
  });
  it('el Ganadero cuenta los lugares de más del Establo mejorado', () => {
    const c = createCharacter();
    const base = perfilGanadero(c, computeSheet(c), { establos: 1 }).lugares;
    expect(perfilGanadero(c, computeSheet(c), { establos: 1, corralExtra: 10 }).lugares).toBe(base + 10);
  });
});

describe('mejorar edificios de las Alianzas', () => {
  it('el presupuesto del cliente es el del servidor (Casa familiar, piso 1: 20 000 pc a nivel 2)', () => {
    const q = presupuestoMejora(EDIFICIOS.casa, { floor: 1, seguridad: '3' }, 2);
    expect(q.total).toBe(20000);
    expect(presupuestoMejora(EDIFICIOS.pozo, { floor: 1 }, 2)).toBeNull();
  });
  it('una mejora en marcha se ve como tal y el edificio sigue terminado', () => {
    expect(estadoDe({ state: 'operativa', mejora: { nivel: 2, ends: 9 } }, 5)).toMatchObject({ mejora: true, obra: false, left: 4 });
    expect(estadoDe({ state: 'operativa', nivel: 3 }, 5).label).toMatch(/nivel 3/);
  });
  it('la migración usa los mismos números que construccion.json', () => {
    const sql = readFileSync(join(process.cwd(), '../supabase/migrations/20261220000000_construccion_alianzas.sql'), 'utf8');
    const r = JSON.parse(/select '(\{[^']+\})'::jsonb/.exec(sql)[1]);
    const M = CONS.mejoras;
    expect(r).toMatchObject({ max: M.max, coste: M.coste, dias: M.dias, contenedor: M.alianzas.contenedor, poblacion: M.alianzas.poblacion,
      tope: CONS.obras.tope, porPjDia: CONS.obras.porPjDia, calidadCada: CONS.obras.calidadCada });
    // El servidor es un rango más flexible (el de origen da uno más): XP del rango anterior.
    expect(r.xpNivel).toEqual(M.maestria.map((i) => RANGOS[i - 1].xp));
  });
});
