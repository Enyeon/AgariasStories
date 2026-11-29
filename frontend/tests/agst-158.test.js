import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { computeSheet } from '../src/domain/rules.js';
import { ATLAS, pisoDe, recursosDePiso, recursoAtlas } from '../src/domain/lord100/atlas.js';
import { crearDef } from '../src/domain/oficios/faena/datos.js';
import { perfilFaena, herramientaFaena } from '../src/domain/oficios/faena/perfil.js';
import { trabajar } from '../src/domain/oficios/faena/trabajo.js';
import { planInsumos, gastarInsumos } from '../src/domain/oficios/faena/insumos.js';
import { DEF as CAZA, presasDePiso, presa } from '../src/domain/oficios/caza/datos.js';
import { perfilCaza } from '../src/domain/oficios/caza/perfil.js';
import { nuevaSalida, accionCaceria, accionContrato, tablon, veredicto, resultadoCaza } from '../src/domain/oficios/caza/caceria.js';
import { aplicarRecompensa } from '../src/domain/oficios/core/recompensas.js';
import LENADOR from '../src/data/oficios/lenador.json';
import CANTERA from '../src/data/oficios/cantera.json';
import ALFARERIA from '../src/data/oficios/alfareria.json';

const roundTrip = (c) => {
  const doc = createDocument();
  doc.character = c;
  return parseDocument(JSON.parse(JSON.stringify(doc))).character;
};
const pj = () => {
  const c = createCharacter();
  c.abilities.fuerza = 16;
  c.abilities.destreza = 14;
  return c;
};

describe('Atlas de Lord 100', () => {
  it('tiene los 99 pisos con 3 zonas, 4 criaturas, un dominante y un recurso único', () => {
    expect(ATLAS.pisos).toHaveLength(99);
    expect(ATLAS.tramos).toHaveLength(20);
    for (const p of ATLAS.pisos) {
      expect(p.zonas).toHaveLength(3);
      expect(p.criaturas).toHaveLength(4);
      expect(p.criaturas.filter((c) => c.dominante)).toHaveLength(1);
      expect(p.recursos.unico?.nombre).toBeTruthy();
    }
    expect(pisoDe(4).nombre).toBe('El Vado de Hierro');
  });
  it('da los recursos de un piso que encajan con un oficio', () => {
    const tejo = recursosDePiso(4, LENADOR.lord100);
    expect(tejo.map((r) => r.nombre)).toEqual(expect.arrayContaining(['Madera de tejo', 'Tejo arquero']));
    expect(tejo.find((r) => r.nombre === 'Tejo arquero').nivel).toBe('unico');
    expect(recursosDePiso(4, CANTERA.lord100).map((r) => r.nombre)).toContain('Caliza');
    expect(recursoAtlas('p4-tejo-arquero')?.nombre).toBe('Tejo arquero');
  });
});

describe('Oficios de faena (Leñador, Cantera, Alfarería)', () => {
  const def = crearDef(LENADOR);
  it('la definición resuelve recursos propios y del piso', () => {
    expect(def.nombreDe('roble')).toBe('Madera de roble');
    expect(def.valorCp('roble', 'fina')).toBe(150);
    expect(def.nombreDe('p4-tejo-arquero')).toBe('Tejo arquero');
    expect(def.categorias.madera).toBe('madera');
  });
  it('reconoce el hacha del inventario', () => {
    const c = pj();
    c.equipment.items = [{ name: 'Hacha de leñador', quantity: 1, notes: '' }];
    expect(herramientaFaena(LENADOR, c).id).toBe('hacha-lenador');
  });
  it('una jornada da haces; un hallazgo en Lord 100 trae el recurso único del piso', () => {
    const c = pj();
    const p = perfilFaena(c, computeSheet(c), LENADOR);
    const r = trabajar({ def, pj: p, zonaId: 'I', horas: 4, seed: 'x' });
    expect(r.horas).toBe(4);
    expect(r.lotes.length).toBeGreaterThan(0);
    let unico = null;
    for (let k = 0; k < 400 && !unico; k += 1) {
      const t = trabajar({ def, pj: { ...p }, zonaId: 'III', horas: 2, seed: `s${k}`, piso: 4 });
      if (t.banda === 'hallazgo') unico = t.lotes.find((l) => l.recurso === 'p4-tejo-arquero');
    }
    expect(unico).toBeTruthy();
  });
  it('la alfarería gasta arcilla y leña de las bolsas (y paga lo que falte)', () => {
    const c = pj();
    c.oficios = { bolsas: { cantera: { contenido: { 'arcilla|comun': 2 } }, lenador: { contenido: { 'lena-seca|pobre': 5, 'roble|comun': 3 } } } };
    const plan = planInsumos(c, ALFARERIA, 3);
    expect(plan.usos.filter((u) => u.insumo === 'arcilla').reduce((t, u) => t + u.n, 0)).toBe(2);
    expect(plan.faltan).toEqual([expect.objectContaining({ insumo: 'arcilla', n: 1, cp: 20 })]);
    expect(plan.usos.find((u) => u.insumo === 'combustible')).toMatchObject({ recurso: 'lena-seca', n: 3 });
    gastarInsumos(c, plan);
    expect(c.oficios.bolsas.lenador.contenido).toEqual({ 'lena-seca|pobre': 2, 'roble|comun': 3 });
    expect(c.oficios.bolsas.cantera.contenido).toEqual({});
  });
  it('las bolsas y la maestría de los oficios nuevos se guardan', () => {
    const c = pj();
    const r = aplicarRecompensa(c, { oficio: 'cantera', def: crearDef(CANTERA), lotes: [{ recurso: 'granito', calidad: 'comun', n: 2 }], xp: 5, hpMax: 10, dia: 1 });
    const back = roundTrip(r.character);
    expect(back.oficios.bolsas.cantera.contenido).toEqual({ 'granito|comun': 2 });
    expect(back.oficios.maestria.cantera.xp).toBe(5);
  });
});

