// AgSt 2.36: Ciclotecnia — catálogo de diseños ocultos, círculos que se
// revelan con los diseños descubiertos, el Maestro de las guías y los
// «Quitar» del círculo base.
import { describe, it, expect } from 'vitest';
import { CICLO, normalizarHoja, canonica, canonDe, circuloDe } from '../src/domain/oficios/ciclotecnia/hoja.js';
import CATALOGO from '../src/data/oficios/ciclotecnia-catalogo.json';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { normalizarSaberes, saberesVacios, sabeDe, aprender, desbloqueado, bloqueadosDe, guiasDe, aprenderDeGuia, descubiertos, EN_GUIA } from '../src/domain/oficios/ciclotecnia/saberes.js';
import { comprarGuia } from '../src/domain/oficios/ciclotecnia/maestro.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { cicloDe } from '../src/domain/oficios/ciclotecnia/estado.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { guiaHtml } from '../src/views/oficios/ciclotecnia/guia-ciclo.js';

function pj({ dm = false, po = 0, disenos = [] } = {}) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.settings.personajeDm = dm;
  c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 20, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 9, ref: 'papel' }));
  c.equipment.coins = { ...c.equipment.coins, gp: po };
  c.oficios = { ...(c.oficios ?? {}), estado: { ...(c.oficios?.estado ?? {}), ciclotecnia: { saberes: { circulos: {}, disenos } } } };
  return c;
}
const secretos = (n) => CATALOGO.slice(0, n).map((t) => t.id);
const NIVELES = ['simple', 'semi-simple', 'media', 'compleja'];

describe('catálogo de diseños ocultos', () => {
  it('es enorme: casi tantos diseños como conjuros', () => {
    expect(CATALOGO.length).toBeGreaterThanOrEqual(380);
    expect(CICLO.canon.length).toBeGreaterThanOrEqual(CATALOGO.length + 33);
    for (const n of NIVELES) expect(CATALOGO.filter((t) => t.complejidad === n).length, n).toBeGreaterThanOrEqual(80);
    expect(CATALOGO.some((t) => t.complejidad === 'de genio')).toBe(false);
  });
  it('cada diseño es secreto, estable, con efecto y distinto de todos', () => {
    const ids = new Set(); const nombres = new Set(); const formas = new Set();
    for (const t of CICLO.canon) {
      const k = canonica(normalizarHoja(t.hoja));
      expect(formas.has(k), t.id).toBe(false);
      formas.add(k);
      expect(ids.has(t.id), t.id).toBe(false);
      ids.add(t.id);
    }
    for (const t of CATALOGO) {
      expect(t.tipo).toBe('secreto');
      expect(t.efecto.length, t.id).toBeGreaterThan(20);
      expect(nombres.has(t.nombre), t.nombre).toBe(false);
      nombres.add(t.nombre);
      expect(evaluar(normalizarHoja(t.hoja)).estado, t.id).toBe('estable');
      for (const m of t.efecto.matchAll(/(\d+) pies/g)) expect(t.efecto.slice(m.index), t.id).toMatch(/^\d+ pies \(\d+ casillas?\)/);
    }
  });
  it('trazarlo coincide con su diseño', () => {
    for (const t of CATALOGO.filter((_, i) => i % 37 === 0)) expect(canonDe(normalizarHoja(t.hoja))?.id).toBe(t.id);
  });
});

