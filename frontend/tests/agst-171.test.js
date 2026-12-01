// AgSt 1.71: construir en los terrenos de las Alianzas (huella, caminos, presupuesto).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATALOGO, EDIFICIOS, ESPECIALES, catalogoServidor, rejillaDe, dims, celdasDe, puertaDe, encaja, primerHueco,
  accesos, trazarCaminos, limpiarCaminos, presupuesto, pisoMult, limiteDe, existenciasDe, estadoDe, modoObra, modoDerribo,
} from '../src/domain/alianzas/mapa.js';
import { CONTENEDORES } from '../src/domain/alianzas/casillas.js';

const SQL = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261205000000_alianzas_construcciones.sql'), 'utf8');

const lay = (extra = {}) => ({ cols: 10, rows: 10, entrance: [5, 9], blocked: [], roads: [], buildings: [], ...extra });
const casa = (x, y, rot = 0, uid = 'c1') => ({ uid, id: 'casa', x, y, rot, w: 4, h: 5, state: 'operativa' });

describe('catálogo', () => {
  it('el servidor tiene una copia exacta (si falla: regenera el bloque CATALOGO de la migración 20261205)', () => {
    const m = /\$cat\$(.*)\$cat\$/s.exec(SQL);
    expect(m).toBeTruthy();
    expect(JSON.parse(m[1])).toEqual(catalogoServidor());
  });
  it('cada edificio cabe en algún terreno, sus inventarios existen y las ruinas apuntan a edificios', () => {
    const big = rejillaDe('enorme');
    for (const b of CATALOGO.edificios) {
      expect(b.ancho <= big[0] && b.largo <= big[1]).toBe(true);
      if (b.contenedor) expect(CONTENEDORES[b.contenedor]).toBeTruthy();
      for (const mat of b.materiales) expect(mat.cp).toBeGreaterThan(0);
    }
    for (const e of Object.values(ESPECIALES)) expect(EDIFICIOS[e.edificio]).toBeTruthy();
    expect(SQL).toMatch(/kind in \('retiro','dinero','editor','texto','terreno','obra'\)/);
  });
});

describe('huella y encaje', () => {
  it('girar cambia ancho y largo, y la puerta gira con el edificio', () => {
    expect(dims(casa(0, 0))).toEqual({ w: 4, h: 5 });
    expect(dims(casa(0, 0, 90))).toEqual({ w: 5, h: 4 });
    expect(celdasDe(casa(1, 1))).toHaveLength(20);
    expect(puertaDe(casa(0, 0))).toEqual([2, 5]);
    expect(puertaDe(casa(0, 0, 90))).toEqual([5, 2]);
    expect(puertaDe(casa(2, 2, 180))).toEqual([4, 1]);
    expect(puertaDe(casa(2, 2, 270))).toEqual([1, 4]);
  });
  it('no pisa otro edificio, rocas, la entrada ni se sale; los caminos sí se pisan', () => {
    const l = lay({ buildings: [casa(0, 0)], blocked: [[9, 0]], roads: [[6, 0]] });
    expect(encaja(l, casa(2, 0, 0, 'x')).ok).toBe(false);
    expect(encaja(l, casa(4, 0, 0, 'x')).ok).toBe(true);
    expect(encaja(l, casa(6, 0, 0, 'x')).motivo).toMatch(/rocas/);
    expect(encaja(l, casa(7, 2, 0, 'x')).motivo).toMatch(/Se sale/);
    expect(encaja(l, casa(4, 5, 0, 'x')).motivo).toMatch(/entrada/);
    expect(encaja(l, casa(0, 0), { ignorar: 'c1' }).ok).toBe(true);
  });
  it('primer hueco: cerca de la entrada y sin chocar', () => {
    const l = lay({ buildings: [casa(0, 0)] });
    const spot = primerHueco(l, EDIFICIOS.almacen);
    expect(encaja(l, { ...spot, w: 4, h: 4 }).ok).toBe(true);
    expect(primerHueco(lay({ cols: 3, rows: 3, entrance: [1, 2] }), EDIFICIOS.mansion)).toBeNull();
  });
});

