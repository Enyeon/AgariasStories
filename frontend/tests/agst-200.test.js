// AgSt 2.00: Clérigo del Dominio de la Guerra con armas marciales y armadura pesada; Loxodon con +2 CON y «Trompa».
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { applyLevelUp, planLevelUp, setRace } from '../src/domain/progression.js';
import { getRace } from '../src/data/index.js';
import { autoChoices } from './helpers/auto-choices.js';

function levelUp(c, classKey, sub) {
  const plan = planLevelUp(c, classKey, { subclass: sub });
  const subclass = plan.needsSubclass ? sub : null;
  const res = applyLevelUp(c, { classKey, hpRoll: 5, subclass, improvement: plan.needsImprovement ? { type: 'asi', increases: { sabiduria: 2 } } : null,
    featureChoices: { elecciones: autoChoices(c, classKey, subclass) } });
  if (res.errors.length) throw new Error(res.errors.join(' '));
  return res.character;
}
const clerigo = (n, sub) => { let c = setRace(createCharacter(), 'Humano'); for (let i = 0; i < n; i += 1) c = levelUp(c, 'clerigo', sub); return c; };
const nombres = (lista) => JSON.stringify(lista ?? []).toLowerCase();

describe('Dominio de la Guerra', () => {
  it('al elegirlo (nivel 3) da armas marciales y armadura pesada', () => {
    const p = computeSheet(clerigo(3, 'guerra')).proficiencies;
    expect(nombres(p.armaduras)).toMatch(/pesada/);
    expect(nombres(p.armas)).toMatch(/marciales/);
  });
  it('otro dominio no lo da por sí solo', () => {
    const c = clerigo(3, 'vida');
    const tieneProtector = JSON.stringify(c.levels).includes('protector');
    if (!tieneProtector) expect(nombres(computeSheet(c).proficiencies.armaduras)).not.toMatch(/pesada/);
  });
});

describe('Loxodon', () => {
  it('+2 Constitución y +1 Sabiduría; «Trompa», no «Tronco»', () => {
    const r = getRace('Loxodon');
    expect(r.constitucion).toBe(2);
    expect(r.fuerza).toBeUndefined();
    expect(r.sabiduria).toBe(1);
    expect(r.info).toMatch(/Trompa\./);
    expect(r.info.toLowerCase()).not.toMatch(/tronco/);
  });
});
