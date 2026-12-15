import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { herramientaDe, picosRotos } from '../src/domain/oficios/mineria/perfil.js';
import { desgastar, MUESCAS_MAX } from '../src/domain/oficios/core/herramienta.js';
import { minarRapido } from '../src/domain/oficios/mineria/jornada.js';
import { aplicarRecompensa, guardarEstado, prepararInspiracion } from '../src/domain/oficios/core/recompensas.js';
import { DEF as MINERIA } from '../src/domain/oficios/mineria/datos.js';
import { dados, pruebaPj } from '../src/domain/oficios/core/dados.js';
import { semillasEnInventario } from '../src/domain/oficios/agricultura/semillas.js';
import { progresoEncargo, seguirEncargo, misionDe } from '../src/domain/oficios/core/encargos.js';
import { categoriaDe, esArma, filtroInventario } from '../src/domain/inventory.js';
import { municionDe, municionEnInventario, disparar, recargar, recargaDe, ataqueSugerido, armaDelCatalogo } from '../src/domain/armas.js';
import { grantItem } from '../src/domain/shop/inventory.js';
import { rollCheck } from '../src/domain/shop/negotiation.js';
import { createRng } from '../src/domain/shop/rng.js';
import { dmGiveCatalogItem, dmCatalogGifts } from '../src/domain/campaign-play.js';
import { computeSheet, raceWeaknesses } from '../src/domain/rules.js';
import { getFeat } from '../src/data/index.js';
import shopItems from '../src/data/shop/items.json';

const pj = (items = []) => {
  const c = createCharacter();
  c.equipment.items = items.map((x) => ({ quantity: 1, notes: '', ...x }));
  return c;
};
const roundTrip = (c) => {
  const doc = createDocument();
  doc.character = c;
  return parseDocument(JSON.parse(JSON.stringify(doc))).character;
};

describe('Oficios · herramientas apiladas (bug del pico de minero)', () => {
  it('un pico nuevo apilado sobre uno roto (datos antiguos) sigue contando', () => {
    const c = pj([{ name: 'Pico de minero', ref: 'pico-minero', quantity: 2, wear: 5 }]);
    expect(herramientaDe(c)).toMatchObject({ id: 'pico-minero', index: 0, muescas: 0 });
  });
  it('comprar un pico no se apila sobre el roto: llega sano y se usa', () => {
    const roto = pj([{ name: 'Pico de minero', ref: 'pico-minero', quantity: 1, wear: 5 }]);
    expect(herramientaDe(roto).id).toBe('improvisada');
    const c = grantItem(roto, shopItems.items.find((i) => i.id === 'pico-minero'), 1);
    expect(c.equipment.items).toHaveLength(2);
    expect(herramientaDe(c)).toMatchObject({ id: 'pico-minero', index: 1 });
    expect(picosRotos(c)).toHaveLength(1);
  });
  it('las muescas se anotan en UNA unidad: el resto del montón queda sano', () => {
    const items = [{ name: 'Pico de minero', ref: 'pico-minero', quantity: 3 }];
    desgastar(items, 0, 3);
    expect(items).toEqual([
      { name: 'Pico de minero', ref: 'pico-minero', quantity: 2 },
      { name: 'Pico de minero', ref: 'pico-minero', quantity: 1, wear: 3 },
    ]);
  });
  it('reconoce otros nombres del pico y los objetos Homebrew con uso en Oficios', () => {
    expect(herramientaDe(pj([{ name: 'Zapapico' }])).id).toBe('pico-minero');
    expect(herramientaDe(pj([{ name: 'Pico de guerra' }])).id).toBe('improvisada');
    const c = pj([{ name: 'Martillo de Durin', ref: 'hb:x:1' }]);
    c.content = { 'hb:x:1': { type: 'objeto', version: 1, name: 'Martillo de Durin', data: { oficio: 'pico-maestro' } } };
    expect(herramientaDe(c).id).toBe('pico-maestro');
    const s = pj([{ name: 'Lágrima de luna', ref: 'hb:x:2', quantity: 3 }]);
    s.content = { 'hb:x:2': { type: 'objeto', version: 1, name: 'Lágrima de luna', data: { oficio: 'semilla' } } };
    expect(semillasEnInventario(s)).toHaveLength(1);
  });
});

