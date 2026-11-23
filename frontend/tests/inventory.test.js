// Inventario avanzado (equipar, sintonizar, usar, carga) y Mundo de campaña.
import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { toggleItemFlag, useItem, inventoryTotals, ATTUNE_LIMIT, homebrewUseMode, stackEffects, consumedTraitIndex } from '../src/domain/inventory.js';
import { computeSheet } from '../src/domain/rules.js';
import { validateContent } from '../src/content/schema.js';
import { homebrewItems } from '../src/domain/shop/sources.js';
import { diffEvents } from '../src/domain/campaign-play.js';
import { normalizeWorldData, questProgress, sortWorld, matchesQuery, relatedTo } from '../src/domain/campaign-world.js';

function hero(items = []) {
  const c = createCharacter();
  c.identity.name = 'Vex';
  c.abilities.fuerza = 12;
  c.equipment.items = items.map((i) => ({ quantity: 1, notes: '', ...i }));
  return c;
}

describe('inventario avanzado', () => {
  it('equipar y sintonizar (máximo 3)', () => {
    let c = hero([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]);
    c = toggleItemFlag(c, 0, 'equipped').character;
    expect(c.equipment.items[0].equipped).toBe(true);
    expect(toggleItemFlag(c, 0, 'equipped').character.equipment.items[0]).not.toHaveProperty('equipped');
    for (let i = 0; i < ATTUNE_LIMIT; i++) c = toggleItemFlag(c, i, 'attuned').character;
    expect(toggleItemFlag(c, 3, 'attuned').error).toMatch(/3 objetos sintonizados/);
    expect(toggleItemFlag(c, 0, 'attuned').character.equipment.items[0].attuned).toBeUndefined();
  });

  it('usar resta una unidad, quita la última y prepara la entrada del registro', () => {
    const c = hero([{ name: 'Poción de curación', quantity: 2, consumable: true }]);
    const once = useItem(c, 0);
    expect(once.character.equipment.items[0].quantity).toBe(1);
    expect(once.event).toMatchObject({ kind: 'uso', data: { name: 'Poción de curación', qty: 1 } });
    const twice = useItem(once.character, 0);
    expect(twice.character.equipment.items).toEqual([]);
    expect(twice.left).toBe(0);
  });

  it('el registro no repite lo gastado con «Usar» pero sí lo demás', () => {
    const before = hero([{ name: 'Poción', quantity: 2 }, { name: 'Cuerda', quantity: 1 }]);
    const after = structuredClone(before);
    after.equipment.items = [{ name: 'Poción', quantity: 1, notes: '' }];
    const ev = diffEvents(before, after, { used: [['Poción', 1]] });
    expect(ev.map((e) => e.text)).toEqual(['Ya no tiene: Cuerda.']);
  });

  it('carga: peso de objetos y monedas contra FUE × 15', () => {
    const c = hero([{ name: 'Armadura', weight: 55 }, { name: 'Flechas', quantity: 20, weight: 0.05 }, { name: 'Misterio' }]);
    c.equipment.coins.gp = 100;
    const t = inventoryTotals(c);
    expect(t.weight).toBe(58);
    expect(t.capacity).toBe(180);
    expect(t.unknown).toBe(1);
    expect(t.load).toBe('normal');
    c.equipment.items[0].weight = 150;
    expect(inventoryTotals(c).load).toBe('pesada');
  });

  it('la ficha guarda los campos nuevos sólo si están puestos', () => {
    const c = hero([{ name: 'Espada', equipped: true, attuned: false, weight: '3', consumable: 'sí' }]);
    const back = parseDocument(createDocument(c)).character.equipment.items[0];
    expect(back).toEqual({ name: 'Espada', quantity: 1, notes: '', equipped: true, weight: 3 });
  });
});

