// AgSt 2.76: Reclutas, Contratados y empleados con oficio trabajan solos cada
// día que pasa, con jornada de 8 o 12 h (con cansancio) y las mismas reglas
// de obra que los jugadores.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { createWorld, advanceDays } from '../src/domain/shop/simulation.js';
import { cloneWorld } from '../src/domain/shop/state.js';
import { buildShopContext } from '../src/services/shop.js';
import * as estate from '../src/domain/shop/estate.js';
import * as staff from '../src/domain/shop/staff.js';
import { trabajarObrasDelDia, horasHoy, manosGranja } from '../src/domain/shop/trabajadores.js';
import { createRng } from '../src/domain/shop/rng.js';
import { catalogoTrabajoServidor, recursosDe, bloquesHoy, rindeAlDia, tipoTrabajo } from '../src/domain/alianzas/trabajo.js';
import { OFICIOS, rangoProduccion } from '../src/domain/alianzas/poblacion.js';
import { OFICIO_DEFS } from '../src/domain/shop/propios.js';

const SQL = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261227000000_trabajadores.sql'), 'utf8');
const ctx = buildShopContext();
const CHAR = 'pj-276';

describe('catálogo del servidor', () => {
  it('work_catalog es una copia exacta', () => {
    const m = /function agarias\.work_catalog\(\)[\s\S]*?\$cat\$(.*?)\$cat\$/s.exec(SQL);
    expect(JSON.parse(m[1])).toEqual(catalogoTrabajoServidor());
  });
  it('los recursos existen en sus Oficios', () => {
    for (const oficio of ['lenador', 'cantero', 'minero', 'granjero', 'pescador', 'cazador']) {
      const lista = recursosDe(oficio);
      expect(lista.length, oficio).toBeGreaterThan(0);
      for (const r of lista) {
        expect(r.valorCp, r.ref).toBeGreaterThan(0);
        expect(r.ref).toMatch(/^oficio-[a-z]+-[a-z0-9-]+-comun$/);
      }
    }
    expect(OFICIO_DEFS.mineria.recurso('hierro')).toBeTruthy();
  });
  it('la migración trae la jornada, el cansancio y la función para cambiarla', () => {
    expect(SQL).toMatch(/add column if not exists jornada int not null default 8/);
    expect(SQL).toMatch(/check \(jornada in \(8, 12\)\)/);
    expect(SQL).toMatch(/perform agarias\.work_settle\(camp, ally_id\);/);
    expect(SQL).toMatch(/create or replace function public\.alliance_person_shift/);
    expect(SQL).toMatch(/'jornada', p\.jornada, 'tiredUntil', p\.tired_until/);
  });
});

describe('Alianzas: oficios', () => {
  it('los recolectores dan materiales (no dinero); el constructor adelanta obras', () => {
    expect(tipoTrabajo('lenador')).toBe('recursos');
    expect(tipoTrabajo('constructor')).toBe('obras');
    expect(tipoTrabajo('herrero')).toBeNull();
    expect(OFICIOS.constructor.label).toBe('Constructor');
    expect(rangoProduccion({ kind: 'recluta', oficio: 'lenador', salaryCp: 1000 })).toEqual({ min: 0, max: 0 });
    expect(rangoProduccion({ kind: 'recluta', oficio: 'herrero', salaryCp: 1000 }).max).toBeGreaterThan(0);
  });
  it('bloques de 4 h: 8 h = 2, 12 h = 3, cansado = 1', () => {
    expect(bloquesHoy({ jornada: 8, tiredUntil: 0 }, 5)).toBe(2);
    expect(bloquesHoy({ jornada: 12, tiredUntil: 0 }, 5)).toBe(3);
    expect(bloquesHoy({ jornada: 12, tiredUntil: 5 }, 5)).toBe(1);
  });
  it('con 8 h rinde al mes lo mismo que el dinero de antes (salario × 1,25 de media)', () => {
    expect(rindeAlDia({ oficio: 'minero', salaryCp: 6000, jornada: 8 }) * 30).toBe(7500);
    expect(rindeAlDia({ oficio: 'minero', salaryCp: 6000, jornada: 12 })).toBeGreaterThan(rindeAlDia({ oficio: 'minero', salaryCp: 6000, jornada: 8 }));
  });
});

