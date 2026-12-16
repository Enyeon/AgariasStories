// AgSt 1.67: Alianzas, grupos e inventarios compartidos (Fase 1: datos y reglas).
// Las pruebas de la base de datos están en supabase/tests/alianzas_test.sql (psql).
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { reglaDe, casillasDe, capacidadDe, simular, textoSimulacion, capacidadPersonal, penalizacionMontura, PILA } from '../src/domain/alianzas/casillas.js';
import { puedeUsar, puedeAprobar, necesitaAprobacion, puedeEditarMapa, visiblesPara, tienePermiso } from '../src/domain/alianzas/permisos.js';
import { resolver, recuento, votantesDe } from '../src/domain/alianzas/votacion.js';
import { nivelDe, costeNivelCp, puedeOtroTerreno, puedeOtraSede, limitarIngreso, impuestoMensualCp, reputacionDe } from '../src/domain/alianzas/alianza.js';
import { depositables, lineasDeposito, lineasRetiro, itemsDeSeleccion, FILTROS, nuevoRequestId } from '../src/domain/alianzas/movimientos.js';
import { createAlianzas } from '../src/services/alianzas.js';
import { ApiError } from '../src/services/api.js';

const SQL = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261202000000_alianzas.sql'), 'utf8');

describe('Casillas', () => {
  it('cada categoría apila como en el servidor', () => {
    expect(reglaDe({ name: 'Espada larga', cat: 'arma' })).toMatchObject({ casilla: 'arma', apila: 1 });
    expect(reglaDe({ name: 'Flechas', cat: 'municion' })).toMatchObject({ casilla: 'objeto', apila: 100 });
    expect(reglaDe({ name: 'Cota de malla', cat: 'armadura' }).apila).toBe(1);
    expect(reglaDe({ name: 'Cuerda', cat: 'equipo' }).apila).toBe(10);
    expect(reglaDe({ name: 'Hierro (Común)', cat: 'material' }).apila).toBe(100);
    // Lo gastado, forjado o sintonizable no apila.
    expect(reglaDe({ name: 'Pico', cat: 'material', wear: 1 }).apila).toBe(1);
    expect(reglaDe({ name: 'Hoja', cat: 'material', forja: {} }).apila).toBe(1);
    // Paridad con agarias.slot_rule: las mismas categorías con 1 y 10.
    const unos = /when cat in \(([^)]+)\) then 1/.exec(SQL)[1].replace(/'/g, '').split(',').map((s) => s.trim()).sort();
    expect(unos).toEqual(Object.entries(PILA).filter(([, v]) => v.apila === 1).map(([k]) => k).sort());
    expect(/when cat = 'equipo' then 10/.test(SQL)).toBe(true);
    expect(PILA.equipo.apila).toBe(10);
  });

  it('capacidades: carreta 148+18, casa 3×, Sede crece con el nivel', () => {
    expect(capacidadDe('carreta')).toMatchObject({ objetos: 148, armas: 18 });
    expect(capacidadDe('casa')).toMatchObject({ objetos: 444, armas: 54 });
    expect(capacidadDe('sede', 1)).toMatchObject({ objetos: 296, armas: 36 });
    expect(capacidadDe('sede', 10)).toMatchObject({ objetos: 2960, armas: 360 });
    expect(capacidadDe('granero').acepta).toContain('material');
    expect(casillasDe(250, 100)).toBe(3);
  });

  it('simular: apila en lo que hay y avisa cuántas casillas usa', () => {
    const inv = { slotsItems: 3, slotsWeapons: 1 };
    const pilas = [{ item: { name: 'Hierro', cat: 'material' }, qty: 60, slot: 'objeto', perSlot: 100 }];
    const s = simular(inv, pilas, [{ item: { name: 'Hierro', cat: 'material' }, qty: 30 }, { item: { name: 'Daga', cat: 'arma' }, qty: 1 }]);
    expect(s.cabe).toBe(true);
    expect(s.nuevas).toEqual({ objeto: 0, arma: 1 });
    expect(textoSimulacion(s)).toMatch(/1 de armas/);
    const lleno = simular(inv, pilas, [{ item: { name: 'Daga', cat: 'arma' }, qty: 2 }]);
    expect(lleno.cabe).toBe(false);
    const granero = simular({ ...capacidadDe('granero'), slotsItems: 10, slotsWeapons: 0, accepts: ['material'] }, [], [{ item: { name: 'Espada', cat: 'arma' }, qty: 1 }]);
    expect(granero.rechazadas).toEqual(['Espada']);
  });

  it('inventario personal (opción de campaña): mochilas, Fuerza y monturas', () => {
    expect(capacidadPersonal()).toMatchObject({ objetos: 10, armas: 3 });
    expect(capacidadPersonal({ mochila: 'grande', modFue: 2 })).toMatchObject({ objetos: 46, armas: 6, penalizacionDes: 0 });
    expect(capacidadPersonal({ mochila: 'grande', modFue: 0 })).toMatchObject({ penalizacionDes: -2 });
    expect(penalizacionMontura('ligera', 0.4)).toMatchObject({ velocidad: 0, maniobra: 0 });
    expect(penalizacionMontura('ligera', 0.6)).toMatchObject({ velocidad: -0.1, maniobra: 0 });
    expect(penalizacionMontura('ligera', 0.85)).toMatchObject({ velocidad: -0.1, maniobra: -1 });
    expect(penalizacionMontura('mediana', 0.95)).toMatchObject({ velocidad: -0.05, desventajaManiobra: true });
    expect(penalizacionMontura('pesada', 0.95)).toMatchObject({ velocidad: -0.05, maniobra: -1 });
  });
});

