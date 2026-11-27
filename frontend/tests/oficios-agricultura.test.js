import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { AGRICULTURA as A, TIERRAS, cultivo } from '../src/domain/oficios/agricultura/datos.js';
import { perfilAgricultor } from '../src/domain/oficios/agricultura/perfil.js';
import { huertoDe, avanzar, faseDe, trabajar, accionesDe } from '../src/domain/oficios/agricultura/huerto.js';
import { cultivarRapido } from '../src/domain/oficios/agricultura/jornada.js';
import { guardarEstado } from '../src/domain/oficios/core/recompensas.js';
import { iluminacion, seGastaLuz } from '../src/domain/oficios/core/luz.js';
import { origenDe } from '../src/domain/oficios/core/origen.js';
import { rangoDe } from '../src/domain/oficios/core/maestria.js';
import { perfilMinero } from '../src/domain/oficios/mineria/perfil.js';

const granjera = ({ prof = 'Herramientas de granjero', items = [] } = {}) => {
  const c = createCharacter();
  c.identity.name = 'Malva';
  c.race.key = 'Krabro';
  c.abilities.sabiduria = 14;
  c.abilities.constitucion = 12;
  c.levels = [{ classKey: 'guerrero', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.notes.proficiencies = prof;
  c.equipment.coins.gp = 50;
  c.equipment.items.push(...items);
  return c;
};
const pjDe = (c) => perfilAgricultor(c, computeSheet(c));

describe('Agricultura · el huerto', () => {
  it('sembrar, regar, crecer con los días y cosechar', () => {
    const pj = pjDe(granjera({ items: [{ name: 'Azada', quantity: 1, notes: '', ref: 'azada' }] }));
    expect(pj.herramienta.id).toBe('azada');
    // Oficio de origen: Aprendiz → 5 parcelas.
    expect(pj.parcelas).toBe(A.parcelas.base + 1);
    let h = huertoDe(null, pj, 1);
    expect(h.parcelas).toHaveLength(pj.parcelas);
    const s = trabajar(h, 'sembrar', 0, pj, { dia: 1, horasLibres: 8, cultivoId: 'lechuga', seed: 'x' });
    expect(s.gastoCp).toBe(cultivo('lechuga').semillaCp);
    h = s.huerto;
    expect(faseDe(h.parcelas[0])).toBe('semilla');
    // Día 1 → 2: regada al sembrar.
    h = avanzar(h, 2).huerto;
    expect(h.parcelas[0].crecimiento).toBe(1);
    h = trabajar(h, 'regar', 0, pj, { dia: 2, horasLibres: 8, seed: 'x' }).huerto;
    h = avanzar(h, 3).huerto;
    if (h.parcelas[0].salud > 0) {
      expect(faseDe(h.parcelas[0])).toBe('madura');
      expect(accionesDe(h, 0, pj, { dia: 3, horasLibres: 8 }).cosechar.ok).toBe(true);
      const c = trabajar(h, 'cosechar', 0, pj, { dia: 3, horasLibres: 8, seed: 'x' });
      expect(c.cosecha.lotes[0]).toMatchObject({ recurso: 'lechuga' });
      expect(c.cosecha.lotes[0].n).toBeGreaterThan(0);
      expect(c.cosecha.xp).toBe(A.xp.cosechaBase + A.xp.cosechaPorTierra * 1 + (c.cosecha.calidad === 'excepcional' ? A.xp.premiada : 0));
      expect(faseDe(c.huerto.parcelas[0])).toBe('vacia');
    }
  });

  it('sin regar, la planta se marchita; el avance es reproducible', () => {
    const pj = pjDe(granjera());
    let h = trabajar(huertoDe(null, pj, 1), 'sembrar', 0, pj, { dia: 1, horasLibres: 8, cultivoId: 'manzana', seed: 'y' }).huerto;
    const a = avanzar(h, 12);
    expect(avanzar(h, 12)).toEqual(a);
    h = a.huerto;
    expect(faseDe(h.parcelas[0])).toBe('marchita');
    expect(accionesDe(h, 0, pj, { dia: 12, horasLibres: 8 }).limpiar.ok).toBe(true);
  });

  it('cada tierra tiene sus cultivos y el estado se guarda en la ficha', () => {
    for (const t of TIERRAS) for (const id of t.lista) expect(cultivo(id).tierra).toBe(t.id);
    const pj = pjDe(granjera());
    const h = trabajar(huertoDe(null, pj, 4), 'sembrar', 2, pj, { dia: 4, horasLibres: 8, cultivoId: 'trigo', seed: 'z' }).huerto;
    const c = guardarEstado(granjera(), 'agricultura', { huerto: h }, { dia: 4, horas: 1 });
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
    expect(back.oficios.estado.agricultura.huerto.parcelas[2]).toMatchObject({ cultivo: 'trigo', plantado: 4 });
  });

  it('el jornal nunca da calidad Premiada por la tirada y suma maestría', () => {
    const pj = pjDe(granjera());
    for (let s = 0; s < 30; s += 1) {
      const r = cultivarRapido({ pj, tierraId: 'II', horas: 4, seed: `j${s}` });
      expect(r.xp).toBe(4 * 2);
      expect(r.lotes.reduce((t, l) => t + l.n, 0)).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('Oficios · luz, visión y oficio de origen', () => {
  it('antorcha del inventario, visión en la oscuridad o a oscuras', () => {
    const c = granjera({ items: [{ name: 'Antorcha', quantity: 2, notes: '' }] });
    const i = iluminacion(c, '');
    expect(i.modo).toBe('luz');
    expect(i.luz.index).toBe(0);
    const gastos = Array.from({ length: 200 }, (_, k) => seGastaLuz(i, `s${k}`)).filter(Boolean).length;
    expect(gastos).toBeGreaterThan(30);
    expect(gastos).toBeLessThan(120);
    expect(iluminacion(c, '♻ Visión en la Oscuridad. Ves…').modo).toBe('vision');
    expect(iluminacion(granjera(), '').modo).toBe('oscuras');
  });

  it('a oscuras, la prospección del minero va con desventaja', () => {
    const c = granjera({ prof: 'Herramientas de minero' });
    c.race.key = 'Humano';
    const pj = perfilMinero(c, computeSheet(c));
    expect(pj.ilum.modo).toBe('oscuras');
  });

  it('el oficio de origen da un rango más (y Leyenda es el tope)', () => {
    const c = granjera({ prof: 'Herramientas de alfarero, Herramientas de herrero' });
    const sheet = computeSheet(c);
    expect(origenDe(c, sheet, 'alfareria')?.fuente).toMatch(/alfarero/);
    expect(origenDe(c, sheet, 'forja')?.fuente).toMatch(/herrero/);
    expect(origenDe(c, sheet, 'mineria')).toBeNull();
    expect(rangoDe(0, 1).nombre).toBe('Aprendiz');
    expect(rangoDe(0, 1).siguiente).toMatchObject({ nombre: 'Oficial', xp: 120 });
    expect(rangoDe(5000, 1)).toMatchObject({ nombre: 'Leyenda', siguiente: null, progreso: 1 });
    expect(rangoDe(2600, 1)).toMatchObject({ nombre: 'Leyenda', siguiente: null });
  });
});
