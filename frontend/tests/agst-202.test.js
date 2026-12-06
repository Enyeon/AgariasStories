// AgSt 2.02: Juego de Manos en la Forja y la Alfarería (si es mejor que atributo + herramienta).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { perfilForja } from '../src/domain/oficios/forja/perfil.js';
import { perfilFaena } from '../src/domain/oficios/faena/perfil.js';
import ALF from '../src/data/oficios/alfareria.json';

const pj = ({ dex = 18, str = 10, jdm = true, pericia = false } = {}) => {
  const c = createCharacter();
  c.abilities.destreza = dex;
  c.abilities.fuerza = str;
  c.abilities.sabiduria = 10;
  c.levels = [{ classKey: 'picaro', hpRoll: 8, improvement: null, featureChoices: {} }];
  c.proficiencies.skills = jdm ? ['Juego de Manos'] : [];
  if (pericia) c.proficiencies.expertise = ['Juego de Manos'];
  return c;
};

describe('Forja', () => {
  it('una etapa de Fuerza usa Juego de Manos si es mejor', () => {
    const c = pj();
    const s = computeSheet(c);
    const jdm = s.skills.find((x) => x.name === 'Juego de Manos').bonus;
    const b = perfilForja(c, s).bono({ atributo: 'fuerza', proceso: 'forjado' });
    expect(b.total).toBeGreaterThanOrEqual(jdm);
    expect(b.texto).toMatch(/Juego de Manos/);
  });
  it('si el atributo + herramienta es mejor, se queda con eso', () => {
    const c = pj({ dex: 8, str: 18, jdm: false });
    const b = perfilForja(c, computeSheet(c)).bono({ atributo: 'fuerza', proceso: 'forjado' });
    expect(b.texto).not.toMatch(/Juego de Manos/);
  });
});

describe('Alfarería', () => {
  it('el bono del oficio usa Juego de Manos si es mejor', () => {
    const c = pj({ pericia: true });
    const s = computeSheet(c);
    const p = perfilFaena(c, s, ALF);
    expect(p.desglose.habilidad).toBe('Juego de Manos');
    expect(p.B).toBe(s.skills.find((x) => x.name === 'Juego de Manos').bonus + p.desglose.maestria);
  });
});
