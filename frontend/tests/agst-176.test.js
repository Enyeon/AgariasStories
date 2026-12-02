// AgSt 1.76: Inicio de la Alianza (cifras, pendientes, obras) y vista enfocada.
import { describe, it, expect } from 'vitest';
import { cifras, pendientes, obrasEnCurso, enfoqueInicial } from '../src/domain/alianzas/inicio.js';

const alianza = (extra = {}) => ({
  allianceId: 'a1', name: 'El Yunque', level: 3, government: 'lider', treasuryCp: 5000,
  members: [{ memberKey: 'pc:l', pcId: 'l', role: 'lider' }, { memberKey: 'pc:m', pcId: 'm', role: 'miembro' }, { memberKey: 'pnj:x', npcName: 'Viejo Tom', role: 'miembro' }],
  lands: [{ plotId: 'p1' }], proposals: [], ...extra,
});
const site = {
  plotId: 'p1', plot: { name: 'Molino' },
  layout: { cols: 10, rows: 10, entrance: [5, 9], roads: [], buildings: [
    { uid: 'c', id: 'casa', x: 0, y: 0, rot: 0, w: 4, h: 5, state: 'obra', ends: 12 },
    { uid: 'p', id: 'pozo', x: 7, y: 0, rot: 0, w: 1, h: 1, state: 'operativa' },
  ] },
};

describe('cifras', () => {
  it('tesoro, terrenos, obras, población y propuestas', () => {
    const c = cifras(alianza({ proposals: [{ status: 'abierta' }, { status: 'aprobada' }] }), {
      people: { debtCp: 300, occupants: 3, capacity: 10, events: [{ status: 'abierto' }] }, sites: [site], day: 10,
    });
    expect(c).toMatchObject({ tesoroCp: 5000, deudaCp: 300, terrenos: { n: 1, max: 1 }, obras: { n: 1, proxima: 2 }, poblacion: { n: 3, max: 10 }, propuestas: 1, enJuego: 1 });
  });
  it('obras en curso, la que termina antes primero', () => {
    const s2 = { ...site, layout: { ...site.layout, buildings: [...site.layout.buildings, { uid: 'z', id: 'almacen', x: 0, y: 6, rot: 0, w: 4, h: 4, state: 'obra', ends: 11, repair: true }] } };
    expect(obrasEnCurso([s2], 10).map((o) => [o.label, o.left, o.repair])).toEqual([['Almacén', 1, true], ['Casa familiar', 2, false]]);
  });
});

describe('pendientes', () => {
  it('modo Líder: el Líder aprueba lo de otros, no lo suyo; un miembro no', () => {
    const a = alianza({ proposals: [{ proposalId: 'p1', status: 'abierta', title: 'Retiro', authorKey: 'pc:m' }, { proposalId: 'p2', status: 'abierta', title: 'Mío', authorKey: 'pc:l' }] });
    expect(pendientes(a, { pcId: 'l', myPcs: ['l'] }).filter((t) => t.tipo === 'aprobar').map((t) => t.id)).toEqual(['p1']);
    expect(pendientes(a, { pcId: 'm', myPcs: ['m'] }).filter((t) => t.tipo === 'aprobar')).toEqual([]);
  });
  it('Mesa redonda: votar si falta mi voto; el DM, por los PNJ', () => {
    const a = alianza({ government: 'mesa', proposals: [{ proposalId: 'p1', status: 'abierta', title: 'Obra', votes: { 'pc:l': 'favor' } }] });
    expect(pendientes(a, { pcId: 'l', myPcs: ['l'] }).some((t) => t.tipo === 'votar')).toBe(false);
    expect(pendientes(a, { pcId: 'm', myPcs: ['m'] })[0]).toMatchObject({ tipo: 'votar', seccion: 'props' });
    expect(pendientes(a, { esDm: true })[0].texto).toMatch(/1 PNJ/);
  });
  it('familias por decidir, eventos del DM, deuda, caminos y viviendas', () => {
    const people = { debtCp: 10, capacity: 0, occupants: 0, events: [
      { eventId: 'e1', decide: 'alianza', status: 'abierto', title: 'La familia Sal', icon: '🏡' },
      { eventId: 'e2', decide: 'dm', status: 'oculto', title: 'Bandidos', icon: '🗡️' }] };
    const tipos = (o) => pendientes(alianza(), { people, sites: [site], ...o }).map((t) => t.tipo);
    expect(tipos({ pcId: 'l', myPcs: ['l'] })).toEqual(['decidir', 'deuda', 'camino', 'vivienda']);
    expect(tipos({ pcId: 'm', myPcs: ['m'] })).toEqual(['deuda', 'vivienda']);
    expect(tipos({ esDm: true })).toEqual(['decidir', 'resolver', 'deuda', 'camino', 'vivienda']);
  });
});

describe('vista enfocada', () => {
  it('primero una Alianza mía; si no hay, la primera; si no, el grupo', () => {
    const list = [{ allianceId: 'x', members: [] }, { allianceId: 'y', members: [{ pcId: 'p' }] }];
    expect(enfoqueInicial({ alliances: list, myPcs: ['p'] })).toBe('a:y');
    expect(enfoqueInicial({ alliances: list, myPcs: ['p'], esDm: true })).toBe('a:x');
    const both = [{ allianceId: 'x', members: [{ pcId: 'p' }] }, { allianceId: 'y', members: [{ pcId: 'p' }] }];
    expect(enfoqueInicial({ alliances: both, myPcs: ['p'], peso: (a) => (a.allianceId === 'y' ? 3 : 1) })).toBe('a:y');
    expect(enfoqueInicial({ alliances: both, esDm: true, peso: (a) => (a.allianceId === 'y' ? 2 : 0) })).toBe('a:y');
    expect(enfoqueInicial({ alliances: [], groups: [{ groupId: 'g' }] })).toBe('g:g');
    expect(enfoqueInicial({})).toBeNull();
  });
});
