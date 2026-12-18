// AgSt 2.55: oficio de Construcción (fase 1). Preparar sillares, vigas y
// argamasa; que las obras de los Terrenos los usen; trabajar en esas obras
// (con sus límites); encargos de obra; y el minijuego «A plomo».
import { describe, it, expect } from 'vitest';
import ITEMS from '../src/data/shop/items.json';
import SUM from '../src/data/oficios/suministros.json';
import indice from '../src/data/oficios/index.json';
import MAESTROS from '../src/data/oficios/maestros.json';
import { CONS as C, DEF, preparadoDe, tipoPreparado } from '../src/domain/oficios/construccion/datos.js';
import { normalizarConstruccion } from '../src/domain/oficios/construccion/estado.js';
import { perfilConstructor } from '../src/domain/oficios/construccion/perfil.js';
import { brutosDe, preparar, mezclar } from '../src/domain/oficios/construccion/taller.js';
import { margenObra, aplicarTrabajo, trabajarObra, motivoObra, cdObra } from '../src/domain/oficios/construccion/obras.js';
import { ofertasDelDia, aceptar, trabajarEncargo, trabajosDe, materialesPara } from '../src/domain/oficios/construccion/encargos.js';
import { soltar, bonoPlomo, planPlomo } from '../src/domain/oficios/construccion/plomo.js';
import { comprarHerramienta } from '../src/domain/oficios/construccion/compras.js';
import { planObra, gastarObra, lineaArgamasa } from '../src/domain/shop/propios.js';
import { workOnWorks } from '../src/domain/shop/estate.js';
import { NORMALIZADORES } from '../src/domain/oficios/core/estado.js';
import { DEFS } from '../src/views/oficios/registro.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const LISTA = ITEMS.items ?? ITEMS;
const conBolsas = (bolsas, extra = {}) => {
  const c = createCharacter();
  c.identity.name = 'Brann';
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([k, v]) => [k, { contenido: v }])), ...extra };
  return c;
};
const perfil = (c, estado = { estaciones: { 'banco-cantero': true, andamio: true } }) => perfilConstructor(c, computeSheet(c), estado, { dia: 5 });

describe('el oficio está registrado', () => {
  it('disponible, con su definición, su estado y sus herramientas en la Tienda', () => {
    expect(indice.oficios.find((o) => o.id === 'construccion').estado).toBe('disponible');
    expect(DEFS.construccion).toBe(DEF);
    expect(NORMALIZADORES.construccion).toBe(normalizarConstruccion);
    for (const id of SUM.oficios.construccion) expect(LISTA.some((i) => i.id === id), id).toBe(true);
    expect(MAESTROS.profesiones.some((p) => p.id === 'construccion')).toBe(true);
    expect(MAESTROS.favores.construccion.length).toBeGreaterThan(0);
    expect(MAESTROS.porPiso.construccion).toBeTruthy();
  });
  it('el estado se normaliza sin confiar en lo que llega', () => {
    const e = normalizarConstruccion({ estaciones: { andamio: true, artesa: true, falsa: true }, encargos: [{ id: 'x', trabajo: 'nada' }, { id: 'y', trabajo: 'tejado', dias: 99, avance: 50, hasta: 9, pagoCp: 100 }] });
    expect(e.estaciones).toEqual({ andamio: true });
    expect(e.encargos).toHaveLength(1);
    expect(e.encargos[0].dias).toBe(3);
    expect(e.encargos[0].avance).toBe(3);
  });
});

describe('preparar materiales', () => {
  it('cada preparado sale de su piedra o madera', () => {
    expect(preparadoDe('cantera', 'granito')).toBe('sillar-granito');
    expect(preparadoDe('lenador', 'pino')).toBe('viga-pino');
    expect(tipoPreparado('argamasa')).toBe('argamasa');
  });
  it('labrar sillares gasta 2 piedras por sillar y pide el banco de cantero', () => {
    const c = conBolsas({ cantera: { 'granito|comun': 6 } });
    const b = brutosDe(c).find((x) => x.recurso === 'granito');
    expect(b.piezas).toBe(3);
    expect(preparar({ character: c, pj: perfil(c, {}), key: b.key, n: 2, seed: 's' }).error).toMatch(/banco de cantero/);
    const r = preparar({ character: c, pj: perfil(c), key: b.key, n: 2, seed: 's' });
    expect(r.gasta).toEqual([{ oficio: 'cantera', recurso: 'granito', calidad: 'comun', n: 4 }]);
    expect(r.horas).toBe(4);
    expect(r.lotes.every((l) => l.recurso === 'sillar-granito')).toBe(true);
  });
  it('la argamasa pide caliza y yeso o arcilla', () => {
    const sin = conBolsas({ cantera: { 'caliza|comun': 2 } });
    expect(mezclar({ character: sin, pj: perfil(sin), n: 1, seed: 'a' }).error).toMatch(/yeso o arcilla/);
    const c = conBolsas({ cantera: { 'caliza|comun': 2, 'yeso|comun': 1, 'arcilla|pobre': 1 } });
    const r = mezclar({ character: c, pj: perfil(c), n: 2, seed: 'a' });
    expect(r.gasta.reduce((t, g) => t + g.n, 0)).toBe(4);
  });
});

