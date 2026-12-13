// AgSt 2.12: Ciclotecnia — Guía del Ciclotecnista (lo que el PJ descubre probando).
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { leccionDe, aprender, tiposDe, normalizarSaberes, saberesVacios, sabeDe, disenosDe, EN_GUIA } from '../src/domain/oficios/ciclotecnia/saberes.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { cicloDe } from '../src/domain/oficios/ciclotecnia/estado.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { guiaHtml } from '../src/views/oficios/ciclotecnia/guia-ciclo.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
const impulso = () => normalizarHoja(C.canon.find((t) => t.id === 'impulso').hoja);
const sinCarga = () => H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });

function pj({ dm = false } = {}) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.settings.personajeDm = dm;
  c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 20, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 9, ref: 'papel' }));
  return c;
}

describe('qué enseña un intento', () => {
  it('todo círculo de la Guía tiene para qué y cómo funciona', () => {
    for (const x of EN_GUIA) {
      expect(x.para, x.id).toBeTruthy();
      expect(x.como, x.id).toBeTruthy();
    }
    expect(EN_GUIA.some((x) => x.desconocido)).toBe(false);
  });
  it('los tipos de una hoja: Tema, Canal, círculos y carreteras', () => {
    expect(tiposDe(impulso()).sort()).toEqual(['acelerar', 'canal', 'conectar', 'creacion', 'limitar', 'soporte']);
  });
  it('un trazo bien hecho que funciona enseña todo lo usado y el diseño', () => {
    const h = impulso();
    const l = leccionDe(h, evaluar(h), { trazoOk: true, sabe: false });
    expect(l.circulos.every((x) => x.via === 'exito')).toBe(true);
    expect(l.circulos).toHaveLength(6);
    expect(l.diseno).toBe('impulso');
  });
  it('un fallo entendido enseña sólo la lección de los culpables', () => {
    const h = sinCarga();
    const l = leccionDe(h, evaluar(h), { trazoOk: true, sabe: true });
    expect(l.circulos.map((x) => [x.id, x.via])).toEqual([['acelerar', 'fallo']]);
    expect(l.circulos[0].leccion).toMatch(/necesita 2 cargas/);
  });
  it('un fallo no entendido, un trazo defectuoso o lo indeterminado no enseñan nada', () => {
    const h = sinCarga();
    expect(leccionDe(h, evaluar(h), { trazoOk: true, sabe: false }).circulos).toEqual([]);
    expect(leccionDe(impulso(), evaluar(impulso()), { trazoOk: false, sabe: true }).circulos).toEqual([]);
    const haf = normalizarHoja(C.canon.find((t) => t.id === 'hafalth').hoja);
    expect(leccionDe(haf, evaluar(haf), { trazoOk: true, sabe: true })).toEqual({ circulos: [], diseno: null });
  });
  it('sin Canal, la lección es del Canal', () => {
    const h = H({ canales: 0, linea: [{ c: 'soporte' }] });
    expect(leccionDe(h, evaluar(h), { trazoOk: true, sabe: true }).circulos.map((x) => x.id)).toEqual(['canal']);
  });
});

describe('aprender', () => {
  it('suma sin repetir; un éxito no se pierde por un fallo; guarda hasta 3 lecciones', () => {
    const s = saberesVacios();
    expect(aprender(s, { circulos: [{ id: 'acelerar', via: 'fallo', leccion: 'a' }], diseno: null }, 3)).toEqual(['acelerar']);
    expect(aprender(s, { circulos: [{ id: 'acelerar', via: 'exito' }], diseno: 'impulso' }, 4)).toEqual(['acelerar', 'diseno:impulso']);
    expect(aprender(s, { circulos: [{ id: 'acelerar', via: 'fallo', leccion: 'b' }], diseno: 'impulso' }, 5)).toEqual([]);
    for (const t of ['c', 'd', 'e']) aprender(s, { circulos: [{ id: 'acelerar', via: 'fallo', leccion: t }], diseno: null });
    expect(s.circulos.acelerar).toMatchObject({ via: 'exito', dia: 4, lecciones: ['e', 'd', 'c'] });
    expect(s.disenos).toEqual(['impulso']);
  });
  it('normalizar descarta lo que no existe', () => {
    const s = normalizarSaberes({ circulos: { acelerar: { via: 'exito', dia: 2, lecciones: ['x', 3] }, inventado: { via: 'exito' } }, disenos: ['impulso', 'nada'] });
    expect(s).toEqual({ circulos: { acelerar: { via: 'exito', dia: 2, lecciones: ['x'] } }, disenos: ['impulso'], guias: [] });
  });
});

describe('Probar llena la Guía', () => {
  it('un éxito deja todo en la Guía, con su evento, y sobrevive a la validación', () => {
    const c = pj();
    const r = probar(c, computeSheet(c), { hoja: impulso(), soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 30 }, seed: 'g', dia: 7 });
    expect(r.exito).toBe(true);
    expect(r.aprendido).toContain('diseno:impulso');
    expect(r.estado.ultimo.aprendido).toEqual(r.aprendido);
    expect(r.eventos.some((e) => e.text.startsWith('📘'))).toBe(true);
    const ch = r.character;
    ch.oficios.estado.ciclotecnia = r.estado;
    const vuelta = parseDocument(JSON.parse(JSON.stringify(createDocument(ch)))).character;
    const s = cicloDe(vuelta).saberes;
    expect(s.circulos.acelerar).toMatchObject({ via: 'exito', dia: 7 });
    expect(s.disenos).toEqual(['impulso']);
    expect(sabeDe(vuelta, s, 'acelerar')).toBe('exito');
    expect(sabeDe(vuelta, s, 'maximizar')).toBe(null);
  });
  it('el Personaje DM lo sabe todo', () => {
    const c = pj({ dm: true });
    const s = saberesVacios();
    expect(EN_GUIA.every((x) => sabeDe(c, s, x.id) === 'exito')).toBe(true);
    expect(disenosDe(c, s)).toHaveLength(C.canon.length);
  });
  it('la Guía muestra lo sabido y esconde lo demás', () => {
    const c = pj();
    const s = saberesVacios();
    aprender(s, { circulos: [{ id: 'acelerar', via: 'exito' }, { id: 'limitar', via: 'fallo', leccion: 'Una lección.' }], diseno: 'impulso' });
    const out = String(guiaHtml(c, s));
    expect(out).toContain(C.circulos.find((x) => x.id === 'acelerar').para);
    expect(out).not.toContain(C.circulos.find((x) => x.id === 'maximizar').para);
    expect(out).toContain('Una lección.');
    expect(out).toContain('Aún no sabes para qué sirve');
    expect(out).toContain('Descubriste 1 de');
    // 2.22: los diseños están en los grimorios, no en la Guía.
    expect(out).toContain('se escribe solo como página de Éxitos');
    expect(out).toContain('(1 de ');
    expect(out).not.toContain('Hafalth');
  });
});
