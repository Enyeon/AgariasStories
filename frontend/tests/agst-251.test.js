// AgSt 2.51: el Leñador elige qué talar (también árboles raros del piso) y la
// Carpintería (secar, aserrar, cepillar, ensamblar con el minijuego de encaje,
// acabados, herramientas, maderas con dureza, flexibilidad y peso). Los arcos
// y las ballestas pasan de la Forja a la Carpintería.
import { describe, it, expect } from 'vitest';
import LENADOR from '../src/data/oficios/lenador.json';
import ITEMS from '../src/data/shop/items.json';
import SUM from '../src/data/oficios/suministros.json';
import indice from '../src/data/oficios/index.json';
import { crearDef } from '../src/domain/oficios/faena/datos.js';
import { trabajar, estimacion, objetivoDe, pctBuscado } from '../src/domain/oficios/faena/trabajo.js';
import { CARP as C, DEF, leer, madera, obraId, secaId, cepId, valorCp, itemDe, nombreDe, sirveTabla, armaBase, patron, MADERAS_LISTA } from '../src/domain/oficios/carpinteria/datos.js';
import { normalizarCarpinteria } from '../src/domain/oficios/carpinteria/estado.js';
import { perfilCarpintero } from '../src/domain/oficios/carpinteria/perfil.js';
import { materialesDe, secar, recogerSecado, aserrar, cepillar, ensamblar, acabar, elegirPiezas } from '../src/domain/oficios/carpinteria/taller.js';
import { comprarHerramienta, comprarInsumo, comprarEstacion, alquilarEstacion } from '../src/domain/oficios/carpinteria/compras.js';
import { bonoEncaje, planEncaje } from '../src/domain/oficios/carpinteria/encaje.js';
import { FORMAS_FORJA, formaDe } from '../src/domain/oficios/forja/datos.js';
import { formasCandidatas } from '../src/domain/oficios/forja/interprete.js';
import { pasarAlInventario } from '../src/domain/oficios/core/recompensas.js';
import { NORMALIZADORES } from '../src/domain/oficios/core/estado.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const LENA = crearDef(LENADOR);
const pjFaena = { B: 5, herramienta: { id: 'hacha-calidad', nombre: 'Hacha', bono: 1, dureza: 6, index: -1 }, efectos: { rendimiento: 0, ventaja: false, ojo: 20, extra: 0 }, salvacion: {}, evasion: { valor: 0 } };

describe('Leñador: elegir qué talar', () => {
  const z = LENA.zona('II');
  it('una madera del bosque sale casi siempre', () => {
    let roble = 0;
    let total = 0;
    for (let i = 0; i < 30; i += 1) {
      const r = trabajar({ def: LENA, pj: pjFaena, zonaId: 'II', horas: 8, seed: `t${i}`, objetivo: 'fresno' });
      for (const l of r.lotes) { total += 1; if (l.recurso === 'fresno') roble += 1; }
    }
    expect(roble / total).toBeGreaterThan(0.6);
  });
  it('un árbol raro: más difícil, rinde la mitad, y es mucho más probable', () => {
    const troncos = [{ id: 'roble-ancestral', recurso: 'tronco-roble-ancestral', pct: 5, zonaMin: 2 }];
    const obj = objetivoDe(LENADOR, z, 'tronco-roble-ancestral', troncos);
    expect(obj.tipo).toBe('raro');
    expect(pctBuscado(LENADOR, troncos[0])).toBe(25);
    expect(Math.abs(estimacion(LENA, pjFaena, 'II', 8, 'normal', obj) - estimacion(LENA, pjFaena, 'II', 8) / 2)).toBeLessThanOrEqual(1);
    let hallados = 0;
    for (let i = 0; i < 60; i += 1) {
      const r = trabajar({ def: LENA, pj: pjFaena, zonaId: 'II', horas: 4, seed: `r${i}`, troncos, objetivo: 'tronco-roble-ancestral' });
      if (r.lotes.some((l) => l.recurso === 'tronco-roble-ancestral')) hallados += 1;
    }
    expect(hallados).toBeGreaterThan(5);
    // Un árbol que no da el piso no se puede buscar.
    expect(objetivoDe(LENADOR, z, 'tronco-vampiro', troncos)).toBeNull();
  });
});

