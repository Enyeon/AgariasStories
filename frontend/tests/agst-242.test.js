// AgSt 2.42: biblioteca de habilidades, habilidades del DM, editor y reabrir lo guardado.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import datos from '../src/data/bestiario/monstruos.json';
import {
  bibliotecaDe, buscar, advertencia, adaptar, habilidadDm, nombreBase, forma,
} from '../src/domain/enemigos/habilidades.js';
import { ajustar } from '../src/domain/enemigos/generador.js';
import { createEnemigosPanel } from '../src/views/campaign-enemigos.js';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const B = datos.criaturas;
const por = (id) => B.find((c) => c.id === id);
const L = bibliotecaDe(B);
const de = (nombre, criatura) => L.find((h) => h.nombreBase === nombre && h.criaturas.some((c) => c.id === criatura));

describe('biblioteca derivada del Manual de monstruos', () => {
  it('tiene los tres alcances y no incluye Multiataque', () => {
    const alc = new Set(L.map((h) => h.alcance));
    expect([...alc].sort()).toEqual(['exclusiva', 'global', 'linaje']);
    expect(L.some((h) => h.nombreBase === 'Multiataque')).toBe(false);
    expect(new Set(L.map((h) => h.id)).size).toBe(L.length);
  });

  it('global, de linaje y exclusiva según quién la usa', () => {
    expect(de('Resistencia mágica', 'archimago').alcance).toBe('global');
    const vista = de('Vista de diablo', 'diablillo');
    expect(vista.alcance).toBe('linaje');
    expect(vista.linaje).toBe('Infernal');
    expect(de('Regeneración', 'troll').alcance).toBe('exclusiva');
  });

  it('el mismo nombre con reglas distintas son variantes distintas', () => {
    const troll = de('Regeneración', 'troll');
    const vamp = de('Regeneración', 'vampiro');
    expect(troll.id).not.toBe(vamp.id);
    expect(troll.variantes).toBeGreaterThan(1);
  });

  it('nombre base y forma neutralizan recargas, nombres y números', () => {
    expect(nombreBase('Aliento de fuego (recarga 5-6)')).toBe('Aliento de fuego');
    expect(nombreBase('Resistencia legendaria (3/día)')).toBe('Resistencia legendaria');
    expect(forma(por('troll'), 'El troll recupera 10 puntos')).toBe('X recupera N puntos');
  });

  it('busca por texto, alcance, sección y tipo de criatura', () => {
    expect(buscar(L, { texto: 'regeneracion' }).length).toBeGreaterThan(1);
    expect(buscar(L, { alcance: 'linaje', tipo: 'Infernal' }).every((h) => h.alcance === 'linaje' && h.tipos.includes('Infernal'))).toBe(true);
    expect(buscar(L, { seccion: 'reacciones' }).every((h) => h.seccion === 'reacciones')).toBe(true);
  });
});

describe('dar una habilidad a un enemigo', () => {
  const ogro = ajustar(por('ogro'));

  it('pide confirmación para linaje o exclusiva de otro tipo', () => {
    expect(advertencia(de('Resistencia mágica', 'archimago'), ogro)).toBeNull();
    expect(advertencia(de('Vista de diablo', 'diablillo'), ogro)).toMatch(/Infernal/);
    expect(advertencia(de('Regeneración', 'troll'), ogro)).toMatch(/exclusiva de Troll/);
    // Para su propia criatura no hace falta confirmar.
    expect(advertencia(de('Regeneración', 'troll'), ajustar(por('troll')))).toBeNull();
  });

  it('adapta nombres, CD y daño sin tocar la biblioteca', () => {
    const h = de('Aliento de fuego', 'dragon-rojo-adulto');
    const antes = JSON.stringify(h);
    const fuente = por(h.fuente);
    const c = adaptar(h, ogro, fuente);
    expect(JSON.stringify(h)).toBe(antes);
    expect(c.texto).not.toMatch(new RegExp(`\\b${fuente.nombre.split(' ')[0]}\\b`, 'i'));
    expect(c.texto).toMatch(/La criatura/);
    expect(c.ajuste).toBe(true);
    expect(c.habilidad).toMatchObject({ id: h.id, alcance: h.alcance, desde: fuente.id });
  });

  it('un ataque de dragón en un ogro baja el bono y cambia el modificador de daño', () => {
    const h = L.find((x) => x.nombreBase === 'Mordisco' && x.fuente === 'dragon-rojo-adulto')
      ?? { ...de('Mordisco', 'dragon-rojo-adulto'), texto: por('dragon-rojo-adulto').acciones.find((a) => a.nombre === 'Mordisco').texto };
    const c = adaptar(h, ogro, por('dragon-rojo-adulto'));
    const bono = Number(/\+(\d+) al ataque/.exec(c.texto)[1]);
    expect(bono).toBeLessThan(10);
    expect(c.texto).toMatch(/\(2d10\+4\)/);
    expect(c.nota).toMatch(/estimación/);
  });

  it('habilidades del DM: se validan y se copian tal cual', () => {
    expect(habilidadDm({ nombre: '', texto: 'x' })).toBeNull();
    const h = habilidadDm({ nombre: 'Grito lunar', seccion: 'acciones', texto: 'Cada criatura a 30 pies (6 casillas) queda asustada.' });
    expect(h).toMatchObject({ alcance: 'dm', seccion: 'acciones' });
    expect(h.etiquetas).toContain('control');
    expect(adaptar(h, ogro, null).texto).toBe(h.texto);
  });
});

