// AgSt 1.87: Alquimista, fase E3 — Biomancia (crear vida) y sangre y partes de la Caza.
import { describe, it, expect } from 'vitest';
import { createCharacter, createCompanion } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { normalizeCompanion } from '../src/domain/validation.js';
import { validateContent } from '../src/content/schema.js';
import { creatureBlock } from '../src/domain/companions.js';
import { DEF as CAZA, presa } from '../src/domain/oficios/caza/datos.js';
import { perfilCaza } from '../src/domain/oficios/caza/perfil.js';
import { nuevaSalida, accionCaceria } from '../src/domain/oficios/caza/caceria.js';
import { DEF_ALQUIMIA, esenciasDe, ingredientesDe } from '../src/domain/oficios/alquimia/datos.js';
import { perfilAlquimia } from '../src/domain/oficios/alquimia/perfil.js';
import { extraer } from '../src/domain/oficios/alquimia/acciones.js';
import { BIO, especieBio, recursoBio, botinBio, recursoVital, partesDe, vitalesDe, disenar, crear, criaturaHomebrew, vinculoDe } from '../src/domain/oficios/alquimia/biomancia.js';
import * as dm from '../src/domain/shop/alquimia-dm.js';

const pj = ({ xp = 900, bolsas = {} } = {}) => {
  const c = createCharacter();
  c.abilities.inteligencia = 18;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.items = [{ name: 'Suministros de alquimista', quantity: 1 }];
  c.oficios = { maestria: { alquimia: { xp } }, bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, contenido]) => [o, { contenido }])) };
  return c;
};
const perfil = (c) => perfilAlquimia(c, computeSheet(c));
const buscar = (fn, pred) => { for (let i = 0; i < 5000; i += 1) { const r = fn(`s${i}`); if (pred(r)) return r; } throw new Error('no encontrado'); };
const LOBO = { cabeza: 'lobo', torso: 'lobo', patas: 'lobo' };

describe('sangre y partes de la Caza', () => {
  it('todas las presas de la tabla tienen ficha biológica; las de la Torre usan plantilla', () => {
    for (const id of ['conejo', 'perdiz', 'zorro', 'ciervo', 'jabali', 'lobo', 'alce', 'lince', 'oso', 'cabra', 'huargo', 'grifo-joven', 'osolechuza', 'ankheg', 'bisonte', 'wyvern', 'basilisco', 'mamut']) {
      const e = especieBio(id);
      expect(e, id).toBeTruthy();
      expect(e.car).toHaveLength(6);
      expect(Object.keys(e.partes)).toEqual(expect.arrayContaining(['cabeza', 'torso', 'patas']));
      expect(e.vital.length).toBeGreaterThanOrEqual(3);
    }
    const atlas = especieBio('p1-ciervo-rojo');
    expect(atlas).toMatchObject({ nombre: presa('p1-ciervo-rojo').nombre });
    expect(especieBio('nada')).toBeNull();
  });
  it('recursos con nombre en la bolsa de Caza', () => {
    expect(CAZA.nombreDe('sangre-lobo')).toBe('Sangre de lobo');
    expect(CAZA.nombreDe('parte-alas-wyvern')).toBe('Alas de wyvern');
    expect(CAZA.categoriaDe('sangre-lobo')).toBe('biomasa');
    expect(recursoBio('parte-alas-lobo')).toBeNull(); // el lobo no tiene alas
    expect(CAZA.valorCp('sangre-mamut')).toBeGreaterThan(CAZA.valorCp('sangre-conejo'));
  });
  it('cada presa abatida deja su sangre y una parte (cada vez otra)', () => {
    expect(botinBio('lobo', 0)).toEqual(['sangre-lobo', 'parte-cabeza-lobo']);
    expect(botinBio('lobo', 1)).toEqual(['sangre-lobo', 'parte-torso-lobo']);
    const c = createCharacter();
    c.abilities.fuerza = 16;
    const p = perfilCaza(c, computeSheet(c));
    let { escena } = nuevaSalida({ modo: 'caceria', zonaId: 'II', seed: 'bio', dia: 1 });
    for (let i = 0; i < 30 && !escena.lotes.some((l) => /^sangre-/.test(l.recurso)); i += 1) escena = accionCaceria(escena, escena.presa ? 'abatir' : 'rastrear', p).escena;
    const sangre = escena.lotes.find((l) => /^sangre-/.test(l.recurso));
    expect(sangre).toBeTruthy();
    expect(escena.lotes.some((l) => /^parte-/.test(l.recurso))).toBe(true);
  });
});

