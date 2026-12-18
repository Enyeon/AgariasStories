// AgSt 2.09: «🛒 Lo que necesitas» y Personaje DM.
import { describe, it, expect } from 'vitest';
import SUM from '../src/data/oficios/suministros.json';
import ITEMS from '../src/data/shop/items.json';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { esPersonajeDm, rellenar, restaurar, NO_VENDE, INFINITO } from '../src/domain/oficios/core/dm.js';
import { maestriaDe, rangoDe, RANGOS } from '../src/domain/oficios/core/maestria.js';
import { OFICIO_IDS } from '../src/domain/oficios/core/estado.js';
import { venderLotes } from '../src/domain/oficios/core/recompensas.js';
import { sell } from '../src/domain/shop/transactions.js';
import { depositables } from '../src/domain/alianzas/movimientos.js';
import { DEFS } from '../src/views/oficios/registro.js';

const LISTA = ITEMS.items ?? ITEMS;
const dm = () => { const c = createCharacter(); c.settings.personajeDm = true; return c; };

describe('suministros por oficio', () => {
  it('todo lo que se ofrece existe en el catálogo de la Tienda', () => {
    for (const [oficio, ids] of Object.entries(SUM.oficios)) {
      for (const id of ids) expect(LISTA.some((x) => x.id === id), `${oficio}: ${id}`).toBe(true);
    }
  });
  it('cada oficio disponible tiene su lista', () => {
    for (const id of Object.keys(DEFS)) expect(SUM.oficios[id], id).toBeTruthy();
  });
});

describe('Personaje DM', () => {
  it('sólo fuera de campañas', () => {
    const c = dm();
    expect(esPersonajeDm(c)).toBe(true);
    c.campaign = { id: 'x', name: 'Campaña' };
    expect(esPersonajeDm(c)).toBe(false);
    expect(esPersonajeDm(createCharacter())).toBe(false);
  });
  it('la marca sobrevive a la validación', () => {
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(dm()))));
    expect(doc.character.settings.personajeDm).toBe(true);
  });
  it('rellenar: Leyenda con especialidades, herramientas, forja montada y materiales', () => {
    const c = dm();
    expect(rellenar(c)).toBe(true);
    for (const id of OFICIO_IDS) {
      const xp = maestriaDe(c, id).xp - (id === 'forja' ? 60 : 0);
      expect(rangoDe(xp).indice, id).toBe(RANGOS.length - 1);
    }
    expect(maestriaDe(c, 'mineria').especialidades.length).toBeGreaterThan(0);
    expect(c.equipment.items.some((it) => it.ref === 'herr-herrero')).toBe(true);
    expect(c.equipment.items.find((it) => it.ref === 'tinta-arcana').quantity).toBe(99);
    expect(c.oficios.estado.forja.taller.montado).toBe(true);
    expect(Object.keys(c.oficios.bolsas.mineria.contenido).length).toBeGreaterThan(0);
    expect(rellenar(c)).toBe(false);
  });
  it('restaurar: lo gastado vuelve, lo ganado se queda', () => {
    const antes = dm();
    rellenar(antes);
    const despues = structuredClone(antes);
    const t = despues.equipment.items.find((it) => it.ref === 'tinta-arcana');
    t.quantity = 90;
    const k = Object.keys(despues.oficios.bolsas.mineria.contenido)[0];
    despues.oficios.bolsas.mineria.contenido[k] = 1;
    despues.equipment.coins.gp = 0;
    antes.equipment.coins.gp = 50;
    despues.equipment.items.push({ name: 'Obra nueva', quantity: 1, notes: '' });
    despues.oficios.jornada = { dia: 1, horas: 6, agotado: true };
    antes.oficios.jornada = { dia: 1, horas: 0, agotado: false };
    despues.spells.slotsUsed = { n: [2, 0, 0, 0, 0, 0, 0, 0, 0], pacto: Array(9).fill(0) };
    const r = restaurar(antes, despues);
    expect(r.equipment.items.find((it) => it.ref === 'tinta-arcana').quantity).toBe(99);
    expect(r.oficios.bolsas.mineria.contenido[k]).toBe(INFINITO); // 2.57: los materiales del PJ DM son infinitos
    expect(r.equipment.coins.gp).toBe(50);
    expect(r.equipment.items.some((it) => it.name === 'Obra nueva')).toBe(true);
    expect(r.oficios.jornada).toEqual({ dia: 1, horas: 0, agotado: false });
    expect(r.spells.slotsUsed).toBeUndefined();
  });
  it('un PJ normal no se restaura', () => {
    const a = createCharacter();
    const b = structuredClone(a);
    b.equipment.coins.gp = 0;
    a.equipment.coins.gp = 10;
    expect(restaurar(a, b)).toBe(b);
  });
  it('no vende ni da', () => {
    const c = dm();
    expect(venderLotes(c, { oficio: 'mineria', def: DEFS.mineria, ventas: [], comprador: {} }).error).toBe(NO_VENDE);
    expect(sell({}, {}, { character: c, shopId: 'x', itemId: 'y', qty: 1 }).error).toBe(NO_VENDE);
    expect(depositables(c)).toEqual([]);
  });
});
