// AgSt 2.62: Domesticador (fase 1). Criaturas que salieron del Ganadero, la
// mudanza automática, la doma, las jaulas de las indomables, el Tratante de
// bestias, las presas vivas de la Caza y los minijuegos.
import { describe, it, expect } from 'vitest';
import G from '../src/data/oficios/ganadero.json';
import D from '../src/data/oficios/domesticacion.json';
import CAZA from '../src/data/oficios/caza.json';
import IDX from '../src/data/oficios/index.json';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { especie } from '../src/domain/oficios/ganadero/datos.js';
import { avanzar } from '../src/domain/oficios/ganadero/corral.js';
import { especiesDeAqui, deLaCaza, cdDoma, sesionesDe, especieDom } from '../src/domain/oficios/domesticador/datos.js';
import { normalizarDomesticador } from '../src/domain/oficios/domesticador/estado.js';
import { perfilDomesticador } from '../src/domain/oficios/domesticador/perfil.js';
import * as C from '../src/domain/oficios/domesticador/campo.js';
import { bonoDeJuego, secuenciasManada, comidaPreferida, COMIDAS } from '../src/domain/oficios/domesticador/juegos.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const MOVIDAS = ['caballo-guerra', 'perro', 'cabra-gigante', 'camello', 'lobo', 'huargo', 'oso', 'halcon', 'cuervo', 'nutria', 'ave-gigante', 'kelpie', 'grifo', 'pegaso', 'draco', 'roc', 'cornakaballo', 'alce-gigante', 'perro-infernal'];
const JUEGOS = ['manada', 'acecho', 'rodeo', 'senuelo', 'ofrenda', 'calor', 'corriente'];
const pj = (extra = {}) => ({ B: 5, esp: new Set(), lugares: 10, jaulas: 3, dineroCp: 1_000_000, ...extra });
const campo = (animales = [], extra = {}) => ({ dia: 10, forraje: 100, sig: 50, animales, log: [], ...extra });
const salvaje = (id, especieId, s = {}) => ({ id, especie: especieId, nombre: especieId, sexo: 'h', desde: 1, gordura: 1, descuido: 0, enfermo: false, comido: 10, cuidado: 10, trato: 'comun', suelto: false, prod: {}, pendiente: {}, salvaje: { confianza: 0, miedo: 0, sesion: null, ...s } });

describe('datos', () => {
  it('las monturas de silla, guardianes y compañeros pasaron al Domesticador; tiro y mula se quedan', () => {
    for (const id of MOVIDAS) {
      expect(G.especies.some((e) => e.id === id), id).toBe(false);
      expect(especieDom(id), id).toBeTruthy();
    }
    expect(G.especies.some((e) => e.id === 'caballo')).toBe(true);
    expect(G.especies.some((e) => e.id === 'mula')).toBe(true);
    // El motor del corral las sigue encontrando.
    expect(especie('grifo').nombre).toBe('Grifo');
  });
  it('cada criatura tiene familia con minijuego, y lo que da existe en el Ganadero', () => {
    for (const e of D.especies) {
      expect(D.familias[e.familia], e.id).toBeTruthy();
      expect(JUEGOS).toContain(D.familias[e.familia].juego);
      expect(e.bloque, e.id).toBeTruthy();
      for (const p of e.productos) expect(G.recursos[p.recurso], `${e.id}:${p.recurso}`).toBeTruthy();
      for (const [r] of e.sacrificio) expect(G.recursos[r], `${e.id}:${r}`).toBeTruthy();
      expect(e.regiones?.length || e.criaturas?.length, e.id).toBeTruthy();
    }
    expect(new Set(D.especies.map((e) => e.familia)).size).toBe(JUEGOS.length);
    for (const e of D.indomables) for (const [r] of e.partes) expect(CAZA.recursos[r], `${e.id}:${r}`).toBeTruthy();
    expect(IDX.oficios.find((o) => o.id === 'domesticacion').estado).toBe('disponible');
  });
  it('la Caza ya captura vivos a los que antes no (para domar o enjaular)', () => {
    const vivo = Object.fromEntries(CAZA.zonas.flatMap((z) => z.presas).map((p) => [p.id, p.vivo]));
    for (const id of ['huargo', 'draco', 'ankheg', 'wyvern']) expect(vivo[id], id).toBeGreaterThan(0);
    expect(deLaCaza('Lobo')).toMatchObject({ tipo: 'especie', ref: { id: 'lobo' } });
    expect(deLaCaza('Wyvern')).toMatchObject({ tipo: 'indomable', ref: { id: 'wyvern' } });
    expect(deLaCaza('Oso lechuza')).toMatchObject({ tipo: 'indomable' });
    expect(deLaCaza('Oso pardo')).toMatchObject({ tipo: 'especie', ref: { id: 'oso' } });
    expect(deLaCaza('Conejo')).toBeNull();
  });
});

