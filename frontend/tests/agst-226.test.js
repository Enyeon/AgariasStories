// AgSt 2.26: Ganadero, fase 1 — corral, forraje, cuidado, productos,
// descuido, Tratante y animales sueltos por el terreno.
import { especiesDeAqui as especiesDom } from '../src/domain/oficios/domesticador/datos.js';
import { describe, it, expect } from 'vitest';
import G from '../src/data/oficios/ganadero.json';
import INDICE from '../src/data/oficios/index.json';
import { especie, especiesDeAqui, criaturasDePiso, cdDe, DEF } from '../src/domain/oficios/ganadero/datos.js';
import { normalizarGanadero } from '../src/domain/oficios/ganadero/estado.js';
import {
  corralVacio, avanzar, trabajar, comprarAnimal, comprarForraje, venderAnimal, precioVenta, soltar, renombrar,
  lugaresUsados, racionesDe, estadoDe,
} from '../src/domain/oficios/ganadero/corral.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { etiquetasDe } from '../src/domain/oficios/etiquetas.js';
import { esenciasDe } from '../src/domain/oficios/alquimia/datos.js';
import { OFICIO_DEFS } from '../src/domain/shop/propios.js';
import ATLAS from '../src/data/lord100/atlas.json';

const pj = (extra = {}) => ({ B: 30, esp: new Set(), lugares: 6, dineroCp: 1_000_000, inspiracion: false, ...extra });
const VALLE = especiesDeAqui({ region: 'valle' });

/** Un corral con los animales dados (comprados el día `dia`). */
function con(ids, dia = 1, p = pj({ lugares: 20 })) {
  let c = corralVacio(dia);
  for (const id of ids) c = comprarAnimal(c, id, p, { dia, oferta: [especie(id)] }).corral;
  return c;
}
/** Un día bien llevado: come y queda cuidado. */
const atender = (c, d) => ({ ...c, animales: c.animales.map((a) => ({ ...a, comido: d, cuidado: d })) });

describe('catálogo', () => {
  it('cada especie es coherente y sus productos existen', () => {
    for (const e of G.especies) {
      expect(e.lugares, e.id).toBeGreaterThan(0);
      expect(e.regiones?.length || e.criaturas?.length, e.id).toBeTruthy();
      for (const p of e.productos) { expect(G.recursos[p.recurso], `${e.id}:${p.recurso}`).toBeTruthy(); expect(p.cada).toBeGreaterThan(0); }
      for (const [r] of e.sacrificio) expect(G.recursos[r], `${e.id}:${r}`).toBeTruthy();
    }
    expect(new Set(G.especies.map((e) => e.id)).size).toBe(G.especies.length);
    expect(INDICE.oficios.find((o) => o.id === 'ganadero').estado).toBe('disponible');
  });
  it('Agarias: cada región tiene sus animales (la tabla del DM)', () => {
    // 2.54: criaturas propias de Agarias al final de cada región.
    // 2.35: los cerdos vienen en cuatro tipos (pequeño, mediano, grande, pesado).
    expect(VALLE.map((e) => e.id)).toEqual(['gallina', 'cabra', 'oveja', 'cerdo-pequeno', 'cerdo', 'cerdo-grande', 'cerdo-pesado', 'vaca', 'caballo', 'abejas', 'polilla-lunar']);
    expect(especiesDeAqui({ region: 'montes' }).map((e) => e.id)).toEqual(['cabra', 'oveja', 'mula', 'gallina-brasa']);
    // 2.62: el caballo de guerra, el perro y el cornakaballo pasaron al Domesticador.
    expect(especiesDeAqui({ region: 'marca' }).map((e) => e.id)).toEqual(['oveja', 'lanudo']);
    expect(especiesDeAqui({ region: 'costa' }).map((e) => e.id)).toEqual(['gallina', 'pato', 'cerdo-pequeno', 'cerdo', 'cerdo-grande', 'tortuga-perlera']);
  });
  it('Lord 100: sólo lo criable de los biomas del piso (y nada si no hay)', () => {
    const montana = ATLAS.pisos.find((p) => p.zonas.some((z) => z.bioma === 'montanas')).piso;
    expect(criaturasDePiso(montana)).toContain('Cabras gigantes');
    // 2.62: la cabra gigante (montura) la vende ahora el Tratante de bestias del Domesticador.
    expect(especiesDeAqui({ piso: montana }).map((e) => e.id)).not.toContain('cabra-gigante');
    expect(especiesDom({ piso: montana }).map((e) => e.id)).toContain('cabra-gigante');
    for (const e of especiesDeAqui({ piso: montana })) expect(e.criaturas.some((c) => criaturasDePiso(montana).includes(c))).toBe(true);
    const vacio = ATLAS.pisos.find((p) => especiesDeAqui({ piso: p.piso }).length === 0);
    expect(vacio).toBeTruthy();
    expect(especiesDeAqui({ piso: 999 })).toEqual([]);
  });
  it('CD de cuidar según lo peligroso que es', () => {
    expect(cdDe(especie('gallina'))).toBe(10);
    expect(cdDe(especie('roc'))).toBe(20);
  });
});

