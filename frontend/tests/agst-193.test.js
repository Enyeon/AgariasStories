// AgSt 1.93: las esencias vitales caducan.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { normalizarAlquimia } from '../src/domain/oficios/alquimia/estado.js';
import { ajustarLotes, aplicarCaducidad, proximoVencimiento, DIAS_VITAL } from '../src/domain/oficios/alquimia/caducidad.js';

const pj = (contenido, vitales = []) => {
  const c = createCharacter();
  c.oficios = { bolsas: { alquimia: { contenido } }, estado: { alquimia: { vitales } } };
  return c;
};

describe('lotes de esencias vitales', () => {
  it('lo que no tiene fecha se fecha hoy; se gastan primero los más viejos', () => {
    expect(ajustarLotes({ 'vital-lobo|comun': 3, 'frasco-vida|comun': 2 }, [], 10)).toEqual([{ recurso: 'vital-lobo', calidad: 'comun', n: 3, dia: 10 }]);
    const lotes = [{ recurso: 'vital-lobo', calidad: 'comun', n: 2, dia: 4 }, { recurso: 'vital-lobo', calidad: 'comun', n: 2, dia: 8 }];
    // Si quedan menos de los que dicen los lotes, el total se ajusta a la bolsa.
    expect(ajustarLotes({ 'vital-lobo|comun': 3 }, lotes, 9)).toEqual([{ recurso: 'vital-lobo', calidad: 'comun', n: 1, dia: 4 }, { recurso: 'vital-lobo', calidad: 'comun', n: 2, dia: 8 }]);
    expect(ajustarLotes({ 'vital-lobo|comun': 5 }, lotes, 9).at(-1)).toEqual({ recurso: 'vital-lobo', calidad: 'comun', n: 1, dia: 9 });
  });
  it('a los 7 días caducan: quedan como frascos de esencia caducada (1.94)', () => {
    expect(DIAS_VITAL).toBe(7);
    const c = pj({ 'vital-lobo|fina': 2, 'vital-oso|comun': 1 }, [{ recurso: 'vital-lobo', calidad: 'fina', n: 2, dia: 1 }, { recurso: 'vital-oso', calidad: 'comun', n: 1, dia: 5 }]);
    const r = aplicarCaducidad(c, 8);
    expect(r.vencidos).toEqual([{ recurso: 'vital-lobo', calidad: 'fina', n: 2 }]);
    expect(r.character.oficios.bolsas.alquimia.contenido).toEqual({ 'vital-oso|comun': 1, 'caducada-lobo|fina': 2 });
    expect(r.character.oficios.estado.alquimia.vitales).toEqual([{ recurso: 'vital-oso', calidad: 'comun', n: 1, dia: 5 }]);
    expect(proximoVencimiento(r.character.oficios.estado.alquimia.vitales, 'vital-oso', 'comun', 8)).toBe(4);
    // Nada que cambiar: no hay que guardar.
    expect(aplicarCaducidad(r.character, 8).cambio).toBe(false);
  });
  it('el estado guarda los lotes', () => {
    expect(normalizarAlquimia({ vitales: [{ recurso: 'vital-lobo', calidad: 'fina', n: 2, dia: 3 }, { recurso: 'frasco-x', calidad: 'fina', n: 1, dia: 1 }] }).vitales).toEqual([{ recurso: 'vital-lobo', calidad: 'fina', n: 2, dia: 3 }]);
  });
});