describe('la mudanza desde el Ganadero', () => {
  const raw = { estado: { ganadero: { region: 'marca', corral: { dia: 5, forraje: 20, sig: 4, animales: [
    { id: 'a1', especie: 'vaca', nombre: 'Lola', sexo: 'h', desde: 1 },
    { id: 'a2', especie: 'perro', nombre: 'Toby', sexo: 'm', desde: 1, porte: 'elite' },
    { id: 'a3', especie: 'grifo', nombre: 'Alas', sexo: 'h', desde: 2 },
  ], log: [] } } } };
  it('los animales que ahora son del Domesticador pasan a su Campo, domados y con su nombre', () => {
    const o = normalizarOficios(raw);
    expect(o.estado.ganadero.corral.animales.map((a) => a.nombre)).toEqual(['Lola']);
    const dom = o.estado.domesticacion.campo.animales;
    expect(dom.map((a) => a.nombre)).toEqual(['Toby', 'Alas']);
    expect(dom.every((a) => !a.salvaje)).toBe(true);
    expect(o.estado.domesticacion.campo.log[0].texto).toMatch(/Ganadero/);
  });
  it('es idempotente (normalizar dos veces da lo mismo)', () => {
    const o = normalizarOficios(raw);
    expect(normalizarOficios(o)).toEqual(o);
  });
  it('el normalizador no deja ganado en el Campo ni domables en las jaulas', () => {
    const n = normalizarDomesticador({ campo: campo([salvaje('a1', 'lobo', { confianza: 9, miedo: 9 }), { id: 'a2', especie: 'vaca' }]), jaulas: [{ id: 'j1', especie: 'wyvern' }, { id: 'j2', especie: 'lobo' }] });
    expect(n.campo.animales.map((a) => a.especie)).toEqual(['lobo']);
    expect(n.campo.animales[0].salvaje).toEqual({ confianza: sesionesDe(especie('lobo')), miedo: D.doma.miedoMax, sesion: null });
    expect(n.jaulas.map((j) => j.especie)).toEqual(['wyvern']);
  });
});

