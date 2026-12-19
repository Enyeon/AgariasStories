// AgSt 1.82: navegación entre oficios — grupos, selector, oficio en curso y bloqueo.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import INDICE from '../src/data/oficios/index.json';
import { GRUPOS, OFICIOS, oficiosDeGrupo } from '../src/views/oficios/registro.js';
import { coincide, recientes, anotarReciente } from '../src/views/oficios/selector.js';
import { actividadDe, textoBloqueo } from '../src/views/oficios/actividad.js';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const of = (id) => OFICIOS.find((o) => o.id === id);

describe('grupos de oficios', () => {
  it('cuatro grupos, en orden', () => {
    expect(GRUPOS.map((g) => g.id)).toEqual(['obtencion', 'fabricacion', 'cocina', 'construccion']);
  });
  it('todo oficio está en un grupo', () => {
    for (const o of INDICE.oficios) expect(GRUPOS.some((g) => g.id === o.grupo), o.id).toBe(true);
    expect(oficiosDeGrupo('obtencion').map((o) => o.id)).toEqual(expect.arrayContaining(['mineria', 'pesca', 'lenador', 'cantera', 'caza', 'recolector', 'agricultura', 'investigador']));
  });
  it('Encantamiento entra como «Próximamente» (Construcción ya está disponible: 2.55; Artesanía: 2.63)', () => {
    expect(of('encantamiento')?.estado).toBe('proximamente');
    for (const id of ['construccion', 'artesania']) expect(of(id)?.estado, id).toBe('disponible');
    expect(of('artesania').lema).toMatch(/quesos[\s\S]*conservas[\s\S]*tallar/);
    expect(of('construccion').grupo).toBe('construccion');
  });
});

describe('selector', () => {
  beforeEach(() => globalThis.localStorage?.clear?.());
  it('busca por nombre sin tildes y por grupo', () => {
    expect(coincide(of('mineria'), 'mineri')).toBe(true);
    expect(coincide(of('lenador'), 'LEÑ')).toBe(true);
    expect(coincide(of('alquimia'), 'fabric')).toBe(true);
    expect(coincide(of('pesca'), 'xyz')).toBe(false);
    expect(coincide(of('pesca'), '')).toBe(true);
  });
  it('recuerda los 3 últimos oficios', () => {
    if (!globalThis.localStorage) return;
    for (const id of ['mineria', 'pesca', 'caza', 'lenador', 'pesca']) anotarReciente(id);
    expect(recientes()).toEqual(['pesca', 'lenador', 'caza']);
    anotarReciente('no-existe');
    expect(recientes()).toEqual(['pesca', 'lenador', 'caza']);
  });
});

describe('actividad en curso y bloqueo', () => {
  const app = (oficio) => ({ actividadEnCurso: () => (oficio ? { oficio, escena: {} } : null) });
  it('sin actividad no hay mensaje', () => {
    expect(actividadDe(app(null))).toBeNull();
    expect(textoBloqueo(app(null))).toBe('');
  });
  it('dice qué oficio está ocupado y cómo terminarlo', () => {
    expect(textoBloqueo(app('mineria'))).toBe('Estás trabajando en Minería (una veta a medias). Termínala o vuelve a la superficie antes de empezar otra actividad.');
    expect(textoBloqueo(app('pesca'))).toMatch(/Pesca \(una salida de pesca a medias\)[\s\S]*vuelve a tierra/);
    expect(textoBloqueo(app('caza'))).toMatch(/Caza/);
  });
  it('todas las pantallas usan el mismo mensaje y la Forja también bloquea', () => {
    for (const o of ['mineria', 'pesca', 'caza', 'faena', 'agricultura', 'investigador', 'forja']) {
      const src = read(`../src/views/oficios/${o}/pantalla.js`);
      expect(src, o).toMatch(/textoBloqueo\(app\)/);
      expect(src, o).not.toMatch(/actividad a medias en otro oficio/);
    }
    expect(read('../src/views/oficios/forja/pantalla.js')).toMatch(/if \(app\.actividadEnCurso\(\)\) return toast\(textoBloqueo/);
  });
  it('el latido respeta «reducir movimiento»', () => {
    const css = read('../src/views/oficios/oficios.css');
    expect(css).toMatch(/@keyframes ofi-latido/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.is-en-curso \{ animation: none/);
    expect(read('../src/views/oficios/index.js')).not.toMatch(/ofi-quick__btn/);
  });
});
