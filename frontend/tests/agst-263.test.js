// AgSt 2.63: Artesanía (fase 1). Dos talleres (Despensa y Banco de tallar),
// ingredientes de las bolsas de los otros oficios e insumos del Mercado, la
// cava con su curado y añejado, los encargos, los productos en la Cocina y
// en el inventario, y los minijuegos.
import { describe, it, expect } from 'vitest';
import A from '../src/data/oficios/artesania.json';
import IDX from '../src/data/oficios/index.json';
import SUM from '../src/data/oficios/suministros.json';
import ITEMS from '../src/data/shop/items.json';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { DEF, producto, receta, sirve, notasProducto, cdReceta } from '../src/domain/oficios/artesania/datos.js';
import { normalizarArtesania } from '../src/domain/oficios/artesania/estado.js';
import { perfilArtesano, puestosDe } from '../src/domain/oficios/artesania/perfil.js';
import * as T from '../src/domain/oficios/artesania/taller.js';
import * as E from '../src/domain/oficios/artesania/encargos.js';
import { ingredientesDisponibles } from '../src/domain/oficios/cocinero/cocina.js';
import { luzDelInventario } from '../src/domain/oficios/core/luz.js';
import { libroMateriales } from '../src/domain/oficios/libro-materiales.js';
import { recursoDe } from '../src/domain/oficios/etiquetas.js';
import { puntoRonda, alturaVeta, dificultad } from '../src/views/oficios/artesania/juegos.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const pj = (extra = {}) => ({ B: { despensa: 4, banco: 4 }, esp: new Set(), puestos: new Set(Object.keys(A.puestos)), estantes: 4, rango: { indice: 6 }, dm: false, ...extra });
const ficha = (bolsas = {}) => ({ oficios: { bolsas: Object.fromEntries(Object.entries(bolsas).map(([k, v]) => [k, { contenido: v }])), estado: {} }, equipment: { items: [], coins: {} } });
const est = (extra = {}) => normalizarArtesania({ insumos: { sal: 20, vinagre: 5, lejia: 5, mecha: 10 }, ...extra });
/** Busca una semilla que dé éxito (o fallo, o un desastre) para no depender del azar. */
function conSemilla(args, cumple) {
  for (let i = 0; i < 400; i += 1) {
    const r = T.elaborar({ ...args, seed: `s${i}` });
    if (!r.error && cumple(r)) return r;
  }
  throw new Error('sin semilla');
}

describe('datos', () => {
  it('Artesanía está disponible, con su bolsa y en la lista de suministros', () => {
    const o = IDX.oficios.find((x) => x.id === 'artesania');
    expect(o.estado).toBe('disponible');
    expect(DEF.bolsas[0].casillas).toBeGreaterThan(0);
    const ids = new Set((ITEMS.items ?? ITEMS).map((x) => x.id));
    for (const id of SUM.oficios.artesania) expect(ids.has(id), id).toBe(true);
  });
  it('cada receta tiene puesto, producto e ingredientes que existen', () => {
    for (const r of A.recetas) {
      expect(A.puestos[r.puesto], r.id).toBeTruthy();
      expect(producto(r.sale.recurso), r.id).toBeTruthy();
      for (const i of r.ingredientes) {
        expect(i.n, r.id).toBeGreaterThan(0);
        for (const f of i.de) {
          if (f.startsWith('insumo:')) expect(A.insumos[f.slice(7)], f).toBeTruthy();
          else if (!f.startsWith('tipo:') && !f.startsWith('cat:')) {
            const [o, rec] = f.split(':');
            expect(recursoDe(o, rec), f).toBeTruthy();
          }
        }
      }
      if (r.anejo) expect(r.curado, r.id).toBeGreaterThan(0);
    }
  });
  it('los materiales «para Artesanía» del Ganadero (cuerno, perla de tortuga, cornamenta) tienen receta', () => {
    for (const id of ['cuerno-cornakaballo', 'perla-tortuga', 'cornamenta']) {
      expect(A.recetas.some((r) => r.ingredientes.some((i) => i.de.some((f) => sirve(f, 'ganadero', id)))), id).toBe(true);
    }
  });
  it('las fuentes: tipo de la Cocina, categoría y recurso concreto', () => {
    expect(sirve('tipo:fruta', 'agricultura', 'fresa')).toBe(true);
    expect(sirve('tipo:lacteo', 'ganadero', 'leche-cabra')).toBe(true);
    expect(sirve('tipo:dulce', 'ganadero', 'cera')).toBe(false);
    expect(sirve('cat:lenador:lena', 'lenador', 'lena-seca')).toBe(true);
    expect(sirve('ganadero:cera', 'ganadero', 'cera')).toBe(true);
  });
  it('el libro de materiales muestra los usos en la Artesanía', () => {
    const astas = libroMateriales().find((m) => m.id === 'caza:astas');
    expect(astas.usos.some((u) => u.oficio === 'artesania')).toBe(true);
  });
});