describe('Caza', () => {
  it('las criaturas del piso se convierten en presas (el dominante es el jefe)', () => {
    const ps = presasDePiso(1);
    expect(ps.map((p) => p.nombre)).toEqual(expect.arrayContaining(['Conejo de pradera', 'Ciervo rojo', 'Zorro rojo', 'Jabalí Cerdagris']));
    const jefe = ps.find((p) => p.tipo === 'jefe');
    expect(jefe.partes[0][0]).toBe('trofeo-p1');
    expect(CAZA.nombreDe('trofeo-p1')).toBe('Trofeo: Jabalí Cerdagris');
    expect(CAZA.nombreDe('vivo-conejo')).toBe('Conejo (vivo)');
    expect(presa('p1-ciervo-rojo')?.tipo).toBe('mayor');
  });
  it('cacería: rastrear, abatir y volver con lo cazado', () => {
    const c = pj();
    c.equipment.items = [{ name: 'Trampa de caza', quantity: 1, notes: '' }];
    const p = perfilCaza(c, computeSheet(c));
    expect(p.trampas.tipos.has('depredador')).toBe(true);
    let { escena } = nuevaSalida({ modo: 'caceria', zonaId: 'I', seed: 'cz', dia: 1 });
    for (let i = 0; i < 12 && !escena.lotes.length; i += 1) escena = accionCaceria(escena, escena.presa ? 'abatir' : 'rastrear', p).escena;
    expect(escena.lotes.length).toBeGreaterThan(0);
    const res = resultadoCaza(escena);
    expect(res.horas).toBeGreaterThan(0);
  });
  it('recompensas: tres contratos, pistas, captura y cobro', () => {
    const c = pj();
    const p = perfilCaza(c, computeSheet(c));
    const lista = tablon({ pjId: 'a', dia: 3, nivel: 3 });
    expect(lista).toHaveLength(3);
    expect(tablon({ pjId: 'a', dia: 3, nivel: 3 })).toEqual(lista);
    let { escena } = nuevaSalida({ modo: 'contrato', seed: 'k', dia: 3, contrato: { ...lista[0], zona: 'I' } });
    for (let i = 0; i < 20 && escena.contrato.pistas.length < 2; i += 1) escena = accionContrato(escena, 'investigar', p).escena;
    expect(veredicto(escena.contrato)).toBeTruthy();
    for (let i = 0; i < 20 && escena.contrato.estado === 'buscar'; i += 1) escena = accionContrato(escena, 'rastrear', p).escena;
    for (let i = 0; i < 20 && escena.contrato.estado === 'encontrado'; i += 1) escena = accionContrato(escena, 'reducir', p).escena;
    if (escena.contrato.estado === 'vivo') {
      escena = accionContrato(escena, 'entregar', p).escena;
      expect(escena.ganaCp).toBe(lista[0].pagoVivo * 100);
      const r = aplicarRecompensa(c, { oficio: 'caza', def: CAZA, lotes: [], ganaCp: escena.ganaCp, xp: escena.xp, hpMax: 10, dia: 3 });
      expect(r.character.equipment.coins.gp).toBeGreaterThan(0);
    }
  });
});
