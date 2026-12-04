// AgSt 1.89: Alquimista, fase E4 — mutágenos (temporales) e injertos (permanentes).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { normalizeEffect } from '../src/domain/effects.js';
import { recetaDe, RECETAS } from '../src/domain/oficios/alquimia/datos.js';
import { perfilAlquimia } from '../src/domain/oficios/alquimia/perfil.js';
import { elegirFrascos, recetaDeMezcla } from '../src/domain/oficios/alquimia/acciones.js';
import { MOD, INJERTOS, SECUNDARIOS, injertoDe, disenarInjerto, realizarInjerto, secundarioAzar, rasgoInjerto } from '../src/domain/oficios/alquimia/modificar.js';
import * as dm from '../src/domain/shop/alquimia-dm.js';

const pj = (xp = 1600) => {
  const c = createCharacter();
  c.abilities.inteligencia = 18;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.items = [{ name: 'Suministros de alquimista', quantity: 1 }];
  c.oficios = { maestria: { alquimia: { xp } } };
  return c;
};
const perfil = (c) => perfilAlquimia(c, computeSheet(c));
const buscar = (fn, pred) => { for (let i = 0; i < 4000; i += 1) { const r = fn(`s${i}`); if (pred(r)) return r; } throw new Error('no encontrado'); };

describe('mutágenos', () => {
  const muts = RECETAS.filter((r) => r.familia === 'mutageno');
  it('seis recetas de Experto que piden una esencia vital', () => {
    expect(muts).toHaveLength(6);
    for (const r of muts) expect(r).toMatchObject({ rango: 3, vital: 1 });
    expect(recetaDeMezcla(['vida', 'frio']).id).toBe('branquias');
  });
  it('la tanda usa una esencia vital por dosis, la más pura primero', () => {
    const r = recetaDe('branquias');
    const sin = elegirFrascos({ 'frasco-frio|comun': 2, 'frasco-vida|comun': 2 }, r, 2);
    expect(sin.faltan).toEqual(['vital']);
    const con = elegirFrascos({ 'frasco-frio|comun': 2, 'frasco-vida|comun': 2, 'vital-lobo|comun': 1, 'vital-oso|excepcional': 1 }, r, 2);
    expect(con.faltan).toEqual([]);
    expect(con.usos).toEqual(expect.arrayContaining([{ recurso: 'vital-oso', calidad: 'excepcional', n: 1 }, { recurso: 'vital-lobo', calidad: 'comun', n: 1 }]));
  });
});

describe('injertos', () => {
  it('datos: efectos válidos y huecos que existen', () => {
    for (const x of INJERTOS) for (const e of x.efectos) expect(normalizeEffect(e), x.id).toEqual(e);
    for (const s of SECUNDARIOS) for (const e of s.efectos) expect(normalizeEffect(e), s.n).toEqual(e);
  });
  it('diseño: rango, parte del hueco y esencia vital', () => {
    expect(disenarInjerto({ injerto: 'patas-corredor', parte: 'lobo', vital: 'lobo' }, 3).errores.join()).toMatch(/Maestro/);
    expect(disenarInjerto({ injerto: 'alas-injertadas', parte: 'lobo', vital: 'lobo' }, 5).errores.join()).toMatch(/alas/);
    const d = disenarInjerto({ injerto: 'patas-corredor', parte: 'lobo', vital: 'lobo' }, 4);
    expect(d).toMatchObject({ errores: [], cd: MOD.cdBase, nombre: 'Patas de corredor (lobo)' });
    expect(disenarInjerto({ injerto: 'alas-injertadas', parte: 'wyvern', vital: 'lobo' }, 5).cd).toBe(MOD.cdBase + MOD.cdPorRango + MOD.cdExotico);
  });
  it('realizar: éxito, fallo y rechazo (daño sólo si es propio)', () => {
    const p = perfil(pj());
    const d = disenarInjerto({ injerto: 'piel-escamosa', parte: 'lobo', vital: 'lobo' }, 4);
    expect(realizarInjerto({ pj: perfil(pj(900)), diseno: d, seed: 'x' }).error).toMatch(/Maestro/);
    expect(buscar((s) => realizarInjerto({ pj: p, diseno: d, seed: s }), (r) => r.exito).dano).toBe(0);
    const rech = buscar((s) => realizarInjerto({ pj: { ...p, B: -3 }, diseno: d, seed: s, propio: true }), (r) => r.rechazo);
    expect(rech.exito).toBe(false);
    expect(rech.dano).toBeGreaterThanOrEqual(2);
  });
  it('el rasgo suma los efectos del injerto y del secundario, y la ficha los aplica', () => {
    const sec = SECUNDARIOS.find((s) => s.n === 'Dolores');
    const t = rasgoInjerto({ nombre: 'Piel escamosa (lobo)', texto: injertoDe('piel-escamosa').texto, efectos: injertoDe('piel-escamosa').efectos, secundario: sec, autor: 'Ana' });
    expect(t.name).toBe('Injerto: Piel escamosa (lobo)');
    expect(t.effects).toEqual([{ type: 'bono', target: 'ca', value: 1 }, { type: 'bono', target: 'iniciativa', value: -1 }]);
    const c = pj();
    const antes = computeSheet(c);
    c.traits = [t];
    const despues = computeSheet(normalizeCharacter(c).character);
    expect(despues.acBonus).toBe(antes.acBonus + 1);
    expect(despues.initiative).toBe(antes.initiative - 1);
    expect(secundarioAzar('a')).toEqual(secundarioAzar('a'));
  });
});

