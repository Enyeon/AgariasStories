// AgSt 1.80: Recolector (fase C de la ampliación de oficios).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { crearDef } from '../src/domain/oficios/faena/datos.js';
import { perfilFaena, herramientaFaena } from '../src/domain/oficios/faena/perfil.js';
import { trabajar } from '../src/domain/oficios/faena/trabajo.js';
import { aplicarRecompensa } from '../src/domain/oficios/core/recompensas.js';
import { recursosDePiso } from '../src/domain/lord100/atlas.js';
import { floorOficios } from '../src/content/lord100.js';
import { DEFS, disponibles } from '../src/views/oficios/registro.js';
import { libroMateriales, buscarEnLibro } from '../src/domain/oficios/libro-materiales.js';
import { oficioDeItem } from '../src/domain/shop/catalog.js';
import REC from '../src/data/oficios/recolector.json';
import LEN from '../src/data/oficios/lenador.json';
import ITEMS from '../src/data/shop/items.json';
import SHOPS from '../src/data/shop/shops.json';

const DEF = crearDef(REC);
const pj = (items = []) => {
  const c = createCharacter();
  c.abilities.sabiduria = 16;
  c.equipment.items = items;
  return c;
};
const item = (id) => (ITEMS.items ?? ITEMS).find((x) => x.id === id);

describe('el oficio', () => {
  it('está disponible y usa el motor de faenas', () => {
    expect(disponibles().some((o) => o.id === 'recolector')).toBe(true);
    expect(DEFS.recolector.id).toBe('recolector');
  });
  it('seis parajes con lo que pidió el DM: hierbas, hongos, insectos, musgos, resinas y flores', () => {
    // 1.92: más las orillas y las rompientes (marisco a mano).
    expect(REC.zonas.map((z) => z.id)).toEqual(['I', 'II', 'O', 'III', 'IV', 'R', 'V', 'VI']);
    const cats = new Set(Object.values(REC.recursos).map((r) => r.categoria));
    for (const c of ['hierba', 'hongo', 'insecto', 'musgo', 'resina', 'flor']) expect(cats.has(c), c).toBe(true);
    const textos = Object.values(REC.recursos).map((r) => r.texto).join(' ');
    for (const t of ['Venenos', 'Nutritiv', 'Luminos', 'Medicinal']) expect(textos).toMatch(new RegExp(t));
    for (const z of REC.zonas) for (const [id] of z.lista) expect(REC.recursos[id], id).toBeTruthy();
  });
  it('usa Sabiduría y el kit de herboristería', () => {
    const c = pj([{ name: 'Kit de herboristería', quantity: 1 }]);
    const p = perfilFaena(c, computeSheet(c), REC);
    expect(p.desglose.atributo).toBe('sabiduria');
    expect(p.herramienta.id).toBe('kit-herboristeria');
    expect(herramientaFaena(REC, pj([{ name: 'Útiles de maestro herbolario', quantity: 1 }])).bono).toBe(2);
    expect(p.pericia.fuente === 'Naturaleza' || p.pericia.fuente.startsWith('Oficio')).toBe(true);
  });
  it('una jornada da manojos que entran en el zurrón', () => {
    const c = pj([{ name: 'Kit de herboristería', quantity: 1 }]);
    const p = perfilFaena(c, computeSheet(c), REC);
    const r = trabajar({ def: DEF, pj: p, zonaId: 'II', horas: 4, seed: 'rec-1' });
    expect(r.error).toBeUndefined();
    const ids = new Set(REC.zonas[1].lista.map(([id]) => id));
    expect(r.lotes.every((l) => ids.has(l.recurso) || REC.zonas[2].lista.some(([id]) => id === l.recurso))).toBe(true);
    const rec = aplicarRecompensa(c, { oficio: 'recolector', def: DEF, lotes: r.lotes, xp: r.xp, horas: r.horas, dia: 1, hpMax: 10, dano: r.dano, herramienta: { index: 0, muescas: r.muescas } });
    expect(rec.character).toBeTruthy();
  });
});

describe('la Torre', () => {
  it('también recolecta lo del piso (hongos, musgos, resinas…)', () => {
    const p1 = recursosDePiso(1, REC.lord100).map((x) => x.nombre.toLowerCase());
    const todos = Array.from({ length: 99 }, (_, i) => recursosDePiso(i + 1, REC.lord100)).flat().map((x) => x.nombre.toLowerCase());
    expect(todos.some((n) => /seta|hongo/.test(n))).toBe(true);
    expect(todos.some((n) => /resina/.test(n))).toBe(true);
    expect(todos.some((n) => /madera|cera de vela/.test(n))).toBe(false);
    expect(Array.isArray(p1)).toBe(true);
  });
  it('la resina pasa del Leñador al Recolector', () => {
    expect(new RegExp(LEN.lord100.palabras, 'i').test('resina')).toBe(false);
  });
  it('la tienda de oficios de los pisos con bosque vende sus útiles', () => {
    const f = floorOficios(1);
    expect(f.oficios).toContain('recolector');
    expect(f.items).toContain('kit-herboristeria');
  });
});

describe('la Tienda y el libro', () => {
  it('herramientas y zurrones a la venta', () => {
    for (const id of ['herboristeria-calidad', 'herboristeria-maestro', 'oficio-cesta-recolector', 'oficio-herbario']) {
      expect(item(id), id).toBeTruthy();
      expect(oficioDeItem(item(id)).id).toBe('recolector');
    }
    for (const b of REC.bolsas.filter((x) => x.tienda)) expect(item(b.tienda), b.tienda).toBeTruthy();
    expect(JSON.stringify(SHOPS)).toMatch(/🍄 Recolector/);
  });
  it('el libro de materiales explica dónde sale y por qué no va a la Forja', () => {
    const m = libroMateriales().find((x) => x.id === 'recolector:belladona');
    expect(m.donde.join(' ')).toMatch(/Paraje IV/);
    expect(m.enForja).toBe(false);
    expect(m.motivo).toMatch(/Alquimista/);
    expect(buscarEnLibro('', { oficio: 'recolector' }).length).toBe(Object.keys(REC.recursos).length);
  });
});
