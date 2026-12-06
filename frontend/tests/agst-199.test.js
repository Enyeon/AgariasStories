// AgSt 1.99: Forja — moldes, fundición, planos, recetas especiales y descubrimientos.
import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, entregarObra, planosDe } from '../src/domain/oficios/forja/proyecto.js';
import { FORMAS } from '../src/domain/oficios/forja/datos.js';
import {
  MOLDES, PLANOS, MOLDES_CFG, moldesDe, moldeDeItem, itemMolde, itemPlano, aprenderPlano, repararMolde, durabilidadMaterial,
  registrarDescubrimientos, desgasteDe,
} from '../src/domain/oficios/forja/moldes.js';
import ITEMS from '../src/data/shop/items.json';
import SHOPS from '../src/data/shop/shops.json';

function pj({ gp = 500 } = {}) {
  const c = createCharacter();
  c.identity.name = 'Brann';
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  return c;
}
const disenoDe = (texto, extra = {}) => {
  const r = interpretar(texto);
  return nuevoDiseno({ forma: r.forma, componentes: r.componentes, efectos: r.efectos, ...(r.fundir ? { fundir: true } : {}), ...extra });
};
const opts = (c) => ({ rango: 0, moldes: moldesDe(c), planos: planosDe(c) });

describe('datos', () => {
  it('los 15 moldes de la lista, con formas y planos que existen', () => {
    expect(MOLDES).toHaveLength(15);
    const formas = new Set(FORMAS.map((f) => f.id));
    for (const m of MOLDES) {
      expect(MOLDES_CFG.rarezas[m.rareza], m.id).toBeTruthy();
      for (const f of m.formas) expect(formas.has(f), `${m.id} → ${f}`).toBe(true);
      expect(formas.has(`molde-${m.id}`)).toBe(true);
      if (m.plano) expect(PLANOS.some((p) => p.id === m.plano)).toBe(true);
    }
    expect(MOLDES.find((m) => m.id === 'celestial').rareza).toBe('mitico');
  });
  it('durabilidad por material (tabla del pedido)', () => {
    expect(durabilidadMaterial('cantera:arcilla')).toBe(10);
    expect(durabilidadMaterial('cantera:granito')).toBe(20);
    expect(durabilidadMaterial('mineria:cobre')).toBe(35);
    expect(durabilidadMaterial('mineria:cobalto')).toBe(50);
    expect(durabilidadMaterial('mineria:hierro')).toBe(100);
    expect(durabilidadMaterial('mineria:mithril')).toBe(150);
    expect(durabilidadMaterial('mineria:adamantium')).toBe(200);
    expect(MOLDES_CFG.desgaste).toEqual({ pequeno: 1, mediano: 2, grande: 3, extraordinario: 4 });
  });
  it('la Casa de los Oficios vende los moldes comunes y poco comunes, no los exclusivos', () => {
    const casa = SHOPS.shops.find((s) => s.id === 'casa-oficios');
    const ids = casa.assortment.flatMap((g) => g.ids);
    expect(ids).toContain('molde-daga');
    expect(ids).toContain('plano-molde-placas');
    expect(ids).not.toContain('molde-celestial');
    for (const id of ids.filter((x) => /^(molde|plano)-/.test(x))) expect(ITEMS.items.some((it) => it.id === id), id).toBe(true);
  });
});

