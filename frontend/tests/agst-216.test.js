// AgSt 2.16: Ciclotecnia — dónde se detiene la energía (rojo), sin líneas propias del centro.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { paradasDe, probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { cicloDe } from '../src/domain/oficios/ciclotecnia/estado.js';
import { paginaDiseno } from '../src/domain/oficios/ciclotecnia/regalos.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
const canon = (id) => normalizarHoja(C.canon.find((t) => t.id === id).hoja);
const ev = (h) => evaluar(h);

describe('dónde se detiene la energía', () => {
  it('si funciona (o se sostiene), termina en el Tema base', () => {
    expect(paradasDe(canon('impulso'), ev(canon('impulso')), { trazoOk: true })).toEqual(['base']);
    expect(paradasDe(canon('hafalth'), ev(canon('hafalth')), { trazoOk: true })).toEqual(['base']);
  });
  it('si falla, estalla en el círculo donde falla', () => {
    const h = H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });
    expect(paradasDe(h, ev(h), { trazoOk: true })).toEqual([['dentro', 0]]);
  });
  it('sin Canal o con un trazo defectuoso, no llega a entrar: el Canal; circuito abierto: el base', () => {
    const sin = H({ canales: 0, linea: [{ c: 'soporte' }] });
    expect(paradasDe(sin, ev(sin), { trazoOk: true })).toEqual(['canal']);
    expect(paradasDe(canon('impulso'), ev(canon('impulso')), { trazoOk: false })).toEqual(['canal']);
    const abierto = H({ centro: { c: 'soporte' }, dentro: [{ c: 'limitar' }] });
    expect(paradasDe(abierto, ev(abierto), { trazoOk: true })).toContain('base');
  });
  it('Probar lo guarda en el último intento y sobrevive a la validación', () => {
    const c = createCharacter();
    c.identity.name = 'Ilse';
    c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
    c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 9, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }));
    const r = probar(c, computeSheet(c), { hoja: canon('impulso'), soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 40 }, seed: 'p' });
    expect(r.estado.ultimo.paradas).toEqual(['base']);
    const ch = r.character;
    ch.oficios.estado.ciclotecnia = r.estado;
    const v = parseDocument(JSON.parse(JSON.stringify(createDocument(ch)))).character;
    expect(cicloDe(v).ultimo.paradas).toEqual(['base']);
  });
});

describe('dibujo', () => {
  it('el centro ya no dibuja líneas propias: sólo hay líneas de las carreteras', () => {
    const h = canon('lavar-secar'); // un centro, sin carreteras salvo una Conectar
    const d = dibujarHoja(h, { interactivo: true });
    expect(d.lanes).toHaveLength(1);
    expect(dibujarHoja(H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'limitar' }] }), {}).lanes).toEqual([]);
  });
  it('lo que estalla se marca (círculo, base o Canal)', () => {
    const h = H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });
    expect((String(dibujarHoja(h, { paradas: [['dentro', 0]] }).svg).match(/class="cc-boom"/g) ?? []).length).toBe(1);
    expect(String(dibujarHoja(h, { paradas: ['base'] }).svg)).toContain('cc-nodo--base is-parada');
    expect(String(dibujarHoja(h, { paradas: ['canal'] }).svg)).toContain('cc-canal is-parada');
  });
});

// ── Acelerador de reflejos (2.17): un diseño, tres formas ─────────────────
import { leccionDe, saberesVacios, aprender } from '../src/domain/oficios/ciclotecnia/saberes.js';
import { canonica } from '../src/domain/oficios/ciclotecnia/hoja.js';

describe('Acelerador de reflejos', () => {
  const formas = C.canon.filter((t) => t.grupo === 'acelerador-reflejos');
  it('tres formas secretas, semi-simples, con el mismo nombre y el mismo efecto', () => {
    expect(formas.map((t) => [t.forma, t.tipo, t.complejidad])).toEqual([[1, 'secreto', 'semi-simple'], [2, 'secreto', 'semi-simple'], [3, 'secreto', 'semi-simple']]);
    expect(new Set(formas.map((t) => t.nombre))).toEqual(new Set(['Acelerador de reflejos']));
    expect(new Set(formas.map((t) => t.efecto)).size).toBe(1);
    expect(formas[0].efecto).toMatch(/ventaja en las tiradas de iniciativa y \+2 a las salvaciones de Destreza/);
  });
  it('las tres funcionan, son distintas entre sí y cada una se reconoce como la suya', () => {
    const firmas = new Set();
    for (const t of formas) {
      const h = normalizarHoja(t.hoja);
      const r = evaluar(h);
      expect([r.estado, r.canon?.id, r.incoherentes.length], t.id).toEqual(['estable', t.id, 0]);
      expect(Object.values(r.riesgos).flat(), t.id).toEqual([]); // Respaldar protege a Acelerar
      firmas.add(canonica(h));
    }
    expect(firmas.size).toBe(3);
    expect(formas.map((t) => normalizarHoja(t.hoja).enlaces.length)).toEqual([13, 4, 3]);
  });
  it('se descubre cada forma por separado y la Guía dice cuál es', () => {
    const h = normalizarHoja(formas[2].hoja);
    const s = saberesVacios();
    aprender(s, leccionDe(h, evaluar(h), { trazoOk: true, sabe: false }));
    expect(s.disenos).toEqual(['acelerador-reflejos-3']);
    // 2.22: el diseño se escribe como página del grimorio, que dice qué forma es.
    const p = paginaDiseno(C.canon.find((t) => t.id === 'acelerador-reflejos-3'));
    expect(p.nombre).toBe('Acelerador de reflejos');
    expect(p.nota).toContain('forma 3 de 3');
    expect(p.nota).toContain('semi-simple');
  });
});

// ── Círculos de transmutación (2.18) ─────────────────────────────────────
describe('círculos de transmutación nuevos', () => {
  const NUEVOS = ['rosa-vientos', 'tres-hoces', 'brujula-estelar', 'ojo-zodiaco', 'seis-lunas', 'planeta-anillado', 'tres-corrientes'];
  it('son secretos, con complejidad, lore y efecto; los de genio son los más grandes', () => {
    for (const id of NUEVOS) {
      const t = C.canon.find((x) => x.id === id);
      expect(t, id).toBeTruthy();
      expect([t.tipo, Boolean(t.complejidad), Boolean(t.lore), Boolean(t.efecto)]).toEqual(['secreto', true, true, true]);
      expect(t.lore).not.toMatch(/Lord/i);
    }
    expect(C.canon.filter((t) => t.complejidad === 'de genio').map((t) => t.id).sort()).toEqual(['hafalth', 'hafalth-1', 'hafalth-2', 'hafalth-3', 'hafalth-completo', 'hafalth-corazon', 'movimiento-perpetuo', 'planeta-anillado', 'tres-corrientes']);
  });
  it('la órbita del Planeta Anillado es un Puente que cruza por encima del planeta', () => {
    const h = canon('planeta-anillado');
    expect(h.enlaces.some((e) => e.tipo === 'traspasar')).toBe(true);
  });
});
