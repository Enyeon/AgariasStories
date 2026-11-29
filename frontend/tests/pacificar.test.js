import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { computeSheet } from '../src/domain/rules.js';
import { getRace } from '../src/data/index.js';
import { parseTraitSections } from '../src/domain/text-format.js';
import { aura, objetivo, tirar, registrar, nivelVinculo, ecos, normalizePacificar } from '../src/domain/pacificar.js';
import { huellaTexto } from '../src/domain/race-traits-update.js';

const jefes = (n) => ({ criaturas: Array.from({ length: n }, (_, i) => ({ id: `j${i}`, nombre: `Jefe ${i}`, tipo: 'jefe', ca: 15, veces: 1 })) });

describe('Pacificar', () => {
  it('la CD: ×1,5 con desventaja si está entera; ×1,3 sin desventaja si está herida', () => {
    expect(objetivo({ ca: 6, herido: false })).toMatchObject({ cd: 9, desventaja: true });
    expect(objetivo({ ca: 10, herido: false })).toMatchObject({ cd: 15, desventaja: true });
    expect(objetivo({ ca: 10, herido: true })).toMatchObject({ cd: 13, desventaja: false });
    expect(objetivo({ ca: 10, herido: true, persuasion: 4 }).bono).toBe(4);
    const t = tirar(objetivo({ ca: 10, herido: false }), { rng: (() => { const v = [0.9, 0.1]; return () => v.shift(); })() });
    expect(t.dados).toHaveLength(2);
    expect(t.natural).toBe(3);
    expect(t.exito).toBe(false);
    expect(tirar(objetivo({ ca: 30, herido: false }), { natural: 20 }).exito).toBe(true);
  });

  it('Aura: 1 casilla por jefe hasta 5; luego +2 casillas por jefe hasta 10 y niveles hasta 20', () => {
    expect(aura(jefes(0))).toMatchObject({ nivel: 0, casillas: 0 });
    expect(aura(jefes(1))).toMatchObject({ nivel: 1, casillas: 1, pies: 5 });
    expect(aura(jefes(5))).toMatchObject({ nivel: 1, casillas: 5 });
    expect(aura(jefes(6))).toMatchObject({ nivel: 2, casillas: 7 });
    expect(aura(jefes(7))).toMatchObject({ nivel: 3, casillas: 9 });
    expect(aura(jefes(8))).toMatchObject({ nivel: 4, casillas: 10, paz: 1 });
    expect(aura(jefes(30))).toMatchObject({ nivel: 20, casillas: 10, paz: 4 });
    // Un jefe repetido, un minijefe o una criatura normal no cuentan.
    expect(aura({ criaturas: [{ id: 'a', tipo: 'jefe', veces: 3 }, { id: 'b', tipo: 'minijefe', veces: 2 }, { id: 'c', tipo: 'normal', veces: 9 }] }).jefes).toBe(1);
  });

  it('Vínculo con la misma criatura: desde 3 veces, hasta 20, y facilita sólo a esa', () => {
    expect([0, 2, 3, 4, 5, 11, 999].map(nivelVinculo)).toEqual([0, 0, 1, 1, 2, 5, 20]);
    const lobo = { id: 'l', nombre: 'Lobo', tipo: 'normal', ca: 12, veces: 11 };
    expect(objetivo({ ca: 12, herido: false, criatura: lobo })).toMatchObject({ desventaja: false, bono: 5 });
    expect(objetivo({ ca: 12, herido: false, criatura: { ...lobo, veces: 999 } })).toMatchObject({ cd: 12 });
  });

  it('registra, sube el aura y guarda; los secretos dan ecos', () => {
    let r = registrar(jefes(5), { nueva: { nombre: 'Rey Sapo', tipo: 'jefe', ca: 14 } });
    expect(r.subeAura).toMatchObject({ nivel: 2, casillas: 7 });
    r = registrar(r.p, { nueva: { nombre: 'Polilla dorada', tipo: 'secreto', ca: 11 } });
    expect(ecos(r.p)).toMatchObject({ sellos: 1, libres: 1 });
    const c = createCharacter();
    c.pacificar = r.p;
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
    expect(back.pacificar.criaturas).toHaveLength(7);
    expect(normalizePacificar({ criaturas: [{ id: 'x', tipo: 'raro', ca: 99, veces: -2 }] }).criaturas[0]).toMatchObject({ tipo: 'normal', ca: 40, veces: 0 });
  });

  it('el Adaptado tiene Pacificar desde el nivel 1', () => {
    const c = createCharacter();
    c.levels = [{ classKey: 'adaptado', hpRoll: null, improvement: null, featureChoices: {} }];
    expect(computeSheet(c).pacifier).toBe(true);
  });
});

describe('Experimento 043: rasgos agrupados', () => {
  it('Naturaleza Sram agrupa sus apartados y la Maldición va aparte', () => {
    const s = parseTraitSections(getRace('Experimento 043 (Conejo)').info);
    const nat = s[0].items[0];
    expect(nat.title).toBe('Naturaleza Sram');
    expect(nat.sections.map((x) => x.title)).toEqual(['Tipo y tamaño', 'La raza no te daña', 'Sin rostro', 'Reserva de oxígeno']);
    expect(s.find((x) => x.heading === 'Maldición').items.map((x) => x.title)).toEqual(['Enfermedad de las estadísticas']);
  });

  it('un texto anterior sin editar se actualiza; uno editado se respeta', () => {
    const nuevo = getRace('Experimento 043 (Conejo)').info;
    const c = createCharacter();
    c.race.key = 'Experimento 043 (Conejo)';
    c.notes.raceTraits = 'Mis notas propias';
    expect(parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character.notes.raceTraits).toBe('Mis notas propias');
    c.notes.raceTraits = nuevo;
    expect(parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character.notes.raceTraits).toBe(nuevo);
    expect(huellaTexto(' abc ')).toBe(huellaTexto('abc'));
  });
});
