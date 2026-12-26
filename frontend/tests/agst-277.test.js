// AgSt 2.77: misiones principales por piso. Sin cumplirlas no se sube al
// piso siguiente; los pasos van en orden; las puertas piden materiales que
// el grupo entrega (y se gastan).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { createWorld } from '../src/domain/shop/simulation.js';
import { buildShopContext } from '../src/services/shop.js';
import * as floors from '../src/domain/shop/floors.js';
import * as mp from '../src/domain/shop/misiones-principales.js';
import { catalogoMateriales } from '../src/domain/shop/misiones-materiales.js';

const ctx = buildShopContext();
const mundo = () => floors.setFloor(createWorld(ctx, { seed: 'agst277', warmupDays: 0 }), ctx, 1).world;
const MISION = {
  titulo: 'El Lobo de élite',
  descripcion: 'Bruna quiere la cabeza del lobo que diezma su rebaño.',
  pasos: [
    { tipo: 'derrotar', texto: 'Cazar al Lobo de élite', criatura: 'Lobo', npc: 'Bruna' },
    { tipo: 'materiales', texto: 'La puerta del jefe pide', materiales: [{ nombre: 'Hierro (Común)', ref: 'oficio-mineria-hierro-comun', n: 5 }, { nombre: 'Colmillos de carroñero', n: 2 }] },
    { tipo: 'jefe', texto: 'Vencer al Guardián', criatura: 'Cuerpo grande de Sobek' },
  ],
};
function pj(items) {
  const c = createCharacter();
  c.identity.name = 'Ana';
  c.equipment.items = items;
  return c;
}

describe('definir', () => {
  it('pide título y pasos; limpia lo raro', () => {
    expect(mp.guardarMision(mundo(), { piso: 1, mision: { titulo: '', pasos: [] } }).error).toMatch(/título/);
    expect(mp.guardarMision(mundo(), { piso: 1, mision: { titulo: 'X', pasos: [{ tipo: 'materiales', materiales: [] , texto: 'Puerta' }] } }).error).toMatch(/no pide ningún material/);
    const r = mp.guardarMision(mundo(), { piso: 1, mision: MISION });
    expect(r.error).toBeUndefined();
    const [m] = mp.misionesDePiso(r.world, 1);
    expect(m.pasos.map((p) => p.tipo)).toEqual(['derrotar', 'materiales', 'jefe']);
    expect(m.pasos[1].materiales.map((x) => x.clave)).toEqual(['ref:oficio-mineria-hierro-comun', 'n:colmillos de carroñero']);
  });
});

describe('subir de piso', () => {
  it('sin cumplirlas no se sube (salvo forzando); sin misiones, sí', () => {
    let w = mundo();
    expect(floors.setFloor(w, ctx, 2).error).toBeUndefined();
    w = mp.guardarMision(w, { piso: 1, mision: MISION }).world;
    const r = floors.setFloor(w, ctx, 2);
    expect(r.error).toMatch(/El Lobo de élite/);
    expect(r.bloqueado.piso).toBe(1);
    expect(floors.setFloor(w, ctx, 2, { forzar: true }).error).toBeUndefined();
    expect(floors.setFloor(w, ctx, 1).error).toBeUndefined(); // bajar o quedarse, siempre
  });
  it('de punta a punta: derrotar, entregar en la puerta, jefe y subir', () => {
    let w = mp.guardarMision(mundo(), { piso: 1, mision: MISION }).world;
    const m = mp.misionesDePiso(w, 1)[0];
    const [p1, p2, p3] = m.pasos;
    let c = pj([{ name: 'Hierro (Común)', quantity: 3, ref: 'oficio-mineria-hierro-comun' }, { name: 'Colmillos de carroñero', quantity: 4 }]);
    // La puerta está cerrada hasta cazar al lobo.
    expect(mp.entregarMateriales(w, { piso: 1, misionId: m.id, pasoId: p2.id, character: c }).error).toMatch(/anteriores/);
    expect(mp.marcarPaso(w, { piso: 1, misionId: m.id, pasoId: p2.id }).error).toMatch(/entregando/);
    w = mp.marcarPaso(w, { piso: 1, misionId: m.id, pasoId: p1.id }).world;
    let r = mp.entregarMateriales(w, { piso: 1, misionId: m.id, pasoId: p2.id, character: c, quien: 'Ana' });
    expect(r.error).toBeUndefined();
    expect(r.result.completo).toBe(false);
    expect(r.result.lineas).toEqual([{ nombre: 'Hierro (Común)', n: 3 }, { nombre: 'Colmillos de carroñero', n: 2 }]);
    // Se gastó: no queda hierro y quedan 2 colmillos.
    expect(r.character.equipment.items).toEqual([{ name: 'Colmillos de carroñero', quantity: 2 }]);
    w = r.world; c = r.character;
    expect(mp.entregarMateriales(w, { piso: 1, misionId: m.id, pasoId: p2.id, character: c }).error).toMatch(/No llevas/);
    const otro = pj([{ name: 'hierro (común)', quantity: 9, ref: 'oficio-mineria-hierro-comun' }]);
    r = mp.entregarMateriales(w, { piso: 1, misionId: m.id, pasoId: p2.id, character: otro });
    expect(r.result.completo).toBe(true);
    expect(r.character.equipment.items[0].quantity).toBe(7); // sólo lo que faltaba
    w = r.world;
    expect(mp.estadoMision(w, mp.misionesDePiso(w, 1)[0]).actual.paso.id).toBe(p3.id);
    expect(floors.setFloor(w, ctx, 2).error).toMatch(/Faltan/);
    w = mp.marcarPaso(w, { piso: 1, misionId: m.id, pasoId: p3.id }).world;
    expect(mp.pisoSuperado(w, 1)).toEqual({ ok: true, faltan: [] });
    expect(floors.setFloor(w, ctx, 2).error).toBeUndefined();
  });
  it('borrar una misión borra lo entregado', () => {
    let w = mp.guardarMision(mundo(), { piso: 1, mision: MISION }).world;
    const m = mp.misionesDePiso(w, 1)[0];
    w = mp.marcarPaso(w, { piso: 1, misionId: m.id, pasoId: m.pasos[0].id }).world;
    w = mp.entregarMateriales(w, { piso: 1, misionId: m.id, pasoId: m.pasos[1].id, character: pj([{ name: 'Colmillos de carroñero', quantity: 1 }]) }).world;
    expect(w.entregas[m.id]).toBeTruthy();
    w = mp.borrarMision(w, { piso: 1, misionId: m.id }).world;
    expect(w.entregas[m.id]).toBeUndefined();
    expect(w.progress.misiones[1]).toBeUndefined();
  });
});

describe('materiales', () => {
  it('los de Oficio dicen en qué pisos se consiguen; el botín, quién lo suelta', () => {
    const cat = catalogoMateriales(3);
    const hierro = cat.find((m) => m.ref === 'oficio-mineria-hierro-comun');
    expect(hierro.origen).toMatch(/^Minería · /);
    const colmillos = cat.find((m) => m.nombre === 'Colmillos de carroñero');
    expect(colmillos.origen).toMatch(/Carroñero de Sobek/);
  });
});