describe('estado', () => {
  it('normaliza puestos, insumos, cava y encargos sin confiar en nada', () => {
    const e = normalizarArtesania({
      puestos: { cuba: true, olla: true, falso: true }, insumos: { sal: 9999, oro: 3 },
      cava: [{ id: 'a', receta: 'queso-curado', calidad: 'fina', n: 2, desde: 3, listo: 10 }, { id: 'b', receta: 'mermelada', calidad: 'fina', n: 1, desde: 1, listo: 2 }, { id: 'a', receta: 'cecina', calidad: 'comun', n: 1, desde: 1, listo: 2 }],
      encargos: [{ id: 'x', recurso: 'queso-curado', calidad: 'comun', n: 2, hasta: 5, pagoCp: 100 }, { id: 'y', recurso: 'nada', calidad: 'comun' }],
    });
    expect(e.puestos).toEqual({ cuba: true });
    expect(e.insumos).toEqual({ sal: A.insumosMax });
    expect(e.cava.map((x) => x.id)).toEqual(['a']); // la mermelada no se cura; el id repetido no entra
    expect(e.encargos.map((x) => x.id)).toEqual(['x']);
  });
  it('normalizarOficios conserva el estado de la Artesanía', () => {
    const o = normalizarOficios({ estado: { artesania: { puestos: { tinaja: true }, insumos: { sal: 3 } } } });
    expect(o.estado.artesania.puestos).toEqual({ tinaja: true });
    expect(o.estado.artesania.insumos).toEqual({ sal: 3 });
  });
});

describe('perfil', () => {
  it('Sabiduría en la Despensa y Destreza en el Banco; la olla y el banco siempre', () => {
    const c = createCharacter();
    c.abilities = { ...c.abilities, sabiduria: 16, destreza: 12 };
    const p = perfilArtesano(c, computeSheet(c), {});
    expect(p.B.despensa).toBe(3);
    expect(p.B.banco).toBe(1);
    expect([...p.puestos].sort()).toEqual(['banco', 'olla']);
    expect(p.estantes).toBe(A.cava.estantes);
    expect(puestosDe({ puestos: { cuba: true } }).has('cuba')).toBe(true);
  });
});

