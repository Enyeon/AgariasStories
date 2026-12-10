// AgSt 1.85: Alquimista, fase E2 (maestros alquimistas, recetarios, recetas inventadas y concedidas).
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';
import * as guild from '../src/domain/shop/guild.js';
import * as maestros from '../src/domain/shop/maestros.js';
import { maestrosDePiso, maestroPorId, acceso } from '../src/domain/oficios/core/maestros.js';
import { RECETAS, recetaDe, catalogoRecetas, recetarioDe, ALQUIMIA as CFG } from '../src/domain/oficios/alquimia/datos.js';
import { perfilAlquimia, recetasConocidas } from '../src/domain/oficios/alquimia/perfil.js';
import { experimentar, efectoDe, recetaDeMezcla, itemDePocion } from '../src/domain/oficios/alquimia/acciones.js';
import { librosDe, estudiar, hojaDe, copiaDeReceta, validarInventada, sugerencia, concederReceta, alcanzaReceta, precioReceta } from '../src/domain/oficios/alquimia/ensenanza.js';
import { proponerReceta, resolverReceta, alquimiaMundo, inventadasPendientes } from '../src/domain/shop/alquimia-dm.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import ITEMS from '../src/data/shop/items.json';
import SHOPS from '../src/data/shop/shops.json';

