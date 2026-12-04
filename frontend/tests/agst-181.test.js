// AgSt 1.81: Investigador (fase D de la ampliación de oficios).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { aplicarRecompensa } from '../src/domain/oficios/core/recompensas.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { INVESTIGADOR as CFG, DEF_INVESTIGADOR as DEF, lugares, nivelDePiso } from '../src/domain/oficios/investigador/datos.js';
import { perfilInvestigador } from '../src/domain/oficios/investigador/perfil.js';
import { investigar, yaInvestigo, entradaDiario } from '../src/domain/oficios/investigador/investigar.js';
import { normalizarInvestigador } from '../src/domain/oficios/investigador/estado.js';
import { enviarHallazgo, resolverHallazgo, pendientes } from '../src/domain/shop/investigacion-dm.js';
import { disponibles } from '../src/views/oficios/registro.js';
import { oficioDeItem } from '../src/domain/shop/catalog.js';
import { floorOficios } from '../src/content/lord100.js';
import ITEMS from '../src/data/shop/items.json';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const pjDe = (items = []) => {
  const c = createCharacter();
  c.abilities.inteligencia = 16;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.items = items;
  return c;
};
const item = (id) => (ITEMS.items ?? ITEMS).find((x) => x.id === id);

/** Busca una semilla que dé la banda pedida. */
function buscar(pj, lugar, banda, hab = 'investigacion') {
  for (let i = 0; i < 4000; i += 1) {
    const r = investigar({ pj, habilidad: hab, lugar, seed: `s${i}` });
    if (r.banda === banda) return r;
  }
  throw new Error(`sin ${banda}`);
}

describe('el oficio', () => {
  it('está disponible', () => expect(disponibles().some((o) => o.id === 'investigador')).toBe(true));
  it('usa Investigación o Percepción de la ficha; lupa y catalejo dan ventaja', () => {
    const c = pjDe([{ name: 'Lupa', quantity: 1 }]);
    const pj = perfilInvestigador(c, computeSheet(c));
    expect(pj.habilidades.investigacion.ventaja).toBe(true);
    expect(pj.habilidades.percepcion.ventaja).toBe(false);
    expect(pj.habilidades.investigacion.valor).toBe(computeSheet(c).skills.find((s) => s.name === 'Investigación').bonus);
    expect(pj.mejor).toBe('investigacion');
  });
  it('seis lugares fuera de la Torre; en la Torre, las zonas del piso', () => {
    expect(lugares(null).map((l) => l.cd)).toEqual([10, 12, 14, 16, 18, 20]);
    const p1 = lugares(1);
    expect(p1.length).toBeGreaterThan(0);
    expect(p1[0]).toMatchObject({ piso: 1, cd: 10, nombre: 'Pradera del Umbral' });
    expect(nivelDePiso(85)).toBe(6);
    expect(lugares(50)[0].cd).toBe(16);
  });
});

describe('la tirada del día', () => {
  const c = pjDe();
  const pj = perfilInvestigador(c, computeSheet(c));
  const lugar = lugares(null)[2];
  it('un 1 natural es un incidente', () => {
    const r = buscar(pj, lugar, 'incidente');
    expect(r.tirada.natural).toBe(1);
    expect(r.lotes).toEqual([]);
  });
  it('con éxito: chatarra del lugar o un rumor', () => {
    const r = buscar(pj, lugar, 'exito');
    expect(r.lotes.length + (r.rumor ? 1 : 0)).toBeGreaterThan(0);
    for (const l of r.lotes) expect(lugar.lista.some(([id]) => id === l.recurso)).toBe(true);
    if (r.rumor) expect(r.rumor).toMatch(/las ruinas/);
  });
  it('lo relevante: mapa, material, entrada o pista', () => {
    const r = buscar(pj, lugar, 'relevante');
    expect(Object.keys(CFG.relevantes)).toContain(r.relevante.clase);
    expect(r.xp).toBeGreaterThanOrEqual(CFG.xp.relevante);
    expect(r.tirada.natural === 20 || r.tirada.margen >= CFG.tabla.relevante.margen).toBe(true);
  });
  it('es determinista y se puede repetir sólo una vez al día', () => {
    const a = investigar({ pj, habilidad: 'percepcion', lugar, seed: 'x' });
    const b = investigar({ pj, habilidad: 'percepcion', lugar, seed: 'x' });
    expect(a).toEqual(b);
    const c2 = structuredClone(c);
    c2.oficios = { estado: { investigador: { ultimoDia: 4, diario: [] } } };
    expect(yaInvestigo(c2, 4)).toBe(true);
    expect(yaInvestigo(c2, 5)).toBe(false);
  });
  it('la cautela evita el daño de las trampas', () => {
    const cauto = { ...pj, efectos: { ...pj.efectos, sinDano: true } };
    for (let i = 0; i < 4000; i += 1) {
      const r = investigar({ pj: cauto, habilidad: 'investigacion', lugar, seed: `s${i}` });
      if (r.incidente?.id === 'trampa') { expect(r.dano).toBe(0); return; }
    }
    throw new Error('sin trampa');
  });
});

