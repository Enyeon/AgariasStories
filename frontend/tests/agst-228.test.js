// AgSt 2.28: dotes que dan competencias a elección (Habilidoso…) y efectos
// de dotes; Ganadero, fase 3 (robar crías, animales de raza, Establos).
import { describe, it, expect } from 'vitest';
import F from '../src/data/feats.json';
import G from '../src/data/oficios/ganadero.json';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet, featAbilityOptions } from '../src/domain/rules.js';
import { getFeat } from '../src/data/index.js';
import { applyLevelUp, planLevelUp, setRace } from '../src/domain/progression.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { normalizeEffect } from '../src/domain/effects.js';
import { featChoiceStatus, toggleFeatChoice, listaHerramientas, opcionesDe, featPools } from '../src/domain/feat-choices.js';
import { autoChoices } from './helpers/auto-choices.js';
import { especie } from '../src/domain/oficios/ganadero/datos.js';
import { normalizarGanadero } from '../src/domain/oficios/ganadero/estado.js';
import { perfilGanadero } from '../src/domain/oficios/ganadero/perfil.js';
import {
  corralVacio, comprarAnimal, avanzar, robarCria, precioVenta, hayDeRaza, trabajar, mejor,
} from '../src/domain/oficios/ganadero/corral.js';

/** Bárbaro de nivel n con una dote en el nivel 4. */
function conDote(dote, n = 4) {
  let c = setRace(createCharacter(), 'Humano');
  let puesta = false;
  for (let i = 0; i < n; i++) {
    const plan = planLevelUp(c, 'barbaro', { subclass: 'senda1' });
    const subclass = plan.needsSubclass ? 'senda1' : null;
    let improvement = null;
    if (plan.needsImprovement) {
      improvement = puesta ? { type: 'asi', increases: { destreza: 1, sabiduria: 1 } } : { type: 'feat', name: dote, ability: featAbilityOptions(getFeat(dote))[0] ?? null };
      puesta = true;
    }
    const res = applyLevelUp(c, {
      classKey: 'barbaro', hpRoll: 7, subclass,
      improvement,
      featureChoices: { elecciones: autoChoices(c, 'barbaro', subclass) },
    });
    if (res.errors.length) throw new Error(`nivel ${i + 1}: ${res.errors.join(' ')}`);
    c = res.character;
  }
  return c;
}

