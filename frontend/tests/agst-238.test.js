// AgSt 2.38: la herrería de la Forja (escena con sus puestos) y arreglos
// visuales de la Sastrería y del Mercado de la Cocina en el celular.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { escenaForja, puestoActivo, PUESTOS } from '../src/views/oficios/forja/escena.js';
import { escenaTaller } from '../src/views/oficios/sastreria/escena.js';

const TABS_FORJA = ['disenar', 'taller', 'disenos', 'obras', 'biblioteca', 'modificar', 'deshuesadero'];

describe('la herrería de la Forja', () => {
  it('cada pestaña tiene su puesto, y diseñar tiene uno por rama', () => {
    for (const t of TABS_FORJA) expect(Object.values(PUESTOS).some((p) => p.tab === t), t).toBe(true);
    expect(puestoActivo('disenar', 'pesada')).toBe('yunque');
    expect(puestoActivo('disenar', 'delicada')).toBe('joyero');
    expect(puestoActivo('taller')).toBe('fragua');
    expect(puestoActivo('deshuesadero')).toBe('chatarra');
  });
  it('la fragua arde si hay una pieza en el yunque y el armero muestra las obras', () => {
    const apagada = String(escenaForja({ sel: 'yunque' }));
    const encendida = String(escenaForja({ sel: 'fragua', encendida: true, obras: 3, propia: true, proyectos: 2 }));
    expect(apagada).toContain('fg-brasas');
    expect(apagada).not.toContain('coc-llama');
    expect(apagada).toContain('vacío');
    expect(encendida).toContain('coc-llama');
    expect(encendida).toContain('Tu forja');
    expect(encendida.match(/fg-hoja|fg-escudo/g)).toHaveLength(3);
    expect(encendida).toMatch(/data-fg-puesto="fragua"[^>]*aria-pressed="true"/);
    for (const id of Object.keys(PUESTOS)) expect(apagada).toContain(`data-fg-puesto="${id}"`);
    // Sin estilos en línea (CSP).
    expect(encendida).not.toMatch(/style=/);
  });
});

describe('arreglos visuales', () => {
  it('el Mercado (Cocina y Sastrería) baja los botones de línea en pantallas chicas', () => {
    const css = fs.readFileSync('src/views/oficios/oficios.css', 'utf8');
    expect(css).toMatch(/\.coc-utensilios li \{ display: flex; flex-wrap: wrap;/);
    expect(css).toMatch(/\.coc-utensilios li > span \{ flex: 1 1 220px; min-width: 0; \}/);
  });
  it('las piezas de un patrón no se salen de su tarjeta', () => {
    const css = fs.readFileSync('src/views/oficios/sastreria/sastreria.css', 'utf8');
    expect(css).toMatch(/\.sas-piezas select \{ width: 100%; min-width: 0; \}/);
  });
  it('la tina toma el color del tinte elegido', () => {
    expect(String(escenaTaller({ tinte: 'carmesi' }))).toMatch(/sas-tinte sas-c-carmesi/);
  });
});
