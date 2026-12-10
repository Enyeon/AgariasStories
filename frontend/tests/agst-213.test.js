// AgSt 2.13: Ciclotecnia — usar lo trazado (soportes con usos, tatuaje, lugar fijo, energizador)
// y la definición de los Temas.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import ITEMS from '../src/data/shop/items.json';
import { normalizarHoja } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { usar, usosDe, recargar, intransferible, energizadoresDe, crearObjeto, soporteDe } from '../src/domain/oficios/ciclotecnia/usos.js';
import { opcionesEnergia } from '../src/domain/oficios/ciclotecnia/energia.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { espaciosDe } from '../src/domain/spell-slots.js';

const impulso = () => normalizarHoja(C.canon.find((t) => t.id === 'impulso').hoja);
function pj(extra = []) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.levels = Array.from({ length: 5 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 20, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }), createItem({ name: 'Pergamino (hoja)', quantity: 3, ref: 'pergamino' }), ...extra);
  return c;
}
const validar = (c) => parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
const trazar = (c, soporte, extra = {}) => probar(c, computeSheet(c), { hoja: impulso(), soporte, energia: 'conjuro:n:1', perfil: { bono: 40 }, seed: 's', dia: 3, ...extra });
const circulo = (c) => c.equipment.items.findIndex((it) => it.circulo);

describe('los Temas', () => {
  it('Creación: lo que no existe, sin crear objetos; Destrucción: todo lo que existe, objetos incluidos', () => {
    expect(C.circulos.find((x) => x.id === 'creacion').para).toMatch(/no crea objetos/);
    expect(C.circulos.find((x) => x.id === 'destruccion').para).toMatch(/objetos incluidos/);
  });
});

describe('soportes', () => {
  it('papel 1 uso, pergamino 3, tatuaje 3 por día, lugar fijo permanente (PROPUESTA)', () => {
    expect(['papel', 'pergamino', 'tatuaje', 'lugar'].map((id) => soporteDe(id)).map((s) => [s.usos ?? null, s.porDia ?? null, Boolean(s.permanente)]))
      .toEqual([[1, null, false], [3, null, false], [null, 3, false], [null, null, true]]);
  });
  it('trazar en un tatuaje o un lugar fijo no gasta ningún soporte; el lugar fijo pide dónde', () => {
    const c = pj();
    const t = trazar(c, 'tatuaje');
    expect(t.exito).toBe(true);
    expect(t.character.equipment.items.find((it) => it.ref === 'papel').quantity).toBe(3);
    const obj = t.character.equipment.items[circulo(t.character)];
    expect(obj.name).toBe('Impulso (tatuaje)');
    expect(obj.circulo).toMatchObject({ soporte: 'tatuaje', porDia: 3, usos: 3, dia: 3 });
    expect(intransferible(obj)).toBe(true);
    expect(trazar(c, 'lugar').error).toMatch(/dónde/);
    const l = trazar(c, 'lugar', { lugar: 'la puerta de casa' });
    expect(l.character.equipment.items[circulo(l.character)].name).toBe('Impulso (en la puerta de casa)');
  });
  it('el objeto guarda soporte, usos y energía, y sobrevive a la validación', () => {
    const c = pj();
    const r = trazar(c, 'pergamino');
    const v = validar(r.character);
    expect(v.equipment.items[circulo(v)].circulo).toMatchObject({ soporte: 'pergamino', usos: 3, unidades: 1, nombre: 'Impulso' });
  });
});

