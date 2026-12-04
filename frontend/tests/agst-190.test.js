// AgSt 1.90: efecto «velocidad_extra» (vuelo, nado, escalada… en las Velocidades de la ficha).
import { describe, it, expect } from 'vitest';
import { createCharacter, createTrait } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { normalizeEffect, describeEffect } from '../src/domain/effects.js';
import { injertoDe, rasgoInjerto } from '../src/domain/oficios/alquimia/modificar.js';

const vel = (c, key) => computeSheet(c).speeds.find((s) => s.key === key);

describe('velocidad_extra', () => {
  it('valida la velocidad y los pies', () => {
    expect(normalizeEffect({ type: 'velocidad_extra', key: 'fly', value: 30 })).toEqual({ type: 'velocidad_extra', key: 'fly', value: 30 });
    expect(normalizeEffect({ type: 'velocidad_extra', key: 'velocidad', value: 30 })).toBeNull(); // caminar va por «bono»
    expect(normalizeEffect({ type: 'velocidad_extra', key: 'fly', value: 2 })).toBeNull();
    expect(describeEffect({ type: 'velocidad_extra', key: 'swim', value: 30 })).toBe('Nado: 30 pies (6 casillas)');
  });
  it('un rasgo da la velocidad; vale la mayor; el valor escrito a mano manda', () => {
    const c = createCharacter();
    expect(vel(c, 'fly').value).toBeNull();
    c.traits = [createTrait({ name: 'Alas', effects: [{ type: 'velocidad_extra', key: 'fly', value: 30 }] }), createTrait({ name: 'Más alas', effects: [{ type: 'velocidad_extra', key: 'fly', value: 40 }] })];
    expect(vel(c, 'fly')).toMatchObject({ value: 40, fromEffect: 40, effectLabel: expect.stringContaining('Más alas') });
    c.combat.speedOverrides.fly = 10;
    expect(vel(c, 'fly').value).toBe(10);
  });
  it('los injertos de alas y de cola llenan las Velocidades', () => {
    const c = createCharacter();
    for (const id of ['alas-injertadas', 'cola-prensil']) c.traits = [...(c.traits ?? []), rasgoInjerto({ nombre: id, texto: '', efectos: injertoDe(id).efectos, secundario: null })];
    expect(vel(c, 'fly').value).toBe(30);
    expect(vel(c, 'climb').value).toBe(20);
  });
});
