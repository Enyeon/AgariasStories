// AgSt 2.43: Alianzas — PJ fantasma, materiales de oficios y Día Fantasma.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeSheet } from '../src/domain/rules.js';
import { basePerfil } from '../src/domain/oficios/core/perfil.js';
import { oficiosFantasma, simular, trabajador, lineasEntrega, TRABAJADORES, DIAS_MAX } from '../src/domain/alianzas/dia-fantasma.js';
import { createFantasmaPanel } from '../src/views/alianza-fantasma.js';

// jsdom no tiene <dialog>.showModal: la confirmación se acepta sola.
vi.mock('../src/ui/feedback.js', async (orig) => ({ ...(await orig()), confirmDialog: vi.fn(async () => true), toast: vi.fn() }));

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');

describe('Día Fantasma: simulación con las reglas de los oficios', () => {
  it('sólo oficios de recolección con jornada automática', () => {
    expect(oficiosFantasma().map((o) => o.id).sort()).toEqual(['agricultura', 'cantera', 'lenador', 'mineria', 'pesca', 'recolector']);
    for (const o of oficiosFantasma()) expect(o.actividades.length).toBeGreaterThan(0);
  });

  it('el trabajador es competente en su oficio (oficio de origen) y tiene su herramienta', () => {
    for (const o of oficiosFantasma()) {
      const c = trabajador(o.id, 'oficial');
      const b = basePerfil(c, computeSheet(c), o.id);
      expect(b.competente, o.id).toBe(true);
      expect(c.equipment.items.length, o.id).toBe(1);
    }
  });

  it('misma semilla, mismo resultado; materiales con la referencia de los oficios', () => {
    const a = simular({ oficio: 'mineria', actividad: 'I', dias: 10, semilla: 42 });
    const b = simular({ oficio: 'mineria', actividad: 'I', dias: 10, semilla: 42 });
    expect(a).toEqual(b);
    expect(a.porDia).toHaveLength(10);
    expect(a.unidades).toBe(a.lotes.reduce((s, l) => s + l.n, 0));
    for (const l of a.lotes) {
      expect(l.ref).toBe(`oficio-mineria-${l.recurso}-${l.calidad}`);
      expect(['pobre', 'comun', 'fina', 'excepcional']).toContain(l.calidad);
      expect(l.unitCp).toBeGreaterThanOrEqual(0);
    }
  });

  it('un maestro rinde más que un novato con las mismas tiradas', () => {
    for (const o of oficiosFantasma()) {
      const n = simular({ oficio: o.id, actividad: o.actividades[0].id, dias: 30, experiencia: 'novato', semilla: 5 });
      const m = simular({ oficio: o.id, actividad: o.actividades[0].id, dias: 30, experiencia: 'maestro', semilla: 5 });
      expect(m.unidades, o.id).toBeGreaterThan(n.unidades);
    }
  });

  it('valida oficio, lugar y días', () => {
    expect(simular({ oficio: 'forja', actividad: 'I', dias: 3 }).error).toMatch(/jornadas automáticas/);
    expect(simular({ oficio: 'mineria', actividad: 'zz', dias: 3 }).error).toMatch(/dónde/);
    expect(simular({ oficio: 'mineria', actividad: 'I', dias: 0 }).error).toMatch(/Entre 1/);
    expect(simular({ oficio: 'mineria', actividad: 'I', dias: DIAS_MAX + 1 }).error).toMatch(/Entre 1/);
    expect(TRABAJADORES.map((t) => t.id)).toEqual(['novato', 'oficial', 'maestro']);
  });

  it('las líneas de entrega tienen lo que pide el servidor', () => {
    const s = simular({ oficio: 'pesca', actividad: 'I', dias: 2, semilla: 1 });
    for (const l of lineasEntrega(s)) expect(Object.keys(l).sort()).toEqual(['calidad', 'name', 'qty', 'recurso', 'unitCp']);
  });
});