describe('migración de habilidades', () => {
  const sql = read('../../supabase/migrations/20261216000000_habilidades.sql');
  it('sólo amplía los tipos (aditivo) y sigue exigiendo DM', () => {
    expect(sql).toMatch(/check \(kind in \('enemigo','encuentro','habilidad'\)\)/);
    expect(sql).not.toMatch(/\bdelete from\b|\bdrop table\b|\bupdate agarias\.campaign_enemies\b/i);
    expect(sql).toMatch(/perform agarias\.require_dm\(campaign_id, key\)/);
    expect(read('../src/services/campaign-play.js')).toMatch(/\^enemies_/);
  });
});

describe('panel: Habilidades y reabrir lo guardado', () => {
  const espera = async (fn, ms = 5000) => {
    const t0 = Date.now();
    while (!fn()) {
      if (Date.now() - t0 > ms) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  it('crea una habilidad del DM y abre un encuentro guardado para sobrescribirlo', async () => {
    const store = new Map();
    let n = 0;
    const play = {
      pcGet: vi.fn(),
      enemies: vi.fn(async () => ({ entries: [...store.values()].map(({ data: _data, ...x }) => x) })),
      enemy: vi.fn(async (_i, eid) => store.get(eid)),
      saveEnemy: vi.fn(async (_i, e) => {
        const entryId = e.entryId ?? `id${++n}xxxx`;
        store.set(entryId, { ...e, entryId, updatedAt: new Date().toISOString() });
        return { entryId };
      }),
      deleteEnemy: vi.fn(),
    };
    const enc = [ajustar(por('ogro'), { categoria: 'jefe' }), ajustar(por('lobo'))];
    store.set('enc1aaaa', { entryId: 'enc1aaaa', kind: 'encuentro', title: 'Viejo', summary: {}, data: { version: 1, enemigos: enc, objetivo: 1000 }, updatedAt: new Date().toISOString() });
    const pcs = () => [{ pcId: 'a', status: 'activo', summary: { name: 'A', level: 3, maxHp: 25 } }];
    const panel = createEnemigosPanel({ id: 'c', play, pcs, groups: () => [], loadGroups: () => null });
    const el = document.createElement('div');
    document.body.append(el);
    panel.mount(el);

    el.querySelector('[data-en-vista="habilidades"]').click();
    await espera(() => el.querySelector('.en-hab-det'));
    expect(el.textContent).toMatch(/globales/);

    el.querySelector('[data-en-vista="guardados"]').click();
    await espera(() => el.querySelector('[data-en-act="abrir"]'));
    el.querySelector('[data-en-act="abrir"]').click();
    await espera(() => el.querySelectorAll('.en-enemigo').length === 2);
    expect(el.textContent).toMatch(/Editando «Viejo»/);
    el.querySelector('[data-en-act="guardar-encuentro"]').click();
    await espera(() => play.saveEnemy.mock.calls.length === 1);
    expect(play.saveEnemy.mock.calls[0][1]).toMatchObject({ entryId: 'enc1aaaa', kind: 'encuentro' });
    expect(store.size).toBe(1);
  });
});