describe('el flujo con el DM y el consentimiento', () => {
  const activo = () => dm.activarBiomancia({ day: 3, alquimia: {} }, { activa: true, isDm: true }).world;
  const base = { id: 'inj-abc123', charId: 'a', charName: 'Ana', injerto: 'patas-corredor', parte: 'lobo', vital: 'lobo', nombre: 'Patas de corredor (lobo)', texto: 'x', cd: 15, secundario: SECUNDARIOS[0] };
  it('a sí mismo: DM → hacer → aplicado', () => {
    expect(dm.proponerInjerto({ day: 1, alquimia: {} }, { ...base, objetivo: { tipo: 'yo' } }).error).toMatch(/no está activada/);
    let w = dm.proponerInjerto(activo(), { ...base, objetivo: { tipo: 'yo' } }).world;
    expect(dm.injertosDe(w)[0].estado).toBe('propuesta');
    expect(dm.biomanciaPendientes(w)).toHaveLength(1);
    w = dm.resolverInjerto(w, { id: base.id, aprobar: true, secundario: SECUNDARIOS[2], isDm: true }).world;
    expect(dm.injertosDe(w)[0].secundario.n).toBe(SECUNDARIOS[2].n);
    w = dm.realizarInjertoMundo(w, { id: base.id, charId: 'a', exito: true, aplicado: true }).world;
    expect(dm.injertosDe(w)[0].estado).toBe('aplicada');
  });
  it('a otro PJ: oferta → acepta → DM → hecho → lo recibe', () => {
    let w = dm.proponerInjerto(activo(), { ...base, objetivo: { tipo: 'otro', nombre: 'Bruno' } }).world;
    expect(dm.injertosDe(w)[0].estado).toBe('oferta');
    expect(dm.aceptarInjerto(w, { id: base.id, charId: 'a' }).error).toMatch(/propia/);
    w = dm.aceptarInjerto(w, { id: base.id, charId: 'b', charName: 'Bruno' }).world;
    expect(dm.injertosDe(w)[0]).toMatchObject({ estado: 'propuesta', targetCharId: 'b' });
    w = dm.resolverInjerto(w, { id: base.id, aprobar: true, isDm: true }).world;
    w = dm.realizarInjertoMundo(w, { id: base.id, charId: 'a', exito: true }).world;
    expect(dm.injertosDe(w)[0].estado).toBe('hecha');
    expect(dm.recibirInjerto(w, { id: base.id, charId: 'c' }).error).toMatch(/no es para ti/);
    expect(dm.injertosDe(dm.recibirInjerto(w, { id: base.id, charId: 'b' }).world)[0].estado).toBe('aplicada');
  });
  it('retirar y fallar', () => {
    let w = dm.proponerInjerto(activo(), { ...base, objetivo: { tipo: 'yo' } }).world;
    expect(dm.injertosDe(dm.retirarInjerto(w, { id: base.id, charId: 'a' }).world)[0].estado).toBe('retirada');
    w = dm.resolverInjerto(w, { id: base.id, aprobar: true, isDm: true }).world;
    expect(dm.injertosDe(dm.realizarInjertoMundo(w, { id: base.id, charId: 'a', exito: false }).world)[0].estado).toBe('fallida');
  });
});
