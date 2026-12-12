// AgSt 2.33: Cocinero, fase 1b — bebidas (exprimir, fermentar, destilar),
// recipientes de la Alfarería, bebida del día y esencias para la Alquimia.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/cocinero.json';
import { createCharacter } from '../src/domain/schema.js';
import { DEF, tipoIngrediente, receta, esBebida } from '../src/domain/oficios/cocinero/datos.js';
import { recetasConocidas } from '../src/domain/oficios/cocinero/perfil.js';
import { normalizarCocinero } from '../src/domain/oficios/cocinero/estado.js';
import { ingredientesDisponibles, recipientesDisponibles, motivoTecnica, cocinar, experimentar, comer } from '../src/domain/oficios/cocinero/cocina.js';
import { comprarLote } from '../src/domain/oficios/cocinero/compras.js';
import { esenciasDe, ingredientesDe } from '../src/domain/oficios/alquimia/datos.js';

function pj({ B = 40, utensilios = ['barril', 'alambique'], rango = 3, recetas, esp = [] } = {}) {
  return { B, inspiracion: false, esp: new Set(esp), cocinas: ['fogata', 'alquilada'], utensilios: new Set(utensilios), rango: { indice: rango, bono: 0 }, recetas: recetas ?? recetasConocidas({}, rango) };
}
function conBolsas(bolsas, estado = {}) {
  const c = createCharacter();
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, contenido]) => [o, { contenido }])), estado: { cocinero: normalizarCocinero(estado) } };
  return c;
}
const semillaSin1 = (fn) => { let r = null; for (let i = 0; i < 40 && (!r || r.arruinado || r.error); i += 1) r = fn(`s${i}`); return r; };

describe('datos de las bebidas', () => {
  it('técnicas, utensilios y recetas de bodega', () => {
    for (const t of ['exprimir', 'fermentar', 'destilar']) expect(C.tecnicas[t]).toBeTruthy();
    expect(C.utensilios.barril && C.utensilios.alambique).toBeTruthy();
    expect(C.recetas.filter(esBebida).length).toBeGreaterThanOrEqual(12);
    expect(DEF.categoriaDe('plato-cerveza-C')).toBe('bebida');
    expect(DEF.categoriaDe('plato-asado-espeton-C')).toBe('plato');
    expect(tipoIngrediente('agricultura', 'lupulo')).toBe('lupulo');
    expect(tipoIngrediente('recolector', 'agua-manantial')).toBe('agua');
    expect(tipoIngrediente('recolector', 'sal-marina')).toBeNull();
  });
  it('fermentar pide barril y en la fogata sólo se exprime', () => {
    expect(motivoTecnica('fermentar', 'alquilada', pj({ utensilios: [] }))).toMatch(/barril/);
    expect(motivoTecnica('exprimir', 'fogata', pj())).toBe('');
    expect(motivoTecnica('destilar', 'fogata', pj())).toMatch(/fogata/);
  });
});

