// AgSt 2.68: evento «Piso Muerto» de Lord 100, la Clorofula y sus plantificados,
// los Grumbergir, y «Monstruos» pasa a llamarse «Bestiario».
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import D from '../src/data/bestiario/monstruos.json';
import { EVENTOS, eventoDePiso, bloqueoPorEvento, ponerEvento } from '../src/domain/lord100/eventos.js';
import { estadoPiso } from '../src/domain/lord100/torre.js';
import { botinDe } from '../src/domain/botin.js';

const C = D.criaturas;
const por = (id) => C.find((c) => c.id === id);

describe('Piso Muerto', () => {
  it('el DM lo activa y lo quita; queda en el registro del piso', () => {
    const w = { day: 12 };
    expect(ponerEvento(w, 7, 'piso-muerto').ok).toBe(true);
    expect(eventoDePiso(w.lord100, 7)).toMatchObject({ id: 'piso-muerto', desde: 12 });
    expect(w.lord100.log[0].texto).toMatch(/Piso Muerto/);
    expect(ponerEvento(w, 7, 'nada').error).toBeTruthy();
    expect(ponerEvento(w, 0, 'piso-muerto').error).toBeTruthy();
    ponerEvento(w, 7, null);
    expect(eventoDePiso(w.lord100, 7)).toBe(null);
    expect(w.lord100.log[0].texto).toMatch(/Termina/);
  });
  it('cierra el comercio y la producción del piso, sin tocar los demás', () => {
    const w = { day: 3 };
    ponerEvento(w, 5, 'piso-muerto');
    const e = estadoPiso(w, 5);
    expect(e.evento.nombre).toBe('Piso Muerto');
    expect(e.comercioCerrado).toMatch(/Piso Muerto/);
    expect(e.produccion).toBe(0);
    expect(estadoPiso(w, 6).comercioCerrado).toBe(null);
    expect(estadoPiso(w, 6).produccion).toBeGreaterThan(0);
  });
  it('no deja cazar, talar ni recolectar; la piedra y el barro siguen', () => {
    const w = { day: 1 };
    ponerEvento(w, 5, 'piso-muerto');
    for (const o of ['caza', 'lenador', 'recolector']) expect(bloqueoPorEvento(w.lord100, 5, o), o).toMatch(/Piso Muerto/);
    for (const o of ['mineria', 'cantera', 'alfareria']) expect(bloqueoPorEvento(w.lord100, 5, o), o).toBe('');
    expect(bloqueoPorEvento(w.lord100, 4, 'caza')).toBe('');
  });
  it('sus criaturas están en el Bestiario', () => {
    for (const c of EVENTOS['piso-muerto'].criaturas) expect(por(c.id)?.nombre, c.id).toBe(c.nombre);
  });
});

describe('criaturas nuevas', () => {
  const NUEVAS = ['clorofula', 'clorofula-antigua', 'aldeano-plantificado', 'lobo-plantificado', 'guardia-plantificado', 'oso-plantificado', 'ogro-plantificado',
    'enjambre-de-larvas-grumbergir', 'grumbergir-fase-1', 'grumbergir-ciego', 'grumbergir-colmena', 'grumbergir-bola', 'grumbergir-volador', 'grumbergir-fase-2', 'grumbergir-titan', 'grumbergir-fase-3', 'principe-grumbergir'];
  it('todas tienen su bloque completo, daño en sus acciones y botín', () => {
    for (const id of NUEVAS) {
      const c = por(id);
      expect(c, id).toBeTruthy();
      expect(c.origen).toBe('Agarias');
      for (const k of ['ca', 'pg', 'dadosPg', 'velocidad', 'vd', 'px']) expect(c[k], `${id}.${k}`).toBeTruthy();
      expect(c.acciones.some((a) => /\d+ \(\d+d\d+(\+\d+)?\) puntos de daño/.test(a.texto)), id).toBe(true);
      expect(botinDe(c), id).toHaveLength(5);
    }
  });
  it('la Clorofula se adapta y contagia por contacto; el fuego es su debilidad', () => {
    const c = por('clorofula');
    expect(c.rasgos.map((r) => r.nombre)).toEqual(expect.arrayContaining(['Se adapta', 'Contagio por contacto', 'El fuego no se aprende']));
    expect(c.vulnerabilidades).toBe('Fuego');
    expect(c.lore.find((l) => l.titulo === 'El contagio').texto).toMatch(/3 — Plantificación/);
    expect(por('aldeano-plantificado').variante.nombre).toMatch(/Plantificar/);
  });
  it('los Grumbergir: el fuego les hace daño hasta la Fase 2; la Fase 3 y el Príncipe no tienen debilidad', () => {
    for (const id of ['grumbergir-fase-1', 'grumbergir-fase-2', 'grumbergir-titan']) expect(por(id).vulnerabilidades, id).toMatch(/fuego/i);
    for (const id of ['grumbergir-fase-3', 'principe-grumbergir']) expect(por(id).vulnerabilidades, id).toBeUndefined();
    expect(por('principe-grumbergir').rasgos.some((r) => /pesadilla/i.test(r.texto))).toBe(true);
    expect(por('principe-grumbergir').vdNum).toBeGreaterThan(por('grumbergir-fase-3').vdNum);
  });
});

describe('Bestiario', () => {
  it('el menú dice «Bestiario» y /bestiario lleva al mismo sitio', () => {
    expect(fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8')).toMatch(/app-nav__label">Bestiario</);
    expect(fs.readFileSync(path.resolve(__dirname, '../src/main.js'), 'utf8')).toMatch(/\(\?:monstruos\|bestiario\)/);
  });
});