describe('Mundo de la campaña', () => {
  it('normaliza misiones, PNJ y etiquetas', () => {
    const q = normalizeWorldData('mision', { summary: ' x ', quest: { status: 'rara', objectives: [{ text: 'Ir', done: true }, { text: '' }, { text: 'Volver' }] }, tags: ['a', 'a', 'b'] });
    expect(q).toEqual({ summary: 'x', details: '', tags: ['a', 'b'], quest: { status: 'activa', objectives: [{ text: 'Ir', done: true }, { text: 'Volver', done: false }], reward: '' } });
    expect(questProgress({ data: q })).toEqual({ done: 1, total: 2 });
    expect(normalizeWorldData('pnj', { attitude: 'malvado', placeId: '<x>' })).toMatchObject({ attitude: 'desconocido' });
    expect(normalizeWorldData('pnj', { placeId: 'abc123' }).placeId).toBe('abc123');
  });

  it('ordena con las misiones activas primero, busca sin acentos y relaciona', () => {
    const place = { entryId: 'lug001', kind: 'lugar', title: 'Torre', data: {} };
    const npc = { entryId: 'pnj001', kind: 'pnj', title: 'Ánika', data: { placeId: 'lug001', role: 'Guardiana' } };
    const done = { entryId: 'mis001', kind: 'mision', title: 'A', data: { quest: { status: 'completada' } } };
    const live = { entryId: 'mis002', kind: 'mision', title: 'B', data: { quest: { status: 'activa' }, giverId: 'pnj001' } };
    expect(sortWorld([npc, place, done, live]).map((e) => e.entryId)).toEqual(['mis002', 'mis001', 'lug001', 'pnj001']);
    expect(matchesQuery(npc, 'anika guardiana')).toBe(true);
    expect(matchesQuery(npc, 'dragón')).toBe(false);
    expect(relatedTo(npc, [place, npc, live]).map((e) => e.entryId)).toEqual(['lug001', 'mis002']);
  });
});

describe('consumibles Homebrew con efectos permanentes (AgSt 1.41)', () => {
  const tonico = (consumable) => validateContent('objeto', {
    name: 'Tónico de roble', description: 'Te endurece para siempre.', ...(consumable ? { consumable } : {}),
    effects: [{ type: 'bono', target: 'iniciativa', value: 2 }], cost: '50 po',
  }).item;

  it('«Al usarlo» se guarda sólo si se gasta (los objetos viejos no cambian)', () => {
    expect(tonico('permanente').consumable).toBe('permanente');
    expect(tonico('si').consumable).toBe('si');
    expect(tonico('no').consumable).toBeUndefined();
    expect(tonico('raro').consumable).toBeUndefined();
  });

  it('qué hace «Usar»: permanente, preguntar (viejo con efectos) o sólo gastar', () => {
    expect(homebrewUseMode(tonico('permanente'))).toBe('permanente');
    expect(homebrewUseMode(tonico(null))).toBe('preguntar');
    expect(homebrewUseMode(tonico('si'))).toBe('gastar');
    expect(homebrewUseMode({ name: 'Pan', effects: [] })).toBe('gastar');
    expect(homebrewUseMode(null)).toBe('gastar');
  });

  it('al usarlo, sus efectos pasan a Rasgos (origen Objeto, activo) y se aplican', () => {
    const c = createCharacter();
    c.equipment.items.push({ name: 'Tónico de roble', quantity: 2, notes: '', consumable: true, ref: 'hb:local:objeto:tonico' });
    const before = computeSheet(c).initiative;
    const res = useItem(c, 0, { permanent: tonico('permanente') });
    expect(res.left).toBe(1);
    expect(res.trait).toMatchObject({ name: 'Tónico de roble', origin: 'objeto', active: true, description: 'Te endurece para siempre.' });
    expect(res.character.traits).toHaveLength(1);
    expect(computeSheet(res.character).initiative).toBe(before + 2);
    expect(res.event.text).toBe('Usa Tónico de roble: sus efectos quedan para siempre.');
    // Sobrevive al guardar/abrir y se puede editar como cualquier rasgo.
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(res.character)))).character;
    expect(back.traits[0]).toMatchObject({ name: 'Tónico de roble', origin: 'objeto', effects: [expect.objectContaining({ type: 'bono', target: 'iniciativa', value: 2 })] });
  });

  it('en la Tienda, el Homebrew que se gasta se vende como consumible', () => {
    const [p] = homebrewItems([{ ref: 'hb:x:objeto:t', item: tonico('permanente') }]);
    expect(p).toMatchObject({ category: 'consumibles', sub: 'pocion' });
  });
});