describe('migración 20261217000000_alianzas_integridad.sql', () => {
  const sql = read('../../supabase/migrations/20261217000000_alianzas_integridad.sql');
  it('PJ fantasma: limpieza, trigger antes de borrar y clave foránea', () => {
    expect(sql).toMatch(/create trigger campaign_characters_purge before delete on agarias\.campaign_characters/);
    expect(sql).toMatch(/foreign key \(campaign_id, pc_id\) references agarias\.campaign_characters\(campaign_id, pc_id\) on delete cascade/);
    expect(sql).toMatch(/editor_key = null/);
    expect(sql).toMatch(/status = 'cancelada', outcome = 'El personaje ya no está en la campaña\.'/);
    // No se rompe al borrar una campaña entera.
    expect(sql).toMatch(/if not exists \(select 1 from agarias\.campaigns c where c\.id = old\.campaign_id\) then return old;/);
    expect(sql).toMatch(/'pcStatus'/);
  });
  it('una pila por material de oficio', () => {
    expect(sql).toMatch(/then md5\('oficio:' \|\| \(item->>'ref'\)\)/);
    expect(sql).toMatch(/delete from agarias\.shared_stacks s where s\.stack_id = any \(r\.ids\[2:\]\)/);
  });
  it('Día Fantasma: sólo el DM, idempotente, todo o nada y al registro', () => {
    const fn = sql.slice(sql.indexOf('create or replace function public.alliance_ghost_deliver'));
    expect(fn).toMatch(/if a->>'role' <> 'dm' then perform agarias\.fail\('forbidden'\)/);
    expect(fn).toMatch(/agarias\.request_done\(campaign_id, request_id\)/);
    expect(fn).toMatch(/perform agarias\.fail\('full'\)/);
    expect(fn).toMatch(/'dia_fantasma'/);
    expect(fn).toMatch(/not in \('pobre','comun','fina','excepcional'\)/);
  });
});

describe('panel de Alianzas', () => {
  const src = read('../src/views/campaign-alianzas.js');
  it('el detalle de una casilla compara el id como texto (antes nunca se abría)', () => {
    expect(src).toMatch(/String\(st\.stackId\) === String\(sel\)/);
    expect(src).not.toMatch(/stacks\.find\(\(st\) => st\.stackId === sel\)/);
  });
  it('el Día Fantasma es una pestaña sólo del DM', () => {
    expect(src).toMatch(/isDm\(\) && list\.length(?: && !soloGrupos)? \? \[\{ key: 'fantasma'/);
  });
});

describe('panel del Día Fantasma', () => {
  const espera = async (fn, ms = 20000) => {
    const t0 = Date.now();
    while (!fn()) {
      if (Date.now() - t0 > ms) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const store = {
    data: { alliances: [{ allianceId: 'a1', name: 'Orden', emblem: {} }], containers: [{ containerId: 'c1', allianceId: 'a1', kind: 'almacen', name: 'Almacén', slotsItems: 200, slotsWeapons: 0, used: { objeto: 0, arma: 0 }, stacks: [] }] },
    load: vi.fn(async () => null),
  };

  it('simula, pide confirmación y entrega una sola vez con el requestId de la simulación', async () => {
    const alianzas = { ledger: vi.fn(async () => []), entregarFantasma: vi.fn(async () => ({ units: 1 })) };
    const panel = createFantasmaPanel({ id: 'c', alianzas, store, money: (cp) => `${cp} pc`, isDm: () => true });
    const el = document.createElement('div');
    document.body.append(el);
    await panel.mount(el);
    await espera(() => el.querySelector('[data-fx="simular"]'));
    el.querySelector('[data-fx="simular"]').click();
    await espera(() => el.querySelector('[data-fx="confirmar"]'));
    el.querySelector('[data-fx="confirmar"]').click();
    // Un segundo toque mientras entrega no hace otra entrega.
    el.querySelector('[data-fx="confirmar"]')?.click();
    await espera(() => alianzas.entregarFantasma.mock.calls.length === 1);
    const [, p] = alianzas.entregarFantasma.mock.calls[0];
    expect(p).toMatchObject({ containerId: 'c1', oficio: 'mineria', dias: 7 });
    expect(p.requestId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(p.lines.length).toBeGreaterThan(0);
    await espera(() => el.querySelector('.callout--success'));
    // Tras entregar, el resultado se descarta: no se puede volver a confirmar lo mismo.
    expect(el.querySelector('[data-fx="confirmar"]')).toBeNull();
    expect(store.load).toHaveBeenCalled();
  }, 30000);

  it('un jugador no puede usarlo', async () => {
    const panel = createFantasmaPanel({ id: 'c', alianzas: { ledger: async () => [] }, store, money: String, isDm: () => false });
    const el = document.createElement('div');
    await panel.mount(el);
    expect(el.textContent).toMatch(/sólo para el DM/);
    expect(el.querySelector('[data-fx="simular"]')).toBeNull();
  });
});
