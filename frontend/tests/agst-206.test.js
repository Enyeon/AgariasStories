// AgSt 2.06: todos los maestros pueden enseñar (nadie por debajo del rango mínimo aparece en «Maestros»).
import { describe, it, expect } from 'vitest';
import { maestrosDePiso, puedeEnsenar, rangoMaestro } from '../src/domain/oficios/core/maestros.js';
import DATA from '../src/data/oficios/maestros.json';

describe('maestros', () => {
  it('en los 99 pisos, todos los maestros enseñan', () => {
    const min = rangoMaestro(DATA.rangoMinimo).indice;
    for (let p = 1; p <= 99; p += 1) {
      const lista = maestrosDePiso(p);
      expect(lista.length, `piso ${p}`).toBeGreaterThanOrEqual(3);
      for (const m of lista) {
        expect(puedeEnsenar(m.rango), `${m.id} (${m.rango})`).toBe(true);
        expect(m.ensena).toBe(true);
        expect(m.rangoInfo.indice).toBeGreaterThanOrEqual(min);
      }
    }
  });
});
