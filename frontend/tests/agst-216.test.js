// AgSt 2.16: Ciclotecnia — dónde se detiene la energía (rojo), sin líneas propias del centro.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { paradasDe, probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { cicloDe } from '../src/domain/oficios/ciclotecnia/estado.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
const canon = (id) => normalizarHoja(C.canon.find((t) => t.id === id).hoja);
const ev = (h) => evaluar(h);

describe('dónde se detiene la energía', () => {
  it('si funciona (o se sostiene), termina en el Tema base', () => {
    expect(paradasDe(canon('impulso'), ev(canon('impulso')), { trazoOk: true })).toEqual(['base']);
    expect(paradasDe(canon('hafalth'), ev(canon('hafalth')), { trazoOk: true })).toEqual(['base']);
  });
  it('si falla, estalla en el círculo donde falla', () => {
    const h = H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });
    expect(paradasDe(h, ev(h), { trazoOk: true })).toEqual([['dentro', 0]]);
  });
  it('sin Canal o con un trazo defectuoso, no llega a entrar: el Canal; circuito abierto: el base', () => {
    const sin = H({ canales: 0, linea: [{ c: 'soporte' }] });
    expect(paradasDe(sin, ev(sin), { trazoOk: true })).toEqual(['canal']);
    expect(paradasDe(canon('impulso'), ev(canon('impulso')), { trazoOk: false })).toEqual(['canal']);
    const abierto = H({ centro: { c: 'soporte' }, dentro: [{ c: 'limitar' }] });
    expect(paradasDe(abierto, ev(abierto), { trazoOk: true })).toContain('base');
  });
  it('Probar lo guarda en el último intento y sobrevive a la validación', () => {
    const c = createCharacter();
    c.identity.name = 'Ilse';
    c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
    c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 9, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }));
    const r = probar(c, computeSheet(c), { hoja: canon('impulso'), soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 40 }, seed: 'p' });
    expect(r.estado.ultimo.paradas).toEqual(['base']);
    const ch = r.character;
    ch.oficios.estado.ciclotecnia = r.estado;
    const v = parseDocument(JSON.parse(JSON.stringify(createDocument(ch)))).character;
    expect(cicloDe(v).ultimo.paradas).toEqual(['base']);
  });
});

describe('dibujo', () => {
  it('el centro ya no dibuja líneas propias: sólo hay líneas de las carreteras', () => {
    const h = canon('lavar-secar'); // un centro, sin carreteras salvo una Conectar
    const d = dibujarHoja(h, { interactivo: true });
    expect(d.lanes).toHaveLength(1);
    expect(dibujarHoja(H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'limitar' }] }), {}).lanes).toEqual([]);
  });
  it('lo que estalla se marca (círculo, base o Canal)', () => {
    const h = H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });
    expect((String(dibujarHoja(h, { paradas: [['dentro', 0]] }).svg).match(/class="cc-boom"/g) ?? []).length).toBe(1);
    expect(String(dibujarHoja(h, { paradas: ['base'] }).svg)).toContain('cc-nodo--base is-parada');
    expect(String(dibujarHoja(h, { paradas: ['canal'] }).svg)).toContain('cc-canal is-parada');
  });
});
