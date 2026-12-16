// AgSt 2.22: CD de Trazar más baja y por partes; diseños como páginas del
// grimorio y Grimorio de lo cotidiano; pasar páginas a un soporte; maestros
// según los materiales de cada piso; emojis de respaldo.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { CICLO, normalizarHoja, anclasLibres, diagramar, contarCirculos, profundidad } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { costosDe, cdTrazarDe, probar, pasarASoporte } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { asegurarCiclo, paginaDiseno } from '../src/domain/oficios/ciclotecnia/regalos.js';
import { grimoriosDe, quitarPagina, normalizarGrimorio } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { cicloDe } from '../src/domain/oficios/ciclotecnia/estado.js';
import { libroHtml } from '../src/views/oficios/ciclotecnia/libro.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { computeSheet } from '../src/domain/rules.js';
import { maestrosDePiso, oficiosDePiso, materialesDePiso, maestroPorId } from '../src/domain/oficios/core/maestros.js';
import MAESTROS from '../src/data/oficios/maestros.json';
import { buildShopContext } from '../src/services/shop.js';
import { createWorld, reconcileWorld } from '../src/domain/shop/simulation.js';
import * as floors from '../src/domain/shop/floors.js';
import * as guild from '../src/domain/shop/guild.js';
import * as maestros from '../src/domain/shop/maestros.js';

const T = (id) => normalizarHoja(CICLO.canon.find((t) => t.id === id).hoja);
function pj({ dm = false, tinta = 20 } = {}) {
  const c = createCharacter();
  c.identity.name = dm ? 'DM' : 'Ana';
  c.settings.personajeDm = dm;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: tinta, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }), createItem({ name: 'Pergamino', quantity: 1, ref: 'pergamino' }));
  return c;
}

describe('CD de Trazar (2.22)', () => {
  it('8 + 1 por cada 4 círculos + niveles: un +8 ya alcanza los diseños grandes', () => {
    const tres = T('tres-corrientes');
    expect(cdTrazarDe(tres)).toBe(CICLO.cd.trazar + Math.floor(contarCirculos(tres) / 4) + profundidad(tres));
    expect(cdTrazarDe(tres)).toBeLessThanOrEqual(8 + 20);
    expect(costosDe(T('escudo-menor')).cdTrazar).toBeLessThanOrEqual(12);
  });
  it('un diagrama se traza por partes (cada una con su CD) y las uniones con una tirada fácil', () => {
    const tres = T('tres-corrientes');
    const d = diagramar(tres, T('impulso'), { ancla: anclasLibres(tres)[0], nombre: 'Impulso' });
    const cost = costosDe(d);
    expect(cost.partes).toEqual([{ nombre: 'Principal', cd: cdTrazarDe(tres) }, { nombre: 'Impulso', cd: cdTrazarDe(T('impulso')) }]);
    expect(cost.cdUnir).toBe(11);
    const c = pj({ dm: true });
    const r = probar(c, computeSheet(c), { hoja: d, soporte: 'papel', energia: 'dm', perfil: { bono: 8 }, seed: 'x' });
    expect(r.tiradas.partes).toHaveLength(2);
    expect(r.tiradas.union.cd).toBe(11);
    expect(r.tiradas.partes.map((p) => p.cd)).toEqual(cost.partes.map((p) => p.cd));
  });
  it('si falla una parte, el trazo es defectuoso y dice dónde', () => {
    const e = T('escudo-menor');
    const d = diagramar(e, T('iluminar'), { ancla: anclasLibres(e)[0] }); // sin riesgos: falla como trazo
    const c = pj({ dm: true });
    const r = probar(c, computeSheet(c), { hoja: d, soporte: 'papel', energia: 'dm', perfil: { bono: -30 }, seed: 'x' });
    expect(r.res.tipo).toBe('trazo');
    expect(r.res.texto).toMatch(/\(en el principal\)/);
  });
});