describe('las obras de los Terrenos usan lo preparado', () => {
  it('cada sillar cuenta como 3 piedras y suma calidad', () => {
    const c = conBolsas({ construccion: { 'sillar-granito|comun': 4 }, cantera: { 'granito|comun': 5 } });
    const plan = planObra(c, [{ oficio: 'cantera', recurso: 'granito', n: 10 }]);
    const l = plan.lineas[0];
    expect(l.usos[0]).toMatchObject({ oficio: 'construccion', recurso: 'sillar-granito', n: 4, cubre: 10 });
    expect(l.faltan).toBe(0);
    expect(plan.puntos).toBe(1);
    const sin = planObra(conBolsas({ cantera: { 'granito|comun': 10 } }), [{ oficio: 'cantera', recurso: 'granito', n: 10 }]);
    expect(sin.puntos).toBe(0);
    gastarObra(c, plan);
    expect(c.oficios.bolsas.construccion.contenido['sillar-granito|comun'] ?? 0).toBe(0);
    expect(c.oficios.bolsas.cantera.contenido['granito|comun']).toBe(5);
  });
  it('con 10 baldes de argamasa se gastan y la obra dura menos', () => {
    expect(lineaArgamasa(conBolsas({ construccion: { 'argamasa|comun': 9 } }))).toBeNull();
    const c = conBolsas({ construccion: { 'argamasa|comun': 12 } });
    const l = lineaArgamasa(c);
    expect(l.argamasa).toBe(true);
    gastarObra(c, { lineas: [l] });
    expect(c.oficios.bolsas.construccion.contenido['argamasa|comun']).toBe(2);
  });
});

describe('trabajar en una obra', () => {
  const works = { buildingId: 'casa', start: 1, ends: 21, quality: 'comun' };
  it('límites: la mitad de la obra entre todos y 2 días por PJ y día', () => {
    expect(margenObra(works, { dia: 1, pjId: 'a' })).toMatchObject({ tope: 10, max: 2 });
    const r1 = aplicarTrabajo(works, { quitar: 5, exito: true, dia: 1, pjId: 'a' });
    expect(r1.quitados).toBe(2);
    expect(r1.works.ends).toBe(19);
    expect(margenObra(r1.works, { dia: 1, pjId: 'a' }).max).toBe(0);
    expect(margenObra(r1.works, { dia: 1, pjId: 'b' }).max).toBe(2);
    let w = r1.works;
    for (let d = 2; d < 30; d += 1) w = aplicarTrabajo(w, { quitar: 2, exito: true, dia: d, pjId: 'a' }).works;
    expect(w.ayuda.quitados).toBe(10);
    expect(w.ends).toBe(11);
  });
  it('cada 3 éxitos sube la calidad', () => {
    let w = { ...works };
    for (let i = 0; i < 3; i += 1) w = aplicarTrabajo(w, { quitar: 0, exito: true, dia: 1, pjId: 'a' }).works;
    expect(w.quality).toBe('buena');
  });
  it('la obra larga pide andamio y la tirada nunca pasa el límite', () => {
    const c = createCharacter();
    expect(motivoObra(perfil(c, {}), works, { dia: 1, pjId: 'a' })).toMatch(/andamio/);
    expect(cdObra(works)).toBe(12);
    for (let i = 0; i < 20; i += 1) {
      const r = trabajarObra({ pj: perfil(c), works, dia: 1, pjId: 'a', seed: `o${i}`, bono: 3 });
      expect(r.quitar).toBeLessThanOrEqual(2);
      expect(r.horas).toBe(4);
    }
  });
  it('en el mercado sólo el dueño trabaja en su obra', () => {
    const world = { day: 1, estate: { properties: { p1: { owner: 'pj1', buildings: [], works: { ...works } } } } };
    const ctx = { estate: { buildings: new Map([['casa', { id: 'casa', label: 'Casa familiar' }]]) } };
    expect(workOnWorks(world, ctx, { charId: 'otro', plotId: 'p1', quitar: 1, exito: true }).error).toBeTruthy();
    const r = workOnWorks(world, ctx, { charId: 'pj1', plotId: 'p1', quitar: 9, exito: true });
    expect(r.world.estate.properties.p1.works.ends).toBe(19);
    expect(world.estate.properties.p1.works.ends).toBe(21);
  });
});

