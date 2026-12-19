// AgSt 2.27: Senda del Guardián Ancestral (Bárbaro) y Ganadero, fase 2.
import { deLaCaza } from '../src/domain/oficios/domesticador/datos.js';
import { describe, it, expect } from 'vitest';
import { getClass } from '../src/data/index.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { applyLevelUp, planLevelUp, setRace } from '../src/domain/progression.js';
import { validateClassData } from '../src/content/class-data.js';
import { autoChoices } from './helpers/auto-choices.js';

function barbaro(n, sub = 'guardian-ancestral') {
  let c = setRace(createCharacter(), 'Humano');
  for (let i = 0; i < n; i++) {
    const plan = planLevelUp(c, 'barbaro', { subclass: sub });
    const subclass = plan.needsSubclass ? sub : null;
    const res = applyLevelUp(c, {
      classKey: 'barbaro', hpRoll: 7, subclass,
      improvement: plan.needsImprovement ? { type: 'asi', increases: { fuerza: 1, constitucion: 1 } } : null,
      featureChoices: { elecciones: autoChoices(c, 'barbaro', subclass) },
    });
    if (res.errors.length) throw new Error(`nivel ${i + 1}: ${res.errors.join(' ')}`);
    c = res.character;
  }
  return c;
}

describe('Senda del Guardián Ancestral', () => {
  const senda = getClass('barbaro').niveles['3'].subClase['guardian-ancestral'];
  it('está en el Bárbaro, con su fuente y sus cuatro rasgos', () => {
    expect(senda.subNombre).toBe('Senda del Guardián Ancestral');
    expect(senda.fuente).toBe('Guía de Xanathar para Todo');
    expect(Object.keys(senda.subNivel)).toEqual(['3', '6', '10', '14']);
    expect(Object.values(senda.subNivel).map((n) => n.infoSubBlock.subBlockUno.subName))
      .toEqual(['Protectores Ancestrales', 'Escudo Espiritual', 'Consultar a los Espíritus', 'Ancestros Vengativos']);
    expect(senda.subNivel['6'].infoSubBlock.subBlockUno.subDescripcion).toMatch(/30 pies \(6 casillas\)/);
  });
  it('los datos de la clase siguen siendo válidos', () => {
    const r = validateClassData(getClass('barbaro'), { file: 'barbaro.json' });
    expect(r.errors).toEqual([]);
  });
  it('Consultar a los Espíritus: 1 uso desde el nivel 10, vuelve con descanso corto', () => {
    const rec = (n) => computeSheet(barbaro(n)).resources.find((x) => x.id === 'consultar-espiritus');
    expect(rec(9)).toBeUndefined();
    expect(rec(10)).toMatchObject({ max: 1 });
  });
});

// ── Ganadero, fase 2 ─────────────────────────────────────────────────────
import G from '../src/data/oficios/ganadero.json';
import { especie } from '../src/domain/oficios/ganadero/datos.js';
import { normalizarGanadero } from '../src/domain/oficios/ganadero/estado.js';
import {
  corralVacio, comprarAnimal, avanzar, esCria, fertil, lugaresDe, racionesDe, precioVenta, traerDeCaza, pasarACriatura, trabajar,
} from '../src/domain/oficios/ganadero/corral.js';
import { especieDePresa, vivosDeCaza, sacarVivo, forrajeDisponible, alPajar } from '../src/domain/oficios/ganadero/fuentes.js';
import { addCompanion, creatureBlock } from '../src/domain/companions.js';
import { materialDe, FUENTES } from '../src/domain/oficios/forja/datos.js';
import { libroMateriales } from '../src/domain/oficios/libro-materiales.js';
import { DEF as AGR } from '../src/domain/oficios/agricultura/datos.js';

const pj = (extra = {}) => ({ B: 30, esp: new Set(), lugares: 20, dineroCp: 1e7, inspiracion: false, ...extra });
const comprar = (c, id, sexo, dia = 1, p = pj()) => comprarAnimal(c, id, p, { dia, oferta: [especie(id)], sexo }).corral;
/** Días bien llevados: comen y quedan cuidados. */
function dias(c, desde, hasta, opts = {}) {
  let x = c;
  for (let d = desde; d < hasta; d += 1) x = avanzar({ ...x, animales: x.animales.map((a) => ({ ...a, comido: d, cuidado: d })) }, d + 1, opts).corral;
  return x;
}
const lustrosos = (c) => ({ ...c, animales: c.animales.map((a) => ({ ...a, gordura: 2 })) });

