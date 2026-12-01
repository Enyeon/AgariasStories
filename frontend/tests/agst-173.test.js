// AgSt 1.73: las Alianzas pasan a Terrenos y «Organizar» (mover pilas entre inventarios).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const SQL = read('../../supabase/migrations/20261207000000_alianzas_organizar.sql');

describe('Alianzas en Terrenos', () => {
  it('la campaña ya no tiene la pestaña; los enlaces viejos llevan a /alianzas/<campaña>', () => {
    const src = read('../src/views/campaigns.js');
    expect(src).not.toMatch(/id: 'alianzas'/);
    expect(src).toMatch(/wanted === 'alianzas'/);
    expect(src).toMatch(/\/alianzas\/\$\{encodeURIComponent\(id\)\}/);
  });
  it('rutas /alianzas y /alianzas/<campaña> dentro de Terrenos', () => {
    const main = read('../src/main.js');
    expect(main).toMatch(/name: 'terrenos', pattern: \/\^\\\/alianzas\$\//);
    expect(main).toMatch(/view: 'alianzas', campaignId: cid/);
  });
});

describe('Organizar (servidor)', () => {
  it('sólo entre inventarios del mismo dueño (salvo el DM), con permiso «organizar», casillas y lo que se acepta', () => {
    expect(SQL).toMatch(/function public\.container_move/);
    expect(SQL).toMatch(/src\.alliance_id is distinct from dst\.alliance_id or src\.group_id is distinct from dst\.group_id then perform agarias\.fail\('forbidden'\)/);
    expect(SQL).toMatch(/can_use\(campaign_id, a, pc_id, src, 'organizar'\)/);
    expect(SQL).toMatch(/fail\('full'\)/);
    expect(SQL).toMatch(/fail\('not_accepted'\)/);
    expect(SQL).toMatch(/request_done/);
  });
});
