// AgSt 1.59: Explotación y Confianza por piso, Maestros (Belmor, Elsa Pato) y el mapa del Atlas en la Tienda.
import { describe, it, expect } from 'vitest';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';
import * as guild from '../src/domain/shop/guild.js';
import { quoteBuy } from '../src/domain/shop/pricing.js';
import { merchantsAt } from '../src/domain/shop/presence.js';
import { estadoPiso, aplicarPresion, cambiarConfianza, hitoRecuperacion, tiradaColapso, dominanteAbatido, TEMPORADA_DIAS, IE } from '../src/domain/lord100/torre.js';
import { acceso, accesoInnato, maestrosDePiso, maestroPorId, puedeEnsenar } from '../src/domain/oficios/core/maestros.js';
import * as maestros from '../src/domain/shop/maestros.js';
import { crearDef } from '../src/domain/oficios/faena/datos.js';
import { perfilFaena } from '../src/domain/oficios/faena/perfil.js';
import { trabajar } from '../src/domain/oficios/faena/trabajo.js';
import { presionCaza } from '../src/domain/oficios/caza/caceria.js';
import { lord100Content, floorRegionId } from '../src/content/lord100.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { coinsInCp } from '../src/domain/money.js';
import LENADOR from '../src/data/oficios/lenador.json';

const ctx = buildShopContext({ world: 'lord100' });
function at(floor) {
  const w = createWorld(ctx, { seed: 'agst159', warmupDays: 0 });
  return reconcileWorld(floors.setFloor(w, ctx, floor).world, ctx);
}
const mundo = (day = 1) => ({ day, lord100: { pisos: {}, log: [] } });
function hero({ race = null, cls = 'guerrero', gp = 0 } = {}) {
  const c = createCharacter();
  c.identity.name = 'Aria';
  c.race.key = race;
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: cls, hpRoll: 10, improvement: null, featureChoices: {} }];
  return c;
}

describe('Explotación por piso', () => {
  it('un piso empieza en «Uso normal» y sube de IE con la presión', () => {
    const w = mundo();
    expect(estadoPiso(w, 1)).toMatchObject({ ie: 1, pp: 10, produccion: 1, precioPct: 0 });
    const r = aplicarPresion(w, 1, 10, 'prueba');
    expect(r).toMatchObject({ antes: 1, despues: 2 });
    const e = estadoPiso(w, 1);
    expect(e.estado.nombre).toBe('Presión');
    expect(e.produccion).toBe(0.75);
    // Subir el IE cuesta 10 de confianza (y la mitad se contagia al tramo).
    expect(e.confianza).toBe(-10);
    expect(estadoPiso(w, 2).confianza).toBe(-5);
    expect(estadoPiso(w, 6).confianza).toBe(0);
  });

  it('la capacidad depende de la escala del piso', () => {
    expect(estadoPiso(mundo(), 30).escala.capacidad).toBe(20);
    expect(estadoPiso(mundo(), 50).escala.capacidad).toBe(40);
    expect(estadoPiso(mundo(), 90).escala.capacidad).toBe(100);
  });

  it('la naturaleza se recupera por temporada (salvo con IE 4+) y la confianza vuelve hacia 0', () => {
    const w = mundo();
    aplicarPresion(w, 1, 15); // 25 PP → IE 2
    w.day = 1 + TEMPORADA_DIAS; // una temporada
    let e = estadoPiso(w, 1);
    expect(e.pp).toBe(20);
    expect(e.confianza).toBe(-5);
    const w2 = mundo();
    aplicarPresion(w2, 1, 35); // 45 PP → IE 4: no se regenera
    w2.day = 1 + TEMPORADA_DIAS * 3;
    e = estadoPiso(w2, 1);
    expect(e.pp).toBe(45);
  });

  it('los pisos de memoria larga no olvidan', () => {
    const w = mundo();
    cambiarConfianza(w, 27, -30, 'saqueo');
    w.day = 1 + TEMPORADA_DIAS * 4;
    expect(estadoPiso(w, 27).confianza).toBe(-30);
    expect(estadoPiso(w, 26).confianza).toBe(0); // −15 contagiado, que sí se olvida
  });

  it('colapso: comercio cerrado, tirada de pérdida y techo; hitos de recuperación', () => {
    const w = mundo();
    const r = aplicarPresion(w, 1, 50);
    expect(r.colapso).toBe(true);
    expect(estadoPiso(w, 1).comercioCerrado).toMatch(/Colapso/);
    const t = tiradaColapso(w, 1, () => 2);
    expect(t.tiradas.every((x) => x.perdido)).toBe(true);
    expect(estadoPiso(w, 1).perdidos.length).toBe(2);
    expect(estadoPiso(w, 1).techo).toBe(90);
    hitoRecuperacion(w, 1);
    expect(estadoPiso(w, 1).ie).toBe(4);
    expect(dominanteAbatido(w, 1)).toBe(true);
    expect(dominanteAbatido(w, 1)).toBe(false);
  });

  it('mueve los precios de la Tienda del piso y cierra el comercio en Colapso u Hostil', () => {
    let w = at(1);
    const shop = merchantsAt(w, ctx, ctx.regions.get(floorRegionId(1)).locations[0].id, null).map((m) => m.shop).find((s) => s && Object.keys(w.shops[s.id]?.stock ?? {}).length);
    const itemId = Object.keys(w.shops[shop.id].stock)[0];
    const base = quoteBuy(w, ctx, { shopId: shop.id, itemId });
    expect(base.factors.some((f) => f.key === 'explotacion')).toBe(false);
    w = structuredClone(w);
    aplicarPresion(w, 1, 20); // IE 3: +25 %
    const caro = quoteBuy(w, ctx, { shopId: shop.id, itemId });
    expect(caro.factors.find((f) => f.key === 'explotacion').pct).toBe(0.25);
    expect(caro.listUnit).toBeGreaterThan(base.listUnit);
    aplicarPresion(w, 1, 30);
    expect(quoteBuy(w, ctx, { shopId: shop.id, itemId }).refused).toMatch(/Colapso/);
  });
});