describe('círculos que se revelan con los diseños', () => {
  const ocultos = EN_GUIA.filter((x) => x.requiere);
  it('hay cinco, con umbrales crecientes y descripción', () => {
    expect(ocultos.map((x) => x.id)).toEqual(['prolongar', 'ocultar', 'dividir', 'atraer', 'sincronizar']);
    expect(ocultos.map((x) => x.requiere)).toEqual([3, 6, 10, 15, 25]);
    for (const x of ocultos) expect(x.para && x.como && x.k).toBeTruthy();
    expect(new Set(CICLO.circulos.map((x) => x.k)).size).toBe(CICLO.circulos.length);
  });
  it('se ven al descubrir suficientes diseños (el DM, siempre)', () => {
    const c = pj();
    expect(desbloqueado(c, saberesVacios(), 'prolongar')).toBe(false);
    expect(desbloqueado(c, saberesVacios(), 'limitar')).toBe(true);
    const s = normalizarSaberes({ disenos: secretos(6) });
    expect(descubiertos(s)).toBe(6);
    expect(desbloqueado(c, s, 'prolongar')).toBe(true);
    expect(desbloqueado(c, s, 'ocultar')).toBe(true);
    expect(desbloqueado(c, s, 'dividir')).toBe(false);
    expect(desbloqueado(pj({ dm: true }), saberesVacios(), 'sincronizar')).toBe(true);
  });
  it('no se puede probar una hoja con un círculo que aún no ves', () => {
    const t = CATALOGO.find((x) => JSON.stringify(x.hoja).includes('"sincronizar"'));
    const c = pj();
    expect(bloqueadosDe(c, cicloDe(c).saberes, normalizarHoja(t.hoja))).toEqual(['sincronizar']);
    const r = probar(c, computeSheet(c), { hoja: t.hoja, soporte: 'papel', energia: 'propia', perfil: { bono: 0, inspiracion: false }, seed: 'x' });
    expect(r.error).toMatch(/Sincronizar/);
  });
  it('la Guía los muestra con candado hasta revelarlos', () => {
    const c = pj();
    expect(String(guiaHtml(c, cicloDe(c).saberes))).toContain('se revela cuando hayas descubierto 3 diseños');
  });
});

describe('el Maestro y sus guías', () => {
  it('comprar una guía cobra y enseña sus círculos', () => {
    const c = pj({ po: 30 });
    const r = comprarGuia(c, 'guia-funciones', { dia: 4 });
    expect(r.error).toBeUndefined();
    expect(r.aprendido).toEqual(['acelerar', 'frenar', 'detener', 'maximizar', 'minimizar']);
    expect(r.character.equipment.coins.gp).toBe(5);
    const s = cicloDe(r.character).saberes;
    expect(s.guias).toEqual(['guia-funciones']);
    expect(s.circulos.frenar.via).toBe('guia');
    expect(sabeDe(r.character, s, 'frenar')).toBe('exito');
    expect(comprarGuia(r.character, 'guia-funciones').error).toMatch(/Ya tienes/);
    expect(String(guiaHtml(r.character, s))).toContain('📗 guía');
  });
  it('sin dinero o sin los diseños necesarios, no vende', () => {
    expect(comprarGuia(pj({ po: 1 }), 'guia-funciones').error).toMatch(/cuesta/);
    expect(comprarGuia(pj({ po: 999 }), 'guia-ocultos').error).toMatch(/descubre 25 diseños/);
    const r = comprarGuia(pj({ po: 999, disenos: secretos(25) }), 'guia-ocultos');
    expect(r.aprendido).toHaveLength(5);
  });
  it('lo sabido por un éxito no cambia; un fallo no baja lo de una guía', () => {
    const s = normalizarSaberes({ circulos: { acelerar: { via: 'exito' } } });
    expect(aprenderDeGuia(s, 'guia-funciones')).not.toContain('acelerar');
    expect(s.circulos.acelerar.via).toBe('exito');
    aprender(s, { circulos: [{ id: 'frenar', via: 'exito' }, { id: 'detener', via: 'fallo', leccion: 'x' }], diseno: null });
    expect(s.circulos.frenar.via).toBe('guia');
    expect(s.circulos.detener.via).toBe('guia');
    expect(normalizarSaberes(JSON.parse(JSON.stringify(s))).guias).toEqual(['guia-funciones']);
  });
  it('cada guía enseña círculos que existen', () => {
    for (const g of guiasDe(pj(), saberesVacios())) for (const id of g.circulos) expect(circuloDe(id), id).toBeTruthy();
  });
});