describe('diseños en el grimorio (2.22)', () => {
  it('al entrar: Grimorio I y, de regalo, el Grimorio de lo cotidiano con sus diseños, una sola vez', () => {
    const c = pj();
    const r = asegurarCiclo(c, { dia: 3 });
    expect(r.cambio).toBe(true);
    const gs = grimoriosDe(c);
    expect(gs.map((g) => g.nombre)).toEqual(['Grimorio I', 'Grimorio de lo cotidiano']);
    const cot = gs[1];
    expect(cot.paginas.map((p) => p.nombre)).toEqual(CICLO.canon.filter((t) => t.tipo === 'cotidiano').map((t) => t.nombre));
    expect(cot.paginas.every((p) => p.tipo === 'exito' && p.res.tipo === 'exito')).toBe(true);
    expect(r.eventos.join(' ')).toMatch(/Grimorio de lo cotidiano/);
    // Si lo pierde, no vuelve.
    c.equipment.items.splice(gs[1].index, 1);
    expect(asegurarCiclo(c).cambio).toBe(false);
    expect(grimoriosDe(c)).toHaveLength(1);
  });
  it('un PJ que ya había entrado también lo recibe (sin tocar su Grimorio I)', () => {
    const c = pj();
    c.equipment.items.push(createItem({ name: 'Grimorio I', quantity: 1, ref: 'grimorio-ciclotecnia', grimorio: { n: 1, paginas: [{ id: 'a', tipo: 'fracaso', nombre: 'Mío', nota: '', dia: 1, hoja: T('impulso'), res: { tipo: 'oculto' }, gasto: '' }] } }));
    asegurarCiclo(c);
    const gs = grimoriosDe(c);
    expect(gs.map((g) => [g.n, g.nombre, g.paginas.length])).toEqual([[1, 'Grimorio I', 1], [2, 'Grimorio de lo cotidiano', 10]]);
  });
  it('cada diseño descubierto se escribe como página una vez; si se arranca, no vuelve; sin lugar, espera', () => {
    const c = pj();
    asegurarCiclo(c);
    const est = cicloDe(c);
    est.saberes.disenos = ['impulso', 'restaurador'];
    c.oficios.estado.ciclotecnia = est;
    const r = asegurarCiclo(c, { dia: 5 });
    expect(r.eventos.filter((t) => /Escribe el diseño/.test(t))).toHaveLength(2);
    const g1 = grimoriosDe(c)[0];
    expect(g1.paginas.map((p) => p.nombre)).toEqual(['Impulso', 'Restaurador']);
    expect(cicloDe(c).escritos).toEqual(['impulso', 'restaurador']);
    quitarPagina(c, 1, g1.paginas[0].id);
    expect(asegurarCiclo(c).cambio).toBe(false);
    // Todo lleno: espera.
    for (const g of grimoriosDe(c)) c.equipment.items[g.index].grimorio.paginas = Array.from({ length: 30 }, (_, i) => ({ ...paginaDiseno(CICLO.canon[0]), id: `x${g.n}-${i}` }));
    const est2 = cicloDe(c);
    est2.saberes.disenos.push('disipador');
    c.oficios.estado.ciclotecnia = est2;
    expect(asegurarCiclo(c).cambio).toBe(false);
    expect(cicloDe(c).escritos).not.toContain('disipador');
  });
  it('el regalo sobrevive a la validación del documento', () => {
    const c = pj();
    asegurarCiclo(c);
    const vuelta = parseDocument(JSON.parse(JSON.stringify(createDocument(c))));
    const gs = grimoriosDe(vuelta.character);
    expect(gs[1].cotidiano).toBe(true);
    expect(cicloDe(vuelta.character).regaloCotidiano).toBe(true);
    expect(normalizarGrimorio({ n: 2, paginas: [], cotidiano: true }).cotidiano).toBe(true);
  });
});

