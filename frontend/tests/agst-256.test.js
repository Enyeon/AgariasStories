// AgSt 2.56: la rueda de la rueca gira sobre su centro (y ninguna pieza
// animada de las escenas de Oficios repite el error), y el Mercado de la
// Sastrería vende materiales que van a la bolsa de su oficio.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { materialesMercado, comprarMaterial } from '../src/domain/oficios/sastreria/compras.js';
import { meterEnBolsa, contenidoDe } from '../src/domain/oficios/core/recompensas.js';
import { DEF as SAS } from '../src/domain/oficios/sastreria/datos.js';
import { createCharacter } from '../src/domain/schema.js';

const VISTAS = join(process.cwd(), 'src/views/oficios');

describe('piezas que giran o se mueven en las escenas', () => {
  // Un elemento con transform="translate(…)" y una animación de rotate/translate
  // gira alrededor del origen del dibujo, no de su centro: la animación va en un
  // grupo de dentro, sin transform propio.
  const animadas = new Set();
  for (const dir of readdirSync(VISTAS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const f of readdirSync(join(VISTAS, dir.name)).filter((x) => x.endsWith('.css'))) {
      const css = readFileSync(join(VISTAS, dir.name, f), 'utf8');
      const kf = new Set([...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([^@]*?)\}\s*\}/g)].filter((m) => /rotate|translate|transform/.test(m[2])).map((m) => m[1]));
      for (const m of css.matchAll(/\.([\w-]+)\s*\{[^}]*animation:\s*([\w-]+)/g)) if (kf.has(m[2])) animadas.add(m[1]);
    }
  }
  it('se encontraron las ruedas', () => {
    expect(animadas.has('sas-rueda')).toBe(true);
    expect(animadas.has('car-rueda')).toBe(true);
  });
  it('ninguna tiene transform en el mismo elemento', () => {
    for (const dir of readdirSync(VISTAS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      for (const f of readdirSync(join(VISTAS, dir.name)).filter((x) => x.endsWith('.js'))) {
        const js = readFileSync(join(VISTAS, dir.name, f), 'utf8');
        for (const c of animadas) expect(js, `${dir.name}/${f}: ${c}`).not.toMatch(new RegExp(`class="${c}"[^>]*transform=`));
      }
    }
  });
});

describe('materiales en el Mercado de la Sastrería', () => {
  it('hilos, telas, fibras, cuero, pieles, plumas y hierro, más caros que su valor', () => {
    const lista = materialesMercado();
    expect(lista.map((m) => m.id)).toEqual(expect.arrayContaining(['sastreria:hilo-lana', 'sastreria:tela-lino', 'ganadero:lana', 'agricultura:lino', 'caza:piel', 'ganadero:cuero', 'mineria:hierro']));
    const hilo = lista.find((m) => m.id === 'sastreria:hilo-lana');
    expect(hilo.precioCp).toBeGreaterThan(SAS.valorCp('hilo-lana', 'comun'));
  });
  it('lo comprado va a la bolsa de su oficio y se cobra', () => {
    const r = comprarMaterial('ganadero:cuero', 3, { dineroCp: 100000 });
    expect(r.gastoCp).toBe(materialesMercado().find((m) => m.id === 'ganadero:cuero').precioCp * 3);
    const c = createCharacter();
    const m = meterEnBolsa(c, r.meter);
    expect(contenidoDe(m.character, 'ganadero')['cuero|comun']).toBe(3);
    expect(comprarMaterial('ganadero:cuero', 3, { dineroCp: 1 }).error).toMatch(/No te alcanza/);
    expect(comprarMaterial('nada:x', 1, { dineroCp: 1e6 }).error).toBeTruthy();
  });
  it('si no cabe, no mete nada', () => {
    const c = createCharacter();
    const r = comprarMaterial('sastreria:hilo-lana', 20, { dineroCp: 1e9 });
    let ch = c;
    for (let i = 0; i < 20; i += 1) { const m = meterEnBolsa(ch, r.meter); if (m.error) { expect(m.error).toMatch(/No cabe/); break; } ch = m.character; }
    expect(Object.values(contenidoDe(ch, 'sastreria')).reduce((t, n) => t + n, 0) % 20).toBe(0);
  });
});
