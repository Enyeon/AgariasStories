// AgSt 2.37: Sastrería (hilar, tejer, teñir, cortar y coser con minijuego de
// puntadas, tintes, propiedades, arreglos y encargos) y las runas en el celular.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { SASTRE as S, DEF, leer, prendaId, hiloId, telaId, nombreDe, valorCp, itemDe, patron } from '../src/domain/oficios/sastreria/datos.js';
import { normalizarSastreria, sastreriaVacia } from '../src/domain/oficios/sastreria/estado.js';
import { perfilSastre } from '../src/domain/oficios/sastreria/perfil.js';
import { materialesDe, hilar, tejer, tenir, confeccionar, elegirPiezas } from '../src/domain/oficios/sastreria/taller.js';
import { planPuntadas, puntuar, bonoPuntadas } from '../src/domain/oficios/sastreria/puntadas.js';
import { arreglables, marcarRota, remendar, ajustar } from '../src/domain/oficios/sastreria/arreglos.js';
import { ofertasDelDia, aceptar, entregar, prendaPara } from '../src/domain/oficios/sastreria/encargos.js';
import { comprarEstacion, alquilarEstacion, comprarTinte } from '../src/domain/oficios/sastreria/compras.js';
import { pasarAlInventario } from '../src/domain/oficios/core/recompensas.js';
import { NORMALIZADORES } from '../src/domain/oficios/core/estado.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import indice from '../src/data/oficios/index.json';

function pj(bolsas = {}, { estado = {}, items = [] } = {}) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.abilities = { ...c.abilities, destreza: 16 };
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, cont]) => [o, { contenido: cont }])), estado: { sastreria: normalizarSastreria(estado) } };
  c.equipment.items.push(...items);
  return c;
}
const perfil = (c, dia = 1) => perfilSastre(c, computeSheet(c), c.oficios.estado.sastreria, { dia });
const conTodo = { estaciones: { rueca: true, telar: true, tina: true } };
/** Busca una semilla con la que la tirada cumpla `cond`. */
function conSemilla(fn, cond) {
  for (let i = 0; i < 400; i += 1) {
    const r = fn(`s${i}`);
    if (!r.error && cond(r)) return r;
  }
  throw new Error('sin semilla');
}

