// AgSt 2.67: botín de las criaturas derrotadas en el Manual de monstruos.
import { describe, it, expect } from 'vitest';
import D from '../src/data/bestiario/monstruos.json';
import B from '../src/data/bestiario/botin.json';
import CAZA from '../src/data/oficios/caza.json';
import { botinDe, elementoDe, cdDespiece, unidadesDe, monedasDe, pruebaDe, puedeSoltar } from '../src/domain/botin.js';

const C = D.criaturas;
const por = (id) => C.find((c) => c.id === id);
const nombres = (id) => botinDe(por(id)).map((b) => b.nombre);

describe('botín', () => {
  it('cada criatura del Manual suelta exactamente 5 cosas, sin repetir, y todos los tipos tienen tabla', () => {
    for (const c of C) {
      expect(B.tipos[c.tipo], c.tipo).toBeTruthy();
      const b = botinDe(c);
      expect(b, c.id).toHaveLength(B.cantidad);
      expect(new Set(b.map((x) => x.nombre)).size, c.id).toBe(B.cantidad);
      expect(b.every((x) => x.nombre && x.icono && x.uso && x.po !== undefined), c.id).toBe(true);
    }
  });
  it('nada por encima de su VD, y lo propio de la criatura va primero', () => {
    for (const c of C) {
      const propios = (B.especiales[c.id] ?? []).length;
      const b = botinDe(c);
      expect(b.slice(0, propios).every((x) => x.especial), c.id).toBe(true);
    }
    expect(nombres('madre-de-las-pesadillas').slice(0, 2)).toEqual(['Corazón de pesadilla', 'Brasa del infierno']);
    expect(puedeSoltar({ vd: 15 }, { vdNum: 14 })).toBe(false);
  });
  it('el elemento y el nombre cuentan: escamas de fuego, plumas del águila, filacteria del liche', () => {
    expect(elementoDe(por('dragon-rojo-antiguo'))).toBe('de fuego');
    expect(nombres('dragon-rojo-antiguo')).toContain('Escamas de dragón de fuego');
    expect(nombres('dragon-blanco-joven')).toContain('Escamas de dragón de frío');
    expect(nombres('aguila-gigante')).toContain('Plumas');
    expect(nombres('lobo')).not.toContain('Plumas');
    expect(nombres('liche')[0]).toBe('Filacteria rota');
    expect(nombres('elemental-de-fuego')).toContain('Esencia elemental de fuego');
  });
  it('unidades por tamaño, CD por VD, monedas por VD y la prueba por tipo', () => {
    expect(unidadesDe(por('dragon-rojo-antiguo'))).toBe(8);
    expect(botinDe(por('rata'))[0].unidades).toBe(1);
    expect(cdDespiece(por('dragon-rojo-antiguo'))).toBe(10 + Math.floor(por('dragon-rojo-antiguo').vdNum / 2));
    expect(monedasDe({ vdNum: 0.5 })).toBe('2d6 po');
    expect(monedasDe({ vdNum: 12 })).toBe('6d10 × 50 po');
    expect(botinDe(por('bandido')).find((x) => x.nombre === 'Monedas').unidades).toBe(null);
    expect(pruebaDe(por('liche')).prueba).toBe('Inteligencia (Religión)');
  });
  it('los materiales de la Caza usan los mismos ids que el oficio', () => {
    for (const t of Object.values(B.tipos)) for (const it of t.pool) if (it.caza) expect(CAZA.recursos[it.caza], it.caza).toBeTruthy();
  });
});
