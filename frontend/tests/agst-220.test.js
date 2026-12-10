// AgSt 2.20: Ciclotecnia — Invertir da vuelta la dirección; turbinas y tornados.
import { describe, it, expect } from 'vitest';
import { normalizarHoja } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { opuestoDe } from '../src/domain/oficios/ciclotecnia/sentido.js';
import { fichaCirculo } from '../src/views/oficios/ciclotecnia/ficha.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
/** Un Acelerar sobre la línea del base (con o sin Invertir) y otro dentro; Limitar en el centro como tope. */
const turbina = ({ invertir = true, maximizar = 0 } = {}) => H({
  centro: { id: 'l', c: 'limitar' },
  linea: [{ id: 'ea', c: 'acelerar', dentro: invertir ? [{ c: 'invertir' }] : [] }, { c: 'limitar' }],
  dentro: [{ id: 'ia', c: 'acelerar', dentro: Array.from({ length: maximizar }, (_, i) => ({ id: `m${i}`, c: 'maximizar' })) }, { c: 'limitar' }],
  enlaces: [{ tipo: 'conectar', de: 'l', a: 'ea' }, { tipo: 'conectar', de: 'l', a: 'ia' }, ...Array.from({ length: maximizar }, (_, i) => [{ tipo: 'conectar', de: 'l', a: `m${i}` }, { tipo: 'conectar', de: 'ea', a: `m${i}` }]).flat()],
});

describe('dirección', () => {
  it('Acelerar va siempre a la derecha; con Invertir, a la izquierda', () => {
    const r = evaluar(turbina());
    expect(r.sentidos.ia).toEqual({ dir: '右', base: '右', invertido: false });
    expect(r.sentidos.ea).toEqual({ dir: '左', base: '右', invertido: true });
  });
  it('Invertir también da vuelta una Posición (arriba → abajo); dos Invertir se anulan', () => {
    const una = evaluar(H({ centro: { c: 'soporte' }, linea: [{ id: 'c', c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'posicion', dir: '上' }, { c: 'invertir' }] }] }));
    expect(una.sentidos.c.dir).toBe('下');
    const dos = evaluar(H({ centro: { c: 'soporte' }, linea: [{ id: 'c', c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'posicion', dir: '上' }, { c: 'invertir' }, { c: 'invertir' }] }] }));
    expect(dos.sentidos.c.dir).toBe('上');
    expect(opuestoDe('前')).toBe('後');
  });
});

describe('turbinas y tornados', () => {
  it('un Acelerar invertido por fuera y otro por dentro del mismo círculo forman una turbina', () => {
    const r = evaluar(turbina());
    expect(r.estado).toBe('estable');
    expect(r.fenomenos).toEqual([{ tipo: 'turbina', ruta: [], magnitud: 0, externo: 'ea', interno: 'ia' }]);
  });
  it('sin Invertir van los dos a la derecha: no hay turbina', () => {
    const r = evaluar(turbina({ invertir: false }));
    expect(r.fenomenos).toEqual([]);
  });
  it('con Maximizar es un tornado, y su magnitud es la cantidad de Maximizar', () => {
    const uno = evaluar(turbina({ maximizar: 1 }));
    expect(uno.estado, JSON.stringify(uno.causas.map((c) => c.texto))).toBe('estable');
    expect(uno.fenomenos[0]).toMatchObject({ tipo: 'tornado', magnitud: 1 });
    const dos = evaluar(turbina({ maximizar: 2 }));
    expect(dos.estado, JSON.stringify(dos.causas.map((c) => c.texto))).toBe('estable');
    expect(dos.fenomenos[0]).toMatchObject({ tipo: 'tornado', magnitud: 2 });
  });
  it('al probarlo, el resultado lo dice; la ficha del círculo muestra hacia dónde va', () => {
    const c = createCharacter();
    c.identity.name = 'Ilse';
    c.levels = Array.from({ length: 5 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
    c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 20, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }));
    const h = turbina();
    const r = probar(c, computeSheet(c), { hoja: h, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 40 }, seed: 't' });
    expect(r.exito).toBe(true);
    expect(r.res.texto).toMatch(/turbina/);
    expect(String(fichaCirculo(h, ['linea', 0], evaluar(h)))).toMatch(/izquierda \(invertido\)/);
  });
});
