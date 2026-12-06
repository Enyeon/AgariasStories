// AgSt 2.05: Forja en dos ramas y «Ajustar el cuerpo» para constructos.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { RAMAS, ramaDe, esConstructo, faltaAjuste, ajustarCuerpo, ajusteDe, metalDisponible } from '../src/domain/oficios/forja/ajustes.js';
import { CATEGORIAS } from '../src/domain/oficios/forja/datos.js';

const forjado = () => {
  const c = createCharacter();
  c.race = { ...(c.race ?? {}), key: 'Forjado' };
  c.equipment.coins.gp = 200;
  c.oficios = { bolsas: { mineria: { contenido: { 'hierro|comun': 3, 'cobre|comun': 2 } } } };
  return c;
};
const buscar = (c, pred) => { for (let i = 0; i < 3000; i += 1) { const r = ajustarCuerpo(c, { id: 'placas-blindadas', rangoIndice: 3, bono: 5, seed: `s${i}`, hpMax: 20 }); if (pred(r)) return r; } throw new Error('no'); };

describe('ramas', () => {
  it('cada categoría de la Forja está en una rama', () => {
    for (const k of Object.keys(CATEGORIAS)) expect(RAMAS.pesada.categorias.includes(k) || RAMAS.delicada.categorias.includes(k), k).toBe(true);
    expect(ramaDe('arma')).toBe('pesada');
    expect(ramaDe('accesorio')).toBe('delicada');
  });
});

describe('ajustar el cuerpo', () => {
  it('sólo cuerpos no orgánicos, con rango y metal', () => {
    expect(esConstructo(forjado())).toBe(true);
    const humano = createCharacter();
    expect(faltaAjuste(humano, ajusteDe('placas-blindadas'), 3)[0]).toMatch(/orgánicos/);
    expect(faltaAjuste(forjado(), ajusteDe('placas-blindadas'), 2)[0]).toMatch(/Pide/);
    expect(metalDisponible(forjado())).toBe(5);
  });
  it('éxito: rasgo con +1 CA y un efecto secundario; gasta metal y dinero', () => {
    const r = buscar(forjado(), (x) => x.exito);
    const t = r.character.traits.at(-1);
    expect(t.name).toBe('Ajuste: Placas blindadas');
    expect(t.effects).toContainEqual({ type: 'bono', target: 'ca', value: 1 });
    expect(metalDisponible(r.character)).toBe(1);
    expect(r.character.equipment.coins.gp).toBeLessThan(200);
    expect(faltaAjuste(r.character, ajusteDe('placas-blindadas'), 3)).toContain('Ya tienes este ajuste.');
  });
  it('rechazo: daño y sin rasgo', () => {
    const r = buscar(forjado(), (x) => x.rechazo);
    expect(r.dano).toBeGreaterThan(0);
    expect(r.character.combat.currentHp).toBe(20 - r.dano);
    expect(r.character.traits ?? []).toHaveLength(0);
  });
});
