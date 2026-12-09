// AgSt 2.08: Ciclotecnia — carreteras, Externos sobre la línea de cualquier círculo, niveles y lupa.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, colocar, quitar, enlazar, desenlazar, canonica, contarCirculos, profundidad, lugarPermitido, hojaVacia, recorrer } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';

const H = (o) => normalizarHoja({ base: 'creacion', mejoras: 0, centro: null, linea: [], dentro: [], ...o });
const regla = (h) => { const r = evaluar(h); return [r.estado, r.tipo, r.regla]; };
const ext = (n, extra = {}) => Array.from({ length: n }, () => ({ c: 'soporte', ...extra }));

/** Hafalth con marcadores (支 y 核 no son sus funciones: nadie las conoce). */
function hafalth() {
  return H({
    centro: { id: 'ci', c: 'nucleo', linea: ext(3), centro: { id: 'ca', c: 'nucleo', linea: ext(3) } },
    linea: [
      { id: 'e1', c: 'soporte', linea: ext(2) },
      { id: 'e2', c: 'soporte', linea: ext(5) },
      { id: 'e3', c: 'soporte', linea: ext(2) },
      { id: 'e4', c: 'soporte', linea: ext(3) },
      { id: 'e5', c: 'soporte', centro: { c: 'nucleo' }, dentro: [{ c: 'nucleo' }, { c: 'nucleo' }, { c: 'nucleo' }] },
    ],
    enlaces: [{ tipo: 'conectar', de: 'base', a: 'e5' }],
  });
}

describe('carreteras', () => {
  it('Conectar, Desconectar y Traspasar ya no son círculos', () => {
    expect(C.circulos.filter((x) => x.clase === 'carretera').map((x) => x.id)).toEqual(['conectar', 'desconectar', 'traspasar']);
    expect(colocar(H({}), 'conectar', { ruta: [], lugar: 'dentro' }).dentro).toEqual([]);
  });
  it('una hoja de 2.07 con círculos-carretera se convierte en carreteras entre vecinos', () => {
    const h = normalizarHoja({ base: 'creacion', dentro: [{ c: 'conectar' }, { c: 'destruccion' }, { c: 'conectar' }] });
    expect(h.dentro.map((x) => x.c)).toEqual(['destruccion']);
    const d = h.dentro[0].id;
    expect(h.enlaces).toEqual([{ tipo: 'conectar', de: 'base', a: d }, { tipo: 'conectar', de: d, a: 'base' }]);
    expect(regla(h)[0]).toBe('estable');
    expect(canonica(h)).toBe(canonica(C.canon[3].hoja));
  });
  it('enlazar, desenlazar y quitar un círculo borra sus carreteras', () => {
    let h = H({ dentro: [{ id: 'a', c: 'canal' }, { id: 'b', c: 'deposito' }] });
    h = enlazar(h, 'traspasar', 'a', 'b');
    expect(h.enlaces).toEqual([{ tipo: 'traspasar', de: 'a', a: 'b' }]);
    expect(enlazar(h, 'traspasar', 'a', 'b')).toBe(h);
    expect(desenlazar(h, 0).enlaces).toEqual([]);
    expect(quitar(h, ['dentro', 0]).enlaces).toEqual([]);
  });
  it('la firma no depende de los ids', () => {
    const a = H({ dentro: [{ id: 'x1', c: 'canal' }, { id: 'x2', c: 'nucleo' }], enlaces: [{ tipo: 'conectar', de: 'x1', a: 'x2' }] });
    const b = H({ dentro: [{ id: 'q', c: 'canal' }, { id: 'w', c: 'nucleo' }], enlaces: [{ tipo: 'conectar', de: 'q', a: 'w' }] });
    expect(canonica(a)).toBe(canonica(b));
  });
});

