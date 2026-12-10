// AgSt 2.14: Ciclotecnia — diseños cotidianos y secretos, y la vista ampliada.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, canonica, recorrer } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { leccionDe, disenosDe, conoceDiseno, saberesVacios, aprender } from '../src/domain/oficios/ciclotecnia/saberes.js';
import { createCharacter } from '../src/domain/schema.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';
import { guiaHtml } from '../src/views/oficios/ciclotecnia/guia-ciclo.js';

const COTIDIANOS = ['lavar-secar', 'encender-fuego', 'enfriar', 'iluminar', 'limpiar', 'mover-liviano', 'sellar-abrir', 'calentar-agua', 'conservar-comida', 'zurcir'];
const SECRETOS = ['acelerador-cuerpos', 'fijador-objetivos', 'muro-contencion', 'restaurador', 'disipador'];
const pj = () => { const c = createCharacter(); c.identity.name = 'Ilse'; return c; };
const H = (id) => normalizarHoja(C.canon.find((t) => t.id === id).hoja);

describe('los diseños', () => {
  it('10 cotidianos y los secretos; cada uno es de un tipo', () => {
    expect(C.canon.filter((t) => t.tipo === 'cotidiano').map((t) => t.id)).toEqual(COTIDIANOS);
    expect(C.canon.every((t) => ['cotidiano', 'secreto'].includes(t.tipo))).toBe(true);
    for (const id of SECRETOS) expect(C.canon.find((t) => t.id === id)?.tipo).toBe('secreto');
  });
  it('todos funcionan con el motor de energía (salvo Hafalth, que se sostiene) y no hay dos iguales', () => {
    const firmas = new Set();
    for (const t of C.canon) {
      const h = normalizarHoja(t.hoja);
      const r = evaluar(h);
      expect(r.estado, `${t.id}: ${r.causas.map((c) => c.texto).join(' | ')}`).toBe(t.id === 'hafalth' ? 'indeterminado' : 'estable');
      expect(r.incoherentes, t.id).toEqual([]);
      expect(r.canon?.id).toBe(t.id);
      firmas.add(canonica(h));
    }
    expect(firmas.size).toBe(C.canon.length);
  });
  it('lavar y secar la ropa usa Acelerar 😄', () => {
    expect(recorrer(H('lavar-secar')).some((x) => x.nodo.c === 'acelerar')).toBe(true);
  });
  it('los cotidianos no dan poder: sus efectos son del día a día; los secretos dan algo (PROPUESTA)', () => {
    for (const id of COTIDIANOS) expect(C.canon.find((t) => t.id === id).efecto).not.toMatch(/PROPUESTA/);
    for (const id of SECRETOS) expect(C.canon.find((t) => t.id === id).efecto).toMatch(/PROPUESTA/);
  });
});

describe('quién conoce qué', () => {
  it('los cotidianos los conoce todo el mundo; los secretos, sólo quien los descubre', () => {
    const c = pj();
    const s = saberesVacios();
    expect(disenosDe(c, s).map((t) => t.id)).toEqual(COTIDIANOS);
    expect(conoceDiseno(c, s, 'acelerador-cuerpos')).toBe(false);
    aprender(s, { circulos: [], diseno: 'acelerador-cuerpos' });
    expect(conoceDiseno(c, s, 'acelerador-cuerpos')).toBe(true);
  });
  it('trazar un cotidiano enseña sus círculos, pero no lo «descubre» (ya se conocía)', () => {
    const h = H('lavar-secar');
    const l = leccionDe(h, evaluar(h), { trazoOk: true, sabe: false });
    expect(l.diseno).toBe(null);
    expect(l.circulos.map((x) => x.id)).toContain('acelerar');
    const f = H('fijador-objetivos');
    expect(leccionDe(f, evaluar(f), { trazoOk: true, sabe: false }).diseno).toBe('fijador-objetivos');
  });
  it('la Guía muestra los cotidianos con su dibujo y «Llevar a la Mesa», y esconde los secretos', () => {
    const out = String(guiaHtml(pj(), saberesVacios()));
    expect(out).toContain('Lavar y secar la ropa');
    expect(out).toContain('data-cc-diseno="lavar-secar"');
    expect(out).not.toContain('Acelerador de cuerpos');
    expect(out).not.toContain('Hafalth');
  });
});

describe('vista ampliada', () => {
  it('con etiquetas, cada círculo de Hafalth muestra su identidad bajo él', () => {
    const h = H('hafalth');
    const con = String(dibujarHoja(h, { interactivo: true, etiquetas: true }).svg);
    const sin = String(dibujarHoja(h, { interactivo: true }).svg);
    expect((con.match(/class="cc-et"/g) ?? []).length).toBeGreaterThanOrEqual(20);
    expect(sin).not.toContain('class="cc-et"');
  });
});
