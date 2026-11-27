import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { racialBonuses } from '../src/domain/rules.js';
import { limitesSombras } from '../src/domain/companions.js';
import {
  addCompanion, creatureBlock, capacidadesSombra, elegirCapacidadesSombra, opcionesElevacion, elevarSombra, calidadSombra,
} from '../src/domain/companions.js';

const sombra = (name, cr = '1', extra = {}) => ({
  bond: 'sombra', name, sombra: { cr, hpOriginal: 40 },
  custom: {
    hpMax: 40, abilities: { fuerza: 19, destreza: 14, constitucion: 14, inteligencia: 3, sabiduria: 12, carisma: 6 },
    resistances: 'Frío',
    traits: [{ name: 'Olfato agudo', text: 'Ventaja.' }, { name: 'Táctica de manada', text: 'Ventaja con aliados.' }],
    actions: [{ name: 'Mordisco', text: '2d6.' }, { name: 'Zarpazo', text: '1d8.' }],
    bonusActions: [{ name: 'Brinco', text: '10 pies.' }],
    reactions: [{ name: 'Parada', text: '+2 CA.' }],
    legendary: [{ name: 'Ataque', text: 'Ataca.' }],
    ...extra,
  },
});
const con = (...comps) => comps.reduce((c, x) => addCompanion(c, x).character, createCharacter());