const LISTA = ITEMS.items ?? ITEMS;
function pj({ int = 16, xp = 0, gp = 0, items = [] } = {}) {
  const c = createCharacter();
  c.identity.name = 'Retorta';
  c.abilities.inteligencia = int;
  c.levels = [{ classKey: 'mago', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.equipment.coins.gp = gp;
  c.equipment.items = [{ name: 'Suministros de alquimista', quantity: 1 }, ...items];
  c.oficios = { maestria: { alquimia: { xp } } };
  return c;
}
const perfil = (c, mundo = null, charId = 'a') => perfilAlquimia(c, computeSheet(c), { mundo, charId });
const buscar = (fn, pred) => { for (let i = 0; i < 4000; i += 1) { const r = fn(`s${i}`); if (pred(r)) return r; } throw new Error('no encontrado'); };
const mundoVacio = () => ({ day: 4, alquimia: { inventadas: [], recetas: {} } });
const propuesta = { nombre: 'Tónico de la niebla', familia: 'utilidad', esencias: ['sombra', 'frio'], efecto: 'Durante 1 hora, tu aliento forma una niebla ligera.' };

describe('recetas inventadas: bandeja del DM', () => {
  it('validación: nombre, efecto, esencias y mezclas que ya existen', () => {
    expect(validarInventada({ ...propuesta, nombre: 'x' }).error).toMatch(/nombre/);
    expect(validarInventada({ ...propuesta, efecto: 'poco' }).error).toMatch(/efecto/);
    expect(validarInventada({ ...propuesta, esencias: ['luz'] }).error).toMatch(/de 2 a 4/);
    expect(validarInventada({ ...propuesta, esencias: ['luz', 'vigor'] }).error).toMatch(/Luz embotellada/);
    expect(validarInventada({ ...propuesta, esencias: ['frio', 'sombra', 'inventada'] }).esencias).toEqual(['frio', 'sombra']);
  });
  it('proponer, aprobar con valores del DM, rechazar y reabrir', () => {
    const p = proponerReceta(mundoVacio(), { id: 'inv-abc123', charId: 'a', charName: 'Retorta', dia: 4, ...propuesta });
    expect(p.error).toBeUndefined();
    expect(inventadasPendientes(p.world)).toHaveLength(1);
    // La misma mezcla, pendiente, no se repite; el mismo id es idempotente.
    expect(proponerReceta(p.world, { id: 'inv-otra1', charId: 'b', ...propuesta }).error).toMatch(/ya propuso/);
    expect(proponerReceta(p.world, { id: 'inv-abc123', charId: 'a', ...propuesta }).world).toBe(p.world);
    expect(resolverReceta(p.world, { id: 'inv-abc123', aprobar: true, isDm: false }).error).toMatch(/DM/);
    const ok = resolverReceta(p.world, { id: 'inv-abc123', aprobar: true, rango: 1, cd: 99, horas: 2, valorCp: 4000, efecto: 'Durante 1 hora, ventaja en Sigilo en la niebla que exhalas.', respuesta: 'Te la acepto', isDm: true });
    const x = ok.world.alquimia.inventadas[0];
    expect(x).toMatchObject({ estado: 'aprobada', rango: 1, cd: 30, horas: 2, valorCp: 4000, respuesta: 'Te la acepto' });
    expect(x.efecto).toMatch(/Sigilo/);
    const no = resolverReceta(ok.world, { id: 'inv-abc123', aprobar: false, isDm: true });
    expect(no.world.alquimia.inventadas[0].estado).toBe('rechazada');
    expect(resolverReceta(no.world, { id: 'inv-abc123', aprobar: null, isDm: true }).world.alquimia.inventadas[0].estado).toBe('pendiente');
  });
  it('máximo de pendientes por PJ', () => {
    let w = mundoVacio();
    const mezclas = [['luz', 'frio'], ['luz', 'rayo'], ['luz', 'mente']];
    mezclas.forEach((es, i) => { w = proponerReceta(w, { id: `inv-n${i}xx`, charId: 'a', ...propuesta, esencias: es }).world; });
    expect(proponerReceta(w, { id: 'inv-n9xx', charId: 'a', ...propuesta, esencias: ['luz', 'fuerza'] }).error).toMatch(/esperando al DM/);
  });
  it('la sugerencia sube con el rango', () => {
    expect(sugerencia(0, 2)).toEqual({ rango: 0, cd: 11, horas: 1, valorCp: 2500 });
    expect(sugerencia(3, 3).cd).toBe(18);
  });
});

describe('quién sabe una inventada', () => {
  const aprobada = () => {
    const p = proponerReceta(mundoVacio(), { id: 'inv-abc123', charId: 'a', charName: 'Retorta', ...propuesta });
    return resolverReceta(p.world, { id: 'inv-abc123', aprobar: true, rango: 0, cd: 12, horas: 1, valorCp: 3000, isDm: true }).world;
  };
  it('el inventor la sabe; los demás, no', () => {
    const mundo = alquimiaMundo(aprobada());
    expect(recetasConocidas(pj(), { mundo, charId: 'a' }).some((r) => r.id === 'inv-abc123')).toBe(true);
    expect(recetasConocidas(pj(), { mundo, charId: 'b' }).some((r) => r.id === 'inv-abc123')).toBe(false);
    expect(catalogoRecetas(mundo)).toHaveLength(RECETAS.length + 1);
    expect(recetaDe('inv-abc123', mundo).inventada).toBe(true);
    expect(recetaDe('inv-abc123')).toBeNull();
  });
  it('otro PJ la descubre experimentando; su efecto es el que fijó el DM', () => {
    const mundo = alquimiaMundo(aprobada());
    expect(recetaDeMezcla(['frio', 'sombra'], mundo).id).toBe('inv-abc123');
    const p = perfil(pj(), mundo, 'b');
    const r = buscar((s) => experimentar({ pj: p, esencias: ['sombra', 'frio'], conocidas: p.recetas.map((x) => x.id), seed: s, mundo }), (x) => x.tirada.exito);
    expect(r.aprende).toBe(true);
    const receta = recetaDe('inv-abc123', mundo);
    expect(efectoDe(receta, 3)).toBe(propuesta.efecto);
    expect(itemDePocion({ receta, calidad: 1, n: 1, valorCp: 3000 }).ref).toBe('alq-inv-abc123-comun');
  });
  it('copia: el inventor la escribe en una hoja; otro PJ la estudia', () => {
    const mundo = alquimiaMundo(aprobada());
    const receta = recetaDe('inv-abc123', mundo);
    const copia = copiaDeReceta(receta, 'Retorta');
    expect(copia.ref).toBe('alq-receta:inv-abc123');
    const otro = pj({ items: [copia] });
    // La copia sobrevive a la validación de la ficha (el ref se guarda).
    expect(normalizeCharacter(otro).character.equipment.items.some((i) => i.ref === 'alq-receta:inv-abc123')).toBe(true);
    const libros = librosDe(otro, mundo);
    expect(libros[0]).toMatchObject({ copia: true, id: 'alq-receta:inv-abc123' });
    const r = estudiar({ pj: perfil(otro, mundo, 'b'), libro: libros[0], conocidas: [] });
    expect(r.aprende.map((x) => x.id)).toEqual(['inv-abc123']);
    // Una copia de otra campaña no se puede estudiar.
    expect(estudiar({ pj: perfil(otro), libro: librosDe(otro)[0] }).error).toMatch(/no existe/);
    expect(hojaDe(pj({ items: [{ name: 'Hoja de papel', quantity: 2, ref: 'papel' }] }))).toBe(1);
    expect(hojaDe(pj())).toBe(-1);
  });
});

describe('recetarios de la Tienda', () => {
  it('existen en la Tienda (exclusivos) y en el grupo del Alquimista', () => {
    for (const l of CFG.recetarios) {
      const it = LISTA.find((x) => x.id === l.id);
      expect(it, l.id).toBeTruthy();
      expect(it.tags).toContain('exclusivo');
      for (const id of l.recetas) expect(recetaDe(id), id).toBeTruthy();
      expect(JSON.stringify(SHOPS)).toContain(`"${l.id}"`);
    }
  });
  it('se estudia lo que está a tu alcance (un rango por encima)', () => {
    const c = pj({ items: [{ name: 'Códice de remedios y elixires', quantity: 1, ref: 'recetario-mayor' }] });
    const libro = librosDe(c)[0];
    expect(libro.nombre).toBe(recetarioDe('recetario-mayor').nombre);
    // Novato: nada de rango 2+.
    expect(estudiar({ pj: perfil(c), libro }).error).toMatch(/queda grande/);
    const oficial = pj({ xp: 400, items: c.equipment.items.slice(1) });
    const p = perfil(oficial);
    const r = estudiar({ pj: p, libro: librosDe(oficial)[0] });
    expect(r.aprende.every((x) => alcanzaReceta(p, x))).toBe(true);
    expect(r.aprende.length + r.grandes.length).toBe(5);
    expect(r.horas).toBe(2);
    expect(estudiar({ pj: p, libro: librosDe(oficial)[0], conocidas: recetarioDe('recetario-mayor').recetas }).error).toMatch(/Ya sabes/);
  });
});

describe('el DM concede una receta', () => {
  it('va a la ficha, con su acontecimiento', () => {
    const r = concederReceta(pj(), 'aceite-sombra', 'grimorio');
    expect(r.character.oficios.estado.alquimia.recetas).toContain('aceite-sombra');
    expect(r.events[0].text).toMatch(/Aceite de Sombra.*grimorio/);
    expect(recetasConocidas(r.character).some((x) => x.id === 'aceite-sombra')).toBe(true);
    expect(concederReceta(pj(), 'nada').error).toBeTruthy();
  });
});

describe('Maestro alquimista en el Gremio de cada piso', () => {
  const ctx = buildShopContext({ world: 'lord100' });
  const at = (floor) => reconcileWorld(floors.setFloor(createWorld(ctx, { seed: 'agst185', warmupDays: 0 }), ctx, floor).world, ctx);
  it('2.22: en los pisos con hierbas viven uno o dos alquimistas; los de antes se siguen encontrando por su id', () => {
    for (const p of [1, 3, 40, 99]) {
      const lista = maestrosDePiso(p);
      const alq = lista.filter((m) => m.profesion === 'alquimia');
      expect(alq.length).toBeGreaterThanOrEqual(1);
      expect(alq.length).toBeLessThanOrEqual(2);
      for (const [k, m] of alq.entries()) {
        expect(m.id).toBe(`l100-${p}-alquimia-${k}`);
        expect([m.ensena, m.precio, m.recetas]).toEqual([true, 0, true]);
        expect(maestroPorId(m.id).nombre).toBe(m.nombre);
      }
      expect(maestroPorId(`l100-${p}-alq`)?.profesion).toBe('alquimia');
    }
    // El oficio sigue libre: no necesita maestro.
    expect(acceso({ character: pj(), charId: 'a', oficio: 'alquimia', torre: true, maestros: {} }).ok).toBe(true);
  });
  it('enseña recetas (no la profesión); se paga o se pide al DM', () => {
    let found = null;
    for (let f = 1; f <= 40 && !found; f++) {
      const shopId = guild.guildOnFloor(ctx, f)?.shopId;
      if (!shopId) continue;
      const m = maestrosDePiso(f).find((x) => x.recetas && x.condicion === 'pago');
      if (m) found = { w: at(f), shopId, m, f };
    }
    expect(found).toBeTruthy();
    const { w, shopId, m, f } = found;
    const rico = pj({ gp: 500 });
    const v = maestros.maestrosView(w, ctx, { shopId, charId: 'a', character: rico });
    const vm = v.lista.find((x) => x.id === m.id);
    expect(vm.ensenaRecetas.some((r) => r.inicial)).toBe(false);
    expect(vm.ensenaRecetas.find((r) => r.id === 'balsamo').alcance).toBe(true);
    expect(maestros.aprenderPagando(w, ctx, { shopId, maestroId: m.id, charId: 'a', character: rico }).error).toMatch(/no necesita maestro/);
    const r = maestros.aprenderRecetaPagando(w, ctx, { shopId, maestroId: m.id, recetaId: 'balsamo', charId: 'a', character: rico });
    expect(r.error).toBeUndefined();
    expect(r.character.oficios.estado.alquimia.recetas).toContain('balsamo');
    expect(precioReceta(recetaDe('balsamo'), f)).toBeGreaterThan(0);
    expect(maestros.aprenderRecetaPagando(w, ctx, { shopId, maestroId: m.id, recetaId: 'balsamo', charId: 'a', character: r.character }).error).toMatch(/Ya sabes/);
    expect(maestros.aprenderRecetaPagando(w, ctx, { shopId, maestroId: m.id, recetaId: 'curacion-moderada', charId: 'a', character: pj({ gp: 500 }) }).error).toMatch(/grande/);
  });
  it('con favor u obra, el DM aprueba y la receta queda en el mundo', () => {
    let found = null;
    for (let f = 1; f <= 60 && !found; f++) {
      const shopId = guild.guildOnFloor(ctx, f)?.shopId;
      if (!shopId) continue;
      const m = maestrosDePiso(f).find((x) => x.recetas && x.condicion !== 'pago');
      if (m) found = { w: at(f), shopId, m };
    }
    const { w, shopId, m } = found;
    const c = pj();
    const sol = maestros.solicitarReceta(w, ctx, { shopId, maestroId: m.id, recetaId: 'trepar', charId: 'a', charName: 'Retorta', character: c });
    expect(sol.error).toBeUndefined();
    const id = sol.world.maestros.solicitudes.at(-1).id;
    const ok = maestros.resolverSolicitud(sol.world, { id, aprobar: true, isDm: true });
    expect(ok.world.alquimia.recetas.a.trepar.nombre).toBe(m.nombre);
    expect(ok.message).toMatch(/Poción de trepar/);
    expect(recetasConocidas(c, { mundo: alquimiaMundo(ok.world), charId: 'a' }).some((x) => x.id === 'trepar')).toBe(true);
    expect(maestros.solicitarReceta(ok.world, ctx, { shopId, maestroId: m.id, recetaId: 'trepar', charId: 'a', character: c }).error).toMatch(/Ya sabes/);
  });
});
