// AgSt 1.72: población y acontecimientos de las Alianzas.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  catalogoPoblacionServidor, salarioDe, rangoProduccion, balanceMes, cupos, candidato, modoPoblacion, puedeResolver,
  eventoDe, efectosDe, eventoTirado, textoEfecto, TABLA_EVENTOS, OFICIOS, REPUTACIONES,
} from '../src/domain/alianzas/poblacion.js';
import { impuestoMensualCp } from '../src/domain/alianzas/alianza.js';

const SQL = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261206000000_alianzas_poblacion.sql'), 'utf8');
const money = (cp) => `${cp / 100} po`;

describe('catálogo', () => {
  it('el servidor tiene una copia exacta (2.76: la vigente está en la migración 20261227)', () => {
    const vigente = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261227000000_trabajadores.sql'), 'utf8');
    const m = /function agarias\.people_catalog\(\)[\s\S]*?\$cat\$(.*?)\$cat\$/s.exec(vigente);
    expect(JSON.parse(m[1])).toEqual(catalogoPoblacionServidor());
  });
  it('la tabla d20 cubre del 1 al 20 sin huecos y cada evento tiene los tres resultados', () => {
    for (let d = 1; d <= 20; d += 1) expect(TABLA_EVENTOS.filter((e) => d >= e.min && d <= e.max)).toHaveLength(1);
    for (const e of TABLA_EVENTOS) expect(Object.keys(e.efectos).sort()).toEqual(['exito', 'fracaso', 'parcial']);
  });
  it('la migración trae tablas, funciones y la propuesta «poblacion»', () => {
    expect(SQL).toMatch(/create table if not exists agarias\.alliance_people/);
    expect(SQL).toMatch(/create table if not exists agarias\.alliance_events/);
    expect(SQL).toMatch(/'obra','poblacion'/);
    expect(SQL).toMatch(/kind = 'poblacion'/);
    expect(REPUTACIONES).toEqual(['hostil', 'mala', 'neutral', 'buena', 'excelente']);
  });
});

describe('salarios y cuentas', () => {
  it('salario por experiencia; los contratados cobran ×1,5', () => {
    expect(salarioDe('recluta', 'oficial')).toBe(2500);
    expect(salarioDe('contratado', 'novato')).toBe(1500);
    expect(salarioDe('contratado', 'maestro')).toBe(9000);
  });
  it('producción entre ×0,8 y ×1,7 (techo); los oficios que no producen, 0', () => {
    expect(rangoProduccion({ kind: 'recluta', oficio: 'herrero', salaryCp: 2500 })).toEqual({ min: 2000, max: 4250 });
    // 2.76: el minero ya no da dinero: deja materiales cada día en el almacén.
    expect(rangoProduccion({ kind: 'recluta', oficio: 'minero', salaryCp: 2500 })).toEqual({ min: 0, max: 0 });
    expect(rangoProduccion({ kind: 'recluta', oficio: 'guardia', salaryCp: 2500 })).toEqual({ min: 0, max: 0 });
    expect(rangoProduccion({ kind: 'pnj', salaryCp: 5000 })).toEqual({ min: 0, max: 0 });
  });
  it('balance del mes', () => {
    const b = balanceMes({ taxCp: 200, people: [{ kind: 'recluta', oficio: 'herrero', salaryCp: 2500 }, { kind: 'contratado', oficio: 'guardia', salaryCp: 1500 }, { kind: 'habitante', count: 4, salaryCp: 0 }] });
    expect(b).toMatchObject({ impuestos: 200, prodMin: 2000, prodMax: 4250, salarios: 4000, netoMin: -1800, netoMax: 450 });
  });
  it('impuestos: 0,5 po por habitante con reputación neutral (como el servidor)', () => {
    expect(impuestoMensualCp(4, 'neutral')).toBe(200);
  });
  it('cupos del nivel', () => {
    const c = cupos(2, [{ kind: 'recluta' }, { kind: 'pnj', guardian: true }, { kind: 'pnj' }]);
    expect(c).toEqual({ reclutas: { usados: 1, max: 5 }, guardianes: { usados: 1, max: 2 } });
  });
  it('candidato al azar con oficio válido', () => {
    const c = candidato(() => 0.3);
    expect(c.name).toMatch(/\S+ \S+/);
    expect(OFICIOS[c.oficio]).toBeTruthy();
    expect(c.exp).toBe('novato');
  });
});

describe('permisos', () => {
  const lider = { government: 'lider', members: [{ pcId: 'l', role: 'lider' }, { pcId: 'a', role: 'admin' }, { pcId: 'm', role: 'miembro' }] };
  it('reclutar: Líder y administradores; en Mesa redonda, se propone', () => {
    expect(modoPoblacion(lider, 'a')).toBe('directo');
    expect(modoPoblacion(lider, 'm')).toBeNull();
    expect(modoPoblacion({ ...lider, government: 'mesa' }, 'm')).toBe('propuesta');
  });
  it('resolver: el DM; las decisiones de la Alianza, también Líder y administradores', () => {
    const llegada = { decide: 'alianza', status: 'abierto' };
    expect(puedeResolver(lider, 'a', llegada)).toBe(true);
    expect(puedeResolver(lider, 'm', llegada)).toBe(false);
    expect(puedeResolver(lider, 'l', { decide: 'dm', status: 'abierto' })).toBe(false);
    expect(puedeResolver(lider, null, { decide: 'dm', status: 'oculto' }, { esDm: true })).toBe(true);
    expect(puedeResolver(lider, null, { decide: 'dm', status: 'resuelto' }, { esDm: true })).toBe(false);
  });
});

describe('eventos', () => {
  it('los efectos con «escala» se multiplican por el nivel; en pc', () => {
    const e = eventoDe(8);
    expect(e.id).toBe('mercader');
    expect(efectosDe(e, 3).exito.tesoroCp).toBe(30 * 3 * 100);
    expect(eventoTirado(20, 1)).toMatchObject({ kind: 'heroe', decide: 'dm' });
  });
  it('texto de un efecto', () => {
    expect(textoEfecto({ tesoroCp: -2000, habitantes: 2, reputacion: 1 }, money)).toBe('−20 po del Tesoro · +2 habitantes · reputación ↑');
    expect(textoEfecto({}, money)).toBe('Sin efectos.');
  });
});
