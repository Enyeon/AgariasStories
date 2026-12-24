// AgSt 2.73: criaturas de la Clorofula (con variantes, botín y mascotas) y
// Homebrew de armas (medievales, de fuego, de energía, explosivas) y de
// vehículos (con o sin inventario; la casa caminante).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { validateContent, emptyContent, CONTENT_TYPES } from '../src/content/schema.js';
import { normalizeArma, normalizeVehiculo, VEHICULO_TOPE } from '../src/content/armas-schema.js';
import { danoArma, propsArma, detalleArma, ataqueArma, subTienda, pesoLb } from '../src/domain/homebrew-armas.js';
import { hbDeVehiculo, normalizarHbVehiculo, velocidadesTexto } from '../src/domain/vehiculo-hb.js';
import { dmGiveHomebrewItem } from '../src/domain/campaign-play.js';
import { normalizarDetalle, danoDetalle, faltaEnArma } from '../src/domain/arma-detalle.js';
import { normalizarVehiculos, tipoVehiculo } from '../src/domain/oficios/construccion/vehiculos-estado.js';
import * as V from '../src/domain/oficios/construccion/vehiculos.js';
import { homebrewItems, catalogSources } from '../src/domain/shop/sources.js';
import { buildCatalog } from '../src/domain/shop/catalog.js';
import { grantItem } from '../src/domain/shop/inventory.js';
import { normalizeCharacter as validateCharacter } from '../src/domain/validation.js';
import { FORMS } from '../src/views/components/content-editor.js';
import MONSTRUOS from '../src/data/bestiario/monstruos.json';
import BOTIN from '../src/data/bestiario/botin.json';
import DOMA from '../src/data/oficios/domesticacion.json';
import GANADERO from '../src/data/oficios/ganadero.json';

const SQL = readFileSync(join(process.cwd(), '..', 'supabase', 'migrations', '20261225000000_homebrew_armas_vehiculos.sql'), 'utf8');

const NUEVAS = ['rana-esporalomo', 'perro-de-musgo', 'huargo-musgoso', 'gigante-espinoso', 'dragon-de-la-plaga', 'dragon-florido',
  'fauces-de-zarza', 'golem-de-rosas', 'devastador-del-pantano', 'cria-del-devastador', 'raiz-errante', 'raiz-errante-de-las-setas',
  'raiz-errante-de-los-mil-ojos', 'lirio-devorador', 'acechador-lirio', 'bosquicora-del-bosque', 'cria-de-bosquicora', 'rompebosques'];

const entry = (type, item, extra = {}) => ({ ref: `hb:pack1:${type}:x1`, type, version: 2, status: 'publicado', item: { ...emptyContent(type), ...item }, ...extra });
const valid = (type, item) => {
  const r = validateContent(type, { ...emptyContent(type), ...item });
  expect(r.errors).toEqual([]);
  return r.item;
};

describe('criaturas de la Clorofula', () => {
  const byId = new Map(MONSTRUOS.criaturas.map((c) => [c.id, c]));
  it('están las 18, todas de Agarias, y sólo la Bosquícora y su cría son inmunes', () => {
    for (const id of NUEVAS) expect(byId.has(id), id).toBe(true);
    const enlazadas = NUEVAS.filter((id) => (byId.get(id).rasgos ?? []).some((r) => r.nombre === 'Enlazada a la Clorofula'));
    expect(enlazadas).not.toContain('bosquicora-del-bosque');
    expect(enlazadas).not.toContain('cria-de-bosquicora');
    expect(enlazadas.length).toBeGreaterThanOrEqual(14);
  });
  it('cada una tiene botín propio con usos en otros oficios', () => {
    for (const id of NUEVAS) expect(BOTIN.especiales[id]?.length, id).toBeGreaterThan(0);
  });
  it('las mascotas nuevas existen y usan recursos que el Ganadero conoce', () => {
    const recursos = new Set(Object.keys(GANADERO.recursos));
    for (const id of ['perro-de-musgo', 'huargo-musgoso', 'rana-esporalomo', 'cria-de-bosquicora']) {
      const e = DOMA.especies.find((x) => x.id === id);
      expect(e, id).toBeTruthy();
      for (const p of e.productos ?? []) expect(recursos.has(p.recurso), `${id}: ${p.recurso}`).toBe(true);
    }
  });
});