describe('la doma', () => {
  it('el Tratante de bestias vende criaturas sin domar de la región', () => {
    const oferta = especiesDeAqui({ region: 'montes' });
    expect(oferta.map((e) => e.id)).toContain('lobo');
    const r = C.comprarSalvaje(campo(), 'lobo', pj(), { dia: 10, oferta });
    expect(r.campo.animales[0].salvaje).toMatchObject({ confianza: 0, miedo: 1 });
    expect(r.gastoCp).toBe(especie('lobo').precio * 100);
    expect(C.comprarSalvaje(campo(), 'vaca', pj(), { dia: 10, oferta }).error).toBeTruthy();
  });
  it('una sesión al día, con la criatura comida; con éxitos queda domada', () => {
    let c = campo([salvaje('a1', 'lobo')]);
    const falta = sesionesDe(especie('lobo'));
    expect(C.motivoDoma({ ...c.animales[0], comido: 9 }, { dia: 10, horasLibres: 4 })).toMatch(/hambre/);
    let dia = 10;
    let domada = false;
    for (; dia < 30 && !domada; dia += 1) {
      c.animales[0].comido = dia;
      const r = C.domar(c, 0, pj({ B: 30 }), { dia, horasLibres: 4, seed: 't' });
      expect(r.error).toBeUndefined();
      expect(C.domar(r.campo, 0, pj({ B: 30 }), { dia, horasLibres: 4 }).error ?? (r.domada ? 'domada' : '')).toMatch(/mañana|domada/);
      c = r.campo;
      domada = r.domada;
    }
    expect(domada).toBe(true);
    expect(c.animales[0].salvaje).toBeUndefined();
    expect(dia - 10).toBeLessThanOrEqual(falta);
  });
  it('fallar baja la confianza y sube el miedo; fallar por mucho hiere o hace escapar', () => {
    const c = campo([salvaje('a1', 'oso', { confianza: 2, miedo: 0 })]);
    const r = C.domar(c, 0, pj({ B: -40 }), { dia: 10, horasLibres: 4, seed: 'f' });
    expect(r.escapo).toBe(true);
    expect(r.campo.animales).toHaveLength(0);
    expect(r.dano).toBeGreaterThan(0);
    const cd = cdDoma(especie('oso'));
    const r2 = C.domar(c, 0, pj({ B: cd - 10 - 3 }), { dia: 10, horasLibres: 4, seed: 'g' });
    if (!r2.tirada.exito && !r2.escapo) {
      expect(r2.campo.animales[0].salvaje.confianza).toBe(1);
      expect(r2.campo.animales[0].salvaje.miedo).toBe(1);
    }
    // Paciente: no pierde confianza.
    const r3 = C.domar(c, 0, pj({ B: cd - 12, esp: new Set(['paciente']) }), { dia: 10, horasLibres: 4, seed: 'h' });
    if (!r3.tirada.exito && !r3.escapo) expect(r3.campo.animales[0].salvaje.confianza).toBe(2);
  });
  it('sin domar: no va a la ficha y vale la mitad; domada sí', () => {
    const c = campo([salvaje('a1', 'lobo'), { ...salvaje('a2', 'lobo'), salvaje: undefined }]);
    delete c.animales[1].salvaje;
    expect(C.criaturaAFicha(c, 0, { dia: 10 }).error).toMatch(/dómala/);
    expect(C.criaturaAFicha(c, 1, { dia: 10 }).companion.originDetail).toMatch(/Domesticador/);
    expect(C.precioCriatura(c.animales[0])).toBe(Math.round(C.precioCriatura(c.animales[1]) / 2));
  });
  it('las crías de las domadas nacen con media confianza; las salvajes no crían', () => {
    const madre = { ...salvaje('a1', 'lobo'), prenada: 11 };
    delete madre.salvaje;
    const r = avanzar(campo([madre]), 12, { lugares: 20, criable: (a) => !a.salvaje, alNacer: () => ({ salvaje: { confianza: 1, miedo: 0, sesion: null } }) });
    const crias = r.corral.animales.filter((a) => a.nace != null);
    expect(crias.length).toBeGreaterThan(0);
    expect(crias.every((a) => a.salvaje?.confianza === 1)).toBe(true);
    // Con el Campo: la cría sale con la mitad de la confianza que pide su especie.
    const av = C.avanzarCampo({ campo: campo([{ ...madre }]), jaulas: [] }, 12, pj({ lugares: 20 }));
    const cria = av.estado.campo.animales.find((a) => a.nace != null);
    expect(cria.salvaje.confianza).toBe(Math.floor(sesionesDe(especie('lobo')) * D.doma.criaConfianza));
  });
  it('un guardián domado y adulto también cuida el corral del Ganadero', () => {
    const perro = { ...salvaje('a1', 'perro') };
    expect(C.guardianDomado(campo([perro]))).toBe(false);
    delete perro.salvaje;
    expect(C.guardianDomado(campo([perro]))).toBe(true);
  });
});

