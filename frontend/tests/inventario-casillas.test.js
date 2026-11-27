import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { inventorySlots, inventoryTotals, dimensionalDe, iconoDe } from '../src/domain/inventory.js';

const pj = (items) => {
  const c = createCharacter();
  c.abilities.fuerza = 10;
  c.equipment.items = items.map((x) => ({ quantity: 1, notes: '', ...x }));
  return c;
};

describe('Inventario · bolsas dimensionales y casillas', () => {
  it('lo guardado en la bolsa no ocupa casillas ni pesa; sin bolsa, cuenta normal', () => {
    const items = [
      { name: 'Mochila', weight: 5 },
      { name: 'Yunque', weight: 100, bag: 'dim' },
      { name: 'Cuerda', weight: 10 },
      { name: 'Espada larga', weight: 3, bag: 'dim' },
    ];
    const sin = pj(items);
    expect(dimensionalDe(sin)).toBeNull();
    expect(inventorySlots(sin)).toMatchObject({ objetos: 2, armas: 1 });
    expect(inventoryTotals(sin).weight).toBe(118);
    const con = pj([...items, { name: 'Bolsa de contención', weight: 15 }]);
    expect(dimensionalDe(con)).toMatchObject({ casillas: 20, usadas: 2 });
    expect(inventorySlots(con)).toMatchObject({ objetos: 2, armas: 0 });
    expect(inventoryTotals(con).weight).toBe(30);
    const dos = pj([...items, { name: 'Bolsa de contención' }, { name: 'Bolsa dimensional menor' }]);
    expect(dimensionalDe(dos).casillas).toBe(60);
  });

  it('iconos: el elegido o uno deducido del nombre', () => {
    expect(iconoDe({ name: 'Poción de curación' })).toBe('🧪');
    expect(iconoDe({ name: 'Daga' })).toBe('🗡️');
    expect(iconoDe({ name: 'Espada larga' })).toBe('⚔️');
    expect(iconoDe({ name: 'Mochila grande' })).toBe('🎒');
    expect(iconoDe({ name: 'Bolsa de contención' })).toBe('👝');
    expect(iconoDe({ name: 'Algo raro' })).toBe('📦');
    expect(iconoDe({ name: 'Algo raro', icon: '💎' })).toBe('💎');
  });

  it('la bolsa y el icono se guardan (y se descarta lo raro)', () => {
    const c = pj([{ name: 'Gema', bag: 'dim', icon: '💎' }, { name: 'X', bag: 'otra', icon: '<b>' }]);
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character.equipment.items;
    expect(back[0]).toMatchObject({ bag: 'dim', icon: '💎' });
    expect(back[1].bag).toBeUndefined();
    expect(back[1].icon).toBeUndefined();
  });
});
