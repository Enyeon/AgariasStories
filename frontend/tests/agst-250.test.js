// AgSt 2.50: inventario personal de 10 casillas, experiencia de oficios que da
// el DM y la calculadora de experiencia del Día Fantasma.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { CASILLAS_PERSONALES, inventorySlots } from '../src/domain/inventory.js';
import { capacidadPersonal } from '../src/domain/alianzas/casillas.js';
import { oficiosConXp, xpOficios, dmXpOficios } from '../src/domain/oficios/core/dm-xp.js';
import { maestriaDe } from '../src/domain/oficios/core/maestria.js';
import { simular, calcularXp, oficiosFantasma } from '../src/domain/alianzas/dia-fantasma.js';
import { createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';

describe('inventario personal: 10 objetos encima', () => {
  it('en la ficha y en la regla de Alianzas', () => {
    expect(CASILLAS_PERSONALES).toEqual({ objetos: 10, armas: 3 });
    expect(inventorySlots(createCharacter()).cap).toEqual({ objetos: 10, armas: 3 });
    expect(capacidadPersonal().objetos).toBe(10);
  });
});

describe('el DM da experiencia de oficios', () => {
  it('lista los oficios abiertos (no los «próximamente»)', () => {
    const ids = oficiosConXp().map((o) => o.id);
    expect(ids).toContain('mineria');
    expect(ids).toContain('forja');
    expect(ids).toContain('ciclotecnia');
    expect(ids).toContain('carpinteria'); // 2.51
    expect(ids).not.toContain('encantamiento');
  });
  it('suma, resta sin bajar de 0, y cuenta el cambio de rango', () => {
    const c = createCharacter();
    const r = dmXpOficios(c, { mineria: 400, pesca: 50, encantamiento: 99 }, 'Un mes en la mina');
    expect(r.error).toBeUndefined();
    expect(maestriaDe(r.character, 'mineria').xp).toBe(400);
    expect(maestriaDe(r.character, 'pesca').xp).toBe(50);
    expect(maestriaDe(r.character, 'encantamiento').xp).toBe(0);
    expect(r.events[0].text).toContain('Minería +400 (Novato → Oficial)');
    expect(r.events[0].text).toContain('Un mes en la mina');
    expect(maestriaDe(c, 'mineria').xp).toBe(0); // no toca el original
    const q = dmXpOficios(r.character, { mineria: -1000 });
    expect(maestriaDe(q.character, 'mineria').xp).toBe(0);
    expect(dmXpOficios(createCharacter(), { mineria: 0 }).error).toBeTruthy();
    expect(dmXpOficios(createCharacter(), { mineria: -5 }).error).toBeTruthy();
    // Sobrevive a la normalización de la ficha.
    expect(parseDocument(createDocument(r.character)).character.oficios.maestria.mineria.xp).toBe(400);
    expect(xpOficios(r.character).find((o) => o.id === 'mineria')).toMatchObject({ xp: 400, rango: 'Oficial' });
  });
  it('conserva las especialidades', () => {
    const c = createCharacter();
    c.oficios = { maestria: { mineria: { xp: 400, especialidades: ['vetas'] } } };
    const r = dmXpOficios(c, { mineria: 10 });
    expect(r.character.oficios.maestria.mineria.especialidades).toEqual(['vetas']);
  });
});

describe('Día Fantasma: experiencia por días', () => {
  const of = oficiosFantasma()[0];
  const act = of.actividades[0].id;
  it('la simulación dice cuánta experiencia darían esas jornadas', () => {
    const s = simular({ oficio: of.id, actividad: act, dias: 3, semilla: 7 });
    expect(s.xp).toBeGreaterThan(0);
  });
  it('la calculadora no depende de la suerte y crece con los días', () => {
    const a = calcularXp({ oficio: of.id, actividad: act, dias: 5, horas: 8 });
    const b = calcularXp({ oficio: of.id, actividad: act, dias: 5, horas: 8 });
    const c = calcularXp({ oficio: of.id, actividad: act, dias: 10, horas: 8 });
    expect(a.xp).toBe(b.xp);
    expect(c.xp).toBe(a.xp * 2);
    expect(a.porDia).toBeCloseTo(a.xp / 5, 1);
    expect(a.antes.nombre).toBe('Novato');
  });
  it('dice el rango antes y después', () => {
    const r = calcularXp({ oficio: of.id, actividad: act, dias: 60, horas: 8, xpInicial: 100 });
    expect(r.despues.xp).toBe(100 + r.xp);
    expect(r.sube).toBe(r.despues.indice > r.antes.indice);
    expect(calcularXp({ oficio: 'forja', actividad: 'x', dias: 2 }).error).toBeTruthy();
  });
});
