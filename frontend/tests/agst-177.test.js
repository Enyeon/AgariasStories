// AgSt 1.77: Fase 11 (los 10 casos de punta a punta). Arreglos que aparecieron al probar.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');

describe('caso 7: una casa recién terminada ya da viviendas en la misma visita', () => {
  it('las cuentas del mes terminan antes las obras (servidor)', () => {
    const sql = read('../../supabase/migrations/20261209000000_alianzas_casos.sql');
    const fn = sql.slice(sql.indexOf('create or replace function agarias.people_settle'));
    expect(fn.indexOf('agarias.site_settle(camp, l.plot_id)')).toBeGreaterThan(0);
    expect(fn.indexOf('agarias.site_settle(camp, l.plot_id)')).toBeLessThan(fn.indexOf('people_capacity'));
  });
  it('y la app carga los mapas antes que la población', () => {
    const src = read('../src/views/campaign-alianzas.js');
    expect(src.indexOf('store.sites = await alianzas.terrenos(id)')).toBeLessThan(src.indexOf('store.people = await alianzas.poblacion(id)'));
  });
});

describe('caso 1: el registro se actualiza tras cada movimiento', () => {
  it('cada carga sube la versión y el panel vuelve a pedir el registro', () => {
    const src = read('../src/views/campaign-alianzas.js');
    expect(src).toMatch(/store\.version \+= 1/);
    expect(src).toMatch(/ui\.ledgerVersion !== store\.version/);
  });
});

describe('caso 8 / 10: escribir una cantidad no se come el toque en «Retirar»', () => {
  it('la cantidad escrita sólo actualiza el resumen y el botón (sin redibujar la lista)', () => {
    const src = read('../src/views/campaign-inventario.js');
    expect(src).toMatch(/if \(t\.matches\('\[data-n\]'\)\) \{ setQty\(t\.dataset\.n, t\.value\); markRow\(t\.dataset\.n\); refresh\(\); \}/);
    expect(src).toMatch(/if \(painting\) return;/);
  });
});
