import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { mergeCharacters } from '../src/domain/merge.js';
import { casillas, guardar, usadas, cabe } from '../src/domain/oficios/core/bolsas.js';
import { rangoDe, RANGOS } from '../src/domain/oficios/core/maestria.js';
import { compradorDelDia, multiplicador, LIMITE } from '../src/domain/oficios/core/compradores.js';
import { aplicarRecompensa, venderLotes, pasarAlInventario, bolsaDe } from '../src/domain/oficios/core/recompensas.js';
import { DEF, ESTRATOS, valorCp } from '../src/domain/oficios/mineria/datos.js';
import { perfilMinero, herramientaDe } from '../src/domain/oficios/mineria/perfil.js';
import { prospectar, actuar, acciones, resultado, aplicarAPisos, retomar, pisoDe } from '../src/domain/oficios/mineria/veta.js';
import { minarRapido, eficiencia } from '../src/domain/oficios/mineria/jornada.js';

const brakka = () => {
  const c = createCharacter();
  c.identity.name = 'Brakka';
  c.race.key = 'Enano de las Montañas';
  c.abilities.fuerza = 16; // +3
  c.abilities.constitucion = 14;
  c.levels = [{ classKey: 'guerrero', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.notes.proficiencies = 'Herramientas de minero';
  c.equipment.items.push({ name: 'Pico de calidad', quantity: 1, notes: '', ref: 'pico-calidad' });
  c.equipment.coins.gp = 10;
  return c;
};
const pjDe = (c) => perfilMinero(c, computeSheet(c));

describe('Oficios · bolsas con apilado automático', () => {
  it('las casillas se calculan: 145 de hierro (pila de 20) son 7 llenas + 1 de 5', () => {
    const cas = casillas({ 'hierro|comun': 145 }, DEF);
    expect(cas).toHaveLength(8);
    expect(cas.slice(0, 7).every((x) => x.n === 20)).toBe(true);
    expect(cas[7].n).toBe(5);
  });

  it('completa primero la pila incompleta y separa por calidad; lo más valioso entra primero', () => {
    let c = { 'hierro|comun': 32 };
    const g = guardar(c, [{ recurso: 'hierro', calidad: 'comun', n: 8 }, { recurso: 'plata', calidad: 'fina', n: 3 }], DEF, 10);
    expect(g.contenido).toEqual({ 'hierro|comun': 40, 'plata|fina': 3 });
    expect(usadas(g.contenido, DEF)).toBe(3);
    // Bolsa de 2 casillas: la plata (más valiosa) entra; el hierro sobra.
    c = {};
    const g2 = guardar(c, [{ recurso: 'hierro', calidad: 'comun', n: 50 }, { recurso: 'mithril', calidad: 'comun', n: 3 }], DEF, 2);
    expect(g2.guardado).toEqual(expect.arrayContaining([{ recurso: 'mithril', calidad: 'comun', n: 3 }, { recurso: 'hierro', calidad: 'comun', n: 20 }]));
    expect(g2.sobrante).toEqual([{ recurso: 'hierro', calidad: 'comun', n: 30 }]);
    expect(cabe(g2.contenido, DEF, 2, 'mithril', 'comun')).toBe(2);
  });
});

describe('Oficios · maestría y compradores', () => {
  it('siete rangos de Novato a Leyenda, cada vez más caros', () => {
    expect(RANGOS.map((r) => r.nombre)).toEqual(['Novato', 'Aprendiz', 'Oficial', 'Experto', 'Maestro', 'Gran Maestro', 'Leyenda']);
    expect(rangoDe(0).nombre).toBe('Novato');
    expect(rangoDe(400)).toMatchObject({ nombre: 'Oficial', bono: 1, especialidades: 1 });
    expect(rangoDe(9000)).toMatchObject({ nombre: 'Leyenda', bono: 3, especialidades: 3, progreso: 1 });
    for (let i = 2; i < RANGOS.length; i++) expect(RANGOS[i].xp - RANGOS[i - 1].xp).toBeGreaterThan(RANGOS[i - 1].xp - (RANGOS[i - 2]?.xp ?? 0));
  });

  it('cada día un comprador distinto, el mismo durante el día, y nunca más de un 5 % arriba o abajo', () => {
    const a = compradorDelDia('mineria', 'pj1', 3);
    expect(compradorDelDia('mineria', 'pj1', 3)).toEqual(a);
    const semana = new Set(Array.from({ length: 10 }, (_, i) => compradorDelDia('mineria', 'pj1', i + 1).nombre));
    expect(semana.size).toBeGreaterThan(5);
    for (let d = 1; d < 60; d += 1) {
      const b = compradorDelDia('mineria', 'pjX', d);
      for (const cal of ['pobre', 'comun', 'fina', 'excepcional']) {
        const m = multiplicador(b, { categoria: 'rareza', calidad: cal }, 0.05);
        expect(Math.abs(m - 1)).toBeLessThanOrEqual(LIMITE + 1e-9);
      }
    }
  });
});

describe('Minería · el PJ real participa', () => {
  it('B = mejor de FUE/CON + BC si es competente; prospección y afinidad de enano; pico del inventario', () => {
    const c = brakka();
    const pj = pjDe(c);
    // Fuerza (con el +2 racial del enano) + BC 2 por las herramientas de minero.
    // Oficio de origen (herramientas de minero): BC y un rango más (Aprendiz, +1).
    expect(pj.origen).toBeTruthy();
    expect(pj.rango.nombre).toBe('Aprendiz');
    expect(pj.B).toBe(computeSheet(c).scores.fuerza.modifier + 2 + 1);
    expect(pj.herramienta).toMatchObject({ id: 'pico-calidad', bono: 1, dureza: 4 });
    expect(pj.ventajaLeer).toBe(true);
    expect(pj.afinidades[0].nombre).toBe('Conocimiento de la piedra');
    expect(eficiencia(pj)).toBeCloseTo(0.5 + 0.1 * pj.B + 0.1);
    const sin = brakka();
    sin.equipment.items = [];
    expect(herramientaDe(sin).id).toBe('improvisada');
  });
});

describe('Minería · la Veta', () => {
  it('prospectar, elegir y excavar hasta el final sin romper invariantes; los pisos recuerdan el frente', () => {
    const c = brakka();
    const pj = pjDe(c);
    const p = prospectar({ estado: {}, pj, estratoId: 'II', piso: 7, seedPj: 'pj1', dia: 1 });
    expect(p.error).toBeUndefined();
    expect(p.escena.frentes.length).toBeGreaterThanOrEqual(1);
    expect(p.estado.pisos[7].descubiertas).toBe(p.escena.frentes.length);
    let e = actuar({ ...p.escena }, 'retirarse', pj); // en elección no hace nada
    expect(e.fase).toBe('eleccion');
    e = retomar({ frente: p.escena.frentes[0], pj, seedPj: 'pj1', dia: 1 });
    expect(e.fase).toBe('excavando');
    for (let i = 0; i < 30 && e.fase === 'excavando'; i += 1) {
      const acc = acciones(e, pj);
      e = actuar(e, acc.controlado.ok ? 'controlado' : 'retirarse', pj, { objetivo: 'nucleo' });
      expect(e.frente.reservas).toBeGreaterThanOrEqual(0);
      expect(e.frente.nucleo).toBeGreaterThanOrEqual(0);
    }
    if (e.fase === 'excavando') e = actuar(e, 'retirarse', pj);
    expect(e.fase).toBe('fin');
    const res = resultado(e);
    expect(res.xp).toBeGreaterThan(0);
    const est = aplicarAPisos(p.estado, e);
    if (res.frente) expect(est.pisos[7].frentes.find((f) => f.id === res.frente.id)).toBeTruthy();
  });

  it('las vetas son finitas: un piso sin vetas por descubrir no deja prospectar', () => {
    const pj = pjDe(brakka());
    const info = pisoDe({}, 3, 'pj1');
    const estado = { pisos: { 3: { total: info.total, descubiertas: info.total, frentes: [] } } };
    expect(prospectar({ estado, pj, estratoId: 'I', piso: 3, seedPj: 'pj1', dia: 1 }).error).toMatch(/No quedan vetas/);
  });

  it('es reproducible: la misma acción en la misma ronda da lo mismo', () => {
    const pj = pjDe(brakka());
    const p = prospectar({ estado: {}, pj, estratoId: 'III', piso: 12, seedPj: 'pj9', dia: 4 });
    const e0 = retomar({ frente: p.escena.frentes[0], pj, seedPj: 'pj9', dia: 4 });
    expect(actuar(e0, 'fuerte', pj)).toEqual(actuar(e0, 'fuerte', pj));
  });
});

describe('Minería · Minar Rápido', () => {
  it('una jornada da cargas del estrato, nunca Excepcionales, y maestría por hora y estrato', () => {
    const pj = pjDe(brakka());
    for (let s = 0; s < 40; s += 1) {
      const r = minarRapido({ pj, estratoId: 'II', horas: 8, seed: `s${s}` });
      expect(r.lotes.reduce((t, l) => t + l.n, 0)).toBeGreaterThanOrEqual(1);
      expect(r.lotes.some((l) => l.calidad === 'excepcional')).toBe(false);
      expect(r.xp).toBe(8 * 2);
    }
  });
});

describe('Oficios · recompensas en la ficha', () => {
  it('guarda en la bolsa, vende el sobrante a mitad de precio, baja PG, suma maestría e historial, y sobrevive al guardar', () => {
    const c = brakka();
    const hpMax = computeSheet(c).hp.max;
    const coins0 = c.equipment.coins.gp;
    const lotes = [{ recurso: 'plata', calidad: 'fina', n: 4 }, { recurso: 'hierro', calidad: 'comun', n: 250 }];
    const r = aplicarRecompensa(c, { oficio: 'mineria', def: DEF, modo: 'veta', titulo: 'Veta de plata', lugar: 'Piso 12', lotes, xp: 30, dano: 3, horas: 5, dia: 2, hpMax });
    expect(bolsaDe(c, DEF).casillas).toBe(10);
    expect(r.resumen.guardado).toEqual(expect.arrayContaining([{ recurso: 'plata', calidad: 'fina', n: 4 }]));
    expect(r.resumen.sobrante[0]).toMatchObject({ recurso: 'hierro' });
    expect(r.resumen.ventaSobranteCp).toBe(Math.round(r.resumen.sobrante[0].n * valorCp('hierro', 'comun') / 2));
    expect(r.character.combat.currentHp).toBe(hpMax - 3);
    expect(r.character.oficios.maestria.mineria.xp).toBe(30);
    expect(r.character.oficios.historial[0]).toMatchObject({ oficio: 'mineria', titulo: 'Veta de plata', xp: 30 });
    expect(r.character.oficios.jornada).toMatchObject({ dia: 2, horas: 5 });
    expect(r.events[0]).toMatchObject({ kind: 'oficio', visibility: 'privado' });
    expect(r.character.equipment.coins.gp).toBeGreaterThanOrEqual(coins0);
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(r.character)))).character;
    expect(back.oficios.bolsas.mineria.contenido).toEqual(r.character.oficios.bolsas.mineria.contenido);
    expect(back.oficios.maestria.mineria.xp).toBe(30);
  });

  it('vender al tasador y pasar cargas al inventario con su peso', () => {
    let c = brakka();
    c = aplicarRecompensa(c, { oficio: 'mineria', def: DEF, modo: 'veta', titulo: 'x', lotes: [{ recurso: 'plata', calidad: 'comun', n: 6 }], xp: 0, dano: 0, horas: 0, dia: 1, hpMax: 10 }).character;
    const comprador = compradorDelDia('mineria', 'pj1', 1);
    const v = venderLotes(c, { oficio: 'mineria', def: DEF, ventas: [{ recurso: 'plata', calidad: 'comun', n: 2 }], comprador });
    expect(v.totalCp).toBeGreaterThanOrEqual(Math.round(1000 * 0.95));
    expect(v.totalCp).toBeLessThanOrEqual(Math.round(1000 * 1.05));
    expect(v.character.oficios.bolsas.mineria.contenido['plata|comun']).toBe(4);
    const p = pasarAlInventario(v.character, { oficio: 'mineria', def: DEF, recurso: 'plata', calidad: 'comun', n: 4 });
    expect(p.character.equipment.items.find((i) => i.name === 'Plata (Común)')).toMatchObject({ quantity: 4, weight: 22 });
    expect(p.character.oficios.bolsas.mineria.contenido).toEqual({});
  });

  it('dos dispositivos que llenan la misma bolsa se combinan sumando', () => {
    const base = brakka();
    const add = (c, n) => aplicarRecompensa(c, { oficio: 'mineria', def: DEF, modo: 'jornada', titulo: 't', lotes: [{ recurso: 'hierro', calidad: 'comun', n }], xp: 10, dano: 0, horas: 1, dia: 1, hpMax: 10 }).character;
    const b0 = add(base, 5);
    const mine = add(b0, 3);
    const theirs = add(b0, 4);
    const merged = mergeCharacters(b0, mine, theirs);
    expect(merged.oficios.bolsas.mineria.contenido['hierro|comun']).toBe(12);
    expect(merged.oficios.maestria.mineria.xp).toBe(30);
  });

  it('los estratos van del I al VI con CD de 10 a 20', () => {
    expect(ESTRATOS.map((e) => e.cd)).toEqual([10, 12, 14, 16, 18, 20]);
  });
});
