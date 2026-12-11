// AgSt 2.24: celdas en los comerciantes tecnológicos de Lord 100; dispositivos
// tecnológicos en la Forja (con el daño topado como la Guía); bono de la Obra Maestra.
import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular, energiaArma } from '../src/domain/oficios/forja/diseno.js';
import { formaDe } from '../src/domain/oficios/forja/datos.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, entregarObra, bonoObraMaestra } from '../src/domain/oficios/forja/proyecto.js';
import { municionDe, disponiblesPara } from '../src/domain/armas.js';
import { cargasPorDisparo, cargaDe, crearCelda } from '../src/domain/celdas.js';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';

const disenoDe = (texto, extra = {}) => {
  const r = interpretar(texto);
  return nuevoDiseno({ forma: r.forma, componentes: r.componentes, efectos: r.efectos, ...extra });
};
function pj(gp = 5000) {
  const c = createCharacter();
  c.identity.name = 'Kira';
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  return c;
}
/** Termina un proyecto a mano con la calidad que se pida (sin tirar las etapas). */
function terminar(c, d, calidad = 'comun') {
  const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 4 });
  if (ini.error) throw new Error(ini.error);
  const f = forjaDe(ini.character);
  const p = f.proyectos[0];
  ini.character.oficios.estado.forja = f;
  p.estado = 'terminado';
  p.fallos = 0;
  p.clave20 = true;
  p.q = [{ comun: 1, bueno: 2, excelente: 3, 'obra-maestra': 4 }[calidad]];
  p.matQ = 0;
  return entregarObra(ini.character, { proyectoId: p.id, dia: 5, rangoIndice: 4, autor: 'Kira' });
}

describe('celdas en Lord 100 (2.24)', () => {
  it('sólo las venden los comerciantes tecnológicos, desde los pisos de laboratorio', () => {
    const ctx = buildShopContext({ world: 'lord100' });
    const stockDe = (piso) => {
      const w = reconcileWorld(floors.setFloor(createWorld(ctx, { seed: 'c224', warmupDays: 0 }), ctx, piso).world, ctx);
      return Object.entries(w.shops ?? {}).flatMap(([id, st]) => Object.keys(st.stock ?? {}).filter((k) => k.startsWith('celda-')).map((k) => [id, k]));
    };
    expect(stockDe(30)).toEqual([]);
    const arriba = stockDe(82);
    expect(arriba.length).toBeGreaterThan(0);
    expect(arriba.every(([id]) => id.includes('tecnologico'))).toBe(true);
    expect(arriba.some(([, k]) => k === 'celda-nuclear')).toBe(true);
  });
});