describe('Inspiración en Oficios y Tienda', () => {
  it('con inspiración, una tirada fallida se repite una vez; sin ella, no', () => {
    // Buscamos una semilla cuya primera tirada falle contra CD 15 con +0.
    let seed = 0;
    while (dados('t', seed).prueba(0, 15).exito) seed += 1;
    const sin = dados('t', seed).prueba(0, 15);
    const con = dados('t', seed).prueba(0, 15, { inspiracion: true });
    expect(sin.inspirada).toBeUndefined();
    expect(con.inspirada).toMatchObject({ natural: sin.natural });
    const p = { inspiracion: true };
    const marca = {};
    pruebaPj(dados('t', seed), p, marca, 0, 15);
    expect(p.inspiracion).toBe(false);
    expect(marca.inspUsada).toBe(true);
  });
  it('preparar y gastar la Inspiración cambia la ficha (y no toca fichas sin ella)', () => {
    const c = createCharacter();
    expect(prepararInspiracion(c, true).oficios.inspiracion).toBe(false);
    c.combat.inspiration = true;
    const lista = prepararInspiracion(c, true);
    expect(lista.oficios.inspiracion).toBe(true);
    const gastada = guardarEstado(lista, 'mineria', { escena: { inspUsada: true, ronda: 1 } });
    expect(gastada.combat.inspiration).toBe(false);
    expect(gastada.oficios.estado.mineria.escena.inspUsada).toBeUndefined();
    const r = aplicarRecompensa(lista, { oficio: 'mineria', def: MINERIA, lotes: [], xp: 0, inspUsada: true, hpMax: 10 });
    expect(r.character.combat.inspiration).toBe(false);
    expect(roundTrip(createCharacter()).oficios).toEqual(roundTrip(createCharacter()).oficios);
  });
  it('la Tienda repite una tirada fallida si la Inspiración está preparada (no con dados manuales)', () => {
    let k = 0;
    while (rollCheck(createRng('r', k), 0, 15).success) k += 1;
    expect(rollCheck(createRng('r', k), 0, 15, undefined, { inspiracion: true }).inspirada).toBeTruthy();
    expect(rollCheck(createRng('r', k), 0, 15, 3, { inspiracion: true }).inspirada).toBeUndefined();
  });
});

describe('Inventario · categorías, armas y munición', () => {
  it('categoría elegida o deducida; esArma respeta la categoría', () => {
    expect(categoriaDe({ name: 'Balas de honda' })).toBe('municion');
    expect(esArma({ name: 'Balas de honda' })).toBe(false);
    expect(categoriaDe({ name: 'Arco largo' })).toBe('arma');
    expect(categoriaDe({ name: 'Cota de mallas' })).toBe('armadura');
    expect(categoriaDe({ name: 'Espada de juguete', cat: 'otro' })).toBe('otro');
    expect(esArma({ name: 'Espada de juguete', cat: 'otro' })).toBe(false);
    expect(filtroInventario('cat:municion').test({ name: 'Flechas' })).toBe(true);
  });
  it('la categoría y los datos del arma sobreviven al guardado', () => {
    const c = pj([{ name: 'Pistola', cat: 'arma', arma: { attackBonus: '+4', damage: '1d10 perforante', props: 'Munición (30/90), carga' } }]);
    c.equipment.weapons = [{ name: 'Revólver', attackBonus: '+3', damage: '2d8 perforante', props: 'recarga (6 disparos)', ref: 'fuego-revolver', loaded: 4 }];
    const back = roundTrip(c);
    expect(back.equipment.items[0]).toMatchObject({ cat: 'arma', arma: { damage: '1d10 perforante' } });
    expect(back.equipment.weapons[0]).toMatchObject({ ref: 'fuego-revolver', loaded: 4, props: 'recarga (6 disparos)' });
  });
  it('la Tienda pone categoría y datos de ataque al comprar', () => {
    const c = grantItem(createCharacter(), shopItems.items.find((i) => i.id === 'mosquete'), 1);
    expect(c.equipment.items[0]).toMatchObject({ cat: 'arma', arma: { damage: '1d12 perforante' } });
    const b = grantItem(createCharacter(), shopItems.items.find((i) => i.id === 'balas-plomo'), 1);
    expect(b.equipment.items[0]).toMatchObject({ name: 'Balas de plomo', quantity: 10, cat: 'municion' });
  });
  it('munición: qué usa cada arma, disparar, ráfaga y recargar', () => {
    expect(municionDe({ name: 'Arco largo' })).toBe('flechas');
    expect(municionDe({ name: 'Ballesta ligera' })).toBe('virotes');
    expect(municionDe({ name: 'Mosquete', ref: 'mosquete' })).toBe('balas');
    expect(municionDe({ name: 'Rifle láser', ref: 'fuego-rifle-laser' })).toBe('celdas');
    expect(municionDe({ name: 'Espada larga' })).toBeNull();
    const c = pj([{ name: 'Balas modernas', quantity: 12 }, { name: 'Flechas', quantity: 3 }]);
    c.equipment.weapons = [{ name: 'Fusil automático', ref: 'fuego-fusil-automatico', attackBonus: '', damage: '2d8', props: 'Munición (80/240), ráfaga, recarga (30 disparos), a dos manos' }];
    expect(recargaDe(c.equipment.weapons[0])).toBe(30);
    expect(municionEnInventario(c, 'balas-modernas').total).toBe(12);
    expect(disparar(c, 0, 10)).toMatchObject({ ok: true, quedan: 2, cargados: 20 });
    expect(disparar(c, 0, 10).error).toMatch(/suficiente/);
    expect(recargar(c, 0)).toMatchObject({ cargados: 2, max: 30 });
    disparar(c, 0, 2);
    expect(c.equipment.items.map((i) => i.name)).toEqual(['Flechas']);
  });
  it('bonificador sugerido: Destreza a distancia, competencia si la tiene', () => {
    const c = createCharacter();
    c.abilities.destreza = 16;
    const sheet = computeSheet(c);
    expect(ataqueSugerido(sheet, armaDelCatalogo('arco-largo')).texto).toBe('+3');
    expect(ataqueSugerido(sheet, armaDelCatalogo('fuego-revolver')).competente).toBe(false);
  });
});

