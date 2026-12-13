// AgSt 2.34: elegir conjuros desde la Biblioteca, aviso al DM si se pasa de
// la cantidad, puntito amarillo en Rasgos y Conjuros, y la elección del
// atributo del Shadow Knight de nivel 20.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet, milestoneStatChoices, abilityCaps, improvementBonuses } from '../src/domain/rules.js';
import { applyLevelUp, setRace } from '../src/domain/progression.js';
import { knownChoices } from '../src/domain/class-choices.js';
import { spellChoiceSlots, describeSlot, slotAccepts, addSpellToSlot, spellOverage, overageEvent, overageGrew } from '../src/domain/spell-picks.js';
import { TABS } from '../src/views/sheet/index.js';
import { spellAllowance } from '../src/views/sheet/spells.js';
import { EVENT_KINDS } from '../src/domain/campaign-play.js';
import SHADOW from '../src/data/classes/shadow.json';

const SPELLS = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../src/data/spells.json'), 'utf8'));

function pj(classKey, levels, race = 'Humano') {
  let c = setRace(createCharacter({ name: 'Ana' }), race);
  for (let i = 0; i < levels; i++) {
    const r = applyLevelUp(c, { classKey, hpRoll: 4 });
    expect(r.errors).toEqual([]);
    c = r.character;
  }
  return c;
}
const tab = (id) => TABS.find((t) => t.id === id);
const nivel1 = Object.entries(SPELLS).find(([, s]) => s.nivel === '1' && s.conjuradorTrue?.mago)?.[0] ?? Object.entries(SPELLS).find(([, s]) => String(s.nivel) === '1' && s.conjuradorTrue?.mago)[0];
const truco = Object.entries(SPELLS).find(([, s]) => s.nivel === 'Truco' && s.conjuradorTrue?.mago)[0];

describe('elegir conjuros desde la Biblioteca', () => {
  it('el Libro de conjuros del Mago se describe con detalle', () => {
    const c = pj('mago', 1);
    const slots = spellChoiceSlots(c);
    expect(slots).toEqual([expect.objectContaining({ key: 'mago|libro-conjuros', titulo: 'Libro de conjuros', cantidad: 6 })]);
    expect(describeSlot(slots[0])).toBe('6 conjuros de Mago de nivel 1');
  });

  it('sólo acepta lo que sirve (clase, nivel) y lo añade al libro', () => {
    let c = pj('mago', 1);
    const slot = spellChoiceSlots(c)[0];
    expect(slotAccepts(c, slot, nivel1, SPELLS[nivel1])).toBe(true);
    expect(slotAccepts(c, slot, truco, SPELLS[truco])).toBe(false);
    const alto = Object.entries(SPELLS).find(([, s]) => String(s.nivel) === '3' && s.conjuradorTrue?.mago)[0];
    expect(slotAccepts(c, slot, alto, SPELLS[alto])).toBe(false);
    const r = addSpellToSlot(c, slot.key, nivel1, SPELLS);
    expect(r.errors).toEqual([]);
    c = r.character;
    expect(knownChoices(c, 'mago')['libro-conjuros']).toEqual([nivel1]);
    expect(spellChoiceSlots(c)[0].cantidad).toBe(5);
    expect(computeSheet(c).spellcasting.bookSpells).toContain(nivel1);
    // Ya está en el libro: no se añade dos veces.
    expect(addSpellToSlot(c, slot.key, nivel1, SPELLS).errors.join(' ')).toMatch(/no sirve/);
  });

  it('el resumen de lo que falta usa las mismas elecciones', () => {
    const c = pj('mago', 1);
    const a = spellAllowance({ character: c, sheet: computeSheet(c), spells: SPELLS });
    expect(a.choices[0]).toMatchObject({ classKey: 'mago', titulo: 'Libro de conjuros', cantidad: 6, descripcion: '6 conjuros de Mago de nivel 1' });
    expect(a.hasCantrips).toBe(true);
  });
});

describe('pasarse de la cantidad: aviso al DM', () => {
  it('cuenta los trucos de más y arma el aviso del registro', () => {
    const c = pj('mago', 1);
    const sheet = computeSheet(c);
    const limite = sheet.spellcasting.entries[0].cantrips;
    const trucos = Object.entries(SPELLS).filter(([, s]) => s.nivel === 'Truco' && s.conjuradorTrue?.mago).map(([n]) => n);
    expect(spellOverage(c, sheet, SPELLS)).toEqual([]);
    c.spells.known = trucos.slice(0, limite + 1);
    const over = spellOverage(c, computeSheet(c), SPELLS);
    expect(over).toEqual([{ tipo: 'trucos', nombre: 'Trucos', usados: limite + 1, limite }]);
    expect(overageGrew([], over)).toBe(true);
    expect(overageGrew(over, over)).toBe(false);
    const ev = overageEvent(c, over);
    expect(ev).toMatchObject({ kind: 'conjuros', visibility: 'privado' });
    expect(ev.text).toMatch(/Ana tiene más conjuros.*trucos: 4 de 3|trucos/);
    expect(EVENT_KINDS.conjuros).toBeTruthy();
  });
});

describe('puntito amarillo', () => {
  it('Conjuros: con elecciones o huecos libres', () => {
    const c = pj('mago', 1);
    expect(tab('conjuros').attention({ character: c, sheet: computeSheet(c), spells: SPELLS })).toBe(true);
    const g = setRace(createCharacter({ name: 'Sin magia' }), 'Humano');
    expect(tab('conjuros').attention({ character: g, sheet: computeSheet(g), spells: SPELLS })).toBe(false);
  });
  it('Rasgos: competencias de la raza sin elegir', () => {
    const c = setRace(createCharacter({ name: 'Rata' }), 'Rátugo (Plagueborn)');
    expect(tab('rasgos').attention({ character: c, sheet: computeSheet(c) })).toBe(true);
    c.featChoices = { ...(c.featChoices ?? {}), 'raza:Rátugo (Plagueborn)': ['habilidad:Sigilo'] };
    expect(tab('rasgos').attention({ character: c, sheet: computeSheet(c) })).toBe(false);
  });
});

describe('Shadow Knight 20: Destreza o Inteligencia', () => {
  it('el rasgo lo explica y se elige (sin elegir, queda pendiente)', () => {
    expect(SHADOW.niveles['20'].infoBlock.blockCero.descripcion).toMatch(/Destreza.*Inteligencia/s);
    const c = createCharacter();
    c.levels = Array.from({ length: 20 }, () => ({ classKey: 'shadow', hpRoll: 6, improvement: null, featureChoices: {} }));
    const [m] = milestoneStatChoices(c);
    expect(m).toMatchObject({ classLevel: 20, count: 1, bonus: 2, opciones: ['destreza', 'inteligencia'], elegidos: [], faltan: 1 });
    expect(tab('rasgos').attention({ character: c, sheet: computeSheet(c) })).toBe(true);
    c.levels[19].featureChoices.statAmount = ['inteligencia'];
    expect(milestoneStatChoices(c)[0].faltan).toBe(0);
    expect(improvementBonuses(c).inteligencia).toBe(2);
    expect(abilityCaps(c).inteligencia).toBe(25);
    expect(abilityCaps(c).destreza).toBeLessThan(25);
  });
});