describe('armas de energía de la Forja (2.24)', () => {
  it('el intérprete entiende una pistola láser amplificada de plasma', () => {
    const r = interpretar('quiero una pistola laser de plasma con emisor amplificado');
    expect(r.forma).toBe('pistola-energia');
    expect(r.componentes).toEqual(expect.arrayContaining(['emisor-plasma', 'emisor-amplificado']));
    // Un emisor no se cuela en una espada.
    expect(interpretar('una espada de rayo').componentes).not.toContain('emisor-arco');
  });
  it('los dados suben con los emisores pero nunca pasan el tope de la Guía', () => {
    const p = formaDe('pistola-energia');
    expect(energiaArma(p, []).damage).toBe('2d6 radiante');
    expect(energiaArma(p, ['emisor-amplificado']).damage).toBe('3d6 radiante');
    const todo = energiaArma(p, ['emisor-amplificado', 'emisor-sobrecargado', 'emisor-plasma']);
    expect(todo.damage).toBe('3d6 fuego');
    expect(todo.topado).toBe(true);
    expect(todo.cargas).toBe(5);
    expect(energiaArma(formaDe('rifle-energia'), ['emisor-sobrecargado']).damage).toBe('3d8 radiante');
    expect(energiaArma(formaDe('canon-energia'), ['emisor-sobrecargado']).damage).toBe('4d8 radiante');
    for (const id of ['pistola-energia', 'rifle-energia', 'canon-energia']) {
      const max = energiaArma(formaDe(id), ['emisor-amplificado', 'emisor-sobrecargado']);
      expect(Number(max.damage.split('d')[0])).toBeLessThanOrEqual({ 'pistola-energia': 3, 'rifle-energia': 3, 'canon-energia': 4 }[id]);
    }
    const largo = energiaArma(formaDe('rifle-energia'), ['canon-largo', 'cargador-ampliado']);
    expect(largo.props).toMatch(/\(150\/450\), recarga \(45 disparos\)/);
  });
  it('el diseño avisa del tope y no deja poner un emisor en otra cosa', () => {
    const d = disenoDe('una pistola laser', { componentes: ['emisor-amplificado', 'emisor-sobrecargado'] });
    const calc = calcular(d, { rango: 4 });
    expect(calc.arma.damage).toBe('3d6 radiante');
    expect(calc.riesgos.join(' ')).toMatch(/no aguanta más de 3d6/);
    const espada = calcular(nuevoDiseno({ forma: 'espada-larga', componentes: ['emisor-arco'] }), { rango: 4 });
    expect(espada.faltan.join(' ')).toMatch(/sólo va en un arma de energía/);
  });
  it('fabricada, gasta cargas de celda por disparo aunque le cambies el nombre', () => {
    const fin = terminar(pj(), disenoDe('un rifle laser con emisor amplificado', { nombre: 'Mack blaster' }));
    expect(fin.error).toBeUndefined();
    const it = fin.item;
    expect(it.name).toBe('Mack blaster');
    expect(it.arma.damage).toMatch(/^3d8 radiante/);
    const w = { name: it.name, props: it.arma.props, damage: it.arma.damage };
    expect(municionDe(w)).toBe('celdas');
    expect(cargasPorDisparo(w)).toBe(3);
    const c = fin.character;
    c.equipment.items.push(crearCelda('mediana'));
    expect(disponiblesPara(c, w)).toBe(20);
  });
  it('una celda hecha en la Forja sale llena; la armadura y el escudo de energía también se fabrican', () => {
    const celda = terminar(pj(), disenoDe('una celda de energia mediana'));
    expect(cargaDe(celda.item)).toMatchObject({ cargas: 60, max: 60 });
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(celda.character))));
    expect(cargaDe(doc.character.equipment.items.find((x) => x.celda)).cargas).toBe(60);
    expect(calcular(disenoDe('una servoarmadura'), { rango: 4 }).forma.id).toBe('armadura-energizada');
    for (const t of ['una linterna electrica', 'un taladro electrico', 'un visor nocturno', 'un escudo de energia']) expect(calcular(disenoDe(t), { rango: 4 }).forma, t).toBeTruthy();
  });
});

describe('bono de la Obra Maestra (2.24)', () => {
  it('+1 casi siempre; +2 y +3 muy raros (d100: 80 / 17 / 3)', () => {
    const n = { 1: 0, 2: 0, 3: 0 };
    for (let i = 0; i < 4000; i += 1) n[bonoObraMaestra(`p${i}`)] += 1;
    expect(n[1] / 4000).toBeGreaterThan(0.75);
    expect(n[2] / 4000).toBeGreaterThan(0.12);
    expect(n[2] / 4000).toBeLessThan(0.22);
    expect(n[3] / 4000).toBeGreaterThan(0.01);
    expect(n[3] / 4000).toBeLessThan(0.06);
    expect(bonoObraMaestra('mismo')).toBe(bonoObraMaestra('mismo'));
  });
  it('una espada Obra Maestra lleva su bono al ataque y al daño; una común, nada', () => {
    const om = terminar(pj(), disenoDe('una espada larga'), 'obra-maestra');
    expect(om.calidad.id).toBe('obra-maestra');
    const b = bonoObraMaestra(om.proyecto.id);
    expect(om.item.arma.damage).toMatch(new RegExp(`\\+${b}$`));
    expect(om.item.arma.attackBonus).toContain(`+${b} (obra maestra)`);
    expect(om.item.notes).toContain(`Obra maestra: +${b}`);
    const comun = terminar(pj(), disenoDe('una espada larga'), 'comun');
    expect(comun.item.arma.attackBonus ?? '').not.toMatch(/obra maestra/);
  });
});
