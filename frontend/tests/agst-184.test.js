// AgSt 1.84: Alquimista, fase E1 (frascos de esencia, recetario, preparar, experimentar).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { aplicarRecompensa } from '../src/domain/oficios/core/recompensas.js';
import { ALQUIMIA as CFG, DEF_ALQUIMIA as DEF, RECETAS, esenciasDe, ingredientesDe, frascosDe, frascoDe, recetaDe } from '../src/domain/oficios/alquimia/datos.js';
import { perfilAlquimia, recetasConocidas } from '../src/domain/oficios/alquimia/perfil.js';
import { extraer, cdExtraer, preparar, elegirFrascos, horasTanda, experimentar, recetaDeMezcla, itemDePocion, efectoDe, valorDosis } from '../src/domain/oficios/alquimia/acciones.js';
import { libroMateriales } from '../src/domain/oficios/libro-materiales.js';
import { disponibles } from '../src/views/oficios/registro.js';
import ITEMS from '../src/data/shop/items.json';

const LISTA = ITEMS.items ?? ITEMS;
const pjDe = ({ items = [{ name: 'Suministros de alquimista', quantity: 1 }], int = 16, bolsas = {} } = {}) => {
  const c = createCharacter();
  c.abilities.inteligencia = int;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.items = items;
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, contenido]) => [o, { contenido }])) };
  return c;
};
const perfil = (c) => perfilAlquimia(c, computeSheet(c));
const buscar = (fn, pred) => { for (let i = 0; i < 4000; i += 1) { const r = fn(`s${i}`); if (pred(r)) return r; } throw new Error('no encontrado'); };

describe('datos', () => {
  it('el oficio está disponible', () => expect(disponibles().some((o) => o.id === 'alquimia')).toBe(true));
  it('las recetas usan esencias que existen y los objetos de la Tienda existen', () => {
    for (const r of RECETAS) {
      for (const e of r.esencias) expect(CFG.esencias[e], `${r.id}:${e}`).toBeTruthy();
      expect(r.p).toHaveLength(5);
      if (r.item) expect(LISTA.some((x) => x.id === r.item), r.item).toBe(true);
    }
    for (const [k, es] of Object.entries(CFG.ingredientes)) if (!k.startsWith('$')) for (const e of es) expect(CFG.esencias[e], `${k}:${e}`).toBeTruthy();
  });
  it('no hay dos recetas con la misma mezcla', () => {
    const claves = RECETAS.map((r) => [...r.esencias].sort().join('+'));
    expect(new Set(claves).size).toBe(claves.length);
  });
  it('esencias de los ingredientes, también por etiqueta', () => {
    expect(esenciasDe('recolector', 'belladona')).toEqual(['veneno', 'sueno', 'vision']);
    expect(esenciasDe('mineria', 'pirita')).toEqual(['fuego', 'rayo']);
    expect(esenciasDe('mineria', 'hierro')).toEqual([]);
    expect(esenciasDe('lenador', 'roble')).toEqual([]);
  });
  it('cada recurso de Recolector da alguna esencia', () => {
    for (const m of libroMateriales().filter((x) => x.oficio === 'recolector')) expect(m.usos.some((u) => u.oficio === 'alquimia'), m.id).toBe(true);
  });
});

describe('perfil', () => {
  it('INT + competencia + herramienta; sin suministros no hay herramienta', () => {
    const c = pjDe();
    const p = perfil(c);
    expect(p.herramienta.id).toBe('herr-alquimista');
    expect(p.desglose.inteligencia).toBe(3);
    expect(perfil(pjDe({ items: [] })).herramienta).toBeNull();
    expect(perfil(pjDe({ items: [{ name: 'Instrumental de maestro alquimista', quantity: 1 }] })).herramienta.bono).toBe(2);
  });
  it('el laboratorio propio y las recetas iniciales', () => {
    expect(perfil(pjDe({ items: [{ name: 'Laboratorio de alquimista', quantity: 1 }] })).laboratorio).toBe(true);
    expect(recetasConocidas(pjDe()).map((r) => r.id)).toEqual(['curacion-menor', 'antidoto', 'veneno-basico', 'luz-embotellada']);
  });
});

