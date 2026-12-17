// AgSt 2.53: la rueda del torno gira sobre su centro, la sección «Reclutas» y el
// nuevo orden de las secciones de la Alianza, el DM sube de nivel y pone monedas
// en el Tesoro, y las casillas de permisos no se aplastan.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SECCIONES } from '../src/views/alianza-inicio.js';
import { poblacionSection, reclutasSection } from '../src/views/alianza-poblacion.js';
import { allianceApi } from '../src/services/api.js';
import { createAlianzas } from '../src/services/alianzas.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const money = (cp) => `${cp} pc`;
const alianza = { allianceId: 'ally01', name: 'Los Robles', level: 2, government: 'lider', members: [] };
const info = {
  capacity: 6, occupants: 4, reputation: 'neutral', taxCp: 0, debtCp: 0,
  people: [
    { personId: 'h1', kind: 'habitante', name: 'Familia Torres', count: 2 },
    { personId: 'r1', kind: 'recluta', name: 'Ana Vela', count: 1, oficio: 'herrero', exp: 'novato', salaryCp: 300 },
    { personId: 'c1', kind: 'contratado', name: 'Iván Roca', count: 1, oficio: 'herrero', exp: 'novato', salaryCp: 500 },
  ],
};

describe('torno de la Carpintería', () => {
  it('la rueda gira en un grupo sin traslado propio (si no, gira alrededor de otro centro)', () => {
    const src = read('../src/views/oficios/carpinteria/escena.js');
    expect(src).toMatch(/<g transform="translate\(611 140\)"><g class="car-rueda">/);
    expect(src).not.toMatch(/class="car-rueda" transform=/);
  });
});

describe('secciones de la Alianza', () => {
  it('Reclutas va antes de Inventarios; Propuestas y Acontecimientos, justo antes del Registro', () => {
    expect(SECCIONES.map(([k]) => k)).toEqual(['inicio', 'members', 'lands', 'pop', 'rec', 'inv', 'props', 'ev', 'ledger']);
  });
  it('la tarjeta pinta las secciones en el mismo orden que la barra', () => {
    const src = read('../src/views/campaign-alianzas.js');
    const card = src.slice(src.indexOf('function allianceCard'), src.indexOf('// ── Vista enfocada'));
    const pos = ['members', 'lands', 'poblacionSection', 'reclutasSection', "'inv'", 'props', 'eventosSection', 'ledgerBlock(a)']
      .map((k) => card.indexOf(k.startsWith("'") ? `anclaDe(${k}` : k.length < 8 ? `anclaDe('${k}'` : k));
    expect(pos.every((p) => p > 0)).toBe(true);
    expect([...pos].sort((x, y) => x - y)).toEqual(pos);
  });
  it('los reclutas y contratados salen de Población y tienen su propia sección', () => {
    const pop = String(poblacionSection(alianza, info, { isDm: true, actingPc: null, money, open: true }));
    const rec = String(reclutasSection(alianza, info, { isDm: true, actingPc: null, money, open: true }));
    expect(pop).toMatch(/Familia Torres/);
    expect(pop).not.toMatch(/Ana Vela|Iván Roca|data-k="recluta"/);
    expect(rec).toMatch(/id="al-rec-ally01"/);
    expect(rec).toMatch(/Ana Vela/);
    expect(rec).toMatch(/Iván Roca/);
    expect(rec).toMatch(/data-k="recluta"/);
    expect(rec).toMatch(/data-k="contratado"/);
    expect(rec).toMatch(/800 pc\/mes/);
  });
});

describe('herramientas del DM en la Alianza', () => {
  it('el cliente llama a las dos funciones nuevas del servidor', async () => {
    expect(typeof allianceApi.treasuryAdjust).toBe('function');
    expect(typeof allianceApi.levelUp).toBe('function');
    const calls = [];
    const api = {
      treasuryAdjust: async (id, key, p) => { calls.push(['t', id, key, p]); return { treasuryCp: 10 }; },
      levelUp: async (id, key, p) => { calls.push(['l', id, key, p]); return { level: 3 }; },
    };
    const homebrew = { membership: () => ({ role: 'dm', key: 'dmkey' }) };
    const al = createAlianzas({ api, homebrew });
    await al.ajustarTesoro('camp', { allianceId: 'ally01', amountCp: -500, reason: 'multa' });
    await al.subirNivel('camp', { allianceId: 'ally01', level: 3, costCp: 0 });
    expect(calls[0][3]).toMatchObject({ allianceId: 'ally01', amountCp: -500, reason: 'multa' });
    expect(calls[0][3].requestId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(calls[1][3]).toMatchObject({ allianceId: 'ally01', level: 3, costCp: 0 });
  });
  it('un jugador no puede usarlas', async () => {
    const al = createAlianzas({ api: { treasuryAdjust: async () => ({}) }, homebrew: { membership: () => ({ role: 'player', key: 'k' }) } });
    await expect(al.ajustarTesoro('camp', { allianceId: 'a', amountCp: 5 })).rejects.toBeTruthy();
  });
  it('el servidor: sólo el DM, sin dejar el Tesoro en negativo y sin subir dos niveles de golpe', () => {
    const sql = read('../../supabase/migrations/20261219000000_alianzas_dm.sql');
    expect(sql.match(/agarias\.role_for\(campaign_id, dm_key\) <> 'dm'/g)).toHaveLength(2);
    expect(sql).toMatch(/if have < 0 then perform agarias\.fail\('insufficient'\)/);
    expect(sql).toMatch(/if ally\.level <> level - 1 then perform agarias\.fail\('conflict'\)/);
    expect(sql).toMatch(/if ally\.treasury_cp < cost_cp then perform agarias\.fail\('insufficient'\)/);
  });
});

describe('casillas de permisos', () => {
  it('no se parten letra a letra (base.css pone overflow-wrap:anywhere en los label)', () => {
    expect(read('../src/styles/components.css')).toMatch(/\.check \{[^}]*overflow-wrap: break-word;/);
  });
});