describe('crías', () => {
  it('los animales de la 2.26 reciben sexo fijo por su número', () => {
    const e = normalizarGanadero({ corral: { dia: 1, animales: [{ id: 'a1', especie: 'vaca' }, { id: 'a2', especie: 'vaca' }, { id: 'a3', especie: 'vaca', sexo: 'm' }] } });
    expect(e.corral.animales.map((a) => a.sexo)).toEqual(['h', 'm', 'm']);
  });
  it('hembra y macho lustrosos y atendidos: preñez, parto y crías que crecen', () => {
    let c = lustrosos(comprar(comprar(corralVacio(1), 'cerdo', 'h'), 'cerdo', 'm'));
    expect(c.animales.every(fertil)).toBe(true);
    let d = 1;
    while (c.animales[0].prenada === undefined && d < 40) { c = dias(c, d, d + 1); d += 1; }
    const madre = c.animales[0];
    expect(madre.prenada - d).toBe(especie('cerdo').cria.gestacion);
    c = dias(c, d, madre.prenada);
    const crias = c.animales.filter(esCria);
    expect(crias.length).toBeGreaterThanOrEqual(G.especies.find((e) => e.id === 'cerdo').cria.camada[0]);
    expect(c.animales[0].prenada).toBeUndefined();
    const cria = crias[0];
    expect(lugaresDe(cria)).toBe(1);
    expect(racionesDe(cria)).toBe(1); // la mitad de 2
    expect(precioVenta(cria)).toBe(Math.round(precioVenta({ ...cria, nace: undefined }) / 2));
    // No produce ni cría hasta crecer.
    expect(fertil({ ...cria, gordura: 3 })).toBe(false);
    c = dias(c, madre.prenada, madre.prenada + especie('cerdo').cria.crece);
    expect(c.animales.find((a) => a.id === cria.id).nace).toBeUndefined();
  });
  it('sin macho, o flacos, no hay crías', () => {
    const solas = dias(lustrosos(comprar(comprar(corralVacio(1), 'cerdo', 'h'), 'cerdo', 'h')), 1, 60);
    expect(solas.animales.every((a) => a.prenada === undefined)).toBe(true);
    const flacos = dias(comprar(comprar(corralVacio(1), 'cerdo', 'h'), 'cerdo', 'm'), 1, 60);
    expect(flacos.animales.every((a) => a.prenada === undefined)).toBe(true);
  });
  it('sin lugar en el corral, la madre espera', () => {
    let c = lustrosos(comprar(comprar(corralVacio(1), 'vaca', 'h'), 'vaca', 'm'));
    c.animales[0].prenada = 3;
    const r = avanzar({ ...c, animales: c.animales.map((a) => ({ ...a, comido: 1, cuidado: 1 })) }, 3, { lugares: 4 });
    expect(r.corral.animales).toHaveLength(2);
    expect(r.corral.animales[0]).toMatchObject({ prenada: 3, espera: true });
    expect(r.novedades.some((n) => /no hay lugar/.test(n.texto))).toBe(true);
  });
  it('una cría sacrificada da la mitad', () => {
    const c = comprar(corralVacio(1), 'cerdo', 'h');
    c.animales[0].nace = 1;
    const r = trabajar(c, 'sacrificar', pj(), { dia: 2, horasLibres: 8, seed: 's', sel: 0 });
    expect(r.lotes.find((l) => l.recurso === 'carne').n).toBe(Math.ceil((4 + 1) / 2));
  });
});

describe('presas vivas de la Caza', () => {
  it('reconoce la especie por el nombre de la presa', () => {
    expect(especieDePresa('Cabra montés')?.id).toBe('cabra');
    // 2.62: las criaturas salvajes son del Domesticador.
    expect(especieDePresa('Cabras gigantes')).toBeNull();
    expect(deLaCaza('Cabras gigantes')?.ref.id).toBe('cabra-gigante');
    // 2.62: las criaturas salvajes son del Domesticador.
    expect(especieDePresa('Oso pardo')).toBeNull();
    expect(deLaCaza('Oso pardo')?.ref.id).toBe('oso');
    expect(especieDePresa('Oso lechuza')).toBeNull();
    // 2.62: las criaturas salvajes son del Domesticador.
    expect(especieDePresa('Lobo de basalto')).toBeNull();
    expect(deLaCaza('Lobo de basalto')?.ref.id).toBe('lobo');
    // 2.62: las criaturas salvajes son del Domesticador.
    expect(especieDePresa('Grifo joven')).toBeNull();
    expect(deLaCaza('Grifo joven')?.ref.id).toBe('grifo');
    expect(especieDePresa('Buey de montaña')?.id).toBe('vaca');
    expect(especieDePresa('Ciervo')).toBeNull();
    // 2.54: el perro infernal tiene su propia especie (y nunca es el perro pastor).
    // 2.62: las criaturas salvajes son del Domesticador.
    expect(especieDePresa('Perro infernal')).toBeNull();
    expect(deLaCaza('Perro infernal')?.ref.id).toBe('perro-infernal');
  });
  it('del morral al corral: llega flaco y sin atender', () => {
    const ch = createCharacter();
    ch.oficios = { bolsas: { caza: { contenido: { 'vivo-cabra|comun': 2, 'vivo-ciervo|comun': 1, 'carne|comun': 5 } } } };
    const vivos = vivosDeCaza(ch);
    expect(vivos.map((v) => [v.recurso, v.especie.id, v.n])).toEqual([['vivo-cabra', 'cabra', 2]]);
    const r = traerDeCaza(corralVacio(4), 'cabra', pj(), { dia: 4, sexo: 'm' });
    expect(r.corral.animales[0]).toMatchObject({ especie: 'cabra', sexo: 'm', gordura: 0, comido: null, cuidado: null, origen: 'caza' });
    const ch2 = sacarVivo(ch, vivos[0]);
    expect(ch2.oficios.bolsas.caza.contenido['vivo-cabra|comun']).toBe(1);
    expect(ch.oficios.bolsas.caza.contenido['vivo-cabra|comun']).toBe(2);
    expect(traerDeCaza(corralVacio(4), 'roc', pj({ lugares: 3 }), { dia: 4 }).error).toMatch(/No cabe/);
  });
});

