import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { addCompanion, creatureBlock, calidadSombra, pgSombra } from '../src/domain/companions.js';

describe('Criaturas: bloque propio completo y Sombra del SK', () => {
  it('guarda atributos, detalles y listas de acciones', () => {
    const r = addCompanion(createCharacter(), {
      bond: 'mascota', name: 'Lobo', custom: {
        size: 'Mediano', type: 'Bestia', ac: '13', acNote: 'Armadura natural', hpMax: '11', speed: '40 pies',
        abilities: { fuerza: 12, destreza: 15, constitucion: 12, inteligencia: 3, sabiduria: 12, carisma: 6 },
        skills: 'Percepción +3', senses: 'Percepción pasiva 13', challenge: '1/4',
        traits: [{ name: 'Olfato agudo', text: 'Ventaja en Percepción por olfato.' }, { name: '', text: '' }],
        actions: [{ name: 'Mordisco', text: '+4 a impactar, 2d4 + 2 perforante.' }],
        bonusActions: [{ name: 'Brinco', text: 'Se mueve 10 pies.' }],
        reactions: [], legendary: [],
      },
    });
    expect(r.errors).toEqual([]);
    const c = r.character.companions[0];
    expect(c.custom.traits).toHaveLength(1);
    const b = creatureBlock(c, r.character);
    expect(b).toMatchObject({ ac: 13, acNote: 'Armadura natural', hpMax: 11, challenge: '1/4' });
    expect(b.abilities.destreza).toBe(15);
    expect(b.bonusActions[0].name).toBe('Brinco');
    expect(b.lines.map((l) => l.label)).toContain('Habilidades');
  });

  it('la sombra conserva un porcentaje de los PG según su Calidad', () => {
    expect(calidadSombra('1/4').nombre).toBe('Blanca');
    expect(calidadSombra('8').nombre).toBe('Amarilla');
    expect(calidadSombra('16').nombre).toBe('Naranja');
    expect(calidadSombra('30').nombre).toBe('Roja');
    expect(pgSombra(37, '3')).toBe(18); // «Redondea hacia abajo»
    const r = addCompanion(createCharacter(), {
      bond: 'sombra', name: 'Sombra de lobo terrible', sombra: { cr: '1', hpOriginal: 37 },
      custom: { hpMax: 37, resistances: 'Frío', legendary: [{ name: 'X', text: 'y' }] },
    });
    const c = r.character.companions[0];
    expect(c.sombra).toEqual({ cr: '1', hpOriginal: 37 });
    const b = creatureBlock(c, r.character);
    expect(b.hpMax).toBe(18);
    expect(b.calidad.id).toBe('blanca');
    expect(b.legendary).toEqual([]);
    expect(b.lines.some((l) => l.label === 'Resistencias')).toBe(false);
  });
});