describe('esencias vitales', () => {
  it('la sangre da vida y vigor; su esencia vital se extrae aparte (CD +4)', () => {
    expect(esenciasDe('caza', 'sangre-lobo')).toEqual(['vida', 'vigor']);
    const c = pj({ bolsas: { caza: { 'sangre-lobo|comun': 1, 'parte-torso-lobo|comun': 1 } } });
    expect(ingredientesDe(c)[0]).toMatchObject({ recurso: 'sangre-lobo', vital: 'lobo' });
    const p = perfil(c);
    const r = buscar((s) => extraer({ pj: p, oficio: 'caza', recurso: 'sangre-lobo', calidad: 'comun', esencia: 'vital', seed: s }), (x) => x.lote && x.tirada.exito && x.tirada.margen < 5 && x.tirada.natural !== 20);
    expect(r.cd).toBe(extraer({ pj: p, oficio: 'caza', recurso: 'sangre-lobo', calidad: 'comun', esencia: 'vida', seed: 'x' }).cd + BIO.cdVital);
    expect(r.lote).toEqual({ recurso: 'vital-lobo', calidad: 'comun', n: 1 });
    expect(DEF_ALQUIMIA.nombreDe('vital-lobo')).toBe('Esencia de lobo');
    expect(recursoVital('vital-lobo').categoria).toBe('vital');
    expect(extraer({ pj: p, oficio: 'recolector', recurso: 'llanten', calidad: 'comun', esencia: 'vital', seed: 'x' }).error).toBeTruthy();
    const conTodo = pj({ bolsas: { caza: { 'parte-torso-lobo|fina': 2 }, alquimia: { 'vital-lobo|comun': 1, 'frasco-vida|comun': 1 } } });
    expect(partesDe(conTodo)).toEqual([{ recurso: 'parte-torso-lobo', presa: 'lobo', hueco: 'torso', calidad: 'fina', n: 2, nombre: 'Torso de lobo' }]);
    expect(vitalesDe(conTodo).map((v) => v.recurso)).toEqual(['vital-lobo']);
  });
});

describe('diseño', () => {
  it('pide cabeza, torso, patas y una esencia vital', () => {
    expect(disenar({}, 3).errores.length).toBeGreaterThan(1);
    const d = disenar({ partes: LOBO, vitales: ['lobo'] }, 3);
    expect(d.errores).toEqual([]);
    expect(d.base).toEqual(especieBio('lobo').car);
    expect(d.inestabilidad).toBe(0);
    expect(d.cd).toBe(BIO.cdBase);
    expect(d.vel).toMatch(/50 pies \(10 casillas\)/); // patas de lobo: +10
  });
  it('quimera: el torso pesa el doble, las alas dan vuelo, lo exótico desestabiliza', () => {
    const d = disenar({ partes: { cabeza: 'zorro', torso: 'lobo', patas: 'ciervo', alas: 'wyvern', cola: 'wyvern' }, vitales: ['lobo'] }, 3);
    expect(d.vel).toMatch(/volar 80 pies/);
    expect(d.inestabilidad).toBeGreaterThanOrEqual(3 + 4); // 4 especies + 2 partes exóticas
    expect(d.rasgos.some((x) => /Aguijón/.test(x.t))).toBe(true);
    // Fuerza: (12×2 + 6 + 11 + 19×0,5 + 19×0,5) / 5
    expect(d.base[0]).toBe(Math.round((12 * 2 + 6 + 11 + 9.5 + 9.5) / 5));
  });
  it('tope de VD por rango y número de esencias vitales', () => {
    expect(disenar({ partes: { cabeza: 'oso', torso: 'oso', patas: 'oso' }, vitales: ['oso'] }, 3).sobreTope).toBe(true); // Experto: 1/4
    expect(disenar({ partes: { cabeza: 'oso', torso: 'oso', patas: 'oso' }, vitales: ['oso'] }, 4).sobreTope).toBe(false); // Maestro: 1
    expect(disenar({ partes: LOBO, vitales: ['lobo', 'zorro'] }, 3).errores.join()).toMatch(/hasta 1/);
    expect(disenar({ partes: LOBO, vitales: ['lobo', 'zorro'] }, 4).errores).toEqual([]);
  });
});