describe('Externos sobre la línea de un círculo', () => {
  it('un Externo puede montarse sobre otro Externo', () => {
    expect(regla(H({ linea: [{ c: 'defensa', linea: [{ c: 'soporte' }] }] }))[0]).toBe('estable');
  });
  it('pero nunca dentro del base ni dentro de un círculo', () => {
    expect(regla(H({ dentro: [{ c: 'soporte' }] }))[2]).toBe('R3');
    expect(regla(H({ linea: [{ c: 'defensa', dentro: [{ c: 'soporte' }] }] }))[2]).toBe('R3');
  });
  it('la línea cuenta para la capacidad de su círculo (5; 7 con Mejora)', () => {
    expect(regla(H({ linea: [{ c: 'defensa', linea: ext(6) }] }))[2]).toBe('R15');
    expect(regla(H({ linea: [{ c: 'defensa', mejoras: 1, linea: ext(6) }] }))[2]).toBe('R10'); // ya cabe: ahora le falta el Núcleo
  });
});

describe('niveles: base → círculo → círculo 2', () => {
  it('al círculo 2 sólo se le montan Externos en la línea', () => {
    const h = H({ linea: [{ id: 'a', c: 'defensa', linea: [{ id: 'b', c: 'soporte' }] }] });
    expect(lugarPermitido(h, { ruta: ['linea', 0, 'linea', 0], lugar: 'linea' })).toBe(true);
    expect(lugarPermitido(h, { ruta: ['linea', 0, 'linea', 0], lugar: 'dentro' })).toBe(false);
    expect(lugarPermitido(h, { ruta: ['linea', 0, 'linea', 0, 'linea', 0], lugar: 'linea' })).toBe(false);
    expect(colocar(h, 'canal', { ruta: ['linea', 0, 'linea', 0], lugar: 'centro' })).toBe(h);
  });
  it('R16 si una hoja llega con más niveles', () => {
    expect(regla(H({ linea: [{ c: 'defensa', centro: { c: 'canal', centro: { c: 'nucleo' } } }] }))[2]).toBe('R16');
    expect(regla(H({ centro: { c: 'nucleo', centro: { c: 'nucleo', linea: [{ c: 'soporte', linea: [{ c: 'soporte' }] }] } } }))[2]).toBe('R16');
  });
});

describe('R9: la energía llega por un Canal o por una carretera', () => {
  it('sin Canal ni carretera falla; con una carretera, no', () => {
    const base = { linea: [{ id: 'd', c: 'defensa', dentro: [{ c: 'limitar' }] }] };
    expect(regla(H(base))[2]).toBe('R9');
    expect(regla(H({ ...base, enlaces: [{ tipo: 'conectar', de: 'base', a: 'd' }] }))[0]).toBe('estable');
    expect(regla(H({ ...base, enlaces: [{ tipo: 'traspasar', de: 'base', a: 'd' }] }))[0]).toBe('estable');
    expect(regla(H({ ...base, enlaces: [{ tipo: 'desconectar', de: 'base', a: 'd' }, { tipo: 'conectar', de: 'd', a: 'base' }] }))[2]).toBe('R9');
  });
});

describe('Hafalth', () => {
  it('su estructura entra entera: 29 círculos, jerarquía intacta', () => {
    const h = hafalth();
    expect(contarCirculos(h)).toBe(29);
    expect(profundidad(h)).toBe(3);
    expect(recorrer(h).filter((x) => x.prof === 3).every((x) => x.lugar === 'linea')).toBe(true);
    expect(h.linea.map((e) => (e.linea?.length ?? 0) + (e.dentro?.length ?? 0) + (e.centro ? 1 : 0))).toEqual([2, 5, 2, 3, 4]);
  });
  it('con las reglas de 2.08, su forma ya no rompe ninguna (los marcadores no son su secreto)', () => {
    expect(regla(hafalth())[0]).toBe('estable');
  });
  it('se dibuja entero, con la lupa para cualquier círculo', () => {
    const h = hafalth();
    const d = dibujarHoja(h, { interactivo: true });
    expect(d.nodos.length).toBe(29);
    const l = dibujarHoja(h, { interactivo: true, lupa: ['centro', 'centro'] });
    expect(l.nodos.length).toBe(4);
    expect(String(l.svg)).toContain('cc-svg--lupa');
  });
  it('sobrevive a guardar y volver a leer', () => {
    const h = hafalth();
    expect(canonica(normalizarHoja(JSON.parse(JSON.stringify(h))))).toBe(canonica(h));
  });
});

describe('vacía', () => {
  it('hojaVacia trae carreteras', () => expect(hojaVacia().enlaces).toEqual([]));
});
