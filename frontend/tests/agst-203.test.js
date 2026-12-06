// AgSt 2.03: Forja → ♻️ Deshuesadero.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { analizarObjeto, desguazables, desguazar, cdDesguace } from '../src/domain/oficios/forja/desguace.js';
import { itemMolde } from '../src/domain/oficios/forja/moldes.js';

const pj = (items) => { const c = createCharacter(); c.equipment.items = items; return c; };
const buscar = (c, index, pred) => { for (let i = 0; i < 3000; i += 1) { const r = desguazar(c, { index, bono: 3, seed: `s${i}` }); if (pred(r)) return r; } throw new Error('no'); };

describe('qué sale de cada objeto', () => {
  it('una espada larga del catálogo: hierro y madera; con mithril en el nombre, mithril', () => {
    const a = analizarObjeto(pj([]), { name: 'Espada larga', quantity: 1, ref: 'espada-larga' });
    expect(a.partes.map((p) => p.material.id)).toEqual(['mineria:hierro', 'lenador:pino']);
    const b = analizarObjeto(pj([]), { name: 'Espada larga de mithril', quantity: 1 });
    expect(b.partes[0].material.id).toBe('mineria:mithril');
  });
  it('un molde devuelve su material; lo irreconocible no se desguaza', () => {
    expect(analizarObjeto(pj([]), itemMolde('daga', { mat: 'mineria:cobre' })).partes[0].material.id).toBe('mineria:cobre');
    expect(analizarObjeto(pj([]), { name: 'Carta de amor', quantity: 1 })).toBeNull();
  });
  it('lo equipado no aparece', () => {
    const c = pj([{ name: 'Daga', quantity: 1, ref: 'daga', equipped: true }, { name: 'Daga', quantity: 1, ref: 'daga' }]);
    expect(desguazables(c).map((x) => x.index)).toEqual([1]);
  });
});

describe('desguazar', () => {
  const c = pj([{ name: 'Armadura de placas', quantity: 2, ref: 'armadura-placas' }]);
  it('éxito: gasta una unidad y mete el material en la bolsa', () => {
    const r = buscar(c, 0, (x) => x.tirada.exito && x.tirada.margen < 5 && x.tirada.natural !== 20);
    expect(r.character.equipment.items[0].quantity).toBe(1);
    const hierro = r.character.oficios.bolsas.mineria.contenido['hierro|comun'];
    expect(hierro).toBeGreaterThan(0);
    expect(r.recuperado.every((x) => x.calidad === 'comun')).toBe(true);
  });
  it('pifia: se rompe y no da nada; fallo: un poco, pobre', () => {
    const p = buscar(c, 0, (x) => x.tirada.natural === 1);
    expect(p.recuperado).toEqual([]);
    const f = buscar(c, 0, (x) => !x.tirada.exito && x.tirada.margen > -5 && x.tirada.natural !== 1);
    expect(f.recuperado.every((x) => x.calidad === 'pobre')).toBe(true);
  });
  it('no toca el original (atómico) y la CD sube con la complejidad', () => {
    const antes = JSON.stringify(c);
    buscar(c, 0, () => true);
    expect(JSON.stringify(c)).toBe(antes);
    expect(cdDesguace({ pc: 9 })).toBe(13);
  });
});