describe('dotes con competencias a elección', () => {
  it('Habilidoso: tres habilidades o herramientas que cuentan en la hoja', () => {
    const c = conDote('Habilidoso');
    const [st] = featChoiceStatus(c);
    expect(st).toMatchObject({ quedan: 3, elegidas: [] });
    expect(toggleFeatChoice(c, st.key, 'habilidad:Sigilo')).toBe('');
    expect(toggleFeatChoice(c, st.key, 'herramienta:Laúd')).toBe('');
    expect(toggleFeatChoice(c, st.key, 'habilidad:Historia')).toBe('');
    expect(toggleFeatChoice(c, st.key, 'habilidad:Medicina')).toMatch(/Ya elegiste/);
    const sheet = computeSheet(c);
    const sigilo = sheet.skills.find((s) => s.name === 'Sigilo');
    expect(sigilo).toMatchObject({ proficient: true, granted: true });
    expect(sigilo.sources).toContainEqual({ kind: 'dote', label: 'Habilidoso' });
    expect(sheet.proficiencies.herramientas.map((x) => x.name)).toContain('Laúd');
    // Quitar una y elegir otra.
    expect(toggleFeatChoice(c, st.key, 'habilidad:Historia')).toBe('');
    expect(featChoiceStatus(c)[0].quedan).toBe(1);
    // Se guarda y vuelve igual.
    const back = normalizeCharacter(structuredClone(c)).character;
    expect(back.featChoices[st.key]).toEqual(['habilidad:Sigilo', 'herramienta:Laúd']);
  });
  it('Prodigio separa habilidad y herramienta; Músico sólo instrumentos', () => {
    const c = conDote('Prodigio');
    const [st] = featChoiceStatus(c);
    expect(toggleFeatChoice(c, st.key, 'herramienta:Laúd')).toBe('');
    expect(toggleFeatChoice(c, st.key, 'herramienta:Flauta')).toMatch(/no corresponde/);
    expect(toggleFeatChoice(c, st.key, 'habilidad:Atletismo')).toBe('');
    const musico = opcionesDe(featPools('Músico')[0]).map((o) => o.nombre);
    expect(musico).toContain('Laúd');
    expect(musico).not.toContain('Herramientas de ladrón');
    expect(listaHerramientas().length).toBeGreaterThan(20);
    expect(opcionesDe(featPools('Maestro de Armas')[0]).length).toBeGreaterThan(20);
  });
  it('todos los efectos nuevos de dotes son válidos y se aplican', () => {
    for (const [k, v] of Object.entries(F)) for (const e of v.efectos ?? []) expect(normalizeEffect(e), `${k}`).toBeTruthy();
    const c = conDote('Ligeramente blindado');
    expect(computeSheet(c).proficiencies.armaduras.find((x) => x.name === 'Armadura ligera')?.sources).toContainEqual({ kind: 'dote', label: 'Ligeramente blindado' });
    expect(computeSheet(conDote('Afortunado')).resources.find((r) => r.id === 'puntos-de-suerte')).toBeTruthy();
  });
  it('el Bárbaro de nivel 20 tiene máximo 25 en Fuerza (la caja dorada)', () => {
    const s = computeSheet(conDote('Alerta', 20)).scores;
    expect(s.fuerza.cap).toBe(25);
    expect(s.destreza.cap).toBe(20);
  });
});

// ── Ganadero, fase 3 ─────────────────────────────────────────────────────
const pj = (extra = {}) => ({ B: 30, esp: new Set(), lugares: 20, dineroCp: 1e8, inspiracion: false, robo: { fuente: 'Sigilo', valor: 30 }, ...extra });
const objetivos = [especie('lobo'), especie('cerdo')];

describe('robar crías', () => {
  it('con éxito: cría asustada que se calma si la cuidas', () => {
    const r = robarCria(corralVacio(1), 'lobo', pj(), { dia: 1, horasLibres: 8, seed: 'x', objetivos });
    expect(r.tirada.exito).toBe(true);
    expect(r.dano).toBe(0);
    const cria = r.corral.animales[0];
    expect(cria).toMatchObject({ especie: 'lobo', origen: 'robo', asustada: G.robo.asustada, nace: 1, gordura: 0 });
    let c = r.corral;
    for (let d = 1; d <= G.robo.asustada; d += 1) c = avanzar({ ...c, animales: c.animales.map((a) => ({ ...a, comido: d, cuidado: d })) }, d + 1).corral;
    expect(c.animales[0].asustada).toBeUndefined();
  });
  it('una noche sin comida o sin cuidado: la cría asustada muere', () => {
    const r = robarCria(corralVacio(1), 'lobo', pj(), { dia: 1, horasLibres: 8, seed: 'x', objetivos });
    const { corral, novedades } = avanzar(r.corral, 2);
    expect(corral.animales).toHaveLength(0);
    expect(novedades[0].texto).toMatch(/murió/);
  });
  it('si fallas, la madre ataca; si fallas por mucho, sin cría', () => {
    const r = robarCria(corralVacio(1), 'lobo', pj({ robo: { fuente: 'Sigilo', valor: -40 } }), { dia: 1, horasLibres: 8, seed: 'x', objetivos });
    expect(r.tirada.exito).toBe(false);
    expect(r.dano).toBeGreaterThan(0);
    expect(r.cria).toBe(false);
    expect(r.corral.animales).toHaveLength(0);
  });
  it('pide horas, lugar y una especie de aquí que críe', () => {
    expect(robarCria(corralVacio(1), 'lobo', pj(), { dia: 1, horasLibres: 1, seed: 'x', objetivos }).error).toMatch(/horas/);
    expect(robarCria(corralVacio(1), 'roc', pj(), { dia: 1, horasLibres: 8, seed: 'x', objetivos }).error).toBeTruthy();
    expect(robarCria(corralVacio(1), 'lobo', pj({ lugares: 0 }), { dia: 1, horasLibres: 8, seed: 'x', objetivos }).error).toMatch(/lugar/);
  });
  it('el remordimiento da desventaja al cuidar', () => {
    const c = avanzar(comprarAnimal(corralVacio(1), 'vaca', pj(), { dia: 1, oferta: [especie('vaca')] }).corral, 2).corral;
    expect(trabajar(c, 'cuidar', pj({ remordimiento: true }), { dia: 2, horasLibres: 8, seed: 'r' }).tirada.modo).toBe('desventaja');
    expect(normalizarGanadero({ remordimiento: true }).remordimiento).toBe(true);
  });
});