describe('Explotación en los Oficios', () => {
  const def = crearDef(LENADOR);
  const pj = () => { const c = hero(); c.abilities.fuerza = 16; return perfilFaena(c, computeSheet(c), LENADOR); };
  it('talar a destajo en un piso suma presión; en práctica no', () => {
    const r = trabajar({ def, pj: pj(), zonaId: 'I', horas: 4, seed: 's1', tecnica: 'destajo', piso: 2 });
    if (r.lotes.length) expect(r.presion).toEqual([expect.objectContaining({ pp: 1 })]);
    expect(trabajar({ def, pj: pj(), zonaId: 'I', horas: 4, seed: 's1', tecnica: 'destajo', piso: 2, practica: true }).presion).toBeUndefined();
    expect(trabajar({ def, pj: pj(), zonaId: 'I', horas: 4, seed: 's1', tecnica: 'normal', piso: 2 }).presion).toBeUndefined();
  });
  it('un piso explotado da menos', () => {
    let normal = 0;
    let malo = 0;
    for (let i = 0; i < 30; i++) {
      normal += trabajar({ def, pj: pj(), zonaId: 'I', horas: 8, seed: `x${i}`, piso: 2 }).lotes.length;
      malo += trabajar({ def, pj: pj(), zonaId: 'I', horas: 8, seed: `x${i}`, piso: 2, explotacion: { ie: 4, produccion: 0.25, perdidos: [] } }).lotes.length;
    }
    expect(malo).toBeLessThan(normal);
  });
  it('la caza cuenta la cuota y el dominante', () => {
    expect(presionCaza({ piso: 3, cobradas: 2 })).toEqual([]);
    expect(presionCaza({ piso: 3, cobradas: 4, dominante: 'Oso' }).map((p) => p.pp)).toEqual([1, 5]);
    expect(presionCaza({ piso: 3, cobradas: 9, practica: true })).toEqual([]);
    expect(presionCaza({ piso: null, cobradas: 9 })).toEqual([]);
  });
});