describe('empleados de los Terrenos', () => {
  const obra = (dias = 20) => ({ buildingId: 'casa', start: 0, ends: dias, quality: 'comun' });
  const rng = (k) => createRng('t276', k);
  it('un constructor trabaja solo: adelanta la obra con los límites de los jugadores', () => {
    const prop = { works: obra(20) };
    const e = { id: 's1', skill: 1, jornada: 8, sickUntil: 0 };
    for (let dia = 0; dia < 20; dia += 1) trabajarObrasDelDia(prop, [e], { dia, rng: rng(dia) });
    expect(prop.works.ayuda.quitados).toBeLessThanOrEqual(10); // la mitad de los días
    expect(prop.works.ayuda.quitados).toBeGreaterThan(0);
    expect(prop.works.ends).toBe(20 - prop.works.ayuda.quitados);
  });
  it('nunca más de 2 días por día y la obra termina como pronto al amanecer', () => {
    const prop = { works: obra(40) };
    const e = { id: 's1', skill: 1, jornada: 12, sickUntil: 0 };
    trabajarObrasDelDia(prop, [e], { dia: 0, rng: rng('x') });
    expect(prop.works.ayuda.porPj['staff:s1'].n).toBeLessThanOrEqual(2);
    const casi = { works: { ...obra(2), start: 0 } };
    trabajarObrasDelDia(casi, [e], { dia: 1, rng: rng('y') });
    expect(casi.works.ends).toBe(2);
  });
  it('enfermo no trabaja; cansado, 4 h; con 12 h puede cansarse', () => {
    expect(horasHoy({ sickUntil: 5, jornada: 8 }, 5)).toBe(0);
    expect(horasHoy({ sickUntil: 0, cansadoHasta: 5, jornada: 12 }, 5)).toBe(4);
    expect(horasHoy({ sickUntil: 0, jornada: 12 }, 5)).toBe(12);
    let cansado = 0;
    for (let dia = 0; dia < 200; dia += 1) {
      const e = { id: 's2', skill: 0.5, jornada: 12, sickUntil: 0 };
      trabajarObrasDelDia({ works: obra(400) }, [e], { dia, rng: rng(`c${dia}`) });
      if (e.cansadoHasta === dia + 1) cansado += 1;
    }
    expect(cansado).toBeGreaterThan(30);
    expect(cansado).toBeLessThan(120);
  });
  it('la granja rinde más con 12 h', () => {
    const g8 = manosGranja([{ id: 'g', skill: 0.5, jornada: 8, sickUntil: 0 }], 3);
    const g12 = manosGranja([{ id: 'g', skill: 0.5, jornada: 12, sickUntil: 0 }], 3);
    expect(g12).toBeGreaterThan(g8);
    expect(manosGranja([], 3)).toBe(0.5);
  });
  it('de punta a punta: con un constructor asignado la obra termina antes al pasar los días', () => {
    const hero = createCharacter();
    hero.equipment.coins = { cp: 0, sp: 0, gp: 20000, pp: 0 };
    let w = createWorld(ctx, { seed: 'agst276', warmupDays: 0 });
    w = estate.buyPlot(w, ctx, { charId: CHAR, plotId: 'plaza-patio', character: hero, here: 'plaza-mayor' }).world;
    const cand = staff.candidatesAt(w, ctx, 'plaza-mayor')[0];
    const res = staff.hireStaff(w, ctx, { charId: CHAR, candidateKey: cand.key, here: 'plaza-mayor' });
    w = cloneWorld(res.world);
    Object.assign(w.staff[res.result.staffId], { role: 'constructor', skill: 0.9, assignment: 'plaza-patio' });
    w = staff.updateTerms(w, ctx, { charId: CHAR, staffId: res.result.staffId, jornada: 12 }).world;
    expect(w.staff[res.result.staffId].jornada).toBe(12);
    const r = estate.startWorks(w, ctx, { charId: CHAR, plotId: 'plaza-patio', buildingId: 'posada', character: hero, here: 'plaza-mayor' });
    expect(r.error).toBeUndefined();
    const sinAyuda = r.world.estate.properties['plaza-patio'].works.ends;
    const after = advanceDays(r.world, ctx, 5);
    const works = after.world.estate.properties['plaza-patio'].works;
    expect(works.ends).toBeLessThan(sinAyuda);
    expect(after.report.some((x) => x.type === 'works-helped')).toBe(true);
  });
});