describe('pasar una página a un soporte (2.22)', () => {
  it('se copia sin tirada: gasta el soporte y la tinta, y va al inventario con ícono de papel', () => {
    const c = pj();
    asegurarCiclo(c);
    const pagina = grimoriosDe(c)[1].paginas[0];
    const r = pasarASoporte(c, { pagina, soporte: 'pergamino', dia: 2 });
    expect(r.error).toBeUndefined();
    expect(r.item.icon).toBe('📜');
    expect(r.item.circulo).toMatchObject({ nombre: pagina.nombre, soporte: 'pergamino', usos: 3 });
    expect(r.character.equipment.items.some((it) => it.ref === 'pergamino')).toBe(false);
    const tinta = (ch) => ch.equipment.items.find((it) => it.ref === 'tinta-arcana')?.quantity ?? 0;
    expect(tinta(r.character)).toBe(tinta(c) - costosDe(pagina.hoja).tinta);
    expect(c.equipment.items.some((it) => it.circulo)).toBe(false); // no toca el original
  });
  it('sólo Éxitos que funcionan sin dudas, con el soporte y la tinta que hacen falta', () => {
    const c = pj({ tinta: 0 });
    asegurarCiclo(c);
    const pagina = grimoriosDe(c)[1].paginas[0];
    expect(pasarASoporte(c, { pagina, soporte: 'papel' }).error).toMatch(/tinta/);
    expect(pasarASoporte(pj(), { pagina: { ...pagina, tipo: 'fracaso' }, soporte: 'papel' }).error).toMatch(/Éxitos/);
    expect(pasarASoporte(pj(), { pagina: { ...paginaDiseno(CICLO.canon.find((t) => t.id === 'hafalth')) }, soporte: 'papel' }).error).toMatch(/sin dudas/);
    expect(pasarASoporte(pj(), { pagina, soporte: 'lugar' }).error).toMatch(/dónde/);
  });
  it('el libro ofrece «Pasar a» en las páginas de Éxitos', () => {
    const c = pj();
    asegurarCiclo(c);
    const g = grimoriosDe(c)[1];
    const out = String(libroHtml(g, { seccion: 'exito', editable: true, accion: 'pasar', soportes: [{ id: 'papel', nombre: 'Hoja de papel', ok: true }] }));
    expect(out).toContain('data-cl-pasar');
    expect(String(libroHtml(g, { seccion: 'fracaso', editable: true, accion: 'pasar', soportes: [{ id: 'papel', nombre: 'Hoja de papel', ok: true }] }))).not.toContain('data-cl-pasar');
  });
});

describe('maestros según los materiales del piso (2.22)', () => {
  const POR = Object.entries(MAESTROS.porPiso).filter(([k]) => !k.startsWith('$'));
  it('todos los pisos tienen maestros, y cada uno vive donde están sus materiales', () => {
    for (let p = 1; p <= 99; p += 1) {
      const lista = maestrosDePiso(p);
      expect(lista.length, `piso ${p}`).toBeGreaterThan(0);
      const { tags, oficios } = materialesDePiso(p);
      const hay = (o) => (o.startsWith('oficio:') ? oficios.has(o.slice(7)) : tags.has(o));
      for (const m of lista.filter((x) => !x.fijo)) {
        const cfg = Object.fromEntries(POR)[m.profesion];
        expect(cfg.requiere.every((g) => g.some(hay)), `${m.id}`).toBe(true);
      }
    }
  });
  it('uno o más por oficio, cada uno con una especialidad distinta', () => {
    for (const p of [1, 18, 50]) {
      const lista = maestrosDePiso(p).filter((m) => !m.fijo);
      for (const o of oficiosDePiso(p)) {
        const suyos = lista.filter((m) => m.profesion === o.id);
        expect(suyos.length).toBeGreaterThanOrEqual(1);
        expect(new Set(suyos.map((m) => m.especialidad)).size).toBe(suyos.length);
      }
    }
  });
  it('los de oficios sin maestro son lore: no se pueden «aprender»', () => {
    const ctx = buildShopContext({ world: 'lord100' });
    let p = 1;
    let m = null;
    for (; p <= 99 && !m; p += 1) m = maestrosDePiso(p).find((x) => x.lore && x.ensena) ?? null;
    p -= 1;
    const w = reconcileWorld(floors.setFloor(createWorld(ctx, { seed: 'agst222', warmupDays: 0 }), ctx, p).world, ctx);
    const shopId = guild.guildOnFloor(ctx, p).shopId;
    const c = pj();
    c.equipment.coins.gp = 10000;
    expect(maestros.aprenderPagando(w, ctx, { shopId, maestroId: m.id, charId: 'a', character: c }).error).toMatch(/no necesita maestro/);
    expect(maestroPorId(m.id).nombre).toBe(m.nombre);
  });
});

describe('emojis de respaldo (2.22)', () => {
  it('las fuentes están en la app y van al final de cada pila', () => {
    for (const f of ['twemoji.woff2', 'simbolos-a.woff2', 'simbolos-b.woff2', 'simbolos-c.woff2', 'simbolos-d.woff2', 'twemoji-LICENSE.txt']) expect(existsSync(`public/fonts/${f}`), f).toBe(true);
    const css = readFileSync('src/styles/tokens.css', 'utf8');
    expect(css).toContain("font-family: 'Agarias Emoji'");
    for (const v of ['--font-body', '--font-display', '--font-mono']) expect(css).toMatch(new RegExp(`${v}:[^;]*"Agarias Emoji", "Agarias Símbolos", "Agarias Runas";`)); // 2.37: + runas
  });
});