describe('preparar bebidas', () => {
  it('sin recipientes no se puede; con jarras o loza, sí', () => {
    const sin = conBolsas({ agricultura: { 'manzana|comun': 4 } });
    expect(cocinar({ character: sin, pj: pj(), recetaId: 'zumo-fruta', cocinaId: 'alquilada', seed: 'x' }).error).toMatch(/recipientes/);
    const conJarras = conBolsas({ agricultura: { 'manzana|comun': 4 } }, { jarras: 1 });
    const r = semillaSin1((seed) => cocinar({ character: conJarras, pj: pj(), recetaId: 'zumo-fruta', cocinaId: 'alquilada', seed }));
    expect(r.lotes[0].n).toBe(1); // sólo había una jarra
    expect(r.gasta).toEqual(expect.arrayContaining([expect.objectContaining({ oficio: 'tienda', recurso: 'jarra', n: 1 })]));
  });
  it('lo fermentado en loza fina sale un rango mejor', () => {
    const base = { agricultura: { 'trigo|comun': 4, 'lupulo|comun': 2 }, recolector: { 'agua-manantial|comun': 2 } };
    const barro = conBolsas({ ...base, alfareria: { 'botijo|comun': 6 } });
    const loza = conBolsas({ ...base, alfareria: { 'anfora|comun': 6 } });
    const seed = 'f1';
    const a = cocinar({ character: barro, pj: pj(), recetaId: 'cerveza', cocinaId: 'alquilada', seed });
    const b = cocinar({ character: loza, pj: pj(), recetaId: 'cerveza', cocinaId: 'alquilada', seed });
    if (!a.arruinado && a.rango !== C.rangos[receta('cerveza').tope]) expect(C.rangos.indexOf(b.rango)).toBe(C.rangos.indexOf(a.rango) + 1);
    expect(b.gasta).toEqual(expect.arrayContaining([expect.objectContaining({ oficio: 'alfareria', recurso: 'anfora' })]));
  });
  it('se destila a partir de lo fermentado de la Despensa', () => {
    const c = conBolsas({ cocinero: { 'plato-vino-B|comun': 3 }, lenador: { 'lena-seca|comun': 10 }, alfareria: { 'vasija|comun': 4 } });
    expect(ingredientesDisponibles(c)).toEqual(expect.arrayContaining([expect.objectContaining({ tipo: 'fermentado', oficio: 'cocinero', puntos: 1 })]));
    const r = semillaSin1((seed) => cocinar({ character: c, pj: pj(), recetaId: 'aguardiente', cocinaId: 'alquilada', seed }));
    expect(r.lotes[0].recurso).toMatch(/^plato-aguardiente-/);
    expect(r.gasta).toEqual(expect.arrayContaining([expect.objectContaining({ oficio: 'cocinero', recurso: 'plato-vino-B', n: 2 })]));
  });
  it('experimentar con una técnica de bodega descubre bebidas', () => {
    const c = conBolsas({ agricultura: { 'manzana|comun': 4 }, cocinero: { 'plato-sidra-C|comun': 2 } }, { jarras: 3 });
    const r = experimentar({ character: c, pj: pj(), tecnicaId: 'exprimir', cocinaId: 'alquilada', keys: ['agricultura:manzana|comun', 'agricultura:manzana|comun', 'cocinero:plato-sidra-C|comun'], seed: 'p' });
    expect(r.descubre).toBe('ponche');
    expect(experimentar({ character: conBolsas({ agricultura: { 'manzana|comun': 4 } }), pj: pj(), tecnicaId: 'exprimir', cocinaId: 'alquilada', keys: ['agricultura:manzana|comun', 'agricultura:manzana|comun'], seed: 'p' }).error).toMatch(/recipientes/);
  });
});

describe('beber, comprar y la Alquimia', () => {
  it('la bebida del día va aparte de la comida', () => {
    expect(comer('plato-cerveza-C', { dia: 1, hora: 10, seed: 'b' }).slot).toBe('bebida');
    expect(comer('plato-asado-espeton-C', { dia: 1, hora: 10, seed: 'b' }).slot).toBe('comida');
    expect(comer('plato-cerveza-C', { dia: 1, hora: 10, seed: 'b' }).texto).toMatch(/bebida del día/);
    const n = normalizarCocinero({ bebida: { plato: 'plato-cerveza-C', desde: { dia: 1, hora: 1 }, hasta: { dia: 1, hora: 5 } }, jarras: 7, agua: 3 });
    expect(n.bebida.plato).toBe('plato-cerveza-C');
    expect(n).toMatchObject({ jarras: 7, agua: 3 });
  });
  it('jarras y agua del Mercado', () => {
    const r = comprarLote(normalizarCocinero({}), 'jarras', { dineroCp: 100 });
    expect(r.estado.jarras).toBe(C.recipientes.jarras.n);
    const c = conBolsas({}, { agua: 2, jarras: 1 });
    expect(ingredientesDisponibles(c)).toEqual([expect.objectContaining({ tipo: 'agua', n: 2 })]);
    expect(recipientesDisponibles(c)).toEqual([expect.objectContaining({ recurso: 'jarra', n: 1 })]);
  });
  it('de los destilados se extraen esencias', () => {
    expect(esenciasDe('cocinero', 'plato-aguardiente-B')).toEqual(['fuego', 'limpieza']);
    expect(esenciasDe('cocinero', 'plato-cerveza-B')).toEqual([]);
    const c = conBolsas({ cocinero: { 'plato-licor-hierbas-A|comun': 1 } });
    expect(ingredientesDe(c)).toEqual([expect.objectContaining({ oficio: 'cocinero', esencias: ['mente', 'calma'], nombre: 'Licor de hierbas (rango A)' })]);
  });
});