describe('recompensa, diario y bandeja del DM', () => {
  const c = pjDe();
  const pj = perfilInvestigador(c, computeSheet(c));
  const lugar = lugares(null)[1];
  it('guarda la chatarra en la alforja, el día y el diario', () => {
    const r = buscar(pj, lugar, 'relevante');
    const entrada = entradaDiario(r, { dia: 3, lugar: 'Aldea', id: 'inv-pj-3' });
    expect(entrada).toMatchObject({ tipo: 'relevante', enviado: false });
    const rec = aplicarRecompensa(c, { oficio: 'investigador', def: DEF, modo: 'dia', titulo: 'x', lugar: 'Aldea', lotes: r.lotes, xp: r.xp, dano: r.dano, horas: CFG.horas, horasInicio: 0, dia: 3, hpMax: 6, estado: { ultimoDia: 3, diario: [entrada] } });
    const o = normalizarOficios(rec.character.oficios);
    expect(o.estado.investigador.ultimoDia).toBe(3);
    expect(o.estado.investigador.diario[0].titulo).toBe(r.relevante.nombre);
    expect(o.jornada.horas).toBe(CFG.horas);
    expect(o.maestria.investigador.xp).toBe(r.xp);
  });
  it('el DM recibe el hallazgo y decide', () => {
    const w0 = { day: 3 };
    const env = enviarHallazgo(w0, { id: 'inv-pj-3', charId: 'pj', charName: 'Ana', dia: 3, lugar: 'Aldea', clase: 'mapa', titulo: 'Mapa', texto: 'Un mapa.' });
    expect(pendientes(env.world)).toHaveLength(1);
    expect(enviarHallazgo(env.world, { id: 'inv-pj-3', charId: 'pj' }).world).toBe(env.world); // idempotente
    expect(resolverHallazgo(env.world, { id: 'inv-pj-3', estado: 'real', nota: 'Lleva al piso 4.', isDm: false }).error).toBeTruthy();
    const res = resolverHallazgo(env.world, { id: 'inv-pj-3', estado: 'real', nota: 'Lleva al piso 4.', isDm: true });
    expect(res.world.investigacion.hallazgos[0]).toMatchObject({ estado: 'real', nota: 'Lleva al piso 4.', resuelto: 3 });
    expect(pendientes(res.world)).toHaveLength(0);
    expect(resolverHallazgo(res.world, { id: 'inv-pj-3', estado: 'pendiente', isDm: true }).world.investigacion.hallazgos[0].resuelto).toBeUndefined();
  });
  it('el diario se normaliza y se recorta', () => {
    const n = normalizarInvestigador({ ultimoDia: 2, diario: [...Array(60)].map((_, i) => ({ id: `d${i}`, tipo: 'rumor', texto: 'x', dia: i })).concat([{ tipo: 'raro' }]) });
    expect(n.diario).toHaveLength(40);
    expect(normalizarInvestigador({ diario: [{ tipo: 'relevante', solicitud: '<x>' }] }).diario[0].solicitud).toBeUndefined();
  });
});

describe('Tienda, Torre y pantallas', () => {
  it('cartapacio y baúl a la venta como bolsas del oficio', () => {
    for (const b of CFG.bolsas.filter((x) => x.tienda)) {
      expect(item(b.tienda), b.tienda).toBeTruthy();
      expect(oficioDeItem(item(b.tienda)).id).toBe('investigador');
    }
  });
  it('se vende en la tienda de oficios de la Torre', () => {
    expect(floorOficios(1).oficios).toContain('investigador');
  });
  it('el DM tiene su bandeja en la Tienda', () => {
    expect(read('../src/views/shop/world-admin.js')).toMatch(/renderInvestigacionAdmin/);
    expect(read('../src/views/shop/shop-view.js')).toMatch(/🔎 Hallazgos/);
    expect(read('../src/views/oficios/guia.js')).toMatch(/investigador: \{ render: investigador \}/);
  });
});

describe('los textos', () => {
  it('con artículo y contracciones («del camino», «al camino»)', () => {
    const c = pjDe();
    const pj = perfilInvestigador(c, computeSheet(c));
    const textos = [];
    for (let i = 0; i < 600; i += 1) {
      const r = investigar({ pj, habilidad: 'investigacion', lugar: lugares(null)[0], seed: `t${i}` });
      if (r.rumor) textos.push(r.rumor);
      if (r.relevante) textos.push(r.relevante.texto);
    }
    const todo = textos.join(' ');
    expect(todo).toMatch(/el camino/);
    expect(todo).not.toMatch(/\bde el\b|\ba el\b/);
    expect(lugares(1)[0].sitio).toBe('«Pradera del Umbral» (piso 1)');
  });
});