describe('crear', () => {
  const d = disenar({ partes: LOBO, vitales: ['lobo'] }, 3);
  const p = perfil(pj());
  it('sólo desde Experto', () => {
    expect(crear({ pj: perfil(pj({ xp: 400 })), diseno: d, seed: 'x' }).error).toMatch(/Experto/);
  });
  it('éxito: nace mansa, con habilidades del repertorio', () => {
    const r = buscar((s) => crear({ pj: p, diseno: d, nombre: 'Colmillo', seed: s }), (x) => x.resultado === 'nacida' && x.tirada.margen >= 9);
    expect(r.bloque.nombre).toBe('Colmillo');
    expect(r.potencia).toBeGreaterThanOrEqual(3);
    expect(r.bloque.hostil).toBe(false);
    for (const v of Object.values(r.bloque.abilities)) expect(v).toBeGreaterThanOrEqual(1);
    const nombres = especieBio('lobo').vital.map((x) => x.n);
    expect([...r.bloque.rasgos, ...r.bloque.acciones].filter((x) => nombres.includes(x.n))).toHaveLength(r.potencia);
  });
  it('fallo por poco: no nace; por mucho: abominación', () => {
    const flojo = { ...p, B: -2 };
    expect(buscar((s) => crear({ pj: flojo, diseno: d, seed: s }), (x) => x.resultado === 'fallida').bloque).toBeUndefined();
    const ab = buscar((s) => crear({ pj: flojo, diseno: d, nombre: 'X', seed: s }), (x) => x.resultado === 'abominacion');
    expect(ab.bloque.hostil).toBe(true);
    const casi = buscar((s) => crear({ pj: p, diseno: d, seed: s }), (x) => x.resultado === 'nacida' && x.tirada.margen < 3 && x.tirada.natural !== 20);
    expect(casi.defecto).toBeTruthy();
    expect(casi.bloque.rasgos.some((x) => /^Defecto/.test(x.n))).toBe(true);
  });
  it('el bloque se guarda como Homebrew y como vínculo', () => {
    const r = buscar((s) => crear({ pj: p, diseno: d, nombre: 'Colmillo', seed: s }), (x) => x.resultado === 'nacida');
    const hb = validateContent('criatura', criaturaHomebrew(r.bloque, { creador: 'Ana' }));
    expect(hb.errors).toEqual([]);
    expect(hb.item.source).toBe('Biomancia');
    expect(validateContent('criatura', criaturaHomebrew(r.bloque, { enemigo: true })).item.source).toBe('Biomancia · Enemigo');
    const v = normalizeCompanion(createCompanion(vinculoDe(r.bloque, { ref: 'hb:nada:criatura:x' })));
    expect(v.custom.hpMax).toBe(r.bloque.pg);
    // Sin el Homebrew cargado, se ve la copia del bloque.
    const b = creatureBlock(v, pj());
    expect(b.missing).toBeUndefined();
    expect(b.hpMax).toBe(r.bloque.pg);
  });
});