function pj(bolsas = {}, { estado = {}, items = [] } = {}) {
  const c = createCharacter();
  c.identity.name = 'Brann';
  c.abilities = { ...c.abilities, destreza: 16, fuerza: 16 };
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, cont]) => [o, { contenido: cont }])), estado: { carpinteria: normalizarCarpinteria(estado) } };
  c.equipment.items.push(...items);
  return c;
}
const perfil = (c, dia = 1) => perfilCarpintero(c, computeSheet(c), c.oficios.estado.carpinteria, { dia });
function conSemilla(fn, cond) {
  for (let i = 0; i < 400; i += 1) {
    const r = fn(`s${i}`);
    if (!r.error && cond(r)) return r;
  }
  throw new Error('sin semilla');
}

describe('datos de la Carpintería', () => {
  it('está disponible, con patrones de los cinco grupos y todas las maderas', () => {
    expect(indice.oficios.find((o) => o.id === 'carpinteria').estado).toBe('disponible');
    expect(NORMALIZADORES.carpinteria).toBeTypeOf('function');
    for (const cat of ['mueble', 'utensilio', 'arma', 'mecanismo', 'obra']) expect(C.patrones.some((p) => p.categoria === cat), cat).toBe(true);
    for (const p of C.patrones) for (const pz of p.piezas) expect(C.tipos[pz.tipo], `${p.id}:${pz.tipo}`).toBeTruthy();
    const maderas = Object.entries(LENADOR.recursos).filter(([, r]) => r.categoria !== 'lena').map(([id]) => id);
    for (const id of maderas) expect(madera(id), id).toBeTruthy();
    expect(MADERAS_LISTA.every((m) => m.dureza >= 1 && m.dureza <= 5 && m.flex >= 1 && m.flex <= 5)).toBe(true);
    expect(new Set(MADERAS_LISTA.map((m) => m.cod)).size).toBe(MADERAS_LISTA.length);
    // Barcos y carretas quedan para la fase siguiente.
    expect(C.patrones.some((p) => /barco|bote|carreta/i.test(p.nombre))).toBe(false);
  });
  it('los ids del Banco se leen y caben en una bolsa', () => {
    const tejo = madera('tejo');
    expect(leer(secaId(tejo))).toMatchObject({ tipo: 'seca' });
    expect(leer(cepId(tejo)).madera.recurso).toBe('tejo');
    for (const p of C.patrones) {
      for (const m of MADERAS_LISTA) {
        const id = obraId({ patron: p.id, madera: m.cod, acabado: 'barniz' });
        expect(id.length, id).toBeLessThanOrEqual(40);
        expect(leer(id)?.patron.id).toBe(p.id);
      }
    }
    expect(nombreDe(obraId({ patron: 'cofre', madera: 'roble' }), 'buena')).toBe('Cofre de roble (Buena)');
    expect(leer('cofre-nada-x')).toBeNull();
  });
  it('las tablas: duras, flexibles y nobles', () => {
    expect(sirveTabla('tabla-flexible', madera('tejo'))).toBe(true);
    expect(sirveTabla('tabla-flexible', madera('palo-hierro'))).toBe(false);
    expect(sirveTabla('tabla-dura', madera('palo-hierro'))).toBe(true);
    expect(sirveTabla('tabla-dura', madera('pino'))).toBe(false);
    expect(sirveTabla('tabla-noble', madera('ebano'))).toBe(true);
    expect(sirveTabla('tabla-noble', madera('pino'))).toBe(false);
  });
  it('en el inventario: el arco con su daño, el escudo de maestro con +1 a la CA, la propiedad del tronco', () => {
    const arco = itemDe(obraId({ patron: 'arco-largo', madera: 'tejo' }), 'comun');
    expect(arco.cat).toBe('arma');
    expect(arco.arma.damage).toBe('1d8 perforante');
    expect(arco.notes).toMatch(/alcance \+20 %/);
    const garrote = itemDe(obraId({ patron: 'gran-clava', madera: 'phierro' }), 'comun');
    expect(garrote.arma.damage).toBe('1d8 contundente +1');
    const escudo = itemDe(obraId({ patron: 'escudo', madera: 'roble' }), 'maestra');
    expect(escudo.effects).toEqual([{ type: 'bono', target: 'ca', value: 1 }]);
    const vamp = itemDe(obraId({ patron: 'clava', madera: 'tvamp' }), 'comun');
    expect(vamp.notes).toMatch(/Árbol vampiro/);
    expect(valorCp(obraId({ patron: 'cofre', madera: 'roble', acabado: 'laca' }), 'comun')).toBeGreaterThan(valorCp(obraId({ patron: 'cofre', madera: 'roble' }), 'comun'));
    expect(armaBase(patron('arco-gig')).damage).toBe('2d8 perforante');
  });
});