describe('Maestros', () => {
  it('Belmor (Leyenda, sólo con permiso del DM) y Elsa Pato (Maestra sastre) están en el piso 3 y en ningún otro', () => {
    const p3 = maestrosDePiso(3);
    const belmor = p3.find((m) => m.id === 'belmor');
    expect(belmor).toMatchObject({ nombre: 'Belmor', profesion: 'forja', rango: 'leyenda', condicion: 'dm', ensena: true });
    expect(p3.find((m) => m.id === 'elsa-pato')).toMatchObject({ profesion: 'sastreria', rango: 'maestro', condicion: 'pago' });
    for (let f = 1; f <= 99; f++) {
      if (f === 3) continue;
      const ids = maestrosDePiso(f).map((m) => m.id);
      expect(ids).not.toContain('belmor');
      expect(ids).not.toContain('elsa-pato');
      // Ningún maestro generado es Leyenda.
      expect(maestrosDePiso(f).some((m) => m.rango === 'leyenda')).toBe(false);
    }
    expect(maestroPorId('belmor').piso).toBe(3);
  });

  it('Novato y Aprendiz no pueden enseñar', () => {
    expect(puedeEnsenar('novato')).toBe(false);
    expect(puedeEnsenar('aprendiz')).toBe(false);
    expect(puedeEnsenar('oficial')).toBe(true);
    const todos = Array.from({ length: 99 }, (_, i) => maestrosDePiso(i + 1)).flat();
    expect(todos.filter((m) => !m.ensena).every((m) => ['novato', 'aprendiz'].includes(m.rango))).toBe(true);
  });

  it('acceso: libre fuera de la Torre; innato por raza o clase; si no, hace falta Maestro', () => {
    const base = { charId: 'a', torre: true, maestros: { aprendidos: {} } };
    expect(acceso({ ...base, character: hero(), oficio: 'lenador' }).ok).toBe(true);
    expect(acceso({ ...base, torre: false, character: hero(), oficio: 'caza' }).ok).toBe(true);
    expect(acceso({ ...base, character: hero(), oficio: 'caza' })).toMatchObject({ ok: false, motivo: 'falta' });
    expect(accesoInnato(hero({ race: 'Enano de las Colinas' }), 'forja')).toBeTruthy();
    expect(accesoInnato(hero({ race: 'Alto Elfo' }), 'caza')).toBeTruthy();
    expect(accesoInnato(hero({ race: 'Medio Elfo' }), 'caza')).toBeNull();
    expect(accesoInnato(hero({ race: 'Dracónido Erudito (Vacío)' }), 'domesticacion')).toBeTruthy();
    expect(accesoInnato(hero({ race: 'Dracónido (Fuego)' }), 'domesticacion')).toBeNull();
    expect(accesoInnato(hero({ cls: 'artifice' }), 'alfareria')).toBeTruthy();
    expect(acceso({ ...base, character: hero(), oficio: 'alfareria', xp: 40 }).motivo).toBe('previo');
    expect(acceso({ ...base, maestros: { aprendidos: { a: { caza: { nombre: 'X' } } } }, character: hero(), oficio: 'caza' }).motivo).toBe('aprendido');
  });

  it('en el Gremio: pagar a Elsa enseña Sastrería; Belmor sólo con la aprobación del DM', () => {
    const w = at(3);
    const shopId = guild.guildOnFloor(ctx, 3).shopId;
    const rico = hero({ gp: 1000 });
    const view = maestros.maestrosView(w, ctx, { shopId, charId: 'a', character: rico });
    expect(view.lista.map((m) => m.id)).toEqual(expect.arrayContaining(['belmor', 'elsa-pato']));

    const pobre = maestros.aprenderPagando(w, ctx, { shopId, maestroId: 'elsa-pato', charId: 'a', character: hero({ gp: 0 }) });
    expect(pobre.error).toMatch(/cuesta/);
    const ok = maestros.aprenderPagando(w, ctx, { shopId, maestroId: 'elsa-pato', charId: 'a', character: rico });
    expect(ok.error).toBeUndefined();
    expect(ok.world.maestros.aprendidos.a.sastreria.nombre).toBe('Elsa Pato');
    expect(coinsInCp(ok.character.equipment.coins)).toBeLessThan(coinsInCp(rico.equipment.coins));

    expect(maestros.aprenderPagando(w, ctx, { shopId, maestroId: 'belmor', charId: 'a', character: rico }).error).toMatch(/no enseña por dinero/);
    const sol = maestros.solicitar(w, ctx, { shopId, maestroId: 'belmor', charId: 'a', charName: 'Aria' });
    expect(sol.world.maestros.solicitudes).toHaveLength(1);
    expect(maestros.solicitar(sol.world, ctx, { shopId, maestroId: 'belmor', charId: 'a' }).error).toMatch(/pendiente/);
    const id = sol.world.maestros.solicitudes[0].id;
    expect(maestros.resolverSolicitud(sol.world, { id, aprobar: true, isDm: false }).error).toMatch(/DM/);
    const dm = maestros.resolverSolicitud(sol.world, { id, aprobar: true, isDm: true });
    expect(dm.world.maestros.aprendidos.a.forja.nombre).toBe('Belmor');

    // Belmor no está en el Gremio de otro piso.
    const w4 = at(4);
    expect(maestros.solicitar(w4, ctx, { shopId: guild.guildOnFloor(ctx, 4).shopId, maestroId: 'belmor', charId: 'a' }).error).toMatch(/no está/);
  });
});

describe('Elsa Pato en la Tienda', () => {
  it('es la sastre fija del piso 3 y la Jefa de su Gremio', () => {
    const elsa = lord100Content().mercader.filter((m) => m.item.name === 'Elsa Pato');
    expect(elsa).toHaveLength(1);
    expect(elsa[0].item).toMatchObject({ profession: 'sastre', floor: 3 });
    expect(guild.guildOnFloor(ctx, 3).profile.head.nombre).toBe('Elsa Pato');
    expect(IE).toHaveLength(6);
  });
});