describe('elaborar', () => {
  const bolsas = { ganadero: { 'leche|comun': 20, 'cera|comun': 3, 'miel|comun': 3 }, agricultura: { 'fresa|comun': 9, 'zanahoria|comun': 9 }, caza: { 'astas|comun': 3, 'marfil|comun': 1 } };
  it('gasta de las bolsas y de los insumos, y la mermelada sale al momento', () => {
    const r = conSemilla({ character: ficha(bolsas), estado: est(), pj: pj(), recetaId: 'mermelada', dia: 5 }, (x) => !x.arruinado);
    expect(r.lotes[0]).toMatchObject({ recurso: 'mermelada', n: 2 });
    expect(r.gasta).toEqual([{ oficio: 'agricultura', recurso: 'fresa', calidad: 'comun', n: 3 }, { oficio: 'ganadero', recurso: 'miel', calidad: 'comun', n: 1 }]);
    expect(r.cava).toBeUndefined();
  });
  it('lo que se cura va a la cava; con los días de añejo gana calidad', () => {
    const r = conSemilla({ character: ficha(bolsas), estado: est(), pj: pj(), recetaId: 'queso-curado', dia: 5 }, (x) => !x.arruinado && x.calidad === 'comun');
    expect(r.lotes).toEqual([]);
    expect(r.gasta.some((g) => g.oficio === 'insumo' && g.recurso === 'sal')).toBe(true);
    expect(r.cava).toMatchObject({ receta: 'queso-curado', desde: 5, listo: 12, calidad: 'comun' });
    const e = { ...est(), cava: [r.cava] };
    expect(T.sacarDeCava(e, r.cava.id, 11).error).toMatch(/falta 1 día/);
    expect(T.sacarDeCava(e, r.cava.id, 12).lotes[0].calidad).toBe('comun');
    expect(T.sacarDeCava(e, r.cava.id, 19).lotes[0].calidad).toBe('fina');
    expect(T.sacarDeCava(e, r.cava.id, 19).estado.cava).toEqual([]);
  });
  it('un desastre lo echa todo a perder (pero gasta y da media maestría)', () => {
    const r = conSemilla({ character: ficha(bolsas), estado: est(), pj: pj({ B: { despensa: -10, banco: -10 } }), recetaId: 'mantequilla', dia: 5 }, (x) => x.arruinado);
    expect(r.lotes).toEqual([]);
    expect(r.gasta.length).toBeGreaterThan(0);
    expect(r.xp).toBe(Math.ceil((A.xp.base + A.xp.porNivel * receta('mantequilla').nivel) / 2));
  });
  it('sin puesto, sin rango, sin ingredientes o con la cava llena no se puede', () => {
    const ch = ficha(bolsas);
    expect(T.motivoReceta(ch, est(), pj({ puestos: new Set(['olla', 'banco']) }), receta('mantequilla'))).toMatch(/cuba/);
    expect(T.motivoReceta(ch, est(), pj({ rango: { indice: 0 } }), receta('figura-marfil'))).toMatch(/maestría/);
    expect(T.motivoReceta(ficha({}), est(), pj(), receta('mermelada'))).toMatch(/fruta/);
    const llena = est({ cava: Array.from({ length: 4 }, (_, i) => ({ id: `c${i}`, receta: 'cecina', calidad: 'comun', n: 1, desde: 1, listo: 9 })) });
    expect(T.motivoReceta(ch, llena, pj(), receta('queso-curado'))).toMatch(/cava/);
  });
  it('se puede elegir qué montón usar en cada ingrediente', () => {
    const ch = ficha({ ganadero: { 'leche|comun': 5, 'leche-cabra|fina': 5 } });
    const a = T.elegirIngredientes(ch, est(), receta('mantequilla'));
    expect(a.usados[0].recurso).toBe('leche-cabra'); // la mejor primero
    const b = T.elegirIngredientes(ch, est(), receta('mantequilla'), { 0: 'ganadero:leche|comun' });
    expect(b.usados[0].recurso).toBe('leche');
  });
  it('especialidades: Conservero da una más; Maestro de cava, un día menos y +4 estantes', () => {
    expect(T.piezasDe(receta('cecina'), pj({ esp: new Set(['conservero']) }))).toBe(receta('cecina').sale.n + 1);
    expect(T.piezasDe(receta('mantequilla'), pj({ esp: new Set(['conservero']) }))).toBe(receta('mantequilla').sale.n);
    expect(T.diasCurado(receta('queso-curado'), pj({ esp: new Set(['bodeguero']) }))).toBe(receta('queso-curado').curado - 1);
    const c = createCharacter();
    c.oficios = { maestria: { artesania: { xp: 99999, especialidades: ['bodeguero'] } } };
    expect(perfilArtesano(c, computeSheet(c), {}).estantes).toBe(A.cava.estantes + A.cava.especialidad);
  });
  it('la CD sube con el nivel', () => {
    expect(cdReceta(receta('mantequilla'))).toBe(A.cd.base);
    expect(cdReceta(receta('figura-marfil'))).toBe(A.cd.base + A.cd.porNivel * 4);
  });
});