describe('Permisos y visibilidad', () => {
  const alianza = {
    allianceId: 'a1', government: 'lider', approvalCp: 1000, editorKey: null,
    members: [
      { memberKey: 'pc:tula', pcId: 'tula', role: 'lider', perms: [] },
      { memberKey: 'pc:brok', pcId: 'brok', role: 'miembro', perms: ['ver', 'depositar', 'retirar', 'dinero'] },
      { memberKey: 'pc:mudo', pcId: 'mudo', role: 'miembro', perms: ['ver'] },
      { memberKey: 'pnj:belmor', pcId: null, npcName: 'Belmor', role: 'miembro', perms: ['ver'] },
    ],
  };
  const grupos = [{ groupId: 'A', pcs: ['tula', 'brok'] }, { groupId: 'B', pcs: ['dora'] }];
  const ctx = { alianzas: [alianza], grupos };
  const sede = { containerId: 's', allianceId: 'a1' };
  const carretaA = { containerId: 'ca', groupId: 'A' };
  const carretaB = { containerId: 'cb', groupId: 'B' };

  it('cada uno ve lo suyo y nada de otro grupo', () => {
    expect(visiblesPara('dora', { ...ctx, containers: [sede, carretaA, carretaB] }).map((c) => c.containerId)).toEqual(['cb']);
    expect(visiblesPara('tula', { ...ctx, containers: [sede, carretaA, carretaB] }).map((c) => c.containerId)).toEqual(['s', 'ca']);
    expect(visiblesPara('x', { esDm: true, containers: [sede, carretaA, carretaB] })).toHaveLength(3);
  });

  it('permisos por miembro; el Líder todo', () => {
    expect(puedeUsar(sede, 'brok', 'retirar', ctx)).toBe(true);
    expect(puedeUsar(sede, 'mudo', 'retirar', ctx)).toBe(false);
    expect(puedeUsar(sede, 'tula', 'administrar', ctx)).toBe(true);
    expect(puedeUsar(carretaA, 'brok', 'administrar', ctx)).toBe(false);
    expect(tienePermiso({ role: 'miembro', perms: ['ver'], leftAt: '2026-12-01' }, 'ver')).toBe(false);
  });

  it('aprobación por encima del valor del DM (modo Líder y Mesa redonda)', () => {
    expect(necesitaAprobacion(alianza, 1500, 'brok')).toBe(true);
    expect(necesitaAprobacion(alianza, 900, 'brok')).toBe(false);
    expect(necesitaAprobacion(alianza, 1500, 'tula')).toBe(false);
    expect(puedeAprobar({ ...alianza, government: 'mesa' }, 'tula')).toBe(false);
    expect(necesitaAprobacion({ ...alianza, approvalCp: 0 }, 1e9, 'brok')).toBe(false);
  });

  it('el mapa: sólo el Líder; en Mesa redonda, el editor elegido', () => {
    expect(puedeEditarMapa(alianza, 'tula')).toBe(true);
    expect(puedeEditarMapa(alianza, 'brok')).toBe(false);
    const mesa = { ...alianza, government: 'mesa', editorKey: 'pc:brok' };
    expect(puedeEditarMapa(mesa, 'brok')).toBe(true);
    expect(puedeEditarMapa(mesa, 'tula')).toBe(false);
    expect(puedeEditarMapa(mesa, 'nadie', { esDm: true })).toBe(true);
  });
});