describe('usar', () => {
  it('pergamino: gasta energía y un uso; al tercero se gasta y desaparece', () => {
    let c = trazar(pj(), 'pergamino').character;
    const sheet = computeSheet(c);
    for (const quedan of [2, 1]) {
      const r = usar(c, sheet, circulo(c), { energia: 'conjuro:n:1', dia: 3 });
      expect(r.error).toBeUndefined();
      expect(r.texto).toMatch(new RegExp(`Le quedan ${quedan} usos`));
      c = r.character;
    }
    const ultimo = usar(c, sheet, circulo(c), { energia: 'conjuro:n:1', dia: 3 });
    expect(ultimo.texto).toMatch(/Se gastó/);
    expect(circulo(ultimo.character)).toBe(-1);
    expect(espaciosDe(ultimo.character, sheet).find((e) => e.nivel === 1).usados).toBe(4); // 1 para trazar + 3 usos
  });
  it('sin energía no se usa', () => {
    const c = trazar(pj(), 'papel').character;
    expect(usar(c, computeSheet(c), circulo(c), { energia: 'nada', dia: 3 }).error).toBeTruthy();
  });
  it('tatuaje: sin energía externa, +1 de cansancio por uso, 3 por día que vuelven al día siguiente', () => {
    let c = trazar(pj(), 'tatuaje').character;
    const sheet = computeSheet(c);
    for (let i = 0; i < 3; i += 1) c = usar(c, sheet, circulo(c), { dia: 3 }).character;
    expect(c.combat.exhaustion).toBe(3);
    expect(usar(c, sheet, circulo(c), { dia: 3 }).error).toMatch(/hoy/);
    expect(usosDe(c.equipment.items[circulo(c)].circulo, 4).quedan).toBe(3);
    c = usar(c, sheet, circulo(c), { dia: 4 }).character;
    c = usar(c, sheet, circulo(c), { dia: 4 }).character;
    expect(c.combat.exhaustion).toBe(5);
    expect(usar(c, sheet, circulo(c), { dia: 4 }).error).toMatch(/te mataría/);
    expect(validar(c).combat.exhaustion).toBe(5);
  });
  it('lugar fijo: no se gasta nunca, pero necesita energía cada vez', () => {
    let c = trazar(pj(), 'lugar', { lugar: 'el suelo' }).character;
    const sheet = computeSheet(c);
    for (let i = 0; i < 3; i += 1) {
      const r = usar(c, sheet, circulo(c), { energia: 'conjuro:n:1', dia: 3 });
      expect(r.error).toBeUndefined();
      c = r.character;
    }
    expect(usosDe(c.equipment.items[circulo(c)].circulo).texto).toBe('permanente');
  });
  it('un objeto de antes (sin soporte) cuenta como hoja de papel', () => {
    expect(usosDe({ firma: 'cc-x', nombre: 'Viejo', efecto: '' })).toMatchObject({ quedan: 1, max: 1 });
  });
});

describe('Cristal energizador', () => {
  const cristal = (q = 1, cargas) => createItem({ name: 'Cristal energizador', quantity: q, ref: 'cristal-energizador', ...(cargas === undefined ? {} : { energizador: { cargas } }) });
  it('está en la Tienda; recién comprado viene lleno; apilados suman', () => {
    expect(ITEMS.items?.find?.((x) => x.id === 'cristal-energizador') ?? JSON.stringify(ITEMS).includes('"cristal-energizador"')).toBeTruthy();
    const c = pj([cristal(2)]);
    expect(energizadoresDe(c)[0]).toMatchObject({ cargas: 6, max: 6 });
    expect(validar(c).equipment.items.find((it) => it.ref === 'cristal-energizador').energizador).toEqual({ cargas: 6 });
  });
  it('sirve de energía para usar (y para probar), y gasta sus cargas', () => {
    let c = trazar(pj([cristal(1)]), 'pergamino').character;
    const sheet = computeSheet(c);
    const idx = c.equipment.items.findIndex((it) => it.ref === 'cristal-energizador');
    const op = opcionesEnergia(c, sheet, 1).find((o) => o.fuente === 'energizador');
    expect(op).toMatchObject({ id: `energizador:${idx}`, ok: true });
    c = usar(c, sheet, circulo(c), { energia: op.id, dia: 3 }).character;
    expect(energizadoresDe(c)[0].cargas).toBe(2);
  });
  it('se recarga con otra fuente (no con otro cristal)', () => {
    const c = pj([cristal(1, 0)]);
    const sheet = computeSheet(c);
    const idx = c.equipment.items.findIndex((it) => it.ref === 'cristal-energizador');
    expect(opcionesEnergia(c, sheet, 3, { sinCristal: true }).some((o) => o.fuente === 'energizador')).toBe(false);
    expect(recargar(c, sheet, idx, { energia: `energizador:${idx}` }).error).toBeTruthy();
    const r = recargar(c, sheet, idx, { energia: 'conjuro:n:3' });
    expect(r.error).toBeUndefined();
    expect(energizadoresDe(r.character)[0].cargas).toBe(3);
  });
  it('crearObjeto no deja usos en un lugar fijo', () => {
    const it = crearObjeto({ firma: 'cc-a', nombre: 'X', efecto: '', sop: soporteDe('lugar'), lugar: 'muro' });
    expect(it.circulo.usos).toBeUndefined();
    expect(it.circulo.lugar).toBe('muro');
  });
});
