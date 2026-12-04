// AgSt 1.86: dónde se compran los suministros de alquimista (Torre y mundo D&D).
import { describe, it, expect } from 'vitest';
import { pisosQueVenden, pisoMasCercano, floorOficios } from '../src/content/lord100.js';
import { dondeSuministros } from '../src/views/oficios/alquimia/donde.js';
import SHOPS from '../src/data/shop/shops.json';

describe('suministros de alquimista', () => {
  it('en la Torre se venden en muchos pisos: nunca hay que bajar más de 4', () => {
    const pisos = pisosQueVenden('herr-alquimista');
    expect(pisos[0]).toBe(1);
    expect(pisos.length).toBeGreaterThan(50);
    for (let p = 1; p <= 99; p++) expect(p - pisoMasCercano('herr-alquimista', p), `piso ${p}`).toBeLessThanOrEqual(4);
    expect(floorOficios(15).items).toEqual([]); // osarios y cementerios siguen sin tienda de oficios
  });
  it('el aviso dice el piso más cercano (o la Casa de los Oficios fuera de la Torre)', () => {
    const t = dondeSuministros({ torre: {}, pisoMax: 5 });
    expect(t.cercano).toBeLessThanOrEqual(5);
    expect(t.texto).toMatch(new RegExp(`Piso ${t.cercano}`));
    const en1 = dondeSuministros({ torre: {}, pisoMax: 1 });
    expect(en1.texto).toMatch(/en este piso \(1\)/);
    expect(dondeSuministros({ torre: null }).texto).toMatch(/Casa de los Oficios/);
    const casa = (SHOPS.shops ?? SHOPS).find((s) => s.id === 'casa-oficios');
    expect(JSON.stringify(casa)).toContain('"herr-alquimista"');
  });
});
