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

// ── AgSt 2.15: runas y quitar páginas ────────────────────────────────────
import { createItem } from '../src/domain/schema.js';
import { asegurarGrimorios, anotar, grimoriosDe, quitarPagina, repetidas, quitarRepetidas } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { kDe } from '../src/domain/oficios/ciclotecnia/hoja.js';

describe('runas (2.15)', () => {
  const RUNICO = /^[ᚠ-᛿]$/u;
  it('cada círculo y cada dirección es una sola runa, sin repetir entre todos', () => {
    const todas = [...C.circulos.map((x) => x.k), ...C.posiciones.map((x) => x.runa)];
    for (const r of todas) expect(r).toMatch(RUNICO);
    expect(new Set(todas).size).toBe(todas.length);
  });
  it('ningún texto de la Ciclotecnia muestra caracteres chinos o japoneses', () => {
    const textos = JSON.stringify({ c: C.circulos.map(({ nombre, para, como }) => [nombre, para, como]), f: C.fallos, s: C.soportes, canon: C.canon.map(({ nombre, efecto }) => [nombre, efecto]) });
    expect(textos).not.toMatch(/[一-鿿]/u);
    expect(String(guiaHtml(pj(), saberesVacios()))).not.toMatch(/[一-鿿]/u);
    expect(String(dibujarHoja(H('lavar-secar'), { interactivo: true }).svg).replace(/dir&quot;:&quot;.&quot;/g, '')).not.toMatch(/[一-鿿]/u);
  });
  it('las direcciones guardadas no cambian (las firmas de siempre siguen valiendo)', () => {
    expect(C.posiciones.map((x) => x.k)).toContain('前');
    expect(kDe({ c: 'posicion', dir: '前' })).toBe('ᛥ+ᛋ');
  });
});

describe('quitar páginas del grimorio (2.15)', () => {
  function conGrimorios() {
    const c = pj();
    asegurarGrimorios(c);
    c.equipment.items.push(createItem({ name: 'Grimorio de Ciclotecnia', quantity: 1, ref: 'grimorio-ciclotecnia' }));
    asegurarGrimorios(c);
    expect(grimoriosDe(c)).toHaveLength(2);
    return c;
  }
  const pag = (id, nombre, tipo = 'exito') => ({ tipo, nombre, dia: 1, hoja: C.canon.find((t) => t.id === id).hoja, res: { tipo: tipo === 'exito' ? 'exito' : 'oculto', texto: '' }, gasto: '' });
  it('quitar una página la borra para siempre', () => {
    const c = conGrimorios();
    const { pagina } = anotar(c, 1, pag('impulso', 'A'));
    anotar(c, 1, pag('enfriar', 'B'));
    expect(quitarPagina(c, 1, pagina.id).ok).toBe(true);
    expect(grimoriosDe(c)[0].paginas.map((p) => p.nombre)).toEqual(['B']);
    expect(quitarPagina(c, 1, pagina.id).error).toBeTruthy();
  });
  it('repetidas: mismo diseño y misma sección, en cualquier grimorio; se queda la primera', () => {
    const c = conGrimorios();
    const [g1, g2] = grimoriosDe(c).map((g) => g.n);
    anotar(c, g1, pag('impulso', 'Primero'));
    anotar(c, g1, pag('impulso', 'Copia'));
    anotar(c, g2, pag('impulso', 'Otra copia'));
    anotar(c, g2, pag('impulso', 'Fallo', 'fracaso'));
    anotar(c, g2, pag('enfriar', 'Distinto'));
    expect(repetidas(c).map((x) => x.nombre)).toEqual(['Copia', 'Otra copia']);
    expect(quitarRepetidas(c)).toBe(2);
    expect(grimoriosDe(c).flatMap((g) => g.paginas.map((p) => p.nombre))).toEqual(['Primero', 'Fallo', 'Distinto']);
    expect(repetidas(c)).toEqual([]);
  });
});
