import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { inventorySlots } from '../src/domain/inventory.js';

const con = (...items) => { const c = createCharacter(); c.equipment.items = items.map((x) => ({ quantity: 1, notes: '', ...x })); return c; };

describe('Casillas del inventario (mochilas)', () => {
  it('sin mochila: 10 objetos y 3 armas (2.50)', () => {
    const s = inventorySlots(con({ name: 'Cuerda' }, { name: 'Espada larga' }, { name: 'Antorcha', quantity: 5 }));
    expect(s).toMatchObject({ mochila: null, objetos: 2, armas: 1, cap: { objetos: 10, armas: 3 }, lleno: false });
  });
  it('la mejor mochila suma sus casillas y no ocupa casilla', () => {
    expect(inventorySlots(con({ name: 'Mochila pequeña' })).cap).toEqual({ objetos: 28, armas: 5 });
    expect(inventorySlots(con({ name: 'Mochila' })).cap).toEqual({ objetos: 37, armas: 6 });
    const s = inventorySlots(con({ name: 'Mochila pequeña' }, { name: 'Mochila grande' }, { name: 'Daga' }));
    expect(s.mochila.id).toBe('grande');
    expect(s).toMatchObject({ objetos: 0, armas: 1, cap: { objetos: 46, armas: 7 } });
  });
  it('avisa cuando no cabe todo', () => {
    const s = inventorySlots(con(...Array.from({ length: 11 }, (_, i) => ({ name: `Cosa ${i}` }))));
    expect(s.lleno).toBe(true);
  });
});