describe('datos de la Sastrería', () => {
  it('está disponible y tiene sus patrones de las cuatro clases pedidas', () => {
    expect(indice.oficios.find((o) => o.id === 'sastreria').estado).toBe('disponible');
    expect(S.patrones.length).toBeGreaterThanOrEqual(30);
    for (const cat of ['comun', 'viaje', 'gala', 'armadura', 'accesorio']) expect(S.patrones.some((p) => p.categoria === cat), cat).toBe(true);
    for (const p of S.patrones) for (const pz of p.piezas) expect(S.tipos[pz.tipo], `${p.id}:${pz.tipo}`).toBeTruthy();
    expect(patron('armadura-cuero').ca).toBe('11 + Des');
    expect(patron('cuero-tachonado').ca).toBe('12 + Des');
  });
  it('los ids del Costurero se leen y se nombran', () => {
    expect(leer(hiloId('lana'))).toEqual({ tipo: 'hilo', fibra: 'lana' });
    expect(leer(telaId('seda', 'carmesi'))).toEqual({ tipo: 'tela', fibra: 'seda', color: 'carmesi' });
    const id = prendaId({ patron: 'capa-viaje', color: 'rojo', prop: 'abrigo' });
    expect(id).toBe('capa-viaje-rojo-abrigo');
    expect(leer(id)).toMatchObject({ tipo: 'prenda', color: 'rojo', prop: 'abrigo' });
    expect(nombreDe(id, 'buena')).toBe('Capa de viaje (Buena · rojo de alga · Abrigo)');
    expect(DEF.nombreMaterial(id, 'buena')).toBe('Capa de viaje (Buena · rojo de alga · Abrigo)');
    expect(DEF.calidad('excelente').nombre).toBe('Excelente');
    expect(leer('inventado-x-x')).toBeNull();
    expect(leer('capa-viaje-x-x')).toMatchObject({ tipo: 'prenda', color: null, prop: null });
    expect(valorCp(prendaId({ patron: 'capa-viaje' }), 'maestra')).toBe(4 * valorCp(prendaId({ patron: 'capa-viaje' }), 'comun'));
  });
  it('todas las claves del Costurero caben en las bolsas y sobreviven a guardar y cargar', () => {
    // 2.39: el patrón va por su código corto y la talla es una letra más.
    const largo = Math.max(...S.patrones.map((p) => (p.cod ?? p.id).length)) + 2 + Math.max(...Object.keys(S.colores).map((c) => c.length)) + Math.max(...Object.keys(S.propiedades).map((c) => c.length)) + 2;
    expect(largo).toBeLessThanOrEqual(40);
    const id = prendaId({ patron: 'tunica-ceremonial', color: 'esmeralda', prop: 'impermeable' });
    const contenido = { [`${id}|excelente`]: 1, 'tela-seda-carmesi|fina': 2, 'hilo-lana|comun': 3 };
    const c = pj({ sastreria: contenido });
    expect(normalizeCharacter(c).character.oficios.bolsas.sastreria.contenido).toEqual(contenido);
  });
  it('una armadura pasa al inventario con su CA, su calidad y +1 si es de maestro', () => {
    const id = prendaId({ patron: 'armadura-cuero' });
    const c = pj({ sastreria: { [`${id}|maestra`]: 1 } });
    const r = pasarAlInventario(c, { oficio: 'sastreria', def: DEF, recurso: id, calidad: 'maestra', n: 1 });
    const it = r.character.equipment.items.at(-1);
    expect(it.name).toBe('Armadura de cuero (De maestro)');
    expect(it.notes).toMatch(/CA 11 \+ Des \(\+1/);
    expect(it.cat).toBe('armadura');
    expect(it.effects).toEqual([{ type: 'bono', target: 'ca', value: 1 }]);
    const v = normalizeCharacter(r.character).character;
    expect(v.equipment.items.at(-1).costura).toEqual({ patron: 'armadura-cuero', calidad: 'maestra' });
    expect(itemDe(hiloId('lana'))).toBeNull();
  });
  it('el estado se normaliza sin confiar en lo que llega', () => {
    const e = normalizarSastreria({ estaciones: { rueca: true, mesa: true, falsa: true }, tintes: { azul: 3, rojo: 9 }, encargos: [{ id: 'x', patron: 'nada', calidad: 'buena' }] });
    expect(e.estaciones).toEqual({ rueca: true });
    expect(e.tintes).toEqual({ azul: 3 });
    expect(e.encargos).toEqual([]);
    expect(NORMALIZADORES.sastreria(null)).toEqual(sastreriaVacia());
  });
});

describe('el taller', () => {
  it('reconoce los materiales de los otros oficios', () => {
    const c = pj({ ganadero: { 'lana|fina': 4, 'pelaje|comun': 1, 'cera|comun': 1 }, agricultura: { 'azafran|comun': 2 }, caza: { 'cuero|comun': 3 } });
    const m = materialesDe(c);
    expect(m.find((x) => x.recurso === 'lana')).toMatchObject({ fibra: 'lana', tipos: ['relleno'] });
    expect(m.find((x) => x.recurso === 'pelaje')).toMatchObject({ prop: 'abrigo', tipos: ['pelaje'] });
    expect(m.find((x) => x.recurso === 'azafran')).toMatchObject({ tinte: 'amarillo' });
    expect(m.find((x) => x.recurso === 'cuero')).toMatchObject({ tipos: ['cuero'] });
    expect(m.find((x) => x.recurso === 'cera')).toMatchObject({ prop: 'impermeable' });
  });
  it('sin rueca no se hila; con rueca, cada fibra da una madeja', () => {
    const c0 = pj({ ganadero: { 'lana|comun': 4 } });
    expect(hilar({ character: c0, pj: perfil(c0), key: 'ganadero:lana|comun', n: 2, seed: 'a' }).error).toMatch(/rueca/);
    const c = pj({ ganadero: { 'lana|comun': 4 } }, { estado: conTodo });
    const r = conSemilla((s) => hilar({ character: c, pj: perfil(c), key: 'ganadero:lana|comun', n: 3, seed: s }), (x) => x.tirada.exito && x.tirada.margen < 10);
    expect(r.lotes).toEqual([{ recurso: 'hilo-lana', calidad: 'comun', n: 3 }]);
    expect(r.gasta).toEqual([{ oficio: 'ganadero', recurso: 'lana', calidad: 'comun', n: 3 }]);
    const malo = conSemilla((s) => hilar({ character: c, pj: perfil(c), key: 'ganadero:lana|comun', n: 4, seed: s }), (x) => x.tirada.natural === 1);
    expect(malo.lotes[0].n).toBe(2);
    expect(malo.lotes[0].calidad).toBe('pobre');
  });
  it('tejer pide tres madejas por pieza y teñir pide un tinte por pieza (dos con Tintorero)', () => {
    const c = pj({ sastreria: { 'hilo-lino|fina': 6, 'tela-lino|comun': 2 }, agricultura: { 'azafran|comun': 1 } }, { estado: conTodo });
    expect(tejer({ character: c, pj: perfil(c), key: 'sastreria:hilo-lino|fina', piezas: 2, seed: 'x' }).gasta[0].n).toBe(6);
    const t = conSemilla((s) => tenir({ character: c, pj: perfil(c), key: 'sastreria:tela-lino|comun', tinteKey: 'agricultura:azafran|comun', piezas: 1, seed: s }), (x) => x.tirada.exito);
    expect(t.lotes[0].recurso).toBe('tela-lino-amarillo');
    expect(tenir({ character: c, pj: perfil(c), key: 'sastreria:tela-lino|comun', tinteKey: 'agricultura:azafran|comun', piezas: 2, seed: 'x' }).error).toMatch(/2 de azafrán/i);
    const p = perfil(c);
    p.esp = new Set(['tintorero']);
    expect(tenir({ character: c, pj: p, key: 'sastreria:tela-lino|comun', tinteKey: 'agricultura:azafran|comun', piezas: 2, seed: 'x' }).error).toBeUndefined();
  });
  it('coser una capa: color de la tela, propiedad del material extra y calidad por materiales y tirada', () => {
    const c = pj({ sastreria: { 'tela-lana-carmesi|excepcional': 2, 'hilo-lana|excepcional': 1 }, ganadero: { 'cera|comun': 1 } });
    const r = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'capa-viaje', extra: 'ganadero:cera|comun', seed: s }), (x) => !x.arruinado && x.tirada.exito && x.tirada.margen < 5 && x.tirada.natural !== 20);
    expect(r.prenda).toEqual({ patron: 'capa-viaje', calidad: 'excelente', color: 'carmesi', prop: 'impermeable', talla: 'mediana' });
    expect(r.lotes).toEqual([{ recurso: 'capa-viaje-carmesi-impermeable', calidad: 'excelente', n: 1 }]);
    expect(r.gasta).toContainEqual({ oficio: 'ganadero', recurso: 'cera', calidad: 'comun', n: 1 });
    expect(r.horas).toBe(2);
    const roto = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'capa-viaje', seed: s }), (x) => x.arruinado);
    expect(roto.lotes).toEqual([]);
    expect(roto.gasta.length).toBeGreaterThan(0);
  });
  it('el minijuego suma a la tirada; un patrón por encima del rango no se conoce', () => {
    const c = pj({ sastreria: { 'tela-lana|comun': 2, 'hilo-lana|comun': 1 } });
    const a = confeccionar({ character: c, pj: perfil(c), patronId: 'capa-viaje', bono: 3, seed: 'q' });
    const b = confeccionar({ character: c, pj: perfil(c), patronId: 'capa-viaje', bono: 0, seed: 'q' });
    expect(a.tirada.total - b.tirada.total).toBe(3);
    expect(confeccionar({ character: c, pj: perfil(c), patronId: 'vestido-gala', seed: 'q' }).error).toMatch(/No conoces/);
    expect(elegirPiezas(c, patron('capa-viaje')).usados.length).toBe(2);
  });
});