describe('caminos', () => {
  it('sin camino no hay acceso; trazar lo conecta con la entrada y no pisa nada', () => {
    const l = lay({ buildings: [casa(0, 0)], blocked: [[2, 6]] });
    expect(accesos(l).get('c1')).toBe(false);
    const r = trazarCaminos(l);
    expect(r.sinRuta).toEqual([]);
    const l2 = { ...l, roads: r.roads };
    expect(accesos(l2).get('c1')).toBe(true);
    expect(r.roads.some(([x, y]) => x === 2 && y === 6)).toBe(false);
    expect(r.roads.some(([x, y]) => x === 5 && y === 9)).toBe(false);
  });
  it('avisa si una puerta queda tapada', () => {
    const l = lay({ buildings: [casa(0, 0), { uid: 'p', id: 'pozo', x: 2, y: 5, rot: 0, w: 1, h: 1, state: 'operativa' }] });
    expect(trazarCaminos(l).sinRuta).toContain('c1');
  });
  it('limpia los caminos que quedaron debajo de un edificio', () => {
    expect(limpiarCaminos(lay({ buildings: [casa(0, 0)], roads: [[1, 1], [6, 6]] }))).toEqual([[6, 6]]);
  });
});

describe('presupuesto (igual que el servidor)', () => {
  it('almacén en el piso 2 con todos los pinos de la Alianza', () => {
    const q = presupuesto(EDIFICIOS.almacen, { floor: 2, seguridad: 4 }, { existencias: { 'lenador|pino': 30 } });
    expect(pisoMult(2)).toBe(1.06);
    expect(q).toMatchObject({ base: 15900, materialesCp: 0, total: 15900, dias: 5 });
  });
  it('reparar las ruinas: 40 % de la obra, la mitad de materiales, días × 0,6', () => {
    const q = presupuesto(EDIFICIOS.casa, { floor: 2, seguridad: 4 }, { especial: 'ruinas', existencias: { 'lenador|pino': 5 } });
    expect(q.total).toBe(16960 + 795 + 795 + 1272);
    expect(q.dias).toBe(7);
  });
  it('sin usar materiales se compran todos; el peligro alarga la obra', () => {
    const q = presupuesto(EDIFICIOS.almacen, { floor: 1, seguridad: 1 }, { existencias: { 'lenador|pino': 99 }, usar: false });
    expect(q.total).toBe(15000 + 25 * 75);
    expect(q.dias).toBe(Math.round(5 * 1.75));
  });
  it('cuenta los materiales de los inventarios de la Alianza', () => {
    const cs = [
      { allianceId: 'a', stacks: [{ item: { ref: 'oficio-lenador-pino-comun' }, qty: 3 }, { item: { ref: 'oficio-lenador-pino-fina' }, qty: 2 }, { item: { ref: 'otra-cosa' }, qty: 9 }] },
      { allianceId: 'b', stacks: [{ item: { ref: 'oficio-lenador-pino-comun' }, qty: 50 }] },
    ];
    expect(existenciasDe(cs, 'a')).toEqual({ 'lenador|pino': 5 });
  });
});

describe('límites y permisos', () => {
  it('una sola Sede por terreno y máximo por edificio', () => {
    const l = lay({ buildings: [{ uid: 's', id: 'sede-civil', x: 0, y: 0, rot: 0, w: 6, h: 6, state: 'obra' }] });
    expect(limiteDe(l, EDIFICIOS['sede-militar'])).toMatch(/una Sede/);
    expect(limiteDe(l, EDIFICIOS['sede-civil'])).toBeTruthy();
    expect(limiteDe(lay(), EDIFICIOS['sede-civil'])).toBeNull();
    expect(limiteDe(lay({ buildings: [{ ...casa(0, 0), state: 'ruina' }] }), { ...EDIFICIOS.casa, max: 1 })).toBeNull();
  });
  it('quién construye, quién derriba', () => {
    const lider = { government: 'lider', members: [{ pcId: 'l', role: 'lider' }, { pcId: 'a', role: 'admin' }, { pcId: 'm', role: 'miembro' }] };
    expect(modoObra(lider, 'a')).toBe('directo');
    expect(modoObra(lider, 'm')).toBeNull();
    expect(modoDerribo(lider, 'a')).toBeNull();
    expect(modoDerribo(lider, 'l')).toBe('directo');
    expect(modoObra({ ...lider, government: 'mesa' }, 'm')).toBe('propuesta');
    expect(modoObra(lider, 'x', { esDm: true })).toBe('directo');
  });
  it('estado de la obra con los días que faltan', () => {
    expect(estadoDe({ state: 'obra', ends: 15 }, 12)).toMatchObject({ obra: true, left: 3 });
    expect(estadoDe({ state: 'ruina' }, 1).label).toMatch(/ruinas/);
  });
});