describe('el taller', () => {
  it('del haz a la obra: secar, recoger, aserrar, cepillar, ensamblar y acabar', () => {
    let c = pj({ lenador: { 'roble|comun': 4 } }, { estado: { insumos: { herrajes: 5, barniz: 1 } } });
    const p = perfil(c, 1);
    const haz = materialesDe(c).find((m) => m.etapa === 'haz');
    const s = secar({ character: c, pj: p, estado: c.oficios.estado.carpinteria, key: haz.key, n: 2, dia: 1 });
    expect(s.estado.secando).toHaveLength(1);
    expect(s.estado.secando[0].listo).toBe(1 + C.secar.dias);
    expect(recogerSecado(s.estado, 2).error).toBeTruthy();
    const rec = recogerSecado(s.estado, 3);
    expect(rec.lotes).toEqual([{ recurso: 'seca-roble', calidad: 'comun', n: 2 }]);
    // Aserrar con Fuerza.
    c = pj({ carpinteria: { 'seca-roble|comun': 2 } }, { estado: { insumos: { herrajes: 5, barniz: 1 } }, items: [createItem({ name: 'Sierra de carpintero', ref: 'sierra-carpintero' })] });
    const ase = conSemilla((seed) => aserrar({ character: c, pj: perfil(c), key: 'carpinteria:seca-roble|comun', n: 1, seed }), (r) => r.tirada.exito && r.tirada.margen < 10);
    expect(ase.lotes).toEqual([{ recurso: 'tabla-roble', calidad: 'comun', n: C.aserrar.tablas }]);
    // Cepillar: con éxito por 5 sube.
    c = pj({ carpinteria: { 'tabla-roble|comun': 4 } });
    const cep = conSemilla((seed) => cepillar({ character: c, pj: perfil(c), key: 'carpinteria:tabla-roble|comun', n: 3, seed }), (r) => r.tirada.exito && r.tirada.margen >= 5);
    expect(cep.lotes).toEqual([{ recurso: 'cep-roble', calidad: 'fina', n: 3 }]);
    // Ensamblar un cofre: 3 tablas y 2 herrajes del Mercado.
    c = pj({ carpinteria: { 'cep-roble|comun': 3 } }, { estado: { insumos: { herrajes: 2, barniz: 1 } } });
    const ens = conSemilla((seed) => ensamblar({ character: c, pj: perfil(c), patronId: 'cofre', seed }), (r) => !r.arruinado);
    expect(ens.lotes[0].recurso).toBe('cofre-roble-x');
    expect(ens.gasta).toEqual(expect.arrayContaining([{ oficio: 'tienda', recurso: 'herrajes', calidad: 'comun', n: 2 }, { oficio: 'carpinteria', recurso: 'cep-roble', calidad: 'comun', n: 3 }]));
    // Acabar con barniz.
    c = pj({ carpinteria: { 'cofre-roble-x|buena': 1 } }, { estado: { insumos: { barniz: 1 } } });
    const ac = conSemilla((seed) => acabar({ character: c, pj: perfil(c), obraKey: 'carpinteria:cofre-roble-x|buena', acabadoKey: 'tienda:barniz', seed }), (r) => !r.arruinado);
    expect(ac.lotes).toEqual([{ recurso: 'cofre-roble-barniz', calidad: 'buena', n: 1 }]);
  });
  it('la madera más dura que la herramienta va con desventaja, y un 1 natural la mella', () => {
    const c = pj({ carpinteria: { 'seca-phierro|comun': 1 } });
    const p = perfil(c);
    expect(p.herramientas.sierra.id).toBe('improvisada');
    const r = aserrar({ character: c, pj: p, key: 'carpinteria:seca-phierro|comun', seed: 'x' });
    expect(r.aviso).toMatch(/desventaja/);
    const c2 = pj({ carpinteria: { 'seca-pino|comun': 4 } }, { items: [createItem({ name: 'Sierra de calidad', ref: 'sierra-calidad' })] });
    const p2 = perfil(c2);
    expect(p2.herramientas.sierra).toMatchObject({ id: 'sierra-calidad', bono: 1, index: 0 });
    const pifia = conSemilla((seed) => aserrar({ character: c2, pj: p2, key: 'carpinteria:seca-pino|comun', seed }), (x) => x.tirada.natural === 1);
    expect(pifia.herramienta).toEqual({ index: 0, muescas: 1 });
  });
  it('las piezas: las tablas tienen que ser del tipo que pide el patrón; el torno se necesita', () => {
    const c = pj({ carpinteria: { 'cep-pino|comun': 3 } }, { estado: { insumos: { cuerda: 1 } } });
    expect(elegirPiezas(c, patron('arco-largo')).error).toMatch(/flexible/);
    const c2 = pj({ carpinteria: { 'cep-tejo|comun': 3 } }, { estado: { insumos: { cuerda: 1 } } });
    expect(elegirPiezas(c2, patron('arco-largo')).error).toBeUndefined();
    const c3 = pj({ carpinteria: { 'cep-roble|comun': 1 } });
    expect(ensamblar({ character: c3, pj: { ...perfil(c3), patrones: C.patrones }, patronId: 'baston', seed: 'x' }).error).toMatch(/torno/);
  });
  it('la obra pasa al inventario como arma, con sus datos, y la ficha los conserva', () => {
    const c = pj({ carpinteria: { 'arco-largo-tejo-x|buena': 1 } });
    const r = pasarAlInventario(c, { oficio: 'carpinteria', def: DEF, recurso: 'arco-largo-tejo-x', calidad: 'buena', n: 1 });
    const it = r.character.equipment.items.at(-1);
    expect(it.cat).toBe('arma');
    expect(it.carpinteria).toEqual({ patron: 'arco-largo', madera: 'tejo', calidad: 'buena' });
    const n = normalizeCharacter(r.character).character.equipment.items.at(-1);
    expect(n.carpinteria).toEqual({ patron: 'arco-largo', madera: 'tejo', calidad: 'buena' });
    expect(n.arma.damage).toBe('1d8 perforante');
  });
});

