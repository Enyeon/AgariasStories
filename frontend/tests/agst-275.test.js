// AgSt 2.75: Terrenos más grandes (hasta 60 × 60), Grumbergir más poderosos
// (Fase 1 VD 15, Fase 2 VD 20, Fase 3 VD 25, Titán 28, Príncipe 30) y minions
// de Sobek en el Bestiario.
import { describe, it, expect } from 'vitest';
import MONSTRUOS from '../src/data/bestiario/monstruos.json';
import BOTIN from '../src/data/bestiario/botin.json';
import { rejillaDe, primerSitio } from '../src/domain/territorio/cuadricula.js';

const por = (id) => MONSTRUOS.criaturas.find((c) => c.id === id);

describe('Terrenos', () => {
  it('20, 30, 45 y 60 casillas por lado', () => {
    expect(['pequeño', 'mediano', 'grande', 'enorme'].map(rejillaDe)).toEqual([20, 30, 45, 60]);
  });
  it('un terreno enorme admite un castillo y muchas casas alrededor', () => {
    const otros = [{ id: 'c', x: 0, y: 0, lado: 5 }];
    let n = 0;
    for (;;) {
      const s = primerSitio(2, otros, 60);
      if (!s) break;
      otros.push({ id: `h${n}`, ...s, lado: 2 });
      n += 1;
    }
    expect(n).toBeGreaterThan(300);
  });
});

describe('Grumbergir', () => {
  const VD = {
    'enjambre-de-larvas-grumbergir': 10, 'grumbergir-fase-1': 15, 'grumbergir-bola': 16, 'grumbergir-colmena': 16, 'grumbergir-volador': 16,
    'grumbergir-ciego': 17, 'grumbergir-fase-2': 20, 'grumbergir-fase-3': 25, 'grumbergir-titan': 28, 'principe-grumbergir': 30,
  };
  it('cada fase y variante tiene su nuevo VD y sus PX', () => {
    for (const [id, vd] of Object.entries(VD)) {
      expect(por(id).vdNum, id).toBe(vd);
      expect(por(id).vd, id).toBe(String(vd));
      expect(por(id).px, id).toBeGreaterThan(5000);
    }
  });
  it('más VD, más puntos de golpe (en la línea Fase 1 → 2 → 3 → Príncipe)', () => {
    const pg = ['grumbergir-fase-1', 'grumbergir-fase-2', 'grumbergir-fase-3', 'principe-grumbergir'].map((id) => por(id).pg);
    expect([...pg].sort((a, b) => a - b)).toEqual(pg);
  });
  it('el Titán puede crecer hasta el tamaño de un planeta', () => {
    expect(por('grumbergir-titan').rasgos.find((r) => r.nombre === 'Crecer sin fin').texto).toMatch(/planeta/);
  });
  it('el Príncipe puede usar lo de todos los demás', () => {
    const herencia = por('principe-grumbergir').rasgos.find((r) => r.nombre === 'Herencia de la colmena').texto;
    for (const id of Object.keys(VD).filter((x) => x !== 'principe-grumbergir' && x !== 'enjambre-de-larvas-grumbergir')) {
      for (const r of [...por(id).rasgos, ...por(id).acciones]) {
        if (['Mente colmena', 'Multiataque', 'Garras', 'Resistencia legendaria (3/día)'].includes(r.nombre) || r.nombre.startsWith('Multiataque')) continue;
        const nombre = r.nombre.replace(/ \(.*\)$/, '');
        expect(herencia, `${id}: ${nombre}`).toContain(nombre);
      }
    }
  });
});

describe('Minions de Sobek', () => {
  it('Carroñero, Silenciador oculto y Cuerpo grande, con botín', () => {
    const car = por('carronero-de-sobek');
    const sil = por('silenciador-oculto');
    const cg = por('cuerpo-grande-de-sobek');
    expect(car.velocidad).toMatch(/^70 pies/);
    expect(sil.acciones.map((a) => a.nombre)).toEqual(expect.arrayContaining(['Manto de silencio', 'Ceguera (recarga 5–6)', 'Fauces']));
    expect(cg.pg).toBeGreaterThan(200);
    expect(cg.rasgos[0].nombre).toBe('Aura de Sobek');
    for (const c of [car, sil, cg]) {
      expect(c.origen).toBe('Agarias');
      expect(BOTIN.especiales[c.id]?.length, c.id).toBeGreaterThan(0);
      for (const b of BOTIN.especiales[c.id]) expect(b.vd).toBeLessThanOrEqual(c.vdNum);
    }
  });
});
