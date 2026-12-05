// AgSt 1.95: Mundo → Organizaciones: registro, color por tipo, distinciones y aviso reservado.
import { describe, it, expect } from 'vitest';
import { ORG_TIPOS, ORG_DISTINCIONES, normalizeOrg, colorOrg, distincionDe, matchesQuery } from '../src/domain/campaign-world.js';

const HEX = /^#[0-9a-f]{6}$/;

describe('colores', () => {
  it('cada tipo y cada distinción tiene un color HEX distinto', () => {
    const tipos = Object.values(ORG_TIPOS).map((t) => t.color);
    expect(tipos.every((c) => HEX.test(c))).toBe(true);
    expect(new Set(tipos).size).toBe(tipos.length);
    const dist = Object.values(ORG_DISTINCIONES).map((d) => d.color);
    expect(dist.every((c) => HEX.test(c))).toBe(true);
    expect(new Set(dist).size).toBe(dist.length);
  });
  it('color propio o el del tipo', () => {
    expect(colorOrg(normalizeOrg({ tipo: 'alianza' }))).toBe(ORG_TIPOS.alianza.color);
    expect(colorOrg(normalizeOrg({ tipo: 'alianza', color: '#ABCDEF' }))).toBe('#abcdef');
    expect(normalizeOrg({ tipo: 'alianza', color: 'red;background:url(x)' }).color).toBeUndefined();
  });
});

describe('registro', () => {
  it('guarda los datos de la ficha y descarta los vacíos', () => {
    const o = normalizeOrg({ tipo: 'alianza', matriz: ' La Orden ', fundacion: 'Piso 1', estado: 'Reconocida', clasificacion: 'Primera Alianza registrada', fundadores: '5', reservado: 'Hay más.' });
    expect(o).toMatchObject({ matriz: 'La Orden', fundacion: 'Piso 1', estado: 'Reconocida', clasificacion: 'Primera Alianza registrada', fundadores: 5, reservado: 'Hay más.' });
    const vacia = normalizeOrg({ tipo: 'gremio', fundadores: -3, matriz: '  ' });
    expect(vacia).not.toHaveProperty('fundadores');
    expect(vacia).not.toHaveProperty('matriz');
    expect(vacia).not.toHaveProperty('distincion');
  });
  it('distinción: textos por defecto o los del DM; tipo inválido se descarta', () => {
    const d = distincionDe(normalizeOrg({ tipo: 'alianza', distincion: { tipo: 'especial' } }));
    expect(d).toMatchObject({ label: 'Clasificación especial', texto: 'Reconocimiento especial concedido.', color: ORG_DISTINCIONES.especial.color });
    const p = distincionDe(normalizeOrg({ tipo: 'alianza', distincion: { tipo: 'legendaria', etiqueta: 'Mítica', texto: 'Cantan sobre ella.' } }));
    expect(p).toMatchObject({ label: 'Mítica', texto: 'Cantan sobre ella.' });
    expect(normalizeOrg({ distincion: { tipo: 'hackeada' } })).not.toHaveProperty('distincion');
  });
  it('las organizaciones viejas (1.91) siguen igual', () => {
    const vieja = { tipo: 'orden', emblema: '🐺', lema: 'x', rangos: ['A'], miembros: [], reputacion: {}, relaciones: [] };
    expect(normalizeOrg(vieja)).toEqual(vieja);
  });
  it('la búsqueda encuentra por organización, clasificación y distinción', () => {
    const e = { kind: 'faccion', title: 'Primer Pacto', data: { org: normalizeOrg({ tipo: 'alianza', matriz: 'La Orden', clasificacion: 'Primera Alianza', distincion: { tipo: 'especial' } }) } };
    expect(matchesQuery(e, 'orden')).toBe(true);
    expect(matchesQuery(e, 'primera alianza')).toBe(true);
    expect(matchesQuery(e, 'clasificacion especial')).toBe(true);
  });
});