describe('estado', () => {
  it('normaliza lo que venga y descarta especies desconocidas', () => {
    const e = normalizarGanadero({ region: 'marte', corral: { dia: 3, forraje: -5, animales: [{ id: 'a1', especie: 'vaca', gordura: 9, pendiente: { leche: 4, oro: 3 } }, { especie: 'dragon-rosa' }, 'x'] } });
    expect(e.region).toBe('valle');
    expect(e.corral.forraje).toBe(0);
    expect(e.corral.animales).toHaveLength(1);
    expect(e.corral.animales[0]).toMatchObject({ especie: 'vaca', gordura: G.gordura.max, pendiente: { leche: 4 }, nombre: 'Vaca' });
    expect(e.corral.sig).toBe(2);
    expect(e.tiradas).toBeUndefined();
    expect(normalizarOficios({ estado: { ganadero: { corral: { dia: 1, animales: [] } } } }).estado.ganadero.corral.dia).toBe(1);
  });
});

describe('corral', () => {
  it('comprar: llega comido y atendido, ocupa lugares y cuesta lo suyo', () => {
    const r = comprarAnimal(corralVacio(1), 'vaca', pj(), { dia: 1, oferta: VALLE });
    expect(r.gastoCp).toBe(1000);
    expect(r.corral.animales[0]).toMatchObject({ id: 'a1', nombre: 'Vaca 1', comido: 1, cuidado: 1 });
    expect(lugaresUsados(r.corral)).toBe(2);
    expect(comprarAnimal(r.corral, 'mula', pj(), { dia: 1, oferta: VALLE }).error).toMatch(/Tratante/);
    const lleno = con(['vaca', 'vaca', 'vaca']);
    expect(comprarAnimal(lleno, 'gallina', pj(), { dia: 1, oferta: VALLE }).error).toMatch(/No cabe/);
    expect(comprarAnimal(corralVacio(1), 'vaca', pj({ dineroCp: 5 }), { dia: 1, oferta: VALLE }).error).toMatch(/dinero/);
  });
  it('bien atendidos producen cada tantos días', () => {
    let c = con(['gallina', 'oveja']);
    for (let d = 1; d <= 7; d += 1) c = avanzar(atender(c, d), d + 1).corral;
    expect(c.animales[0].pendiente.huevos).toBe(3); // tope: 3 tandas sin recoger
    expect(c.animales[1].pendiente.lana).toBe(1); // un vellón por semana
    expect(c.animales.every((a) => a.descuido === 0)).toBe(true);
  });
  it('el descuido: no producen, enferman y al final se pierden', () => {
    let c = con(['gallina']);
    c = avanzar(c, 2).corral; // comió y la cuidaste el día 1
    expect(c.animales[0].pendiente.huevos).toBe(1);
    c = avanzar(c, 3).corral; // día 2 sin comer
    expect(c.animales[0]).toMatchObject({ descuido: 1, pendiente: { huevos: 1 } });
    expect(estadoDe(c.animales[0])).toBe('descuidado');
    c = avanzar(c, 5).corral;
    expect(c.animales[0].enfermo).toBe(true);
    const { corral, novedades } = avanzar(c, 30);
    expect(corral.animales).toHaveLength(0);
    expect(novedades.some((n) => /murió|escapó/.test(n.texto))).toBe(true);
  });
  it('los sueltos que pastan comen la mitad y, bien atendidos, no se escapan', () => {
    let c = soltar(con(['vaca', 'cerdo', 'gallina']), 'todos', true);
    expect(c.animales.map(racionesDe)).toEqual([3, 1, 1]);
    for (let d = 1; d <= 80; d += 1) c = avanzar(atender(c, d), d + 1).corral;
    expect(c.animales).toHaveLength(3);
    expect(soltar(c, 0, false).animales[0].suelto).toBe(false);
  });
  it('sin guardián, un suelto descuidado puede escaparse; con perro, no', () => {
    const escapes = (ids) => {
      let n = 0;
      for (let k = 0; k < 40; k += 1) {
        let c = soltar(con(ids, 1 + k * 50), 0, true);
        const d0 = c.dia;
        // Comen siempre, pero nadie los cuida: descuido sin llegar a perderse por abandono.
        for (let d = d0; d < d0 + 4; d += 1) c = avanzar({ ...c, animales: c.animales.map((a) => ({ ...a, comido: d })) }, d + 1).corral;
        if (!c.animales.some((a) => a.especie === 'oveja')) n += 1;
      }
      return n;
    };
    expect(escapes(['oveja'])).toBeGreaterThan(0);
    expect(escapes(['oveja', 'perro'])).toBe(0);
  });
});