describe('minijuego de puntadas', () => {
  it('es el mismo para la misma semilla y más duro cuanto más difícil el patrón', () => {
    expect(planPuntadas('x', { cd: 10 })).toEqual(planPuntadas('x', { cd: 10 }));
    const facil = planPuntadas('x', { cd: 8 });
    const dificil = planPuntadas('x', { cd: 15 });
    expect(dificil.n).toBeGreaterThan(facil.n);
    expect(dificil.ancho).toBeLessThan(facil.ancho);
    expect(planPuntadas('x', { cd: 15, destreza: 4 }).ancho).toBeGreaterThan(dificil.ancho);
  });
  it('puntúa y da de −1 a +3', () => {
    expect(puntuar(0.5, 0.5, 0.1)).toBe(2);
    expect(puntuar(0.5, 0.54, 0.1)).toBe(1);
    expect(puntuar(0.5, 0.7, 0.1)).toBe(0);
    expect(bonoPuntadas([2, 2, 2, 2]).bono).toBe(3);
    expect(bonoPuntadas([1, 1, 1, 1]).bono).toBe(1);
    expect(bonoPuntadas([0, 0, 0, 1]).bono).toBe(-1);
  });
});

describe('arreglos', () => {
  const capa = createItem({ name: 'Capa de viaje', quantity: 1 });
  const cuero = createItem({ name: 'Armadura de cuero', quantity: 1, cat: 'armadura' });
  it('reconoce la ropa y las armaduras ligeras (también las de la Tienda)', () => {
    const c = pj({}, { items: [capa, cuero, createItem({ name: 'Espada larga', quantity: 1 })] });
    const l = arreglables(c);
    expect(l.map((x) => x.item.name)).toEqual(['Capa de viaje', 'Armadura de cuero']);
    expect(l[1]).toMatchObject({ armadura: true, material: 'cuero' });
  });
  it('rota → remendar la deja como nueva; ajustar la deja a tu talla', () => {
    const c0 = pj({ caza: { 'cuero|comun': 1 }, sastreria: { 'hilo-lana|comun': 2 } }, { items: [cuero] });
    const i = c0.equipment.items.length - 1;
    expect(remendar({ character: c0, pj: perfil(c0), index: i, seed: 'a' }).error).toMatch(/no está rota/);
    const c = marcarRota(c0, i).character;
    expect(c.equipment.items[i].costura).toEqual({ rota: true });
    const r = conSemilla((s) => remendar({ character: c, pj: perfil(c), index: i, seed: s }), (x) => x.exito);
    expect(r.costura).toEqual({});
    expect(r.gasta.map((g) => g.recurso).sort()).toEqual(['cuero', 'hilo-lana']);
    const a = conSemilla((s) => ajustar({ character: c0, pj: perfil(c0), index: i, seed: s, raza: 'Mediano' }), (x) => x.exito);
    expect(a.costura.ajuste).toBe('Ilse (Mediano)');
  });
});