describe('extraer', () => {
  const c = pjDe();
  const p = perfil(c);
  const args = (seed) => ({ pj: p, oficio: 'recolector', recurso: 'llanten', calidad: 'fina', esencia: 'curacion', seed });
  it('la CD sube con el valor del ingrediente', () => {
    expect(cdExtraer('recolector', 'ortiga')).toBe(10);
    expect(cdExtraer('recolector', 'mandragora')).toBeGreaterThan(cdExtraer('recolector', 'llanten'));
  });
  it('sólo esencias del ingrediente', () => expect(extraer({ ...args('x'), esencia: 'fuego' }).error).toBeTruthy());
  it('éxito: frasco con la pureza del ingrediente (o mejor)', () => {
    const r = buscar((s) => extraer(args(s)), (x) => x.tirada.exito && x.tirada.margen < 5 && x.tirada.natural !== 20);
    expect(r.lote).toEqual({ recurso: 'frasco-curacion', calidad: 'fina', n: 1 });
    const r2 = buscar((s) => extraer(args(s)), (x) => x.tirada.natural === 20);
    expect(r2.lote.calidad).toBe('excepcional');
  });
  it('fallo por poco: Turbio; por mucho: nada', () => {
    const r = buscar((s) => extraer({ ...args(s), pj: { ...p, B: -2 } }), (x) => !x.tirada.exito && x.tirada.margen > -5 && x.tirada.natural !== 1);
    expect(r.lote.calidad).toBe('pobre');
    const r2 = buscar((s) => extraer({ ...args(s), pj: { ...p, B: -2 } }), (x) => x.tirada.margen <= -5);
    expect(r2.lote).toBeNull();
  });
  it('el Destilador saca un frasco más', () => {
    const r = buscar((s) => extraer({ ...args(s), pj: { ...p, efectos: { ...p.efectos, frascoExtra: 1 } } }), (x) => x.tirada.exito && x.tirada.margen < 10);
    expect(r.lote.n).toBe(2);
  });
});

describe('preparar', () => {
  const receta = recetaDe('curacion-menor');
  it('elige los frascos más puros primero y avisa lo que falta', () => {
    const plan = elegirFrascos({ 'frasco-curacion|pobre': 3, 'frasco-curacion|excepcional': 1, 'frasco-vigor|comun': 2 }, receta, 2);
    expect(plan.faltan).toEqual([]);
    expect(plan.usos).toEqual(expect.arrayContaining([{ recurso: 'frasco-curacion', calidad: 'excepcional', n: 1 }, { recurso: 'frasco-curacion', calidad: 'pobre', n: 1 }, { recurso: 'frasco-vigor', calidad: 'comun', n: 2 }]));
    expect(elegirFrascos({ 'frasco-curacion|comun': 1 }, receta, 1).faltan).toEqual(['vigor']);
  });
  it('tanda: la primera entera y cada otra la mitad', () => {
    expect(horasTanda(receta, 1)).toBe(2);
    expect(horasTanda(receta, 3)).toBe(4);
  });
  it('rango y tanda máxima', () => {
    const p = perfil(pjDe());
    expect(preparar({ pj: p, receta: recetaDe('curacion-mayor'), nivelFrascos: 1, tanda: 1, seed: 'x' }).error).toMatch(/rango/);
    expect(preparar({ pj: p, receta, nivelFrascos: 1, tanda: 3, seed: 'x' }).error).toMatch(/tanda/);
  });
  it('éxito: Común o mejor; fallo por poco: Floja; con un 1, accidente', () => {
    const p = perfil(pjDe());
    const ok = buscar((s) => preparar({ pj: p, receta, nivelFrascos: 1, tanda: 1, seed: s }), (x) => x.tirada.exito && x.tirada.margen < 5);
    expect(ok.calidad).toBe(1);
    const floja = buscar((s) => preparar({ pj: { ...p, B: -1 }, receta, nivelFrascos: 1, tanda: 1, seed: s }), (x) => !x.tirada.exito && x.tirada.margen > -5 && x.tirada.natural !== 1);
    expect(floja.calidad).toBe(0);
    const uno = buscar((s) => preparar({ pj: p, receta, nivelFrascos: 1, tanda: 1, seed: s }), (x) => x.tirada.natural === 1);
    expect(uno.calidad).toBeNull();
    expect(uno.accidente).toBeTruthy();
    const pura = buscar((s) => preparar({ pj: p, receta, nivelFrascos: 3, tanda: 1, seed: s }), (x) => x.tirada.exito && x.tirada.margen < 5 && x.tirada.natural !== 20);
    expect(pura.calidad).toBe(3); // frascos perfectos suben la calidad (tope Excelente si no es Experto)
  });
  it('la poción: Común igual a la de la Tienda; el resto con su marca', () => {
    const v = valorDosis(receta, 1, (id) => LISTA.find((x) => x.id === id));
    expect(v).toBe(5000);
    const it1 = itemDePocion({ receta, calidad: 1, n: 2, valorCp: v, autor: 'Ana', dia: 3 });
    expect(it1).toMatchObject({ name: 'Poción de curación menor', quantity: 2, ref: 'pocion-curacion-menor', consumable: true, cat: 'consumible' });
    expect(it1.notes).toMatch(/2d4 \+ 2 PG/);
    const it3 = itemDePocion({ receta, calidad: 3, n: 1, valorCp: 12500 });
    expect(it3.ref).toBe('alq-curacion-menor-excelente');
    expect(it3.name).toMatch(/excelente/);
  });
  it('el Envenenador sube la CD de venenos', () => {
    const p = perfil(pjDe());
    expect(efectoDe(recetaDe('veneno-basico'), 1, { ...p, efectos: { ...p.efectos, cdVeneno: 1 } })).toMatch(/CD 12/);
  });
});