describe('forraje del huerto y de la Tienda', () => {
  it('hortalizas y cereales del huerto: tantas raciones como pc valen', () => {
    const ch = createCharacter();
    ch.oficios = { bolsas: { agricultura: { contenido: { 'trigo|comun': 3, 'te|comun': 2 } } } };
    ch.equipment.items.push({ name: 'Forraje (1 día)', ref: 'forraje', quantity: 2 });
    const f = forrajeDisponible(ch);
    expect(f.map((x) => x.id)).toEqual(['huerto:trigo|comun', `tienda:${ch.equipment.items.length - 1}`]);
    expect(f[0].raciones).toBe(AGR.valorCp('trigo', 'comun'));
    const r = alPajar(ch, corralVacio(1), 'huerto:trigo|comun');
    expect(r.raciones).toBe(3 * AGR.valorCp('trigo', 'comun'));
    expect(r.corral.forraje).toBe(r.raciones);
    expect(r.character.oficios.bolsas.agricultura.contenido['trigo|comun']).toBeUndefined();
    const t = alPajar(r.character, r.corral, f[1].id);
    expect(t.raciones).toBe(2 * G.fuentesForraje.tienda);
    expect(t.character.equipment.items.some((it) => it.ref === 'forraje')).toBe(false);
  });
  it('no llena el pajar de más', () => {
    const ch = createCharacter();
    ch.oficios = { bolsas: { agricultura: { contenido: { 'maiz|comun': 50 } } } };
    const r = alPajar(ch, { ...corralVacio(1), forraje: G.forraje.max - 100 }, 'huerto:maiz|comun');
    expect(r.corral.forraje).toBeLessThanOrEqual(G.forraje.max);
    expect(r.character.oficios.bolsas.agricultura.contenido['maiz|comun']).toBe(50 - r.unidades);
  });
});

describe('a «Criaturas» de la ficha', () => {
  it('un caballo de guerra se va como montura con su bloque', () => {
    const c = comprar(corralVacio(1), 'caballo-guerra', 'm');
    const r = pasarACriatura(c, 0, { dia: 5 });
    expect(r.corral.animales).toHaveLength(0);
    const res = addCompanion(createCharacter(), r.companion);
    expect(res.errors).toEqual([]);
    const comp = res.character.companions[0];
    expect(comp).toMatchObject({ bond: 'montura', name: 'Caballo de guerra 1' });
    const b = creatureBlock(comp, res.character);
    expect(b.hpMax).toBe(19);
    expect(b.ac).toBe(11);
  });
  it('compañero, mascota; ni colmenas ni crías', () => {
    expect(pasarACriatura(comprar(corralVacio(1), 'lobo', 'h'), 0, { dia: 1 }).companion.bond).toBe('companero');
    expect(pasarACriatura(comprar(corralVacio(1), 'gallina', 'h'), 0, { dia: 1 }).companion.bond).toBe('mascota');
    expect(pasarACriatura(comprar(corralVacio(1), 'abejas', 'h'), 0, { dia: 1 }).error).toBeTruthy();
    const cria = comprar(corralVacio(1), 'lobo', 'h');
    cria.animales[0].nace = 1;
    expect(pasarACriatura(cria, 0, { dia: 1 }).error).toMatch(/cría/);
  });
  it('todas las especies que se llevan tienen bloque completo (con casillas)', () => {
    for (const e of G.especies.filter((x) => x.bloque)) {
      expect(e.bloque.ac, e.id).toBeGreaterThan(0);
      expect(e.bloque.hpMax, e.id).toBeGreaterThan(0);
      expect(e.bloque.speed, e.id).toMatch(/casillas/);
    }
  });
});

describe('materiales de la Forja', () => {
  it('cuero, pelaje, escamas y quitina del ganado', () => {
    for (const r of ['cuero', 'cuero-grueso', 'pelaje', 'escamas', 'escamas-draco', 'quitina']) expect(materialDe(`ganadero:${r}`), r).toBeTruthy();
    expect(materialDe('ganadero:escamas-draco').arcano).toBe(1);
    expect(FUENTES.ganadero.nombreDe('pelaje')).toBe('Pelaje');
    const libro = libroMateriales().filter((m) => m.oficio === 'ganadero');
    expect(libro.find((m) => m.recurso === 'miel')?.donde.join(' ')).toMatch(/Colmena/);
  });
});
