// AgSt 2.30: máximos de atributo coherentes por clase, textos de recursos de
// dotes, y piso actual de Lord 100 compartido por Oficios y la Tienda.
import { describe, it, expect } from 'vitest';
import { getClass, listClasses } from '../src/data/index.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { applyLevelUp, planLevelUp, setRace } from '../src/domain/progression.js';
import { describeEffect, normalizeEffect } from '../src/domain/effects.js';
import { pisoActualDe, fijarPiso } from '../src/domain/shop/piso-actual.js';
import { autoChoices } from './helpers/auto-choices.js';

function subir(classKey, n, { sub, choice } = {}) {
  let c = setRace(createCharacter(), 'Humano');
  for (let i = 0; i < n; i++) {
    const plan = planLevelUp(c, classKey, { subclass: sub });
    const subclass = plan.needsSubclass ? sub : null;
    const elecciones = autoChoices(c, classKey, subclass);
    const res = applyLevelUp(c, {
      classKey, hpRoll: 5, subclass,
      improvement: plan.needsImprovement ? { type: 'asi', increases: { constitucion: 1, sabiduria: 1 } } : null,
      featureChoices: { elecciones, ...(plan.statChoice || i === n - 1 ? { statAmount: choice ?? [] } : {}) },
    });
    if (res.errors.length) throw new Error(`${classKey} ${i + 1}: ${res.errors.join(' ')}`);
    c = res.character;
  }
  return c;
}

describe('máximos de atributo por clase', () => {
  it('en todas las clases, el máximo sólo sube en atributos que ese rasgo aumenta', () => {
    for (const cls of listClasses()) {
      for (const [lv, n] of Object.entries(cls.niveles ?? {})) {
        const req = n?.requeridoTrue;
        if (!req?.statMax) continue;
        const suben = new Set([...Object.keys(req.statAmount ?? {}).filter((k) => k !== 'choice'), ...(req.statAmount?.choice?.allowedChoices ?? [])]);
        for (const k of req.statMax.activos) expect(suben.has(k), `${cls.key ?? cls.nombre} nivel ${lv}: ${k}`).toBe(true);
      }
    }
  });
  it('el Bárbaro recibe el Campeón Primitivo en el nivel 20, no en el 19', () => {
    expect(getClass('barbaro').niveles['19'].requeridoTrue).toBeUndefined();
    expect(getClass('barbaro').niveles['20'].requeridoTrue.statAmount).toEqual({ fuerza: 4, constitucion: 4 });
    expect(computeSheet(subir('barbaro', 19, { sub: 'senda1' })).scores.fuerza.cap).toBe(20);
    expect(computeSheet(subir('barbaro', 20, { sub: 'senda1' })).scores.fuerza.cap).toBe(25);
  });
});

describe('textos de los recursos', () => {
  const txt = (max, corto) => describeEffect(normalizeEffect({ type: 'recurso', id: 'x', nombre: 'Puntos de suerte', max, corto }));
  it('frases naturales', () => {
    expect(txt({ bc: true })).toBe('Puntos de suerte: tantos usos como tu bonificador de competencia; se recuperan con un descanso largo');
    expect(txt({ valor: 1 }, 'todo')).toBe('Puntos de suerte: 1 uso; se recupera con un descanso corto o largo');
    expect(txt({ valor: 3 }, { valor: 1 })).toBe('Puntos de suerte: 3 usos; recuperas 1 con un descanso corto y todos con uno largo');
    expect(txt({ bc: true })).not.toMatch(/competencia usos/);
  });
});

describe('piso actual de Lord 100', () => {
  const mundo = (current) => ({ mode: 'torre', progress: { enabled: true, current } });
  it('sin elegir, el PJ está en el piso alcanzado', () => {
    expect(pisoActualDe(mundo(7), 'pj1')).toBe(7);
    expect(pisoActualDe({ mode: 'local' }, 'pj1')).toBeNull();
  });
  it('puede volver a un piso ya alcanzado (cada PJ el suyo), pero no pasarse', () => {
    const w = mundo(7);
    expect(fijarPiso(w, 'pj1', 3)).toBe(3);
    expect(fijarPiso(w, 'pj2', 99)).toBe(7);
    expect(pisoActualDe(w, 'pj1')).toBe(3);
    expect(pisoActualDe(w, 'pj2')).toBe(7);
  });
  it('si el grupo llega a un piso nuevo, el PJ pasa a ese piso', () => {
    const w = mundo(7);
    fijarPiso(w, 'pj1', 2);
    w.progress.current = 8;
    expect(pisoActualDe(w, 'pj1')).toBe(8);
  });
  it('se guarda dentro del mundo (sobrevive a guardar y abrir) y mantiene despierto ese piso', async () => {
    const { emptyWorld, migrateWorld } = await import('../src/domain/shop/state.js');
    const { packWorld, pisosActivos } = await import('../src/domain/shop/pack.js');
    const w = { ...emptyWorld('semilla'), mode: 'torre', progress: { enabled: true, current: 20 } };
    fijarPiso(w, 'pj1', 4);
    const back = migrateWorld(JSON.parse(JSON.stringify(packWorld(w))));
    expect(pisoActualDe(back, 'pj1')).toBe(4);
    expect(pisosActivos(w)).toContain(4);
  });
});
