// AgSt 1.92: ampliación de materiales de los oficios de recolección (y los mariscos pasan al Recolector).
import { describe, it, expect } from 'vitest';
import REC from '../src/data/oficios/recolector.json';
import PESCA from '../src/data/oficios/pesca.json';
import CANTERA from '../src/data/oficios/cantera.json';
import LENADOR from '../src/data/oficios/lenador.json';
import CAZA from '../src/data/oficios/caza.json';
import { esenciasDe } from '../src/domain/oficios/alquimia/datos.js';
import { especieBio, disenar } from '../src/domain/oficios/alquimia/biomancia.js';
import { etiquetasDe } from '../src/domain/oficios/etiquetas.js';

const lista = (cfg, id) => cfg.zonas.find((z) => z.id === id).lista.map((x) => (Array.isArray(x) ? x[0] : x));

describe('mariscos', () => {
  it('lo que no se pesca de forma normal pasa al Recolector (orillas y rompientes)', () => {
    expect(lista(REC, 'O')).toEqual(expect.arrayContaining(['almeja', 'mejillon', 'berberecho', 'mejillon-perlifero']));
    expect(lista(REC, 'R')).toEqual(expect.arrayContaining(['ostra', 'percebe', 'erizo-mar']));
    // La Pesca ya no saca el mejillón, pero su ficha sigue (lo que ya estaba en las bolsas no se pierde).
    expect(PESCA.zonas.some((z) => z.lista.includes('mejillon-perlifero'))).toBe(false);
    expect(PESCA.especies['mejillon-perlifero']).toBeTruthy();
    for (const z of PESCA.zonas) expect(z.lista).toHaveLength(6);
    expect(lista(PESCA, 'III')).toContain('tenca');
    expect(lista(PESCA, 'V')).toContain('bonito');
  });
  it('los mariscos son comida acuática y tienen esencias', () => {
    expect(etiquetasDe('recolector', 'ostra')).toEqual(expect.arrayContaining(['acuatico', 'comestible']));
    for (const id of Object.keys(REC.recursos)) expect(esenciasDe('recolector', id).length, id).toBeGreaterThan(0);
  });
});

describe('materiales nuevos', () => {
  it('agua de manantial, sal, azufre y piedra pómez', () => {
    expect(lista(REC, 'II')).toContain('agua-manantial');
    expect(lista(CANTERA, 'IV')).toEqual(expect.arrayContaining(['azufre', 'piedra-pomez']));
    expect(esenciasDe('cantera', 'azufre')).toEqual(['fuego', 'veneno']);
    expect(etiquetasDe('cantera', 'azufre')).toContain('explosivo');
  });
  it('maderas nuevas', () => {
    for (const [z, id] of [['I', 'abedul'], ['II', 'arce'], ['III', 'acebo'], ['IV', 'mangle']]) expect(lista(LENADOR, z)).toContain(id);
  });
});

describe('Caza y Biomancia', () => {
  it('presas nuevas con ficha biológica: rana, murciélago, araña, cocodrilo y draco', () => {
    const presas = CAZA.zonas.flatMap((z) => z.presas.map((p) => p.id));
    for (const id of ['rana-gigante', 'murcielago-gigante', 'arana-gigante', 'cocodrilo', 'draco']) expect(presas).toContain(id);
    for (const id of presas) expect(especieBio(id), id).toBeTruthy();
  });
  it('ya se puede armar la quimera del DM: alas de murciélago gigante, cabeza de rana, cola de dragón', () => {
    const d = disenar({ partes: { cabeza: 'rana-gigante', torso: 'lobo', patas: 'lobo', alas: 'murcielago-gigante', cola: 'draco' }, vitales: ['lobo'] }, 5);
    expect(d.errores).toEqual([]);
    expect(d.vel).toMatch(/volar 60 pies/);
    expect(d.rasgos.map((x) => x.n)).toEqual(expect.arrayContaining(['Cabeza de rana gigante', 'Alas de murciélago gigante', 'Cola de draco']));
  });
});