describe('encargos de obra', () => {
  it('ofertas del día según el rango, siempre las mismas', () => {
    expect(trabajosDe(0).every((t) => t.maestria === 0)).toBe(true);
    const a = ofertasDelDia({ seed: 'pj', dia: 3, nivel: 0, estado: {} });
    expect(a).toEqual(ofertasDelDia({ seed: 'pj', dia: 3, nivel: 0, estado: {} }));
    expect(a).toHaveLength(C.encargos.ofertas);
  });
  it('la primera jornada lleva los materiales; al terminar, paga', () => {
    const c = conBolsas({ construccion: { 'sillar-caliza|comun': 5 } });
    const pj = perfil(c);
    const oferta = { id: 'cons-1-0', cliente: 'Brom', trabajo: 'cerca', dias: 2, hasta: 9, pagoCp: 1000 };
    let est = aceptar(normalizarConstruccion({}), oferta, 1).estado;
    expect(materialesPara(c, est.encargos[0]).faltan).toBe('');
    let pago = 0;
    let primera = null;
    for (let i = 0; i < 10 && est.encargos.length; i += 1) {
      const r = trabajarEncargo({ character: c, pj, estado: est, id: 'cons-1-0', dia: 1, seed: `e${i}`, bono: 3 });
      primera ??= r;
      est = r.estado;
      pago = r.pagoCp ?? pago;
    }
    expect(primera.gasta).toEqual([{ oficio: 'construccion', recurso: 'sillar-caliza', calidad: 'comun', n: 2 }]);
    expect(est.encargos).toHaveLength(0);
    expect(pago).toBeGreaterThanOrEqual(1000);
  });
});

describe('minijuego «A plomo»', () => {
  const base = { x: 0.3, ancho: 0.4 };
  it('justo encima: perfecto y no se recorta', () => {
    expect(soltar(base, 0.31, 0.4)).toMatchObject({ puntos: 2, cae: false, hilada: base, recorte: null });
  });
  it('desviado: se recorta lo que sobresale', () => {
    const r = soltar(base, 0.4, 0.4);
    expect(r.puntos).toBe(1);
    expect(r.hilada.x).toBeCloseTo(0.4);
    expect(r.hilada.ancho).toBeCloseTo(0.3);
    expect(r.recorte.ancho).toBeCloseTo(0.1);
  });
  it('fuera del muro: se cae entero', () => {
    expect(soltar(base, 0.75, 0.4)).toMatchObject({ puntos: 0, cae: true, hilada: null });
  });
  it('da de −1 a +3 y es más largo en las obras difíciles', () => {
    expect(bonoPlomo([2, 2, 2, 2]).bono).toBe(3);
    expect(bonoPlomo([0, 0, 0, 0]).bono).toBe(-1);
    expect(bonoPlomo([2, 2, 2, 2]).texto).toBe('A plomo');
    expect(planPlomo({ cd: 15 }).n).toBeGreaterThan(planPlomo({ cd: 10 }).n);
  });
});

describe('herramientas de albañil', () => {
  it('se compran al inventario y el perfil las reconoce', () => {
    const r = comprarHerramienta('albanil-buenas', { dineroCp: 999999 });
    const c = createCharacter();
    c.equipment.items.push(r.item);
    expect(perfil(c).herramienta.bono).toBe(1);
    const kit = createCharacter();
    kit.equipment.items.push({ ...r.item, ref: 'herr-albanil', name: 'Herramientas de albañil' });
    expect(perfil(kit).herramienta.id).toBe('kit');
  });
});