describe('consumir varios del mismo objeto suma en un solo rasgo (AgSt 1.42)', () => {
  const def = validateContent('objeto', {
    name: 'Tónico de reflejos', consumable: 'permanente', description: 'Reflejos.',
    effects: [{ type: 'bono', target: 'iniciativa', value: 2 }, { type: 'resistencia', value: 'fuego' }],
  }).item;
  const withTonics = (n, extra = {}) => {
    const c = createCharacter();
    c.equipment.items.push({ name: 'Tónico de reflejos', quantity: n, notes: '', consumable: true, ref: 'hb:local:objeto:tonico', ...extra });
    return c;
  };

  it('tres tónicos: un rasgo ×3 con +6 iniciativa y la resistencia una sola vez', () => {
    let c = withTonics(3);
    for (let i = 0; i < 3; i++) c = useItem(c, 0, { permanent: def }).character;
    expect(c.traits).toHaveLength(1);
    expect(c.traits[0]).toMatchObject({ consumed: 3, consumedFrom: 'hb:local:objeto:tonico', originDetail: 'Consumió Tónico de reflejos (×3).' });
    expect(c.traits[0].effects).toEqual([{ type: 'bono', target: 'iniciativa', value: 6 }, { type: 'resistencia', value: 'fuego' }]);
    expect(computeSheet(c).initiative).toBe(computeSheet(createCharacter()).initiative + 6);
    expect(c.equipment.items).toHaveLength(0);
    // Se guarda y se vuelve a abrir igual.
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
    expect(back.traits[0]).toMatchObject({ consumed: 3, consumedFrom: 'hb:local:objeto:tonico' });
  });

  it('respeta lo que el jugador editó (nombre y nota) y sigue sumando', () => {
    let c = useItem(withTonics(2), 0, { permanent: def }).character;
    c.traits[0].name = 'Reflejos de gato';
    c.traits[0].originDetail = 'Me los dio la bruja.';
    const res = useItem(c, 0, { permanent: def });
    expect(res.stacked).toBe(true);
    expect(res.character.traits).toHaveLength(1);
    expect(res.character.traits[0]).toMatchObject({ name: 'Reflejos de gato', originDetail: 'Me los dio la bruja.', consumed: 2 });
    expect(res.event.text).toBe('Usa Tónico de reflejos: sus efectos quedan para siempre (×2).');
  });

  it('reconoce el rasgo creado en la 1.41 (sin consumedFrom) y objetos sin referencia por su nombre', () => {
    const c = withTonics(1);
    c.traits.push({ id: 'r1', name: 'Tónico de reflejos', description: '', origin: 'objeto', originDetail: 'Consumió Tónico de reflejos.', ref: null, effects: [{ type: 'bono', target: 'iniciativa', value: 2 }], active: true });
    expect(consumedTraitIndex(c, c.equipment.items[0])).toBe(0);
    const res = useItem(c, 0, { permanent: def });
    expect(res.character.traits).toHaveLength(1);
    expect(res.character.traits[0].effects[0].value).toBe(4);
    const hand = withTonics(2, { ref: undefined });
    delete hand.equipment.items[0].ref;
    const twice = useItem(useItem(hand, 0, { permanent: def }).character, 0, { permanent: def }).character;
    expect(twice.traits).toHaveLength(1);
    expect(twice.traits[0].consumedFrom).toBe('nombre:tónico de reflejos');
  });

  it('otro objeto distinto crea su propio rasgo; borrar el rasgo hace que el siguiente empiece de nuevo', () => {
    let c = withTonics(2);
    c.equipment.items.push({ name: 'Elixir', quantity: 1, notes: '', consumable: true, ref: 'hb:local:objeto:elixir' });
    c = useItem(c, 0, { permanent: def }).character;
    c = useItem(c, 1, { permanent: { name: 'Elixir', effects: [{ type: 'bono', target: 'velocidad', value: 10 }] } }).character;
    expect(c.traits.map((t) => t.name)).toEqual(['Tónico de reflejos', 'Elixir']);
    c.traits = c.traits.filter((t) => t.name !== 'Tónico de reflejos');
    c = useItem(c, 0, { permanent: def }).character;
    expect(c.traits.find((t) => t.name === 'Tónico de reflejos')).toMatchObject({ consumed: 1 });
  });

  it('suma bonos y pericias dentro de sus límites', () => {
    expect(stackEffects([{ type: 'bono', target: 'iniciativa', value: 29 }], [{ type: 'bono', target: 'iniciativa', value: 5 }])[0].value).toBe(30);
    expect(stackEffects([{ type: 'pericia', amount: 5 }], [{ type: 'pericia', amount: 3 }])[0].amount).toBe(6);
    expect(stackEffects([], [{ type: 'bono', target: 'velocidad', value: 5 }])).toEqual([{ type: 'bono', target: 'velocidad', value: 5 }]);
  });
});