describe('animales de raza', () => {
  it('el Tratante los tiene algunos días, al triple', () => {
    const dias = Array.from({ length: 40 }, (_, i) => i + 1).filter((d) => hayDeRaza('vaca', d));
    expect(dias.length).toBeGreaterThan(3);
    expect(dias.length).toBeLessThan(25);
    const d = dias[0];
    const r = comprarAnimal(corralVacio(d), 'vaca', pj(), { dia: d, oferta: [especie('vaca')], raza: true, sexo: 'm' });
    expect(r.gastoCp).toBe(1000 * G.raza.precioCompra);
    expect(r.corral.animales[0].raza).toBe(true);
    const otro = Array.from({ length: 40 }, (_, i) => i + 1).find((x) => !hayDeRaza('vaca', x));
    expect(comprarAnimal(corralVacio(otro), 'vaca', pj(), { dia: otro, oferta: [especie('vaca')], raza: true }).error).toMatch(/raza/);
  });
  it('valen el doble y dan un punto más de calidad', () => {
    const a = { especie: 'vaca', gordura: 2, enfermo: false, raza: true };
    expect(precioVenta(a)).toBe(2 * precioVenta({ ...a, raza: false }));
    expect(mejor('comun')).toBe('fina');
    expect(mejor('excepcional')).toBe('excepcional');
    const c = comprarAnimal(corralVacio(1), 'cerdo', pj(), { dia: 1, oferta: [especie('cerdo')] }).corral;
    c.animales[0] = { ...c.animales[0], raza: true, gordura: 3 };
    const r = trabajar(c, 'sacrificar', pj(), { dia: 1, horasLibres: 8, seed: 's', sel: 0 });
    expect(r.lotes[0].calidad).toBe('excepcional');
  });
  it('las crías de dos padres de raza son de raza', () => {
    let c = corralVacio(1);
    for (const sexo of ['h', 'm']) c = comprarAnimal(c, 'cerdo', pj(), { dia: 1, oferta: [especie('cerdo')], sexo }).corral;
    c.animales = c.animales.map((a) => ({ ...a, raza: true, gordura: 2 }));
    c.animales[0].prenada = 2;
    const r = avanzar({ ...c, animales: c.animales.map((a) => ({ ...a, comido: 1, cuidado: 1 })) }, 2, { lugares: 20 });
    const crias = r.corral.animales.filter((a) => a.nace != null);
    expect(crias.length).toBeGreaterThan(0);
    expect(crias.every((x) => x.raza)).toBe(true);
  });
});

describe('Establos', () => {
  it('cada terreno con Establo suma 20 lugares', () => {
    const c = conDote('Alerta', 1);
    const sheet = computeSheet(c);
    expect(perfilGanadero(c, sheet).lugares).toBe(G.corral.lugares);
    expect(perfilGanadero(c, sheet, { establos: 2 }).lugares).toBe(G.corral.lugares + 2 * G.establo.lugares);
  });
});
