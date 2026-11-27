import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { perfilPescador } from '../src/domain/oficios/pesca/perfil.js';
import { nuevaSalida, actuar, POSTURAS } from '../src/domain/oficios/pesca/lance.js';
import { normEscena } from '../src/domain/oficios/pesca/estado.js';

const pj = (() => {
  const c = createCharacter();
  c.abilities.destreza = 14;
  c.abilities.sabiduria = 12;
  c.levels = [{ classKey: 'guerrero', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.notes.proficiencies = 'Aparejos de pesca';
  c.equipment.items.push({ name: 'Caña de pesca', quantity: 1, notes: '', ref: 'cana-pesca' });
  return perfilPescador(c, computeSheet(c));
})();

/** % de peces capturados con una estrategia (de los que pican). */
function tasa(zona, elegir, n = 600) {
  let peces = 0;
  let cap = 0;
  for (let s = 0; s < n; s++) {
    let e = actuar(nuevaSalida({ seed: `t${s}${zona}`, zonaId: zona, dia: 1, practica: true }), 'lanzar', pj);
    if (e.fase !== 'pelea') continue;
    peces += 1;
    for (let i = 0; e.fase === 'pelea' && i < 40; i++) e = actuar(e, elegir(e.pez, i), pj);
    cap += e.pescadas;
  }
  return cap / peces;
}
const alternar = (p, i) => (i % 2 ? 'aflojar' : 'tirar');
const leer = (p) => (p.postura === 'corre' ? 'aflojar' : p.postura === 'sacude' ? 'recoger' : p.tension + 2 <= p.tensionMax ? 'tirar' : 'recoger');

describe('Pesca · la pelea premia leer al pez', () => {
  it('el pez muestra una postura y se guarda', () => {
    const e = actuar(nuevaSalida({ seed: 'x1', zonaId: 'I', dia: 1, practica: true }), 'lanzar', pj);
    const conPez = e.pez ? e : actuar(e, 'lanzar', pj);
    expect(Object.keys(POSTURAS)).toContain(conPez.pez.postura);
    expect(normEscena(JSON.parse(JSON.stringify(conPez))).pez.postura).toBe(conPez.pez.postura);
  });

  it('alternar «Tirón fuerte» y «Dar sedal» a ciegas ya no garantiza nada', () => {
    expect(tasa('I', alternar)).toBeLessThan(0.5);
    expect(tasa('III', alternar)).toBeLessThan(0.3);
  });

  it('leer la postura sí funciona, pero se pierden peces (más en zonas difíciles)', () => {
    const i = tasa('I', leer);
    const v = tasa('V', leer);
    expect(i).toBeGreaterThan(0.75);
    expect(i).toBeLessThan(0.97);
    expect(v).toBeLessThan(0.6);
  });
});
