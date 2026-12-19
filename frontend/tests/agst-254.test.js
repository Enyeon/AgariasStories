// AgSt 2.54: criaturas nuevas del Ganadero (el Cornakaballo y otras propias de
// Agarias y de la Torre), la Carne Prime en la Cocina y los usos de sus productos.
import { describe, it, expect } from 'vitest';
import G from '../src/data/oficios/ganadero.json';
import ALQ from '../src/data/oficios/alquimia.json';
import TORRE from '../src/data/shop/lord100.json';
import { especie, biomasDePiso } from '../src/domain/oficios/ganadero/datos.js';
// 2.62: el Cornakaballo (montura) pasó al Domesticador; lo vende el Tratante de bestias.
import { especiesDeAqui } from '../src/domain/oficios/domesticador/datos.js';
import { especieDePresa } from '../src/domain/oficios/ganadero/fuentes.js';
import { etiquetasDe } from '../src/domain/oficios/etiquetas.js';
import { ingredientesDisponibles } from '../src/domain/oficios/cocinero/cocina.js';
import { propiedadDe } from '../src/domain/oficios/sastreria/datos.js';
import { OFICIOS } from '../src/views/oficios/registro.js';
import ATLAS from '../src/data/lord100/atlas.json';

const NUEVAS = ['cornakaballo', 'lanudo', 'gallina-brasa', 'tortuga-perlera', 'polilla-lunar', 'alce-gigante', 'perro-infernal', 'arana-cristal', 'basilisco'];
const conBolsa = (contenido) => ({ oficios: { bolsas: { ganadero: { contenido } } } });

describe('Cornakaballo', () => {
  const c = especie('cornakaballo');
  it('da leche y crías; su carne es Carne Prime y su cuerno vale para tres oficios', () => {
    expect(c.productos.map((p) => p.recurso)).toContain('leche-cornakaballo');
    expect(c.cria.camada[0]).toBeGreaterThan(0);
    expect(c.sacrificio.map(([r]) => r)).toEqual(expect.arrayContaining(['carne-prime', 'cuerno-cornakaballo']));
    expect(G.recursos['carne-prime'].nombre).toBe('Carne Prime');
    expect(G.recursos['cuerno-cornakaballo'].usos).toEqual(['alquimia', 'artesania', 'encantamiento']);
    expect(ALQ.ingredientes['ganadero:cuerno-cornakaballo'].length).toBeGreaterThan(0);
    expect(etiquetasDe('ganadero', 'cuerno-cornakaballo')).toEqual(expect.arrayContaining(['hueso', 'magico', 'alquimico']));
  });
  it('se consigue en Agarias y en los pisos de la Torre con praderas (Domesticador)', () => {
    expect(especiesDeAqui({ region: 'valle' }).map((e) => e.id)).toContain('cornakaballo');
    const piso = ATLAS.pisos.find((p) => p.zonas.some((z) => z.bioma === 'pradera')).piso;
    expect(biomasDePiso(piso)).toContain('pradera');
    expect(especiesDeAqui({ piso }).map((e) => e.id)).toContain('cornakaballo');
  });
  it('la Carne Prime cuenta como un punto más de calidad en la Cocina', () => {
    const ing = ingredientesDisponibles(conBolsa({ 'carne-prime|comun': 2, 'carne|comun': 2 }));
    expect(ing.find((x) => x.recurso === 'carne-prime').puntos).toBe(1);
    expect(ing.find((x) => x.recurso === 'carne').puntos).toBeUndefined();
    expect(ing.find((x) => x.recurso === 'carne-prime').tipo).toBe('carne');
  });
});

describe('las demás criaturas nuevas', () => {
  it('son coherentes: productos que existen, región o criatura de la Torre, bloque completo', () => {
    for (const id of NUEVAS) {
      const e = especie(id);
      expect(e, id).toBeTruthy();
      expect(e.regiones?.length || e.criaturas?.length, id).toBeTruthy();
      for (const p of e.productos) expect(G.recursos[p.recurso], `${id}:${p.recurso}`).toBeTruthy();
      for (const [r] of e.sacrificio) expect(G.recursos[r], `${id}:${r}`).toBeTruthy();
      for (const b of e.biomas ?? []) expect(TORRE.biomes[b], `${id}:${b}`).toBeTruthy();
      const todas = Object.values(TORRE.biomes).flatMap((b) => b.creatures ?? []);
      for (const c of e.criaturas ?? []) expect(todas, `${id}:${c}`).toContain(c);
    }
  });
  it('los usos nombran oficios que existen (aunque estén en camino)', () => {
    const ids = new Set(OFICIOS.map((o) => o.id));
    for (const [r, x] of Object.entries(G.recursos)) for (const u of x.usos ?? []) expect(ids.has(u), `${r}:${u}`).toBe(true);
    expect(G.apilado.cuerno).toBeGreaterThan(0);
  });
  it('las presas vivas de la Caza llegan a la especie correcta', () => {
    expect(especieDePresa('Basilisco')?.id).toBe('basilisco');
    expect(especieDePresa('Alce')).toBeNull();
    expect(especieDePresa('Araña gigante')?.id).toBe('arana-gigante');
    expect(especieDePresa('Arañas de cristal')?.id).toBe('arana-cristal');
  });
  it('sus fibras dan propiedades en la Sastrería', () => {
    expect(propiedadDe('ganadero', 'lana-escarcha')).toBe('polar');
    expect(propiedadDe('ganadero', 'seda-lunar')).toBe('luminosa');
    expect(propiedadDe('ganadero', 'seda-cristal')).toBe('vistosa');
  });
});