describe('DM: dar útiles de oficio, armas de fuego y munición', () => {
  it('ofrece grupos y los da al inventario con categoría', () => {
    const grupos = dmCatalogGifts();
    expect(grupos.map((g) => g.label)).toEqual(['Útiles de oficio', 'Armas de fuego (Guía del DM)', 'Munición', 'Armas de fuego de Agarias', 'Munición de armas de fuego de Agarias']);
    const r = dmGiveCatalogItem(createCharacter(), 'fuego:fuego-pistola-laser', { quantity: 1 });
    expect(r.character.equipment.items[0]).toMatchObject({ name: 'Pistola láser', cat: 'arma', ref: 'fuego-pistola-laser' });
    const m = dmGiveCatalogItem(r.character, 'fuego:fuego-celda-energia', { quantity: 3 });
    expect(m.character.equipment.items[1]).toMatchObject({ name: 'Celda de energía', quantity: 3, cat: 'municion' });
    const p = dmGiveCatalogItem(createCharacter(), 'tienda:pico-minero', { quantity: 1, notes: 'del abuelo' });
    expect(herramientaDe(p.character).id).toBe('pico-minero');
    expect(dmGiveCatalogItem(createCharacter(), 'tienda:nada').error).toBeTruthy();
  });
});

describe('Encargos (barra de misión)', () => {
  it('cuenta lo que hay en las bolsas y lo que falta', () => {
    const c = createCharacter();
    c.oficios = { ...(c.oficios ?? {}), bolsas: { mineria: { contenido: { 'hierro|comun': 3, 'hierro|fina': 2, 'carbon|pobre': 1 } } } };
    const p = progresoEncargo(c, 'pistola');
    expect(p.req.find((r) => r.recurso === 'hierro')).toMatchObject({ tiene: 5, falta: 0 });
    expect(p.req.find((r) => r.recurso === 'carbon')).toMatchObject({ tiene: 1, falta: 2 });
    expect(p.completo).toBe(false);
    const s = seguirEncargo(c, 'pistola');
    expect(misionDe(s).encargo.id).toBe('pistola');
    expect(roundTrip(s).oficios.mision).toBe('pistola');
    expect(misionDe(seguirEncargo(s, null))).toBeNull();
  });
});

describe('Debilidades de raza y Don oscuro', () => {
  it('muestra la sensibilidad a la luz solar y las maldiciones', () => {
    const c = createCharacter();
    c.race.key = 'Enano (Duergar)';
    expect(raceWeaknesses(c).map((w) => w.name)).toContain('Sensibilidad a la luz solar');
    c.race.key = 'Enderman';
    expect(raceWeaknesses(c).map((w) => w.name)).toContain('Vulnerabilidad al Agua');
    c.race.key = 'Humano';
    expect(raceWeaknesses(c)).toEqual([]);
  });
  it('existe el don oscuro «Come recuerdos»', () => {
    expect(getFeat('Don oscuro: Come recuerdos')?.donOscuro).toBe(true);
  });
});

describe('Durabilidad 5 y pifias (AgSt 1.57)', () => {
  it('la durabilidad es 5', () => { expect(MUESCAS_MAX).toBe(5); });
  it('una pifia en la jornada rápida anota siempre una muesca (una sola)', () => {
    const pjMin = { B: 0, herramienta: { id: 'pico-minero', bono: 0, dureza: 3, muescas: 0, index: 0 }, salvacion: { destreza: 0, constitucion: 0 }, sigilo: { valor: 0 }, ilum: { modo: 'luz' }, esp: new Set(), afinidades: [], ventajaSalvRoca: false };
    let hecho = 0;
    for (let k = 0; k < 400 && hecho < 3; k += 1) {
      const r = minarRapido({ pj: { ...pjMin }, estratoId: 'I', horas: 1, seed: `s${k}` });
      if (r.error || r.tirada?.natural !== 1) continue;
      hecho += 1;
      expect(r.muescas).toBe(1);
    }
    expect(hecho).toBeGreaterThan(0);
  });
});