describe('Homebrew: arma', () => {
  it('es un tipo nuevo con su formulario', () => {
    expect(CONTENT_TYPES.arma.label).toBe('Arma');
    expect(CONTENT_TYPES.vehiculo.label).toBe('Vehículo');
    expect(FORMS.arma.length).toBeGreaterThan(10);
    expect(FORMS.vehiculo.length).toBeGreaterThan(10);
  });
  it('pide dados válidos', () => {
    const errors = [];
    normalizeArma({ dados: '3d7' }, errors);
    expect(errors.length).toBe(1);
    const e2 = [];
    expect(normalizeArma({ dados: ' 2D6 ' }, e2).dados).toBe('2d6');
    expect(e2).toEqual([]);
  });
  it('un rifle láser guarda su bloque de disparo; una espada no', () => {
    const laser = normalizeArma({ clase: 'energia', dados: '2d8', tipoDano: 'radiante', alcance: 120, alcanceMax: 360, cargador: 20, municion: 'Célula', propiedades: ['rafaga', 'inventada'] });
    expect(laser.cargador).toBe(20);
    expect(laser.propiedades).toEqual(['rafaga']);
    const espada = normalizeArma({ clase: 'medieval', dados: '1d8', alcance: 120, cargador: 9 });
    expect(espada.alcance).toBeUndefined();
    expect(espada.cargador).toBeUndefined();
  });
  it('una granada es de área: CD en lugar de ataque, y el detalle lo entiende', () => {
    const g = normalizeArma({ clase: 'explosivo', dados: '3d6', tipoDano: 'fuego', alcance: 60, areaForma: 'esfera', areaTamano: 20, salvacion: 'des', cd: 14 });
    expect(ataqueArma(g, null)).toBe('CD 14');
    const det = normalizarDetalle(detalleArma(g));
    expect(det.tipo).toBe('explosivo');
    expect(det.area).toEqual({ forma: 'esfera', tamano: 20, salvacion: 'des', cd: 14, mitad: true });
    expect(danoDetalle({ detalle: det }).porImpacto).toBe(10.5);
    expect(faltaEnArma({ damage: '3d6', attackBonus: '', detalle: det })).toEqual([]);
    expect(propsArma(g)).toMatch(/Esfera de 20 pies, salvación de Destreza CD 14/);
  });
  it('el bonificador mágico suma al daño y al ataque', () => {
    const a = normalizeArma({ clase: 'medieval', categoria: 'marcial', dados: '1d8', tipoDano: 'cortante', bonoMagico: 2 });
    expect(danoArma(a)).toBe('1d8+2 cortante');
    const sheet = { scores: { fuerza: { modifier: 3 }, destreza: { modifier: 1 } }, proficiency: 2, proficiencies: { armas: [{ name: 'Armas marciales' }] } };
    expect(ataqueArma(a, sheet)).toBe('+7');
    const exotica = { ...a, categoria: 'exotica' };
    expect(ataqueArma(exotica, sheet)).toBe('+5');
    const pistola = normalizeArma({ clase: 'fuego', dados: '1d10', bonoMagico: 0 });
    expect(ataqueArma(pistola, sheet)).toBe('+1');
  });
  it('sale en la Tienda, en su subcategoría, y llega al inventario con su detalle', () => {
    const laser = entry('arma', { name: 'Rifle láser', cost: '300 po', clase: 'energia', dados: '2d8', tipoDano: 'radiante', cargador: 20 });
    const sable = entry('arma', { name: 'Sable', cost: '15 po', clase: 'medieval', dados: '1d8' }, { ref: 'hb:pack1:arma:x2' });
    const items = homebrewItems([laser, sable]);
    expect(items.map((i) => i.sub)).toEqual(['fuego', 'marcial-cc']);
    const cat = buildCatalog(catalogSources({ homebrew: [laser, sable] }));
    const it = cat.get(laser.ref);
    expect(it.category).toBe('armas');
    const c = grantItem(createCharacter(), it, 1);
    const inv = c.equipment.items.at(-1);
    expect(inv.cat).toBe('arma');
    expect(inv.arma.detalle.tipo).toBe('energia');
    expect(inv.arma.detalle.fuego.cargador).toBe(20);
    expect(validateCharacter(c).character.equipment.items.at(-1).arma.detalle.tipo).toBe('energia');
    expect(subTienda({ clase: 'arrojadiza', categoria: 'sencilla' })).toBe('sencilla-dist');
  });
  it('el DM la da: va al inventario, apilable (una caja de granadas)', () => {
    const g = entry('arma', { name: 'Granada de fragmentación', weight: '1 lb', clase: 'explosivo', dados: '3d6', areaForma: 'esfera', areaTamano: 20, cd: 13 });
    let c = dmGiveHomebrewItem(createCharacter(), g, { quantity: 3 }).character;
    c = dmGiveHomebrewItem(c, g, { quantity: 2 }).character;
    const inv = c.equipment.items.filter((i) => i.ref === g.ref);
    expect(inv).toHaveLength(1);
    expect(inv[0].quantity).toBe(5);
    expect(inv[0].weight).toBe(1);
    expect(inv[0].arma.attackBonus).toBe('CD 13');
    expect(c.content[g.ref].type).toBe('arma');
  });
  it('retirada no se puede dar', () => {
    expect(dmGiveHomebrewItem(createCharacter(), entry('arma', { name: 'X', dados: '1d4' }, { status: 'retirado' })).error).toMatch(/retirada/);
  });
  it('el peso se entiende como en los objetos', () => {
    expect(pesoLb('2 kg')).toBe(4.4);
    expect(pesoLb('pesado')).toBeNull();
  });
});