describe('el DM en la Biomancia', () => {
  const w0 = () => ({ day: 5, alquimia: {} });
  const base = { id: 'bio-abc123', charId: 'a', charName: 'Ana', dia: 5, nombre: 'Colmillo', partes: LOBO, vitales: ['lobo'], resumen: { cd: 16 } };
  it('empieza desactivada; sólo el DM la activa', () => {
    expect(dm.biomanciaDe(w0()).activa).toBe(false);
    expect(dm.proponerProyecto(w0(), base).error).toMatch(/no está activada/);
    expect(dm.activarBiomancia(w0(), { activa: true, isDm: false }).error).toBeTruthy();
    expect(dm.biomanciaDe(dm.activarBiomancia(w0(), { activa: true, isDm: true }).world).activa).toBe(true);
  });
  it('propuesta → aprobada → gestando → revisión → lista → vinculada', () => {
    let w = dm.activarBiomancia(w0(), { activa: true, isDm: true }).world;
    w = dm.proponerProyecto(w, base).world;
    expect(dm.biomanciaPendientes(w)).toHaveLength(1);
    expect(dm.comenzarProyecto(w, { id: base.id, charId: 'a' }).error).toMatch(/no lo aprobó/);
    w = dm.resolverProyecto(w, { id: base.id, aprobar: true, nota: 'Adelante', isDm: true }).world;
    expect(dm.comenzarProyecto(w, { id: base.id, charId: 'b' }).error).toMatch(/no es tuyo/);
    w = dm.comenzarProyecto(w, { id: base.id, charId: 'a', resultado: { resultado: 'nacida', bloque: { nombre: 'Colmillo' } }, listo: 9 }).world;
    expect(dm.nacerProyecto(w, { id: base.id, charId: 'a', dia: 8 }).error).toMatch(/día 9/);
    w = dm.nacerProyecto(w, { id: base.id, charId: 'a', dia: 9 }).world;
    expect(dm.biomanciaDe(w).proyectos[0].estado).toBe('revision');
    expect(dm.revisarProyecto(w, { id: base.id, aprobar: true, isDm: true }).error).toMatch(/Homebrew/);
    w = dm.revisarProyecto(w, { id: base.id, aprobar: true, ref: 'hb:camp:criatura:x1', isDm: true }).world;
    expect(dm.biomanciaDe(w).proyectos[0]).toMatchObject({ estado: 'lista', ref: 'hb:camp:criatura:x1' });
    w = dm.recibirProyecto(w, { id: base.id, charId: 'a' }).world;
    expect(dm.biomanciaDe(w).proyectos[0].estado).toBe('vinculada');
  });
  it('abominación: el DM la guarda como enemigo o la descarta', () => {
    let w = dm.activarBiomancia(w0(), { activa: true, isDm: true }).world;
    w = dm.proponerProyecto(w, base).world;
    w = dm.resolverProyecto(w, { id: base.id, aprobar: true, isDm: true }).world;
    w = dm.comenzarProyecto(w, { id: base.id, charId: 'a', resultado: { resultado: 'abominacion', bloque: { nombre: 'Cosa' } }, listo: 5 }).world;
    w = dm.nacerProyecto(w, { id: base.id, charId: 'a', dia: 5 }).world;
    expect(dm.biomanciaDe(w).proyectos[0].estado).toBe('abominacion');
    expect(dm.decidirAbominacion(w, { id: base.id, guardar: true, ref: 'hb:c:criatura:e', isDm: true }).world.alquimia.biomancia.proyectos[0].estado).toBe('enemigo');
    expect(dm.decidirAbominacion(w, { id: base.id, guardar: false, isDm: true }).world.alquimia.biomancia.proyectos[0].estado).toBe('descartada');
  });
});

describe('Biomante', () => {
  it('tira con ventaja al crear', () => {
    const p = perfilAlquimia(pj(), computeSheet(pj()));
    const d = disenar({ partes: LOBO, vitales: ['lobo'] }, 3);
    const r = crear({ pj: { ...p, efectos: { ...p.efectos, biomancia: true } }, diseno: d, seed: 'x' });
    expect(r.tirada.modo).toBe('ventaja');
  });
});