describe('experimentar', () => {
  const p = perfil(pjDe());
  it('descubre una receta que no conoces', () => {
    expect(recetaDeMezcla(['vigor', 'agilidad']).id).toBe('trepar');
    const r = buscar((s) => experimentar({ pj: p, esencias: ['agilidad', 'vigor'], conocidas: [], seed: s }), (x) => x.tirada.exito);
    expect(r.aprende).toBe(true);
    expect(r.xp).toBe(CFG.experimentar.xp + CFG.experimentar.xpDescubrir);
    const casi = buscar((s) => experimentar({ pj: p, esencias: ['agilidad', 'vigor'], conocidas: [], seed: s }), (x) => !x.tirada.exito);
    expect(casi.casi).toBe(true);
  });
  it('una mezcla sin receta no enseña nada; puede estallar', () => {
    const r = buscar((s) => experimentar({ pj: { ...p, B: -3 }, esencias: ['luz', 'frio'], conocidas: [], seed: s }), (x) => x.accidente);
    expect(r.receta).toBeNull();
    expect(r.aprende).toBe(false);
  });
  it('el Experimentador no se hace daño', () => {
    const r = buscar((s) => experimentar({ pj: { ...p, B: -3, efectos: { ...p.efectos, sinDano: true } }, esencias: ['luz', 'frio'], seed: s }), (x) => x.accidente);
    expect(r.dano).toBe(0);
  });
  it('mezclas de 2 a N frascos', () => {
    expect(experimentar({ pj: p, esencias: ['luz'], seed: 'x' }).error).toBeTruthy();
    expect(experimentar({ pj: p, esencias: ['luz', 'luz', 'luz'], seed: 'x' }).error).toBeTruthy(); // Novato: 2
  });
});

describe('integración con la ficha', () => {
  it('los frascos van a la Estantería y el estado se guarda', () => {
    const c = pjDe({ bolsas: { recolector: { 'llanten|fina': 2 } } });
    expect(ingredientesDe(c)[0]).toMatchObject({ oficio: 'recolector', recurso: 'llanten', esencias: ['curacion', 'piel'] });
    const rec = aplicarRecompensa(c, { oficio: 'alquimia', def: DEF, modo: 'extraer', titulo: 'x', lotes: [{ recurso: frascoDe('curacion'), calidad: 'fina', n: 2 }], xp: 2, horas: 1, dia: 1, hpMax: 6, estado: { recetas: ['trepar', '<mal>'], alquilado: 1, probadas: ['luz+frio'] } });
    const o = normalizarOficios(rec.character.oficios);
    expect(o.bolsas.alquimia.contenido).toEqual({ 'frasco-curacion|fina': 2 });
    expect(o.estado.alquimia).toEqual({ recetas: ['trepar'], alquilado: 1, probadas: ['luz+frio'], vitales: [] });
    expect(frascosDe(rec.character)).toEqual([{ recurso: 'frasco-curacion', esencia: 'curacion', calidad: 'fina', n: 2 }]);
    expect(DEF.calidad('fina').nombre).toBe('Pura');
  });
});
