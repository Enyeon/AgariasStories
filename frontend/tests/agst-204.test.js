// AgSt 2.04: rasgos de los materiales en las armas y armaduras forjadas.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, entregarObra } from '../src/domain/oficios/forja/proyecto.js';
import RASGOS from '../src/data/oficios/forja-rasgos.json';
import { materialDe } from '../src/domain/oficios/forja/datos.js';

const calc = (forma, mat) => calcular(nuevoDiseno({ forma, materiales: { [forma === 'espada-larga' ? 'hoja' : 'placas']: mat } }), { rango: 4 });

describe('datos', () => {
  it('todos los materiales con rasgos existen en la Forja', () => {
    for (const id of Object.keys(RASGOS.materiales)) expect(materialDe(id), id).toBeTruthy();
  });
});

describe('armas', () => {
  it('cobre: −1 al daño; wolframio: +2 al daño y −1 al ataque', () => {
    expect(calc('espada-larga', 'mineria:cobre').arma.extra).toContain('−1');
    const w = calc('espada-larga', 'mineria:wolframita');
    expect(w.arma.extra).toContain('+2');
    expect(w.arma.ataqueMaterial).toBe(-1);
  });
  it('mithril: +1 a la iniciativa como efecto de la ficha; el acero no tiene rasgos', () => {
    expect(calc('espada-larga', 'mineria:mithril').efectosMotor).toContainEqual({ type: 'bono', target: 'iniciativa', value: 1 });
    expect(calc('espada-larga', 'mineria:hierro').rasgos).toEqual([]);
  });
});

describe('armaduras', () => {
  it('wolframio: +1 CA y −5 pies; el rasgo de arma no se aplica', () => {
    const c = calc('coraza', 'mineria:wolframita');
    expect(c.efectosMotor).toContainEqual({ type: 'bono', target: 'ca', value: 1 });
    expect(c.efectosMotor).toContainEqual({ type: 'bono', target: 'velocidad', value: -5 });
    expect(c.arma).toBeNull();
  });
});

describe('de la Forja a la ficha', () => {
  it('una espada de mithril equipada suma +1 a la iniciativa', () => {
    let c = createCharacter();
    c.equipment.coins.gp = 500;
    c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
    c.oficios = { bolsas: { mineria: { contenido: { 'mithril|comun': 5 } }, lenador: { contenido: { 'pino|comun': 2 } } } };
    const d = nuevoDiseno({ forma: 'espada-larga', materiales: { hoja: 'mineria:mithril', empunadura: 'lenador:pino' } });
    const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 4 });
    expect(ini.error).toBeUndefined();
    c = ini.character;
    const p = forjaDe(c).proyectos[0];
    c.oficios.estado.forja.proyectos[0] = { ...p, estado: 'terminado', q: [0.2] };
    const fin = entregarObra(c, { proyectoId: p.id, dia: 3, rangoIndice: 4, autor: 'Brann' });
    expect(fin.error).toBeUndefined();
    expect(fin.item.notes).toMatch(/Mithril/);
    const antes = computeSheet(fin.character).initiative;
    fin.item.equipped = true;
    const despues = computeSheet(fin.character).initiative;
    expect(despues - antes).toBe(1);
  });
});