describe('Sombras: capacidades elegidas y Elevación de la Calidad', () => {
  it('guarda todo, pide elegir y sólo muestra lo conservado', () => {
    const c = con(sombra('Lobo'));
    const lobo = c.companions[0];
    expect(lobo.custom.actions).toHaveLength(2);
    let cap = capacidadesSombra(lobo, c);
    expect(cap.pendiente).toBe(true);
    expect(cap.grupos.map((g) => [g.id, g.max, g.todas.length])).toEqual([['habilidades', 1, 3], ['acciones', 1, 2], ['reacciones', 0, 1]]);
    const b0 = creatureBlock(lobo, c);
    expect(b0.pendiente).toBe(true);
    expect(b0.legendary).toEqual([]);
    expect(b0.lines.map((l) => l.label)).not.toContain('Resistencias');
    // Elegir mal → error; bien → filtra el bloque.
    expect(elegirCapacidadesSombra(c, lobo.id, { habilidades: [], acciones: [], reacciones: [] }).errors).not.toEqual([]);
    const ok = elegirCapacidadesSombra(c, lobo.id, { habilidades: ['bonusActions|Brinco'], acciones: ['actions|Zarpazo'], reacciones: [] });
    expect(ok.errors).toEqual([]);
    const l2 = ok.character.companions[0];
    cap = capacidadesSombra(l2, ok.character);
    expect(cap.pendiente).toBe(false);
    const b = creatureBlock(l2, ok.character);
    expect(b.actions.map((x) => x.name)).toEqual(['Zarpazo']);
    expect(b.traits).toEqual([]);
    expect(b.bonusActions.map((x) => x.name)).toEqual(['Brinco']);
    expect(b.reactions).toEqual([]);
    expect(b.hpMax).toBe(20);
    // Sobrevive a guardar y cargar, y el bloque original sigue completo.
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(ok.character)))).character;
    expect(back.companions[0].sombra.elegidas.acciones).toEqual(['actions|Zarpazo']);
    expect(back.companions[0].custom.traits).toHaveLength(2);
  });

  it('una sombra sin sobrantes no pide nada', () => {
    const c = con({ bond: 'sombra', name: 'Rata', sombra: { cr: '0' }, custom: { hpMax: 2, actions: [{ name: 'Mordisco', text: '1.' }] } });
    expect(capacidadesSombra(c.companions[0], c).pendiente).toBe(false);
    expect(creatureBlock(c.companions[0], c).actions).toHaveLength(1);
  });

  it('elevar: sacrifica exactamente las pedidas de su Calidad y gana la mejora', () => {
    const c = con(sombra('Alfa'), ...[1, 2, 3, 4, 5].map((i) => sombra(`Blanca ${i}`)), sombra('Gigante', '9'));
    const alfa = c.companions[0];
    const op = opcionesElevacion(c, alfa.id);
    expect(op.necesarias).toBe(4);
    expect(op.candidatas).toHaveLength(5);
    expect(op.otras.map((x) => x.name)).toEqual(['Gigante']);
    expect(op.siguiente.id).toBe('amarilla');
    const ids = op.candidatas.slice(0, 4).map((x) => x.id);
    expect(elevarSombra(c, alfa.id, ids.slice(0, 3), 'fuerza').errors).not.toEqual([]);
    expect(elevarSombra(c, alfa.id, [...ids.slice(0, 3), op.otras[0].id], 'fuerza').errors).not.toEqual([]);
    expect(elevarSombra(c, alfa.id, ids, '').errors).not.toEqual([]);
    const r = elevarSombra(c, alfa.id, ids, 'fuerza');
    expect(r.errors).toEqual([]);
    expect(r.character.companions.map((x) => x.name)).toEqual(['Alfa', 'Blanca 5', 'Gigante']);
    const a2 = r.character.companions[0];
    expect(calidadSombra(a2.sombra).id).toBe('amarilla');
    const b = creatureBlock(a2, r.character);
    expect(b.calidad.id).toBe('amarilla');
    expect(b.elevada).toBe(true);
    expect(b.hpMax).toBe(22); // 55 % de 40
    expect(b.abilities.fuerza).toBe(20);
    // Amarilla: ahora caben 1 reacción.
    expect(capacidadesSombra(a2, r.character).grupos.find((g) => g.id === 'reacciones').max).toBe(1);
  });

  it('las mejoras respetan el tope (20; 23 en Roja) y los PG suben con el máximo', () => {
    const c = con({ ...sombra('Reina', '22'), currentHp: 10 });
    const reina = c.companions[0];
    expect(calidadSombra(reina.sombra).id).toBe('naranja');
    const base = creatureBlock(reina, c).hpMax; // 60 % de 40 = 24
    const extra = con(...Array.from({ length: 8 }, (_, i) => sombra(`N${i}`, '16'))).companions;
    const c2 = { ...c, companions: [...c.companions, ...extra] };
    const r = elevarSombra(c2, reina.id, extra.map((x) => x.id), 'fuerza');
    expect(r.errors).toEqual([]);
    const b = creatureBlock(r.character.companions[0], r.character);
    expect(b.calidad.id).toBe('roja');
    expect(b.abilities.fuerza).toBe(23);
    expect(b.hpMax).toBe(26);
    expect(r.character.companions[0].currentHp).toBe(10 + 26 - base);
    expect(b.lines.some((l) => l.text.includes('mágicos'))).toBe(true);
    expect(opcionesElevacion(r.character, reina.id).siguiente).toBeNull();
  });

  it('el multiataque no ocupa un espacio de acción y sólo se conserva si se marca', () => {
    const c = con(sombra('Oso', '1', { multiattack: 'Dos ataques: Mordisco y Zarpazo.', actions: [{ name: 'Multiataque', text: 'viejo' }, { name: 'Mordisco', text: '2d6.' }] }));
    const oso = c.companions[0];
    expect(oso.custom.multiattack).toBe('Dos ataques: Mordisco y Zarpazo.');
    const cap = capacidadesSombra(oso, c);
    expect(cap.grupos.find((g) => g.id === 'acciones').todas.map((x) => x.name)).toEqual(['Mordisco']);
    expect(cap.multiataque).toBe('Dos ataques: Mordisco y Zarpazo.');
    const sin = elegirCapacidadesSombra(c, oso.id, { habilidades: ['traits|Olfato agudo'], acciones: ['actions|Mordisco'], reacciones: [] }, false).character;
    let b = creatureBlock(sin.companions[0], sin);
    expect(b.multiattack).toBe('');
    expect(b.actions.map((x) => x.name)).toEqual(['Mordisco']);
    const con2 = elegirCapacidadesSombra(c, oso.id, { habilidades: ['traits|Olfato agudo'], acciones: ['actions|Mordisco'], reacciones: [] }, true).character;
    b = creatureBlock(con2.companions[0], con2);
    expect(b.multiattack).toBe('Dos ataques: Mordisco y Zarpazo.');
    expect(parseDocument(JSON.parse(JSON.stringify(createDocument(con2)))).character.companions[0].sombra.multiataque).toBe(true);
  });

  it('Humano Variante: +1 a dos características', () => {
    const c = createCharacter();
    c.race.key = 'Humano Variante';
    c.race.abilityChoices = [['fuerza', 'destreza']];
    const b = racialBonuses(c);
    expect(b.fuerza).toBe(1);
    expect(b.destreza).toBe(1);
  });

  it('límite de sombras activas y reservadas según el nivel de Shadow Knight', () => {
    let c = con(sombra('A'), sombra('B'), sombra('C'), sombra('D'));
    expect(limitesSombras(c)).toBeNull();
    c = { ...c, levels: Array.from({ length: 5 }, () => ({ classKey: 'shadow', hpRoll: 4, improvement: null, featureChoices: {} })) };
    c.companions[0] = { ...c.companions[0], present: false };
    const l = limitesSombras(c);
    expect(l).toMatchObject({ activas: 2, reservadas: 4, usadasActivas: 3, usadasReservadas: 1, sobranActivas: 1, sobranReservadas: 0 });
    c = { ...c, levels: c.levels.slice(0, 1) };
    expect(limitesSombras(c)).toMatchObject({ activas: 1, reservadas: 2 });
  });
});
