// AgSt 2.23: vendedores de materiales; Tipo de los objetos; Forja · Modificar; celdas de energía.
import { describe, it, expect } from 'vitest';
import { createCharacter, createItem, createWeapon, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { DEF as MINERIA } from '../src/domain/oficios/mineria/datos.js';
import { recargo, precioVenta, catalogoVendedor, comprarMaterial } from '../src/domain/oficios/core/vendedores.js';
import { contenidoDe } from '../src/domain/oficios/core/recompensas.js';
import { coinsInCp } from '../src/domain/money.js';
import { municionEnInventario, disparar, disponiblesPara, esMunicionDe } from '../src/domain/armas.js';
import { categoriaDe, esArma, iconoDe } from '../src/domain/inventory.js';
import { crearCelda, cargaDe, alcanzaPara, opcionesRecarga, recargarCelda, NIVELES, cargasPorDisparo } from '../src/domain/celdas.js';
import { modificables, opcionesModificar, modificar, calidadArma } from '../src/domain/oficios/forja/modificar.js';
import { dmGiveCatalogItem } from '../src/domain/campaign-play.js';

function pj(gp = 100) {
  const c = createCharacter();
  c.identity.name = 'Ana';
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  c.equipment.coins.gp = gp;
  return c;
}
const vuelta = (c) => parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;

describe('vendedor de materiales (2.23)', () => {
  it('cobra la tabla × 1,3 a 1,4 según calidad y rareza', () => {
    expect(recargo(MINERIA, 'hierro', 'comun')).toBe(1.3);
    expect(recargo(MINERIA, 'hierro', 'excepcional')).toBeGreaterThan(1.3);
    for (const g of catalogoVendedor(MINERIA).grupos) {
      for (const r of g.recursos) {
        for (const q of ['comun', 'fina', 'excepcional']) {
          const k = recargo(MINERIA, r.id, q);
          expect(k).toBeGreaterThanOrEqual(1.3);
          expect(k).toBeLessThanOrEqual(1.4);
        }
      }
    }
    expect(precioVenta(MINERIA, 'hierro', 'comun')).toBe(Math.round(MINERIA.valorCp('hierro', 'comun') * 1.3));
  });
  it('vende directo a la bolsa, cobra, y respeta el lugar', () => {
    const c = pj();
    const r = comprarMaterial(c, { oficio: 'mineria', def: MINERIA, recurso: 'hierro', calidad: 'comun', n: 10 });
    expect(r.error).toBeUndefined();
    expect(contenidoDe(r.character, 'mineria')['hierro|comun']).toBe(10);
    expect(coinsInCp(c.equipment.coins) - coinsInCp(r.character.equipment.coins)).toBe(r.totalCp);
    expect(comprarMaterial(pj(0), { oficio: 'mineria', def: MINERIA, recurso: 'hierro', calidad: 'comun', n: 10 }).error).toMatch(/Cuesta/);
    const muchos = comprarMaterial(pj(1_000_000), { oficio: 'mineria', def: MINERIA, recurso: 'hierro', calidad: 'comun', n: 100_000 });
    expect(muchos.falto).toBeGreaterThan(0);
  });
});

describe('Tipo de los objetos (2.23)', () => {
  it('«Mack bullet» de tipo «Balas de plomo» es munición de pistola', () => {
    const c = pj();
    c.equipment.items.push(createItem({ name: 'Mack bullet', quantity: 12, tipo: 'Balas de plomo' }));
    c.equipment.weapons = [createWeapon({ name: 'Pistola', props: 'Munición (30/90), carga', ref: 'pistola' })];
    expect(municionEnInventario(c, 'balas').total).toBe(12);
    expect(disparar(c, 0).ok).toBe(true);
    expect(c.equipment.items[0].quantity).toBe(11);
    expect(categoriaDe(c.equipment.items[0])).toBe('municion');
    expect(esArma(c.equipment.items[0])).toBe(false);
    expect(iconoDe(c.equipment.items[0])).toBe('🎯');
    expect(vuelta(c).equipment.items[0].tipo).toBe('Balas de plomo');
    expect(esMunicionDe({ name: 'Balas', ref: 'balas-plomo' }, 'balas')).toBe(true);
  });
});

describe('celdas de energía (2.23)', () => {
  it('cinco niveles, de básica a nuclear, con más cargas cada uno', () => {
    expect(NIVELES.map((n) => n.id)).toEqual(['basica', 'mediana', 'grande', 'gigante', 'nuclear']);
    for (let i = 1; i < NIVELES.length; i += 1) expect(NIVELES[i].cargas).toBeGreaterThan(NIVELES[i - 1].cargas);
  });
  it('el contador dice para cuánto alcanza; apilar una nueva suma carga llena', () => {
    const it = crearCelda('mediana');
    expect(cargaDe(it)).toMatchObject({ cargas: 60, max: 60, pct: 100 });
    const a = Object.fromEntries(alcanzaPara(60).map((x) => [x.id, x.cuantos]));
    expect(a['pistola-laser']).toBe(60);
    expect(a.armadura).toBe(7);
    it.celda.gastadas = 50;
    it.quantity = 2;
    expect(cargaDe(it).cargas).toBe(70);
  });
  it('las armas futuristas gastan cargas por disparo; las celdas viejas siguen valiendo un disparo', () => {
    const c = pj();
    c.equipment.items.push(crearCelda('basica'), createItem({ name: 'Celda de energía', quantity: 2, ref: 'fuego-celda-energia' }));
    c.equipment.weapons = [createWeapon({ name: 'Rifle láser', props: 'Munición (100/300), recarga (30 disparos), a dos manos', ref: 'fuego-rifle-laser' })];
    expect(cargasPorDisparo(c.equipment.weapons[0])).toBe(2);
    expect(disponiblesPara(c, c.equipment.weapons[0])).toBe(10 + 2);
    expect(disparar(c, 0, 3).ok).toBe(true);
    expect(cargaDe(c.equipment.items[0]).cargas).toBe(14);
    expect(c.equipment.items[1].quantity).toBe(2);
  });
  it('se recarga pagando; la nuclear no', () => {
    const c = pj(100);
    const it = crearCelda('basica');
    it.celda.gastadas = 20;
    c.equipment.items.push(it);
    const r = recargarCelda(c, 0, 'pagar');
    expect(r.error).toBeUndefined();
    expect(cargaDe(r.character.equipment.items[0]).cargas).toBe(20);
    const n = pj();
    const nu = crearCelda('nuclear');
    nu.celda.gastadas = 5;
    n.equipment.items.push(nu);
    expect(opcionesRecarga(n, 0)[0].ok).toBe(false);
  });
  it('sobreviven a la validación y el DM las puede dar', () => {
    const c = pj();
    const it = crearCelda('grande');
    it.celda.gastadas = 30;
    c.equipment.items.push(it);
    expect(cargaDe(vuelta(c).equipment.items[0]).cargas).toBe(170);
    const r = dmGiveCatalogItem(pj(), 'fuego:celda-gigante', { quantity: 1 });
    expect(cargaDe(r.character.equipment.items.at(-1))).toMatchObject({ cargas: 1000 });
  });
});

describe('Forja · Modificar (2.23)', () => {
  function herrero() {
    const c = pj(500);
    c.equipment.items.push(createItem({ name: 'Espada larga', quantity: 2, ref: 'espada-larga', weight: 3, valueCp: 1500 }));
    c.oficios = { ...(c.oficios ?? {}), bolsas: { mineria: { contenido: { 'hierro|comun': 30, 'mithril|comun': 10 } }, caza: { contenido: { 'cuero|comun': 5 } } } };
    return c;
  }
  it('lista las armas del inventario con su calidad, material y mejoras', () => {
    const m = modificables(herrero());
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ limite: 1, danada: false });
    expect(m[0].calidad.id).toBe('comun');
    const ops = opcionesModificar(herrero(), 0).map((o) => o.id);
    expect(ops).toContain('subir');
    expect(ops).toContain('mejora:afilado');
    expect(ops).not.toContain('mejora:mira'); // cuerpo a cuerpo
    expect(ops.some((o) => o.startsWith('material:'))).toBe(true);
  });
  it('subir la calidad separa una de la pila, gasta metal y recalcula valor', () => {
    const r = modificar(herrero(), { index: 0, opcion: 'subir', bono: 40, seed: 's' });
    expect(r.exito).toBe(true);
    const [a, b] = r.character.equipment.items;
    expect([a.quantity, b.quantity]).toEqual([1, 1]);
    expect(calidadArma(b)).toBe('bueno');
    expect(b.valueCp).toBe(2250);
    expect(contenidoDe(r.character, 'mineria')['hierro|comun']).toBe(26); // común → bueno: 2 × 2
    expect(vuelta(r.character).equipment.items[1].mod.calidad).toBe('bueno');
  });
  it('las mejoras suman al arma sin duplicarse y tienen límite según la calidad', () => {
    let c = modificar(herrero(), { index: 0, opcion: 'mejora:afilado', bono: 40, seed: 'a' }).character;
    const it = c.equipment.items[1];
    expect(it.arma.damage).toMatch(/\+1$/);
    expect(opcionesModificar(c, 1).find((o) => o.id === 'mejora:contrapeso').ok).toBe(false);
    c = modificar(c, { index: 1, opcion: 'subir', bono: 40, seed: 'b' }).character;
    const r = modificar(c, { index: 1, opcion: 'mejora:contrapeso', bono: 40, seed: 'c' });
    expect(r.exito).toBe(true);
    const w = r.character.equipment.items[1];
    expect(w.arma.attackBonus).toMatch(/\+1 \(modificada\)/);
    expect(w.arma.damage.match(/\+1/g)).toHaveLength(1);
  });
  it('rehacerla en mithril cambia el peso; fallar por mucho la mella y se repara', () => {
    const r = modificar(herrero(), { index: 0, opcion: 'material:mineria:mithril', bono: 40, seed: 'm' });
    expect(r.exito).toBe(true);
    expect(r.character.equipment.items[1].weight).toBeLessThan(3);
    const mal = modificar(herrero(), { index: 0, opcion: 'subir', bono: -40, seed: 'x' });
    expect(mal.exito).toBe(false);
    const mella = mal.character.equipment.items[1];
    expect(mella.wear).toBe(1);
    expect(opcionesModificar(mal.character, 1).some((o) => o.id === 'reparar')).toBe(true);
    const ok = modificar(mal.character, { index: 1, opcion: 'reparar', bono: 40, seed: 'r' });
    expect(ok.character.equipment.items[1].wear).toBeUndefined();
  });
});