describe('tareas del día', () => {
  const opts = (extra = {}) => ({ dia: 2, horasLibres: 8, seed: 't', ...extra });
  it('alimentar gasta forraje (y avisa si no alcanza)', () => {
    let c = avanzar(con(['vaca', 'gallina']), 2).corral;
    c = comprarForraje(c, 3, pj()).corral;
    const r = trabajar(c, 'alimentar', pj(), opts());
    expect(r.corral.forraje).toBe(2); // la vaca (5) no entra; la gallina (1), sí
    expect(r.log).toMatch(/no alcanzó/);
    expect(r.corral.animales.find((a) => a.especie === 'gallina').comido).toBe(2);
    expect(trabajar(c, 'alimentar', pj(), opts({ horasLibres: 0 })).error).toMatch(/horas/);
  });
  it('cuidar con éxito engorda, cura y mejora la calidad; da XP', () => {
    let c = con(['cerdo', 'gallina']);
    c = avanzar(c, 5).corral; // tres noches sin nada: enfermos
    expect(c.animales.every((a) => a.enfermo)).toBe(true);
    const r = trabajar(c, 'cuidar', pj(), opts({ dia: 5 }));
    expect(r.tirada.exito).toBe(true);
    const [cerdo, gallina] = r.corral.animales;
    expect(cerdo.enfermo).toBe(false);
    expect(cerdo.gordura).toBe(Math.min(3, c.animales[0].gordura + 2)); // el cerdo engorda el doble
    expect(gallina.trato).toMatch(/fina|excepcional/);
    expect(r.xp).toBeGreaterThan(0);
    expect(trabajar(r.corral, 'cuidar', pj(), opts({ dia: 5 })).error).toMatch(/Ya los cuidaste/);
  });
  it('fallar cuidar no engorda ni cura (pero los deja atendidos)', () => {
    const c = avanzar(con(['vaca']), 5).corral;
    const r = trabajar(c, 'cuidar', pj({ B: -30 }), opts({ dia: 5 }));
    expect(r.tirada.exito).toBe(false);
    expect(r.corral.animales[0]).toMatchObject({ enfermo: true, cuidado: 5, gordura: c.animales[0].gordura });
  });
  it('cada intento es una tirada nueva (la semilla lleva el intento)', () => {
    const c = avanzar(con(['vaca']), 2).corral;
    const nat = new Set(Array.from({ length: 30 }, (_, i) => trabajar(c, 'cuidar', pj(), opts({ seed: `pj:2:${i}` })).tirada.natural));
    expect(nat.size).toBeGreaterThan(8);
  });
  it('recoger lleva lo producido a lotes con la calidad del cuidado', () => {
    let c = con(['gallina']);
    for (let d = 1; d <= 2; d += 1) c = avanzar(atender(c, d), d + 1).corral;
    c.animales[0].trato = 'fina';
    const r = trabajar(c, 'recoger', pj(), opts({ dia: 3 }));
    expect(r.lotes).toEqual([{ recurso: 'huevos', calidad: 'fina', n: 2 }]);
    expect(r.corral.animales[0].pendiente).toEqual({});
    expect(DEF.valorCp('huevos', 'fina')).toBe(3);
  });
  it('sacrificar: más carne cuanto más gordo; los compañeros no se sacrifican', () => {
    const c = con(['cerdo', 'perro']);
    c.animales[0].gordura = 3;
    const r = trabajar(c, 'sacrificar', pj({ esp: new Set(['matarife']) }), opts({ sel: 0 }));
    expect(r.lotes).toContainEqual({ recurso: 'carne', calidad: 'fina', n: 4 + 3 + 1 });
    expect(r.corral.animales.map((a) => a.especie)).toEqual(['perro']);
    expect(trabajar(c, 'sacrificar', pj(), opts({ sel: 1 })).error).toMatch(/no se sacrifica/);
  });
  it('vender: el Tratante paga según la gordura (la mitad si está enfermo)', () => {
    const c = con(['vaca']);
    expect(precioVenta({ ...c.animales[0], gordura: 3 })).toBe(1250);
    expect(precioVenta({ ...c.animales[0], gordura: 2, enfermo: true })).toBe(500);
    const r = venderAnimal(c, 0, { dia: 1 });
    expect(r.ganaCp).toBe(750);
    expect(r.corral.animales).toHaveLength(0);
    expect(renombrar(c, 0, '  Rosita ').animales[0].nombre).toBe('Rosita');
  });
});

describe('con los demás oficios', () => {
  it('sus productos son materiales: el veneno y la miel sirven en la Alquimia', () => {
    expect(etiquetasDe('ganadero', 'veneno-arana')).toEqual(expect.arrayContaining(['venenoso', 'alquimico']));
    expect(etiquetasDe('ganadero', 'cuero')).toContain('cuero');
    expect(esenciasDe('ganadero', 'veneno-escorpion').length).toBeGreaterThan(0);
    expect(esenciasDe('ganadero', 'miel').length).toBeGreaterThan(0);
    expect(OFICIO_DEFS.ganadero.nombreDe('lana')).toBe('Vellón de lana');
  });
});