describe('Homebrew: vehículo', () => {
  const casa = entry('vehiculo', {
    name: 'Casa caminante', description: 'Una casa sobre seis patas de gallina gigante.', medio: 'caminante', tamano: 'Gargantuesco',
    ca: 15, pg: 250, velocidad: { tierra: 30 }, tripulacion: 1, pasajeros: 8, objetos: 999, armas: 6,
    estancias: ['Cocina', 'Dormitorio'], armasMontadas: [{ nombre: 'Cañón de chimenea', ataque: '+6', dano: '3d10 contundente' }],
  });
  it('se limpia con topes y velocidades por medio', () => {
    const v = normalizeVehiculo(casa.item);
    expect(v.objetos).toBe(VEHICULO_TOPE.objetos);
    expect(v.velocidad.tierra).toBe(30);
    expect(normalizeVehiculo({ medio: 'aire' }).velocidad.aire).toBe(60);
    const sin = normalizeVehiculo({ inventario: false, objetos: 20, armas: 3 });
    expect([sin.objetos, sin.armas]).toEqual([0, 0]);
    valid('vehiculo', casa.item);
  });
  it('el DM lo da: aparece en sus vehículos, con casillas propias', () => {
    const e = { ...casa, item: normalizeVehiculo(casa.item) && { ...casa.item, ...normalizeVehiculo(casa.item) } };
    const r = dmGiveHomebrewItem(createCharacter(), e, { notes: 'La Gallina' });
    expect(r.error).toBeUndefined();
    const lista = normalizarVehiculos(r.character.oficios.estado.construccion.vehiculos);
    expect(lista).toHaveLength(1);
    const v = lista[0];
    expect(v.tipo).toBe('hb');
    expect(v.nombre).toBe('La Gallina');
    expect(tipoVehiculo(v).icono).toBe('🏠');
    expect(V.casillasVehiculo(v, 'excelente')).toEqual({ objetos: 60, armas: 6 });
    expect(velocidadesTexto(v.hb.stats)).toBe('🛞 30 pies');
    expect(v.hb.stats.armasMontadas[0].nombre).toBe('Cañón de chimenea');
    expect(r.character.content[casa.ref].type).toBe('vehiculo');
  });
  it('guarda y saca cosas como una carreta', () => {
    const e = { ...casa, item: { ...casa.item, ...normalizeVehiculo(casa.item) } };
    let c = dmGiveHomebrewItem(createCharacter(), e).character;
    c.equipment.items.push({ name: 'Cuerda', quantity: 3, notes: '' });
    const est = c.oficios.estado.construccion;
    const uid = est.vehiculos[0].uid;
    const r = V.guardarEnVehiculo(c, est, { uid, index: c.equipment.items.length - 1, qty: 3, dia: 1 });
    expect(r.error).toBeUndefined();
    expect(r.estado.vehiculos[0].contents[0].quantity).toBe(3);
  });
  it('uno sin inventario no guarda nada', () => {
    const globo = entry('vehiculo', { name: 'Globo', medio: 'aire', inventario: false });
    const e = { ...globo, item: { ...globo.item, ...normalizeVehiculo(globo.item) } };
    const c = dmGiveHomebrewItem(createCharacter(), e).character;
    c.equipment.items.push({ name: 'Cuerda', quantity: 1, notes: '' });
    const est = c.oficios.estado.construccion;
    expect(V.guardarEnVehiculo(c, est, { uid: est.vehiculos[0].uid, index: c.equipment.items.length - 1, qty: 1, dia: 1 }).error).toBeTruthy();
  });
  it('a los 6 vehículos dice que no', () => {
    const e = { ...casa, item: { ...casa.item, ...normalizeVehiculo(casa.item) } };
    let c = createCharacter();
    for (let i = 0; i < 6; i += 1) c = dmGiveHomebrewItem(c, e).character;
    expect(dmGiveHomebrewItem(c, e).error).toMatch(/6 vehículos/);
  });
  it('un hb roto en la ficha se descarta, y uno con casillas de más se recorta', () => {
    expect(normalizarVehiculos([{ uid: 'abcd1', tipo: 'hb', nombre: 'X' }])).toEqual([]);
    const hb = normalizarHbVehiculo({ nombre: 'Y', objetos: 9999, armas: -3, medio: 'raro', stats: { ca: 99 } });
    expect([hb.objetos, hb.armas, hb.medio, hb.stats.ca]).toEqual([60, 0, 'otro', 30]);
    expect(hbDeVehiculo(casa).objetos).toBe(60);
  });
  it('la ficha conserva el vehículo al validarla', () => {
    const e = { ...casa, item: { ...casa.item, ...normalizeVehiculo(casa.item) } };
    const c = dmGiveHomebrewItem(createCharacter(), e).character;
    const out = validateCharacter(c).character;
    const veh = out.oficios?.estado?.construccion?.vehiculos ?? [];
    expect(normalizarVehiculos(veh)[0]?.hb?.nombre).toBe('Casa caminante');
  });
});

describe('migración', () => {
  it('acepta los dos tipos y entiende los vehículos hb', () => {
    expect(SQL).toMatch(/'objeto','arma','vehiculo'/);
    expect(SQL).toMatch(/create or replace function agarias\.vehicle_hb/);
    expect(SQL).toMatch(/least\(60,/);
    expect(SQL).toMatch(/least\(20,/);
    expect(SQL).toMatch(/create or replace function public\.vehicle_give/);
    expect(SQL).toMatch(/create or replace function public\.vehicle_take/);
  });
});