describe('las jaulas', () => {
  const est = (jaulas = []) => ({ campo: campo([], { forraje: 0 }), jaulas, sigJ: jaulas.length + 1 });
  it('las indomables van a una jaula, con tope', () => {
    let e = est();
    for (let k = 0; k < 3; k += 1) e = C.enjaular(e, 'wyvern', pj(), { dia: 10 }).estado;
    expect(e.jaulas).toHaveLength(3);
    expect(C.enjaular(e, 'ankheg', pj(), { dia: 10 }).error).toMatch(/jaulas/);
    expect(C.enjaular(est(), 'lobo', pj(), { dia: 10 }).error).toBeTruthy();
  });
  it('comen solas; con 3 noches de hambre escapan (salvo Carcelero)', () => {
    const e = C.enjaular(est(), 'ankheg', pj(), { dia: 10 }).estado;
    const r = C.avanzarCampo(e, 14, pj());
    expect(r.estado.jaulas).toHaveLength(0);
    expect(r.novedades.some((n) => /escapó/.test(n.texto))).toBe(true);
    expect(C.avanzarCampo(e, 14, pj({ esp: new Set(['carcelero']) })).estado.jaulas).toHaveLength(1);
    const lleno = { ...e, campo: { ...e.campo, forraje: 100 } };
    const ok = C.avanzarCampo(lleno, 14, pj());
    expect(ok.estado.jaulas[0].hambre).toBe(0);
    expect(ok.estado.campo.forraje).toBe(100 - 4 * D.indomables.find((x) => x.id === 'ankheg').comida);
  });
  it('liberar, vender o matar (las piezas son de la Caza)', () => {
    const e = C.enjaular(est(), 'wyvern', pj(), { dia: 10 }).estado;
    expect(C.liberar(e, 'j1', { dia: 10 }).estado.jaulas).toHaveLength(0);
    expect(C.venderJaula(e, 'j1', { dia: 10 }).ganaCp).toBe(15000);
    const m = C.matarJaula(e, 'j1', { dia: 10, horasLibres: 4 });
    expect(m.lotes.map((l) => l.recurso)).toEqual(['cuero-raro', 'aguijon', 'colmillos']);
    expect(m.horas).toBe(1);
    expect(C.matarJaula(e, 'j1', { dia: 10, horasLibres: 0 }).error).toBeTruthy();
  });
  it('las presas vivas del morral de Caza que sirven', () => {
    const ch = { oficios: { bolsas: { caza: { contenido: { 'vivo-lobo|comun': 1, 'vivo-wyvern|fina': 2, 'vivo-conejo|comun': 3, 'carne|comun': 5 } } } } };
    const v = C.vivosParaDomar(ch);
    expect(v.map((x) => `${x.ref.id}:${x.tipo}:${x.n}`).sort()).toEqual(['lobo:especie:1', 'wyvern:indomable:2']);
    const t = C.traerSalvaje(campo(), 'lobo', pj(), { dia: 10, calidad: 'comun' });
    expect(t.campo.animales[0]).toMatchObject({ origen: 'caza', salvaje: { confianza: 0, miedo: 2 } });
  });
});

describe('el PJ y los minijuegos', () => {
  it('lugares y jaulas suben con los Establos y las especialidades', () => {
    const c = createCharacter();
    const s = computeSheet(c);
    const p0 = perfilDomesticador(c, s);
    expect(p0.lugares).toBe(D.campo.lugares);
    expect(p0.jaulas).toBe(D.jaulas.max);
    c.oficios = { maestria: { domesticacion: { xp: 0, especialidades: ['campero', 'carcelero'] } } };
    const p1 = perfilDomesticador(c, s, { establos: 2 });
    expect(p1.lugares).toBe(D.campo.lugares + D.campo.lugaresEspecialidad + 2 * D.campo.porEstablo);
    expect(p1.jaulas).toBe(D.jaulas.max + D.jaulas.especialidad + 2 * D.jaulas.porEstablo);
  });
  it('puntaje → bono (−1 a +3)', () => {
    expect([0, 0.3, 0.6, 0.8, 1].map(bonoDeJuego)).toEqual([-1, 0, 1, 2, 3]);
  });
  it('la Manada: secuencias fijas por semilla y más largas con el nivel', () => {
    expect(secuenciasManada(1, 'x')).toEqual(secuenciasManada(1, 'x'));
    expect(secuenciasManada(1, 'x').map((s) => s.length)).toEqual([3, 4, 5]);
    expect(secuenciasManada(6, 'x')[0].length).toBe(5);
  });
  it('la Ofrenda: cada criatura tiene una comida preferida entre las que se ofrecen', () => {
    for (const e of D.especies.filter((x) => x.familia === 'bestia' || x.familia === 'acuatica')) {
      expect(COMIDAS.map((c) => c.id)).toContain(comidaPreferida(e.id));
    }
    expect(comidaPreferida('oso')).toBe('miel');
  });
});