describe('Mesa redonda', () => {
  const votantes = ['pc:a', 'pc:b', 'pnj:c'];
  it('espera a que voten todos, salvo plazo vencido o el DM', () => {
    expect(resolver(votantes, { 'pc:a': 'favor' }).cerrada).toBe(false);
    expect(resolver(votantes, { 'pc:a': 'favor' }, { dia: 10, plazo: 9 })).toMatchObject({ cerrada: true, aprobada: false, motivo: expect.stringMatching(/quórum/) });
    expect(resolver(votantes, { 'pc:a': 'favor', 'pc:b': 'favor' }, { forzar: true })).toMatchObject({ cerrada: true, aprobada: true });
  });
  it('más a favor que en contra; el empate rechaza; la abstención no suma', () => {
    expect(resolver(votantes, { 'pc:a': 'favor', 'pc:b': 'contra', 'pnj:c': 'favor' }).aprobada).toBe(true);
    expect(resolver(votantes, { 'pc:a': 'favor', 'pc:b': 'contra', 'pnj:c': 'abstencion' })).toMatchObject({ aprobada: false, motivo: expect.stringMatching(/Empate/) });
    expect(recuento(votantes, { 'pc:a': 'abstencion', 'x:y': 'favor' })).toMatchObject({ emitidos: 1, favor: 0 });
    expect(votantesDe({ members: [{ memberKey: 'pc:a' }, { memberKey: 'pc:b', votes: false }, { memberKey: 'pc:c', leftAt: 'x' }] })).toEqual(['pc:a']);
  });
});

describe('Nivel, techo de ingresos e impuestos', () => {
  it('el nivel limita terrenos pero no las Sedes', () => {
    expect(nivelDe(1).terrenos).toBe(0);
    expect(puedeOtroTerreno(1, 0).ok).toBe(false);
    expect(puedeOtroTerreno(2, 0).ok).toBe(true);
    expect(puedeOtroTerreno(4, 2)).toMatchObject({ ok: false, max: 2 });
    expect(puedeOtraSede().ok).toBe(true);
    expect(costeNivelCp(4)).toBe(400000); // 4000 po de D&D
    expect(nivelDe(99).nivel).toBe(10);
  });
  it('techo ×1,7 e impuestos con techo de 1 po', () => {
    expect(limitarIngreso(10000, 1000)).toBe(1700);
    expect(limitarIngreso(500, 1000)).toBe(500);
    expect(impuestoMensualCp(80, 'buena')).toBe(6000); // 80 × 0,75 po
    expect(impuestoMensualCp(10, 'hostil')).toBe(0);
    expect(reputacionDe(80)).toBe('excelente');
    expect(reputacionDe(null)).toBe('neutral');
  });
});

describe('Movimientos', () => {
  const pj = {
    equipment: { items: [{ name: 'Espada larga', quantity: 1, cat: 'arma', ref: 'espada-larga' }, { name: 'Antorcha', quantity: 5 }] },
    oficios: { bolsas: { mineria: { contenido: { 'hierro|comun': 12 } } } },
  };
  it('lista lo depositable (ficha + bolsas) con su valor', () => {
    const lista = depositables(pj, { precioDe: (ref) => (ref === 'espada-larga' ? 1500 : 0) });
    expect(lista.map((d) => d.key)).toEqual(['inv:0', 'inv:1', 'bolsa:mineria:hierro|comun']);
    expect(lista[0]).toMatchObject({ cat: 'arma', unitCp: 1500, casilla: 'arma' });
    expect(lista[2]).toMatchObject({ source: 'bolsa', cat: 'material', units: 12 });
    expect(lista.filter(FILTROS.oficios.test)).toHaveLength(1);
  });
  it('arma las líneas del servidor con «1 · 10 · Todo»', () => {
    const lista = depositables(pj);
    const { lineas } = lineasDeposito(lista, { 'inv:0': 'todo', 'bolsa:mineria:hierro|comun': 10, 'inv:1': 0 });
    expect(lineas).toEqual([
      { source: 'item', index: 0, name: 'Espada larga', qty: 1, cat: 'arma', unitCp: 0 },
      { source: 'bolsa', oficio: 'mineria', key: 'hierro|comun', name: 'Hierro (Común)', qty: 10, unitCp: expect.any(Number) },
    ]);
    expect(itemsDeSeleccion(lista, lineas)[1].item.ref).toBe('oficio-mineria-hierro-comun');
    expect(lineasDeposito(lista, {}).error).toBeTruthy();
    const r = lineasRetiro([{ stackId: 7, qty: 3, unitCp: 500 }], { 7: 'todo' });
    expect(r).toEqual({ lineas: [{ stackId: 7, qty: 3 }], valorCp: 1500 });
    expect(nuevoRequestId()).toMatch(/^mv-[a-z0-9]{24}$/);
  });
});

