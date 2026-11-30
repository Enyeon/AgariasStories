// AgSt 1.64: Forja fase 4 — aprobación del DM, ajustes del mundo, venta de obras y efectos de objetos mágicos del catálogo.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld } from '../src/domain/shop/simulation.js';
import { solicitarEfecto, resolverEfecto, ajustarForja, ajustesForja, aprobacionDe, firmaOtros } from '../src/domain/shop/forja-dm.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { iniciarProyecto, entregarObra } from '../src/domain/oficios/forja/proyecto.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { obrasEnInventario, ofertaObra, venderObra, regatearObra, compradorDelDia } from '../src/domain/oficios/forja/venta.js';
import { itemEffectSources } from '../src/domain/proficiencies.js';

function pj(gp = 500) {
  const c = createCharacter();
  c.identity.name = 'Brann';
  c.race.key = 'Enano de las Colinas';
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  return c;
}
const world = () => createWorld(buildShopContext({ world: 'agarias' }), { seed: 'agst164', warmupDays: 0 });
const otros = [{ texto: 'Canta cuando hay oro cerca', rareza: 'poco-comun', via: 'magia' }];

describe('Efectos inventados: los aprueba el DM', () => {
  it('pedir, aprobar fijando la rareza, y forjar con esa rareza', () => {
    let w = world();
    expect(aprobacionDe(w.forja, { charId: 'a', disenoId: 'd1', otros }).estado).toBe('falta');
    const s = solicitarEfecto(w, { charId: 'a', charName: 'Brann', disenoId: 'd1', nombre: 'Anillo cantor', otros });
    w = s.world;
    expect(aprobacionDe(w.forja, { charId: 'a', disenoId: 'd1', otros }).estado).toBe('pendiente');
    expect(solicitarEfecto(w, { charId: 'a', disenoId: 'd1', otros }).error).toMatch(/espera/);
    const id = w.forja.solicitudes[0].id;
    expect(resolverEfecto(w, { id, aprobar: true, isDm: false }).error).toMatch(/DM/);
    w = resolverEfecto(w, { id, aprobar: true, rarezas: ['raro'], nota: 'Sólo oro, no plata.', isDm: true }).world;
    const apr = aprobacionDe(w.forja, { charId: 'a', disenoId: 'd1', otros });
    expect(apr).toMatchObject({ estado: 'aprobada', solicitud: { rarezas: ['raro'], nota: 'Sólo oro, no plata.' } });
    // Si el efecto cambia, hace falta otra aprobación.
    expect(aprobacionDe(w.forja, { charId: 'a', disenoId: 'd1', otros: [{ ...otros[0], texto: 'Otra cosa' }] }).estado).toBe('falta');
    expect(firmaOtros(otros)).toBe(firmaOtros([{ ...otros[0], rareza: 'raro' }])); // la rareza no cambia la huella

    const d = nuevoDiseno({ forma: 'anillo', otros, fuente: 'tercero' });
    const c = pj(10000);
    expect(iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 0 }).error).toMatch(/DM/);
    const r = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 0, aprobacion: { rarezas: apr.solicitud.rarezas } });
    expect(r.error).toBeUndefined();
    expect(forjaDe(r.character).proyectos[0].diseno.otros[0].rareza).toBe('raro');
  });

  it('ajustes del DM: alquiler y ritmo del trabajo', () => {
    let w = world();
    expect(ajustesForja(w)).toEqual({ alquilerCp: 200, tiempo: 1 });
    expect(ajustarForja(w, { alquilerCp: 50, tiempo: 2, isDm: false }).error).toBeTruthy();
    w = ajustarForja(w, { alquilerCp: 50, tiempo: 2, isDm: true }).world;
    expect(ajustesForja(w)).toEqual({ alquilerCp: 50, tiempo: 2 });
    const d = nuevoDiseno({ forma: 'espada-larga' });
    expect(calcular(d, { rango: 2, tiempo: 2 }).horas).toBeGreaterThan(calcular(d, { rango: 2 }).horas * 1.8);
    const r = iniciarProyecto(pj(), { diseno: d, taller: 'alquilado', dia: 1, rango: 0, ajustes: ajustesForja(w) });
    expect(forjaDe(r.character).proyectos[0].alquilerCp).toBe(50);
  });
});

describe('Vender obras', () => {
  function conObra(valorManual = null) {
    let c = pj(500);
    c = iniciarProyecto(c, { diseno: nuevoDiseno({ forma: 'cuchillo' }), taller: 'alquilado', dia: 1, rango: 0 }).character;
    const f = c.oficios.estado.forja;
    f.proyectos[0].estado = 'terminado';
    f.proyectos[0].etapa = f.proyectos[0].calc.etapas.length;
    f.proyectos[0].q = [0];
    return entregarObra(c, { proyectoId: f.proyectos[0].id, valorCp: valorManual, dia: 2, rangoIndice: 0 }).character;
  }
  it('el comprador paga el 60 % del valor sugerido (no del escrito a mano), ±5 %', () => {
    const c = conObra(999999);
    const [o] = obrasEnInventario(c);
    expect(o.item.valueCp).toBe(999999);
    expect(o.baseCp).toBeLessThan(10000);
    const comp = compradorDelDia('forja', 'a', 2);
    const { unidadCp, mult } = ofertaObra(o, comp);
    expect(Math.abs(mult - 1)).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(unidadCp).toBe(Math.round(o.baseCp * 0.6 * mult));
    const v = venderObra(c, { index: o.index, qty: 1, comprador: comp, dia: 2 });
    expect(v.cp).toBe(unidadCp);
    expect(obrasEnInventario(v.character)).toHaveLength(0);
  });
  it('regatear: una vez al día', () => {
    const c = conObra();
    const comp = compradorDelDia('forja', 'a', 3);
    const r = regatearObra(c, { comprador: comp, bono: 5, dia: 3 });
    expect(r.error).toBeUndefined();
    expect(regatearObra(r.character, { comprador: comp, bono: 5, dia: 3 }).error).toMatch(/Hoy ya/);
    expect(regatearObra(r.character, { comprador: comp, bono: 5, dia: 4 }).error).toBeUndefined();
  });
});

describe('Efectos de objetos mágicos del catálogo y bono a la CA', () => {
  it('Anillo de protección: +1 CA y salvaciones, sólo sintonizado', () => {
    const c = pj();
    c.equipment.items = [{ name: 'Anillo de protección', quantity: 1, notes: '', ref: 'anillo-proteccion', equipped: true }];
    expect(itemEffectSources(c)).toHaveLength(0);
    c.equipment.items[0].attuned = true;
    expect(computeSheet(c).acBonus).toBe(1);
    c.equipment.items.push({ name: 'Armadura +1', quantity: 1, notes: '', ref: 'armadura-mas-1', equipped: true });
    expect(computeSheet(c).acBonus).toBe(2);
  });
  it('una armadura Obra maestra lleva su +1 a la CA', () => {
    let c = pj(100000);
    c = iniciarProyecto(c, { diseno: nuevoDiseno({ forma: 'armadura-cuero' }), taller: 'alquilado', dia: 1, rango: 0 }).character;
    const p = c.oficios.estado.forja.proyectos[0];
    Object.assign(p, { estado: 'terminado', etapa: p.calc.etapas.length, q: p.calc.etapas.map(() => 3), clave20: true, matQ: 2 });
    const r = entregarObra(c, { proyectoId: p.id, dia: 9, rangoIndice: 4 });
    expect(r.calidad.id).toBe('obra-maestra');
    expect(r.item.effects).toContainEqual({ type: 'bono', target: 'ca', value: 1 });
  });
});