describe('fundir con molde', () => {
  it('sin molde se forja a mano como siempre', () => {
    const c = pj();
    const calc = calcular(disenoDe('espada larga de hierro'), opts(c));
    expect(calc.ok).toBe(true);
    expect(calc.fundicion.posible).toBe(true);
    expect(calc.fundicion.activa).toBe(false);
  });
  it('pedir fundir sin molde: aviso claro, no se puede empezar', () => {
    const c = pj();
    const calc = calcular(disenoDe('espada larga de hierro fundida'), opts(c));
    expect(calc.fundicion.activa).toBe(true);
    expect(calc.ok).toBe(false);
    expect(calc.faltan.join(' ')).toMatch(/molde/i);
  });
  it('con molde: −2 CD, menos horas, etapas de fundición y gasta durabilidad al empezar', () => {
    const c = pj();
    c.equipment.items.push(itemMolde('espada-larga', { mat: 'mineria:hierro' }));
    const mano = calcular(disenoDe('espada larga de hierro'), opts(c));
    const fund = calcular(disenoDe('espada larga de hierro', { fundir: true }), opts(c));
    expect(fund.ok).toBe(true);
    expect(fund.cd).toBe(mano.cd + MOLDES_CFG.fundicion.cd); // sin `saberes` no se cuenta el de «Moldes»
    expect(fund.horas).toBeLessThan(mano.horas);
    expect(fund.etapas.some((e) => e.proceso === 'fundicion')).toBe(true);
    const r = iniciarProyecto(c, { diseno: disenoDe('espada larga de hierro', { fundir: true }), taller: 'alquilado', dia: 1, rango: 0 });
    expect(r.error).toBeUndefined();
    const m = moldesDe(r.character)[0];
    expect(m.dur).toBe(100 - desgasteDe(MOLDES.find((x) => x.id === 'espada-larga')));
    expect(forjaDe(r.character).proyectos[0].molde.id).toBe('espada-larga');
  });
  it('un molde sin durabilidad no sirve hasta repararlo', () => {
    const c = pj();
    const it = itemMolde('daga', { mat: 'cantera:arcilla' });
    it.molde.dur = 0;
    c.equipment.items.push(it);
    const calc = calcular(disenoDe('daga de hierro', { fundir: true }), opts(c));
    expect(calc.ok).toBe(false);
    expect(calc.faltan.join(' ')).toMatch(/durabilidad/);
    const rep = repararMolde(c, { index: c.equipment.items.length - 1, bono: 30, seed: 'x' });
    expect(rep.error).toBeUndefined();
    expect(moldesDe(rep.character)[0].dur).toBe(10);
  });
  it('un molde comprado (sólo ref) empieza nuevo', () => {
    const m = moldeDeItem({ name: 'Molde de daga', quantity: 1, ref: 'molde-daga' });
    expect(m.dur).toBe(m.max);
    expect(m.max).toBe(50);
  });
  it('el molde y el plano sobreviven a guardar la ficha', () => {
    const c = pj();
    c.equipment.items.push(itemMolde('hacha', { mat: 'mineria:mithril' }), itemPlano('plano-molde-placas'));
    c.equipment.items[0].molde.dur = 7;
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(c))));
    const items = doc.character.equipment.items;
    expect(items[0].molde).toEqual({ id: 'hacha', dur: 7, max: 150, mat: 'mineria:mithril' });
    expect(items[1].plano).toEqual({ id: 'plano-molde-placas' });
  });
});

describe('planos y recetas especiales', () => {
  it('lo común no pide plano; lo especial sí', () => {
    const c = pj();
    expect(calcular(disenoDe('molde de daga'), opts(c)).requiere.plano).toBeNull();
    const placas = calcular(disenoDe('molde de placas de armadura'), opts(c));
    expect(placas.ok).toBe(false);
    expect(placas.faltan[0]).toMatch(/plano/i);
    const runa = calcular(nuevoDiseno({ forma: 'hacha-runica-enana' }), opts(c));
    expect(runa.fundicion.obligatoria).toBe(true);
    expect(runa.faltan.join(' ')).toMatch(/plano/i);
  });
  it('estudiar un plano: pide rango, consume el papel y queda aprendido', () => {
    const c = pj();
    c.equipment.items.push(itemPlano('plano-molde-placas'));
    const f = forjaDe(c);
    expect(aprenderPlano(structuredClone(c), forjaDe(c), { index: 0, rangoIndice: 0 }).error).toMatch(/rango/);
    const c2 = structuredClone(c);
    const r = aprenderPlano(c2, f, { index: 0, rangoIndice: 1, dia: 3 });
    expect(r.error).toBeUndefined();
    expect(c2.equipment.items).toHaveLength(0);
    expect(f.planos['plano-molde-placas']).toEqual({ via: 'plano', dia: 3 });
  });
  it('vender el molde no borra el plano aprendido', () => {
    const c = pj();
    c.oficios = { estado: { forja: { planos: { 'plano-molde-placas': { via: 'plano', dia: 1 } } } } };
    expect(planosDe(c).has('plano-molde-placas')).toBe(true);
    expect(calcular(disenoDe('molde de placas de armadura'), opts(c)).faltan.join(' ')).not.toMatch(/plano/i);
  });
});

