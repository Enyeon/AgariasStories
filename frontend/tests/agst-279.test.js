// AgSt 2.79: las misiones principales son Misiones de la campaña marcadas
// «Principal · Piso N» (bloquean subir de piso en la Tienda), se pueden copiar
// a otra campaña, y las Alianzas se llaman «Clanes» en todo lo visible.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validarMision, principal, pisoPrincipal, principalesPendientes, completadas, copiaParaCampana } from '../src/domain/misiones.js';
import * as floors from '../src/domain/shop/floors.js';
import { textoClan } from '../src/domain/clanes.js';

const mision = (over) => ({ missionId: 'abc123', category: 'general', kind: 'mision', title: 'Derrotar al lobo de élite', status: 'disponible', objectives: [], targets: [], ...over });
const ctx = { keepers: new Map() };
const world = (current = 1) => ({ day: 3, progress: { enabled: true, current, log: [], done: {}, overrides: {} } });

describe('misiones principales por piso', () => {
  it('el piso es opcional y se limpia', () => {
    expect(pisoPrincipal('')).toBe(null);
    expect(pisoPrincipal('7')).toBe(7);
    expect(pisoPrincipal(0)).toBe(null);
    expect(pisoPrincipal(1000)).toBe(null);
    expect(principal(mision({ mainFloor: 3 }))).toBe(3);
    expect(principal(mision())).toBe(null);
  });

  it('mainFloor sólo viaja si se usa (funciona sin la migración)', () => {
    expect('mainFloor' in validarMision(mision()).mision).toBe(false);
    expect(validarMision(mision({ mainFloor: '5' })).mision.mainFloor).toBe(5);
    expect(validarMision(mision({ mainFloor: null })).mision.mainFloor).toBe(null);
  });

  it('pendientes: las de los pisos que se dejan atrás y no están completadas', () => {
    const lista = [
      mision({ title: 'Lobo', mainFloor: 1 }),
      mision({ title: 'Puerta', mainFloor: 1, status: 'completada' }),
      mision({ title: 'Jefe', mainFloor: 2, status: 'fallida' }),
      mision({ title: 'Lejana', mainFloor: 5 }),
      mision({ title: 'Normal' }),
    ];
    expect(principalesPendientes(lista, 1, 2)).toEqual([{ piso: 1, titulo: 'Lobo' }]);
    expect(principalesPendientes(lista, 2, 3)).toEqual([{ piso: 2, titulo: 'Jefe' }]);
    expect(principalesPendientes(lista, 3, 5)).toEqual([]);
    expect(completadas(lista.map((m, i) => ({ ...m, missionId: `m${i}` })))).toEqual(['m1']);
  });

  it('la Tienda no deja subir con principales abiertas, salvo forzando', () => {
    const principales = [mision({ title: 'Lobo', mainFloor: 1 })];
    const bloq = floors.setFloor(world(1), ctx, 2, { principales });
    expect(bloq.error).toMatch(/piso 1: Lobo/);
    expect(bloq.bloqueado).toEqual({ piso: 1, faltan: ['Lobo'] });
    expect(floors.setFloor(world(1), ctx, 2, { principales, forzar: true }).world.progress.current).toBe(2);
    // Bajar o quedarse nunca se bloquea; sin campaña no hay principales.
    expect(floors.setFloor(world(3), ctx, 1, { principales }).world.progress.current).toBe(1);
    expect(floors.setFloor(world(1), ctx, 4).world.progress.current).toBe(4);
  });

  it('copiar a otra campaña: progreso desde cero y sin destinatarios', () => {
    const c = copiaParaCampana(mision({ category: 'gremial', status: 'completada', mainFloor: 4, objectives: [{ id: 'o1', text: 'Hablar con Hafalth', done: true }], targets: [{ kind: 'alianza', id: 'x' }] }));
    expect(c).toMatchObject({ missionId: null, category: 'general', status: 'disponible', targets: [], mainFloor: 4 });
    expect(c.objectives[0].done).toBe(false);
    expect(validarMision(c).ok).toBe(true);
  });
});

describe('Clanes', () => {
  it('textoClan corrige artículos y concordancia', () => {
    expect(textoClan('Ana deja la Alianza.')).toBe('Ana deja el Clan.');
    expect(textoClan('Compró «Prado» para la Alianza por 300 pc.')).toBe('Compró «Prado» para el Clan por 300 pc.');
    expect(textoClan('En el Tesoro de la Alianza.')).toBe('En el Tesoro del Clan.');
    expect(textoClan('Las Alianzas y una Alianza')).toBe('Los Clanes y un Clan');
    expect(textoClan('Sin cambios')).toBe('Sin cambios');
  });

  it('ningún texto visible dice «Alianza» (sólo comentarios e identificadores)', () => {
    const files = [];
    const walk = (d) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.js$/.test(f) && !p.endsWith('domain/clanes.js')) files.push(p);
      }
    };
    walk(join(__dirname, '../src'));
    const malos = [];
    for (const p of files) {
      readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '').trim();
        if (code.startsWith('*') || code.startsWith('/*')) return;
        // «Alianza» dentro de comillas o de una plantilla
        if (/(['"`>])[^'"`]*\bAlianzas?\b[^'"`]*/.test(code) && !/\b(create|mount|inicio|guardar|obras|trabajarObra|mejorable|efecto|miembros|filas|open)Alianzas?\b/.test(code)) malos.push(`${p}:${i + 1}`);
      });
    }
    expect(malos).toEqual([]);
  });
});