describe('encargos', () => {
  const pats = S.patrones.filter((p) => p.maestria === 0);
  it('las ofertas del día son siempre las mismas y piden patrones que conoces', () => {
    const a = ofertasDelDia({ seed: 'pj1', dia: 4, patrones: pats, estado: {} });
    expect(a).toEqual(ofertasDelDia({ seed: 'pj1', dia: 4, patrones: pats, estado: {} }));
    expect(a.filter((o) => !o.n).length).toBe(S.encargos.ofertas);
    for (const o of a) {
      expect(pats.some((p) => p.id === o.patron)).toBe(true);
      expect(o.hasta).toBeGreaterThanOrEqual(4 + S.encargos.plazo[0]);
    }
  });
  it('aceptar, entregar desde el Costurero y cobrar más si la calidad sobra', () => {
    const oferta = { id: 'enc-4-0', cliente: 'Sir Aldric', patron: 'camisa', calidad: 'comun', hasta: 6, pagoCp: 100 };
    const r = aceptar(sastreriaVacia(), oferta, 4);
    expect(r.estado.encargos).toHaveLength(1);
    expect(ofertasDelDia({ seed: 'pj1', dia: 4, patrones: [patron('camisa')], estado: r.estado }).some((o) => o.id === 'enc-4-0')).toBe(false);
    const id = prendaId({ patron: 'camisa' });
    const c = pj({ sastreria: { [`${id}|excelente`]: 1, [`${id}|tosca`]: 1 } });
    expect(prendaPara(c, oferta)).toEqual({ recurso: id, calidad: 'excelente' });
    const e = entregar(c, r.estado, 'enc-4-0', 5);
    expect(e.pagoCp).toBe(140);
    expect(e.estado.encargos).toEqual([]);
    expect(e.gasta).toEqual([{ oficio: 'sastreria', recurso: id, calidad: 'excelente', n: 1 }]);
    expect(entregar(c, r.estado, 'enc-4-0', 7).error).toMatch(/venció/);
    let full = sastreriaVacia();
    for (let i = 0; i < S.encargos.max; i += 1) full = aceptar(full, { ...oferta, id: `e${i}` }, 4).estado;
    expect(aceptar(full, { ...oferta, id: 'otra' }, 4).error).toMatch(/Ya tienes/);
  });
});

describe('mercado', () => {
  it('compra o alquila los puestos y los tintes que no da la tierra', () => {
    const e = sastreriaVacia();
    expect(comprarEstacion(e, 'telar', { dineroCp: 10 }).error).toMatch(/No te alcanza/);
    expect(comprarEstacion(e, 'mesa', { dineroCp: 1e6 }).error).toBeTruthy();
    const a = alquilarEstacion(e, 'rueca', { dia: 3, dineroCp: 1e6 });
    expect(a.estado.alquiler).toEqual({ rueca: 3 });
    expect([...perfilSastre(pj({}, { estado: a.estado }), computeSheet(createCharacter()), a.estado, { dia: 3 }).estaciones]).toContain('rueca');
    const t = comprarTinte(e, 'azul', 5, { dineroCp: 1e6 });
    expect(t.estado.tintes).toEqual({ azul: 5 });
    expect(t.gastoCp).toBe(250);
    expect(comprarTinte(e, 'rojo', 1, { dineroCp: 1e6 }).error).toBeTruthy();
  });
});

describe('runas en el celular', () => {
  it('la fuente de runas va en toda la app y la paleta se pliega en pantallas chicas', () => {
    const tokens = fs.readFileSync('src/styles/tokens.css', 'utf8');
    expect(tokens).toMatch(/font-family: 'Agarias Runas'.*unicode-range: U\+16A0-16FF/);
    expect(tokens.match(/"Agarias Runas"/g).length).toBe(3);
    const css = fs.readFileSync('src/views/oficios/ciclotecnia/ciclotecnia.css', 'utf8');
    expect(css).toMatch(/\.cc-paleta__lista \{ display: none; \}/);
    expect(css).not.toMatch(/max-height: 42vh/);
  });
});