describe('Mercado, herramientas y minijuego', () => {
  it('se compran el torno (o se alquila), herrajes y herramientas', () => {
    const e = normalizarCarpinteria({});
    expect(comprarEstacion(e, 'torno', { dineroCp: 10 }).error).toBeTruthy();
    expect(alquilarEstacion(e, 'torno', { dia: 4, dineroCp: 100 }).estado.alquiler.torno).toBe(4);
    expect(comprarInsumo(e, 'herrajes', 5, { dineroCp: 1000 }).estado.insumos.herrajes).toBe(5);
    const h = comprarHerramienta('gubias-calidad', { dineroCp: 100000 });
    expect(h.item).toMatchObject({ name: 'Gubias de calidad', ref: 'gubias-calidad', cat: 'herramienta' });
  });
  it('las herramientas están en la Tienda y en los suministros', () => {
    const ids = new Set(ITEMS.items.map((i) => i.id));
    for (const id of SUM.oficios.carpinteria) expect(ids.has(id), id).toBe(true);
  });
  it('el encaje da de −1 a +3', () => {
    const plan = planEncaje('x', { cd: 14, destreza: 3 });
    expect(plan.n).toBeGreaterThanOrEqual(3);
    expect(bonoEncaje(Array(plan.n).fill(2))).toMatchObject({ bono: 3, texto: 'Encaje perfecto' });
    expect(bonoEncaje(Array(plan.n).fill(0)).bono).toBe(-1);
  });
});

describe('los arcos y las ballestas pasan a la Carpintería', () => {
  it('la Forja ya no los ofrece, pero las formas siguen existiendo', () => {
    for (const id of ['arco-largo', 'arco-pequeno', 'ballesta-ligera', 'gran-ballesta']) {
      expect(FORMAS_FORJA.some((f) => f.id === id), id).toBe(false);
      expect(formaDe(id), id).toBeTruthy();
    }
    expect(FORMAS_FORJA.some((f) => f.id === 'lanza-ballesta')).toBe(true);
    expect(formasCandidatas('un arco largo de tejo').some((x) => x.forma.id === 'arco-largo')).toBe(false);
    for (const id of ['arco-corto', 'arco-largo', 'arco-peq', 'arco-pes', 'arco-gig', 'ballesta-l', 'ballesta-m', 'ballesta-p', 'ballesta-g']) expect(patron(id), id).toBeTruthy();
  });
});
