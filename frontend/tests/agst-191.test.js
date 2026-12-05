// AgSt 1.91: Organizaciones del Mundo de la campaña (facciones, gremios, órdenes…).
import { describe, it, expect } from 'vitest';
import { normalizeWorldData, normalizeSecret, normalizeOrg, nivelReputacion, relacionesDe, relatedTo, WORLD_KINDS, ORG_TIPOS, iconoOrg } from '../src/domain/campaign-world.js';

const org = (entryId, o, extra = {}) => ({ entryId, kind: 'faccion', title: entryId, data: normalizeWorldData('faccion', { org: o }), ...extra });

describe('organizaciones', () => {
  it('las Facciones pasan a ser Organizaciones, con tipo', () => {
    expect(WORLD_KINDS.faccion.plural).toBe('Organizaciones');
    expect(Object.keys(ORG_TIPOS)).toEqual(expect.arrayContaining(['faccion', 'gremio', 'alianza', 'orden', 'culto', 'casa']));
    // Una facción vieja (sin org) sigue valiendo.
    expect(normalizeWorldData('faccion', { summary: 'x' }).org).toBeUndefined();
  });
  it('normaliza tipo, rangos, miembros, reputación y relaciones', () => {
    const o = normalizeOrg({
      tipo: 'orden', emblema: '🐺', lema: 'El acero no olvida', liderId: 'abcdef12',
      rangos: ['Iniciado', 'Hermano', 'Iniciado', '', 'Gran Maestre'],
      miembros: [{ tipo: 'pj', ref: 'pc_1', rango: 'Hermano' }, { tipo: 'pnj', ref: 'abcdef12', rango: 'Gran Maestre' }, { tipo: 'otro', nombre: 'Sir Nadie' }, { tipo: 'otro' }],
      reputacion: { pc_1: 150, pc_2: -30, pc_3: 0, '<mal>': 5 },
      relaciones: [{ orgId: 'zzzzzz99', estado: 'guerra' }, { orgId: 'yyyyyy88', estado: 'amor' }],
    });
    expect(o.tipo).toBe('orden');
    expect(o.rangos).toEqual(['Iniciado', 'Hermano', 'Gran Maestre']);
    expect(o.miembros).toHaveLength(3);
    expect(o.reputacion).toEqual({ pc_1: 100, pc_2: -30 });
    expect(o.relaciones).toEqual([{ orgId: 'zzzzzz99', estado: 'guerra' }]);
    expect(normalizeOrg({ tipo: 'inventado' }).tipo).toBe('faccion');
  });
  it('los miembros ocultos van al secreto del DM', () => {
    const s = normalizeSecret({ text: 'traidor', miembros: [{ tipo: 'otro', nombre: 'El Topo', rango: 'Hermano' }] });
    expect(s.miembros).toEqual([{ tipo: 'otro', nombre: 'El Topo', rango: 'Hermano' }]);
    expect(normalizeSecret({ text: 'x' })).toEqual({ text: 'x' });
  });
  it('niveles de reputación', () => {
    expect(nivelReputacion(-100).label).toBe('Enemigo');
    expect(nivelReputacion(-40).label).toBe('Hostil');
    expect(nivelReputacion(0).label).toBe('Neutral');
    expect(nivelReputacion(30).label).toBe('Amistoso');
    expect(nivelReputacion(75).label).toBe('Honrado');
    expect(nivelReputacion(95).label).toBe('Venerado');
  });
  it('relaciones en las dos direcciones; líder y miembros PNJ como relacionados', () => {
    const a = org('aaaaaa11', { tipo: 'gremio', relaciones: [{ orgId: 'bbbbbb22', estado: 'rival' }], liderId: 'pnjpnj01', miembros: [{ tipo: 'pnj', ref: 'pnjpnj02' }] });
    const b = org('bbbbbb22', { tipo: 'culto' });
    const p1 = { entryId: 'pnjpnj01', kind: 'pnj', title: 'Líder', data: {} };
    const p2 = { entryId: 'pnjpnj02', kind: 'pnj', title: 'Miembro', data: {} };
    expect(relacionesDe(b, [a, b])).toEqual([{ orgId: 'aaaaaa11', estado: 'rival' }]);
    expect(relatedTo(a, [a, b, p1, p2]).map((x) => x.entryId).sort()).toEqual(['pnjpnj01', 'pnjpnj02']);
    expect(iconoOrg(b)).toBe(ORG_TIPOS.culto.icon);
    expect(iconoOrg(org('cccccc33', { emblema: '🐺' }))).toBe('🐺');
  });
});
