// AgSt 2.25: Alquimista — cada tirada es nueva aunque el reloj del día no avance;
// lista de ingredientes con buscador y filtro.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizarAlquimia } from '../src/domain/oficios/alquimia/estado.js';
import { dados } from '../src/domain/oficios/core/dados.js';

describe('Alquimista (2.25)', () => {
  it('guarda cuántas tiradas hizo (entra en la semilla)', () => {
    expect(normalizarAlquimia({}).tiradas).toBeUndefined();
    expect(normalizarAlquimia({ tiradas: 7 }).tiradas).toBe(7);
    expect(normalizarAlquimia({ tiradas: 'x' }).tiradas).toBeUndefined();
  });
  it('con el mismo día y la misma hora, el número de intento cambia la tirada', () => {
    const naturales = new Set();
    for (let i = 0; i < 30; i += 1) naturales.add(dados(`pj:1:alq:extraer:3:recolector:salvia:${i}`, 'extraer', 'recolector', 'salvia', 'curacion').prueba(0, 10).natural);
    expect(naturales.size).toBeGreaterThan(8);
  });
  it('las semillas de extraer, preparar y experimentar llevan el intento', () => {
    const src = readFileSync('src/views/oficios/alquimia/pantalla.js', 'utf8');
    for (const k of ['alq:extraer:', 'alq:preparar:', 'alq:exp:']) expect(src).toMatch(new RegExp(`${k}[^\\n]*:\\$\\{intento\\(\\)\\}\``));
    expect(src).toContain('data-alq-buscar');
    expect(src).toContain('data-alq-filtro');
  });
});