describe('fabricar un molde y descubrir', () => {
  it('un molde forjado sale como molde con la durabilidad de su material', () => {
    let c = pj({ gp: 500 });
    c.oficios = { bolsas: { cantera: { contenido: { 'granito|comun': 5 } } } };
    const d = nuevoDiseno({ forma: 'molde-daga', materiales: { cuerpo: 'cantera:granito' } });
    const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 0 });
    expect(ini.error).toBeUndefined();
    c = ini.character;
    const p = forjaDe(c).proyectos[0];
    p.estado = 'terminado';
    p.q = [0.2];
    c.oficios.estado.forja.proyectos[0] = p;
    const fin = entregarObra(c, { proyectoId: p.id, dia: 2, rangoIndice: 0, autor: 'Brann' });
    expect(fin.error).toBeUndefined();
    const m = moldeDeItem(fin.item);
    expect(m.id).toBe('daga');
    expect(m.mat).toBe('cantera:granito');
    expect(m.max).toBe(20);
    expect(fin.descubiertos.map((x) => x.tipo)).toContain('variante');
  });
  it('combinación oculta: enseña su plano; la misma variante no se registra dos veces', () => {
    const f = forjaDe(pj());
    const forma = FORMAS.find((x) => x.id === 'hacha-de-batalla');
    const partes = [{ material: { id: 'mineria:hierro-runico', nombre: 'Hierro rúnico' } }, { material: { id: 'lenador:roble', nombre: 'Roble' } }];
    const n1 = registrarDescubrimientos(f, { forma, partes, calidad: 'bueno', dia: 4 });
    expect(n1.map((x) => x.id)).toEqual(['var:hacha-de-batalla:mineria:hierro-runico', 'esp:temple-runico']);
    expect(f.planos['plano-hacha-runica'].via).toBe('descubrimiento');
    expect(registrarDescubrimientos(f, { forma, partes, calidad: 'bueno', dia: 5 })).toEqual([]);
    // Con calidad baja no se descubre lo especial.
    const f2 = forjaDe(pj());
    expect(registrarDescubrimientos(f2, { forma, partes, calidad: 'comun' }).some((x) => x.tipo === 'especial')).toBe(false);
  });
});

describe('intérprete', () => {
  it('errores de tipeo y «fundir»', () => {
    const r = interpretar('espda larga de adamantiun');
    expect(r.forma).toBe('espada-larga');
    expect(r.materiales).toContain('mineria:adamantium');
    expect(interpretar('una espada hecha de hierro').entendido.join(' ')).not.toMatch(/hacha/);
    expect(interpretar('hacha de batalla fundida en molde').fundir).toBe(true);
    expect(interpretar('molde de daga').forma).toBe('molde-daga');
    expect(interpretar('molde de daga').fundir).toBe(false);
  });
});

describe('el DM da moldes y planos', async () => {
  const { concederForja } = await import('../src/domain/oficios/forja/moldes.js');
  it('molde al inventario, plano en papel o enseñado', () => {
    const c = pj();
    const a = concederForja(c, 'molde:celestial', 'jefe del piso 90');
    expect(moldesDe(a.character)[0].id).toBe('celestial');
    expect(a.events[0].text).toMatch(/jefe del piso 90/);
    const b = concederForja(c, 'plano:plano-molde-dragon');
    expect(b.character.equipment.items.at(-1).plano.id).toBe('plano-molde-dragon');
    const s = concederForja(c, 'saber:plano-molde-dragon');
    expect(planosDe(s.character).has('plano-molde-dragon')).toBe(true);
    expect(concederForja(c, 'molde:no-existe').error).toBeTruthy();
  });
});

describe('herramientas de herrero en las tiendas (2.02)', () => {
  it('la Casa de los Oficios, El Yunque y el herrero de la Torre las tienen siempre', async () => {
    const PROF = (await import('../src/data/shop/professions.json')).default;
    const ids = (id) => SHOPS.shops.find((s) => s.id === id).assortment.flatMap((g) => g.ids ?? []);
    expect(ids('casa-oficios')).toContain('herr-herrero');
    expect(ids('yunque')).toContain('herr-herrero');
    const herrero = (PROF.professions ?? PROF).find((p) => p.id === 'herrero');
    expect(herrero.assortment.flatMap((g) => g.ids ?? [])).toContain('herr-herrero');
  });
});
