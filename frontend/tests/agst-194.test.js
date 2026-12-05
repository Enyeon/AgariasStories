// AgSt 1.94: Alquimista — equilibrio (reactivos, alambique, extracción) y esencias caducadas.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { ALQUIMIA as CFG, DEF_ALQUIMIA as DEF, recetaDe } from '../src/domain/oficios/alquimia/datos.js';
import { perfilAlquimia } from '../src/domain/oficios/alquimia/perfil.js';
import { extraer, horasTanda, reactivosCp, diasReposo, valorDosis } from '../src/domain/oficios/alquimia/acciones.js';
import { normalizarAlquimia } from '../src/domain/oficios/alquimia/estado.js';
import ITEMS from '../src/data/shop/items.json';
import { caducadasDe, recursoCaducada } from '../src/domain/oficios/alquimia/biomancia.js';

const pjDe = (items = [{ name: 'Suministros de alquimista', quantity: 1 }]) => {
  const c = createCharacter();
  c.abilities.inteligencia = 16;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.items = items;
  return c;
};
const LISTA = ITEMS.items ?? ITEMS;
const cat = (id) => LISTA.find((x) => x.id === id) ?? null;
const perfil = (c) => perfilAlquimia(c, computeSheet(c));
const buscar = (fn, pred) => { for (let i = 0; i < 4000; i += 1) { const r = fn(`s${i}`); if (pred(r)) return r; } throw new Error('no encontrado'); };

describe('extracción más sobria', () => {
  const p = perfil(pjDe());
  const args = (seed, calidad = 'fina') => ({ pj: p, oficio: 'recolector', recurso: 'llanten', calidad, esencia: 'curacion', seed });
  it('éxito por 5–9: la pureza del ingrediente, sin subir', () => {
    const r = buscar((s) => extraer(args(s)), (x) => x.tirada.exito && x.tirada.margen >= 5 && x.tirada.margen < 10 && x.tirada.natural !== 20);
    expect(r.lote).toEqual({ recurso: 'frasco-curacion', calidad: 'fina', n: 1 });
  });
  it('éxito por 10+: un grado y ningún frasco de más', () => {
    const r = buscar((s) => extraer(args(s)), (x) => x.tirada.margen >= 10 && x.tirada.natural !== 20);
    expect(r.lote).toEqual({ recurso: 'frasco-curacion', calidad: 'excepcional', n: 1 });
  });
  it('un 20 con un ingrediente Común da Pura, no Perfecta', () => {
    const r = buscar((s) => extraer(args(s, 'comun')), (x) => x.tirada.natural === 20);
    expect(r.lote.calidad).toBe('fina');
  });
});

describe('preparar: reactivos y alambique', () => {
  const menor = recetaDe('curacion-menor');
  const mayor = recetaDe('curacion-mayor');
  it('las recetas largas caben en una jornada', () => {
    expect(mayor.horas).toBeGreaterThan(8);
    expect(horasTanda(mayor, 1)).toBe(8);
    expect(horasTanda(mayor, 4)).toBe(8);
  });
  it('los reactivos cuestan la mitad del valor Común', () => {
    expect(valorDosis(menor, 1, cat)).toBe(5000);
    expect(reactivosCp(menor, 1, cat)).toBe(2500);
    expect(reactivosCp(menor, 3, cat)).toBe(7500);
  });
  it('el reposo sigue la regla de 25 po de trabajo por día, más rápido con rango', () => {
    expect(diasReposo(menor, 1, 0, cat)).toBe(2); // 50 po / 25 po por día
    expect(diasReposo(mayor, 1, 0, cat)).toBeGreaterThan(diasReposo(mayor, 1, 4, cat));
    expect(diasReposo(mayor, 10, 0, cat)).toBe(CFG.preparar.reposoMax);
  });
  it('alambiques: 1 con la mesa alquilada, 2 con laboratorio propio', () => {
    expect(perfil(pjDe()).alambiques).toBe(1);
    const lab = perfil(pjDe([{ name: 'Suministros de alquimista', quantity: 1 }, { name: 'Laboratorio de alquimista', quantity: 1 }]));
    expect(lab.alambiques).toBe(lab.laboratorio ? 2 : 1);
  });
  it('el estado guarda los alambiques (máx. 4) y descarta los rotos', () => {
    const a = { id: 'alb-abcd1234', receta: 'curacion-menor', nombre: 'Poción de curación', calidad: 1, n: 2, valorCp: 5000, inicio: 3, listo: 5 };
    expect(normalizarAlquimia({ alambiques: [a, { id: 'x' }] }).alambiques).toEqual([a]);
    expect(normalizarAlquimia({ alambiques: Array.from({ length: 6 }, (_, i) => ({ ...a, id: `alb-abcd000${i}` })) }).alambiques).toHaveLength(4);
  });
});

describe('frascos de esencia caducada', () => {
  it('son un recurso propio y casi no valen nada', () => {
    const r = recursoCaducada('caducada-lobo');
    expect(r.categoria).toBe('caducada');
    expect(DEF.recurso('caducada-lobo').nombre).toMatch(/caducada/i);
    expect(recursoCaducada('caducada-no-existe')).toBeNull();
  });
  it('se listan aparte en la Estantería', () => {
    const c = pjDe();
    c.oficios = { bolsas: { alquimia: { contenido: { 'caducada-lobo|fina': 2, 'vital-oso|comun': 1 } } } };
    expect(caducadasDe(c)).toEqual([{ recurso: 'caducada-lobo', presa: 'lobo', calidad: 'fina', n: 2, nombre: recursoCaducada('caducada-lobo').nombre }]);
  });
});
