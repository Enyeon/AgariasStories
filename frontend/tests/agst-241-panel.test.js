// AgSt 2.41: la pestaña Enemigos con un servidor simulado (DOM).
import { describe, it, expect, vi } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { createEnemigosPanel } from '../src/views/campaign-enemigos.js';

function doc(nombre, nivel, armas) {
  const c = createCharacter();
  c.identity.name = nombre;
  c.levels = Array.from({ length: nivel }, () => ({ classKey: 'guerrero' }));
  c.combat.armorClass = 17;
  c.equipment.weapons = armas;
  return createDocument(c);
}

const espera = async (fn, ms = 4000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('pestaña Enemigos', () => {
  it('analiza, genera y guarda el encuentro con la clave del DM', async () => {
    const docs = {
      a: doc('Aria', 4, [{ name: 'Espada larga', attackBonus: '+5', damage: '1d8+3' }]),
      b: doc('Bram', 4, [{ name: 'Arco largo', attackBonus: '+5', damage: '1d8+2' }]),
    };
    const guardados = [];
    const play = {
      pcGet: vi.fn(async (_id, pcId) => ({ document: docs[pcId] })),
      saveEnemy: vi.fn(async (_id, e) => { guardados.push(e); return { entryId: 'abc123', ...e }; }),
      enemies: vi.fn(async () => ({ entries: guardados.map((g, i) => ({ entryId: `e${i}aaaaa`, kind: g.kind, title: g.title, summary: g.summary, updatedAt: new Date().toISOString() })) })),
      enemy: vi.fn(),
      deleteEnemy: vi.fn(),
    };
    const pcs = () => [
      { pcId: 'a', status: 'activo', summary: { name: 'Aria', level: 4, maxHp: 36 } },
      { pcId: 'b', status: 'activo', summary: { name: 'Bram', level: 4, maxHp: 36 } },
      { pcId: 'c', status: 'pendiente', summary: { name: 'Ceo', level: 1 } },
    ];
    const panel = createEnemigosPanel({ id: 'camp1', play, pcs, groups: () => [{ groupId: 'g1', name: 'Los dos', pcs: ['a'] }], loadGroups: () => null });
    const el = document.createElement('div');
    document.body.append(el);
    panel.mount(el);

    expect(el.textContent).toMatch(/Todos los PJ activos \(2\)/);
    expect(el.textContent).toMatch(/Los dos \(1\)/);
    el.querySelector('[data-en-act="analizar"]').click();
    await espera(() => el.querySelector('meter'));
    expect(play.pcGet).toHaveBeenCalledTimes(2);
    expect(el.textContent).toMatch(/Grupo · 2 PJ · nivel medio 4/);
    expect(el.querySelectorAll('.en-pj')).toHaveLength(2);

    el.querySelector('[data-en-vista="generador"]').click();
    await espera(() => el.querySelector('[data-en-cat="0"] option'));
    el.querySelector('[data-en-act="agregar"]').click();
    const cat = el.querySelector('[data-en-cat="2"]');
    cat.value = 'jefe';
    cat.dispatchEvent(new Event('change', { bubbles: true }));
    el.querySelector('[data-en-act="generar"]').click();
    await espera(() => el.querySelectorAll('.en-enemigo').length === 3);
    expect(el.textContent).toMatch(/Oficial \(SRD 5\.2\)/);
    expect(el.textContent).toMatch(/\(Jefe/);

    el.querySelector('[data-en-act="guardar-encuentro"]').click();
    await espera(() => guardados.length === 1);
    expect(guardados[0].kind).toBe('encuentro');
    expect(guardados[0].data.enemigos).toHaveLength(3);
    expect(JSON.stringify(guardados[0].summary).length).toBeLessThan(2000);

    el.querySelector('[data-en-vista="guardados"]').click();
    await espera(() => el.querySelector('.en-guardado'));
    expect(el.textContent).toMatch(/3 enemigos:/);
  });
});