describe('Servicio', () => {
  const homebrew = { membership: (id) => (id === 'c1' ? { key: 'k', role: 'jugador' } : null) };
  it('si se corta la red, reintenta UNA vez con el mismo requestId', async () => {
    const seen = [];
    const api = {
      transfer: vi.fn(async (_id, _key, p) => {
        seen.push(p.requestId);
        if (seen.length === 1) throw new ApiError('network', 'sin red');
        return { revision: 5, moved: [], pending: null };
      }),
    };
    const refreshCopy = vi.fn(async () => null);
    const svc = createAlianzas({ api, homebrew, characters: { refreshCopy } });
    const res = await svc.depositar('c1', { pcId: 'p1', containerId: 'x', lineas: [{ source: 'item', index: 0, name: 'A', qty: 1 }] });
    expect(res.revision).toBe(5);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(refreshCopy).toHaveBeenCalledWith('cp_c1_p1');
  });
  it('un retiro que necesita aprobación no toca la ficha del dispositivo', async () => {
    const api = { transfer: vi.fn(async () => ({ pending: 'prop1', moved: [] })) };
    const refreshCopy = vi.fn();
    const svc = createAlianzas({ api, homebrew, characters: { refreshCopy } });
    expect((await svc.retirar('c1', { pcId: 'p1', containerId: 'x', lineas: [{ stackId: 1, qty: 1 }] })).pending).toBe('prop1');
    expect(refreshCopy).not.toHaveBeenCalled();
  });
  it('sin acceso a la campaña, error claro; lo del DM sólo con clave de DM', async () => {
    const svc = createAlianzas({ api: {}, homebrew });
    await expect(svc.overview('otra')).rejects.toMatchObject({ code: 'forbidden' });
    await expect(svc.guardarGrupo('c1', { name: 'A' })).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('Migración', () => {
  it('el registro sólo admite INSERT y todo tiene permisos de ejecución', () => {
    expect(SQL).not.toMatch(/update agarias\.shared_ledger/i);
    expect(SQL).not.toMatch(/delete from agarias\.shared_ledger/i);
    for (const fn of ['inventory_transfer', 'money_transfer', 'shared_overview', 'proposal_vote', 'group_assign', 'alliance_member_set']) {
      expect(SQL).toMatch(new RegExp(`'${fn}\\(`));
    }
  });
});

describe('AgSt 1.68: estado compartido de la campaña', () => {
  it('carga grupos y Alianzas; avisa si falta la migración', async () => {
    const { createSharedStore } = await import('../src/views/campaign-alianzas.js');
    let calls = 0;
    const ok = createSharedStore({ id: 'c1', alianzas: { overview: async () => ({ groups: [{ groupId: 'g1', name: 'A', pcs: ['p1'] }], alliances: [], containers: [], myPcs: [] }) }, onChange: () => { calls += 1; } });
    await ok.load();
    expect(ok.groupOf('p1').name).toBe('A');
    expect(ok.groupOf('p2')).toBeNull();
    expect(calls).toBe(1);
    const bad = createSharedStore({ id: 'c1', alianzas: { overview: async () => { throw Object.assign(new ApiError('server_not_ready', 'falta'), { userMessage: 'falta' }); } } });
    await bad.load();
    expect(bad.notReady).toBe(true);
    expect(bad.groups()).toEqual([]);
  });
});
