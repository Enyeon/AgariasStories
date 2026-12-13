// AgSt 2.19: Ciclotecnia — Protección, Vacío, Detallador (pisos), Funciones vs Auxiliares, Invertir y Eco.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, colocar, quitarAnillo, enlazar, canonica, recorrer, contarCirculos } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
const reglas = (r) => r.causas.map((c) => c.regla);
const muchos = (n) => Array.from({ length: n }, () => ({ c: 'soporte' }));
/** Una hoja que funciona con n círculos: Núcleo en el centro y Soportes sobre la línea. */
const grande = (n, o = {}) => H({ mejoras: 1, centro: { c: 'nucleo' }, linea: muchos(n - 1), ...o });

describe('grupos', () => {
  it('Funciones y Auxiliares están separados', () => {
    const de = (g) => C.circulos.filter((x) => x.clase === g).map((x) => x.id);
    expect(de('funcion')).toEqual(['acelerar', 'frenar', 'detener', 'maximizar', 'minimizar']);
    expect(de('auxiliar')).toEqual(['limitar', 'salvar', 'respaldar', 'retardar', 'repetir', 'concentrar', 'dispersar', 'invertir', 'eco', 'prolongar', 'ocultar', 'dividir', 'atraer', 'sincronizar']);
    expect(de('anillo')).toEqual(['mejora', 'proteccion', 'detallador']);
    expect(C.grupos.map((g) => g.id)).toContain('auxiliar');
  });
  it('las auxiliares siguen teniendo objetivo (el freno de Acelerar puede ser un Limitar)', () => {
    expect(evaluar(normalizarHoja(C.canon.find((t) => t.id === 'impulso').hoja)).estado).toBe('estable');
  });
});

describe('Protección', () => {
  it('con 19 círculos o más, sin Protección hay cortocircuito; con ella, funciona', () => {
    expect(reglas(evaluar(grande(18)))).not.toContain('R23');
    const sin = evaluar(grande(19));
    expect(sin.regla).toBe('R23');
    expect(sin.causas[0].texto).toMatch(/cortocircuito/);
    expect(evaluar(grande(19, { proteccion: 1 })).estado).toBe('estable');
  });
  it('va por fuera de todo: se pone una vez, se quita y cuenta para la firma', () => {
    let h = H({});
    h = colocar(h, 'proteccion', { ruta: [], lugar: 'linea' });
    expect([h.proteccion, h.linea.length]).toEqual([1, 0]);
    expect(colocar(h, 'proteccion', { ruta: [], lugar: 'proteccion' })).toBe(h);
    expect(canonica(h)).not.toBe(canonica(quitarAnillo(h, 'proteccion')));
  });
});

describe('Vacío', () => {
  it('con más de 25 círculos, sin Vacío el base se desestabiliza; con él, funciona', () => {
    const sin = evaluar(grande(26, { proteccion: 1 }));
    expect([sin.regla, sin.tipo]).toEqual(['R24', 'catastrofico']);
    const con = evaluar(grande(26, { proteccion: 1, dentro: [{ c: 'vacio' }] }));
    expect(con.estado).toBe('estable');
  });
  it('no necesita energía ni se conecta con nada', () => {
    const h = grande(26, { proteccion: 1, dentro: [{ id: 'v', c: 'vacio' }] });
    const r = evaluar(h);
    expect(r.sim.llega.v).toBeUndefined();
    expect(r.incoherentes).toEqual([]);
    expect(enlazar(h, 'conectar', h.centro.id, 'v')).toBe(h);
  });
  it('sólo va en el círculo del base: ni en un anillo de Mejora ni dentro de otro círculo', () => {
    let h = H({ linea: [{ c: 'soporte' }] });
    expect(colocar(h, 'vacio', { ruta: ['linea', 0], lugar: 'dentro' })).toBe(h);
    h = colocar(h, 'vacio', { ruta: [], lugar: 'dentro' });
    expect(h.dentro.map((x) => x.c)).toEqual(['vacio']);
    const enMejora = H({ mejoras: 1, centro: { c: 'nucleo' }, linea: [{ c: 'soporte' }], dentro: [...muchos(5), { c: 'vacio' }] });
    expect(evaluar(enMejora).regla).toBe('R25');
  });
});

describe('Detallador y pisos', () => {
  const conPiso = (o) => H({ mejoras: 2, centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], piso: [{ c: 'soporte' }, { c: 'soporte' }], ...o });
  it('con un Detallador y dos Mejoras, la primera Mejora es un piso que recibe energía', () => {
    const r = evaluar(conPiso({ detallador: 1 }));
    expect(r.estado).toBe('estable');
    const h = conPiso({ detallador: 1 });
    expect(recorrer(h).filter((x) => x.lugar === 'piso').every((x) => r.sim.activo[x.nodo.id] > 0)).toBe(true);
    expect(recorrer(h).filter((x) => x.lugar === 'piso').map((x) => x.nodo.et)).toEqual(['EX-02', 'EX-03']);
  });
  it('sin Detallador o con una sola Mejora, no hay piso', () => {
    expect(evaluar(conPiso({})).regla).toBe('R26');
    expect(evaluar(conPiso({ detallador: 1, mejoras: 1 })).regla).toBe('R26');
  });
  it('un Detallador sin piso no hace nada (sube la CD)', () => {
    const r = evaluar(H({ detallador: 1, linea: [{ c: 'soporte' }] }));
    expect(r.incoherentes.map((x) => x.texto)).toEqual([expect.stringMatching(/Detallador/)]);
  });
  it('se dibuja: runas del Detallador, Protección por fuera y los círculos del piso', () => {
    const svg = String(dibujarHoja(conPiso({ detallador: 1, proteccion: 1 }), { interactivo: true }).svg);
    expect(svg).toContain('cc-detallador');
    expect(svg).toContain('cc-proteccion');
    expect(svg).toContain('data-cc-nodo=\'["piso",1]\'');
  });
});

describe('Invertir y Eco', () => {
  it('dos Invertir sobre el mismo objetivo se anulan', () => {
    const r = evaluar(H({ centro: { c: 'soporte' }, linea: [{ c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'invertir' }, { c: 'invertir' }] }] }));
    expect(reglas(r)).toContain('R27');
  });
  it('Eco sin Limitar sobre su objetivo es un riesgo', () => {
    const h = H({ centro: { id: 's', c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ id: 'e', c: 'eco' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'e' }] });
    const r = evaluar(h);
    expect(r.estado).toBe('estable');
    expect(r.riesgos.repetir).toHaveLength(1);
  });
});

describe('diseños grandes', () => {
  it('los que tienen 19 círculos o más llevan Protección, y los de más de 25, Vacío', () => {
    for (const t of C.canon.filter((x) => !x.incompleto)) {
      const h = normalizarHoja(t.hoja);
      const n = recorrer(h).filter((x) => x.nodo.c !== 'vacio').length;
      if (n >= 19) expect(h.proteccion, t.id).toBe(1);
      if (n >= 26) expect(recorrer(h).some((x) => x.nodo.c === 'vacio'), t.id).toBe(true);
      expect(evaluar(h).estado, t.id).toBe('estable');
    }
    expect(contarCirculos(normalizarHoja(C.canon.find((t) => t.id === 'tres-corrientes').hoja))).toBe(32);
  });
});