describe('mercado', () => {
  it('compra puestos e insumos con dinero', () => {
    const r = T.comprarPuesto(est(), 'cuba', { dineroCp: 99_999 });
    expect(r.estado.puestos.cuba).toBe(true);
    expect(r.gastoCp).toBe(A.puestos.cuba.precioCp);
    expect(T.comprarPuesto(r.estado, 'cuba', { dineroCp: 99_999 }).error).toMatch(/Ya tienes/);
    expect(T.comprarPuesto(est(), 'olla', { dineroCp: 99_999 }).error).toBeTruthy();
    expect(T.comprarInsumo(est(), 'vinagre', 5, { dineroCp: 1 }).error).toMatch(/dinero/);
    expect(T.comprarInsumo(est(), 'vinagre', 5, { dineroCp: 999 }).estado.insumos.vinagre).toBe(10);
    expect(T.gastarInsumos(est(), [{ oficio: 'insumo', recurso: 'vinagre', n: 5 }]).insumos.vinagre).toBeUndefined();
  });
});

describe('encargos', () => {
  it('ofertas del día fijas, aceptar y entregar desde la Despensa (paga de más por la calidad)', () => {
    const recetas = A.recetas.slice(0, 8);
    const a = E.ofertasDelDia({ seed: 'pj', dia: 4, recetas, estado: est() });
    expect(a).toEqual(E.ofertasDelDia({ seed: 'pj', dia: 4, recetas, estado: est() }));
    expect(a.length).toBe(A.encargos.ofertas);
    const o = { id: 'k', cliente: 'Y', recurso: 'queso-curado', calidad: 'comun', n: 2, hasta: 9, pagoCp: 200 };
    const acc = E.aceptar(est(), o, 4);
    expect(E.entregar(ficha({}), acc.estado, 'k', 5).error).toMatch(/No tienes/);
    const r = E.entregar(ficha({ artesania: { 'queso-curado|fina': 3 } }), acc.estado, 'k', 5);
    expect(r.pagoCp).toBe(240);
    expect(r.gasta).toEqual([{ oficio: 'artesania', recurso: 'queso-curado', calidad: 'fina', n: 2 }]);
    expect(E.entregar(ficha({ artesania: { 'queso-curado|fina': 3 } }), acc.estado, 'k', 10).error).toMatch(/venció/);
    expect(E.quitarVencidos(acc.estado, 10).vencidos.length).toBe(1);
  });
});

describe('fuera del taller', () => {
  it('la Cocina usa quesos, conservas y curados con un punto más de calidad', () => {
    const ing = ingredientesDisponibles(ficha({ artesania: { 'queso-curado|comun': 2, 'vela-larga|comun': 4 } }));
    const q = ing.find((x) => x.oficio === 'artesania');
    expect(q).toMatchObject({ recurso: 'queso-curado', tipo: 'lacteo', puntos: 1 });
    expect(ing.some((x) => x.recurso === 'vela-larga')).toBe(false);
  });
  it('en el inventario llevan su efecto y las conservas cuentan como raciones', () => {
    expect(notasProducto('cecina')).toMatch(/2 días de raciones/);
    expect(DEF.itemDe('amuleto-tortuga', 'comun').notes).toMatch(/respiración/);
    expect(DEF.itemDe('cecina', 'comun').consumable).toBe(true);
  });
  it('la vela larga se gasta menos que una vela común al trabajar a oscuras', () => {
    const l = luzDelInventario({ equipment: { items: [{ name: 'Vela larga (Común)', quantity: 2 }, { name: 'Vela', quantity: 1 }] } });
    expect(l.nombre).toMatch(/larga/);
    expect(l.gasto).toBeLessThan(0.5);
  });
});

describe('minijuegos', () => {
  it('El punto justo: centro 1, borde 0,5, quemado 0', () => {
    expect(puntoRonda(50, 40, 20)).toBe(1);
    expect(puntoRonda(40, 40, 20)).toBe(0.5);
    expect(puntoRonda(100, 40, 20)).toBe(0);
    expect(puntoRonda(20, 40, 20)).toBe(0);
  });
  it('Seguir la veta: la veta se queda dentro de la pieza; la dificultad va de 0 a 1', () => {
    for (let x = 0; x <= 320; x += 10) {
      const y = alturaVeta(x, 1234, [1, 2, 3], 1);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(170);
    }
    expect(dificultad(0)).toBe(0);
    expect(dificultad(4)).toBe(1);
  });
});
