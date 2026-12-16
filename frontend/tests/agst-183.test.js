// AgSt 1.83: etiquetas de materiales.
import { describe, it, expect } from 'vitest';
import ET from '../src/data/oficios/etiquetas.json';
import ALF from '../src/data/oficios/alfareria.json';
import { etiquetasDe, tieneEtiqueta, materialesCon, ETIQUETA_IDS, OFICIOS_CON_MATERIALES, recursoDe } from '../src/domain/oficios/etiquetas.js';
import { planInsumos } from '../src/domain/oficios/faena/insumos.js';
import { libroMateriales, buscarEnLibro } from '../src/domain/oficios/libro-materiales.js';
import MIN from '../src/data/oficios/mineria.json';
import MAT from '../src/data/oficios/forja-materiales.json';

describe('catálogo', () => {
  it('trae las etiquetas pedidas', () => {
    for (const e of ['metal', 'piedra', 'madera', 'hueso', 'cristal', 'organico', 'vegetal', 'volcanico', 'magico', 'alquimico']) expect(ETIQUETA_IDS).toContain(e);
  });
  it('las reglas sólo usan etiquetas del catálogo', () => {
    const usadas = [...Object.values(ET.porCategoria).flat(), ...Object.values(ET.porRecurso).flatMap((x) => [...(x.poner ?? []), ...(x.quitar ?? [])])];
    for (const e of usadas) expect(ETIQUETA_IDS, e).toContain(e);
  });
  it('todo material de los oficios tiene al menos una etiqueta', () => {
    for (const o of OFICIOS_CON_MATERIALES) {
      for (const id of Object.keys({ mineria: MIN.minerales }[o] ?? {})) expect(etiquetasDe(o, id).length, `${o}:${id}`).toBeGreaterThan(0);
    }
    for (const m of libroMateriales()) expect(m.etiquetas.length, m.id).toBeGreaterThan(0);
  });
});

describe('cada material', () => {
  it('metales, gemas y lo que no es metal', () => {
    expect(etiquetasDe('mineria', 'hierro')).toEqual(['metal', 'mineral']);
    expect(etiquetasDe('mineria', 'mithril')).toEqual(expect.arrayContaining(['metal', 'magico']));
    expect(tieneEtiqueta('mineria', 'carbon', 'metal')).toBe(false);
    expect(tieneEtiqueta('mineria', 'carbon', 'combustible')).toBe(true);
  });
  it('la pirita no es un metal: es explosiva y saca chispas', () => {
    expect(etiquetasDe('mineria', 'pirita')).toEqual(['mineral', 'explosivo', 'chispa']);
    expect(MAT.fueraDeForja['mineria:pirita']).toMatch(/explosiva/);
  });
  it('volcánico, hueso, vegetal, alquímico, venenoso', () => {
    expect(etiquetasDe('cantera', 'obsidiana')).toEqual(expect.arrayContaining(['piedra', 'cristal', 'volcanico']));
    expect(tieneEtiqueta('lenador', 'tronco-igneo', 'volcanico')).toBe(true);
    expect(etiquetasDe('caza', 'garras')).toEqual(expect.arrayContaining(['hueso', 'animal']));
    expect(etiquetasDe('recolector', 'belladona')).toEqual(expect.arrayContaining(['vegetal', 'alquimico', 'venenoso']));
    expect(tieneEtiqueta('lenador', 'tronco-vampiro', 'magico')).toBe(true); // arcano de la Forja
    expect(tieneEtiqueta('recolector', 'amanita', 'comestible')).toBe(false);
    expect(tieneEtiqueta('recolector', 'champinon', ['venenoso', 'comestible'])).toBe(true);
  });
  it('se puede buscar por etiqueta en todos los oficios', () => {
    const volc = materialesCon('volcanico').map((m) => `${m.oficio}:${m.recurso}`);
    expect(volc).toEqual(expect.arrayContaining(['cantera:obsidiana', 'cantera:basalto', 'lenador:tronco-igneo']));
    expect(materialesCon('comestible').some((m) => m.oficio === 'pesca')).toBe(true);
    expect(recursoDe('mineria', 'no-existe')).toBeNull();
  });
});

describe('las recetas reconocen materiales por etiqueta', () => {
  const pj = (bolsas) => ({ oficios: { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, c]) => [o, { contenido: c }])) } });
  it('la Alfarería pide arcilla y combustible por etiqueta', () => {
    expect(ALF.insumos.map((i) => i.etiqueta)).toEqual(['arcilla', 'combustible']);
  });
  it('se gasta primero la leña y después el carbón', () => {
    const plan = planInsumos(pj({ lenador: { 'lena-seca|comun': 2 }, mineria: { 'carbon|comun': 5, 'hierro|comun': 9 }, cantera: { 'caolin|fina': 1, 'arcilla|comun': 3 } }), ALF, 3);
    const comb = plan.usos.filter((u) => u.insumo === 'combustible');
    expect(comb).toEqual([
      { insumo: 'combustible', oficio: 'lenador', recurso: 'lena-seca', calidad: 'comun', n: 2 },
      { insumo: 'combustible', oficio: 'mineria', recurso: 'carbon', calidad: 'comun', n: 1 },
    ]);
    const arc = plan.usos.filter((u) => u.insumo === 'arcilla');
    expect(arc[0]).toMatchObject({ recurso: 'arcilla', calidad: 'comun', n: 3 }); // lo peor y más barato primero
    expect(plan.pagarCp).toBe(0);
    expect(plan.usos.some((u) => u.recurso === 'hierro')).toBe(false);
  });
  it('sin nada en las bolsas, se compra', () => {
    const plan = planInsumos(pj({}), ALF, 2);
    expect(plan.pagarCp).toBe(80);
  });
  it('el libro filtra por etiqueta', () => {
    const r = buscarEnLibro('', { etiqueta: 'explosivo' });
    expect(r.map((m) => m.id)).toEqual(['mineria:pirita', 'cantera:azufre', 'cantera:salitre']);
    const carbon = libroMateriales().find((m) => m.id === 'mineria:carbon');
    expect(carbon.usos.map((u) => u.oficio)).toContain('alfareria');
  });
});
