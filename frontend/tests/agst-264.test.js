// AgSt 2.64: la Artesanía en tres muebles (Despensa, Taller y Joyero), la
// veta más lenta en las piezas fáciles, y las columnas de goteo del huerto.
import { describe, it, expect } from 'vitest';
import ART from '../src/data/oficios/artesania.json';
import AGR from '../src/data/oficios/agricultura.json';
import { DEF as DEF_ART } from '../src/domain/oficios/artesania/datos.js';
import { ajustesVeta, alturaVeta } from '../src/views/oficios/artesania/juegos.js';
import { huertoDe, trabajar, avanzar, accionesDe, aptoTorre, regadaEl, multTorre, torreDe } from '../src/domain/oficios/agricultura/huerto.js';
import { normHuerto } from '../src/domain/oficios/agricultura/estado.js';

describe('Artesanía en tres muebles', () => {
  it('cada receta está en una sección que existe; la comida en la Despensa y las joyas en el Joyero', () => {
    for (const r of ART.recetas) expect(ART.secciones[r.seccion], r.id).toBeTruthy();
    const de = (s) => ART.recetas.filter((r) => r.seccion === s);
    expect(de('despensa').every((r) => ['lacteo', 'conserva', 'curado'].includes(ART.productos[r.sale.recurso].categoria))).toBe(true);
    expect(de('joyero').every((r) => ART.productos[r.sale.recurso].categoria === 'joya')).toBe(true);
    expect(de('taller').some((r) => r.id === 'vela-larga')).toBe(true);
    expect(DEF_ART.categoriaDe('colgante-perla')).toBe('joya');
  });
});

describe('Seguir la veta', () => {
  it('las piezas fáciles van más lento y con más margen que las difíciles', () => {
    const facil = ajustesVeta(0);
    const dificil = ajustesVeta(1);
    expect(facil.velocidad).toBeLessThan(30);
    expect(dificil.velocidad).toBeGreaterThan(facil.velocidad * 3);
    expect(facil.margen).toBeGreaterThan(dificil.margen);
    expect(facil.gracia).toBeGreaterThan(0);
  });
  it('en las fáciles la veta es suave (sin nudos)', () => {
    let maxSalto = 0;
    for (let x = 0; x < 320; x += 6) maxSalto = Math.max(maxSalto, Math.abs(alturaVeta(x + 6, 0, [1, 2, 3], 0) - alturaVeta(x, 0, [1, 2, 3], 0)));
    expect(maxSalto).toBeLessThan(4);
  });
});

describe('Columnas de goteo', () => {
  const pj = (extra = {}) => ({ parcelas: 4, rango: { indice: 2 }, dineroCp: 100_000, esp: new Set(), afinidades: [], B: 20, herramienta: { bono: 0, id: 'azada' }, nivel: 6, cuidado: { valor: 5, fuente: 'x' }, ...extra });
  const op = { dia: 5, horasLibres: 10, seed: 's' };
  it('sólo desde Oficial, en parcela libre; la triple desde Experto', () => {
    const h = huertoDe(null, pj(), 5);
    expect(accionesDe(h, 0, pj({ rango: { indice: 1 } }), op).torre.razon).toMatch(/Oficial/);
    const r = trabajar(h, 'torre', 0, pj(), op);
    expect(r.huerto.parcelas[0].torre).toBe(1);
    expect(r.gastoCp).toBe(AGR.torre.niveles[0].precioCp);
    expect(accionesDe(r.huerto, 0, pj(), op).torre.razon).toMatch(/Experto/);
    expect(trabajar(r.huerto, 'torre', 0, pj({ rango: { indice: 3 } }), op).huerto.parcelas[0].torre).toBe(2);
  });
  it('no deja sembrar plantas grandes; las pequeñas cosechan el doble y la columna se queda', () => {
    let h = trabajar(huertoDe(null, pj(), 5), 'torre', 0, pj(), op).huerto;
    expect(trabajar(h, 'sembrar', 0, pj(), { ...op, cultivoId: 'patata' }).error).toMatch(/no cabe/);
    expect(aptoTorre('lechuga')).toBe(true);
    h = trabajar(h, 'sembrar', 0, pj(), { ...op, cultivoId: 'lechuga' }).huerto;
    expect(h.parcelas[0].torre).toBe(1);
    expect(multTorre(h.parcelas[0])).toBe(2);
    // Sin regar nunca: el cántaro aguanta 2 días, así que se riega en el día 6 (cuenta el 5) y crece.
    const { huerto } = avanzar({ ...h, dia: 5 }, 7);
    const p = huerto.parcelas[0];
    expect(p.crecimiento).toBe(2);
    expect(p.salud).toBeGreaterThanOrEqual(AGR.salud.max - 2);
    const sinTorre = trabajar(huertoDe(null, pj(), 5), 'sembrar', 1, pj(), { ...op, cultivoId: 'lechuga' }).huerto;
    const madura = (x) => ({ ...x, parcelas: x.parcelas.map((q) => (q.cultivo ? { ...q, crecimiento: 9, salud: 5, maleza: 0, bonoRend: 0 } : q)) });
    const conT = trabajar(madura(h), 'cosechar', 0, pj(), op);
    const sinT = trabajar(madura(sinTorre), 'cosechar', 1, pj(), op);
    expect(conT.cosecha.lotes[0].n).toBe(sinT.cosecha.lotes[0].n * 2);
    expect(conT.huerto.parcelas[0].torre).toBe(1);
    expect(conT.huerto.parcelas[0].cultivo).toBe(null);
  });
  it('el cántaro cuenta como riego 2 días', () => {
    expect(regadaEl({ torre: 1, regado: 5 }, 6)).toBe(true);
    expect(regadaEl({ torre: 1, regado: 5 }, 7)).toBe(false);
    expect(regadaEl({ torre: 0, regado: 5 }, 6)).toBe(false);
  });
  it('se guarda (y se limpia lo raro) en la ficha', () => {
    const h = normHuerto({ parcelas: [{ id: 'p1', torre: 2 }, { id: 'p2', torre: 99 }, { id: 'p3' }] });
    expect(h.parcelas.map((p) => p.torre)).toEqual([2, AGR.torre.niveles.length, 0]);
    expect(torreDe(2).mult).toBe(3);
  });
});
