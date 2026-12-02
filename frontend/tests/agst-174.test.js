// AgSt 1.74: auditoría de permisos de las Alianzas (Fase 8).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { catalogoTerrenosServidor } from '../src/services/land-catalog.js';
import { puedeGestionarMiembros } from '../src/domain/alianzas/permisos.js';
import { nuevoRequestId } from '../src/domain/alianzas/movimientos.js';
import { buildShopContext } from '../src/services/shop.js';

const SQL = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261208000000_alianzas_auditoria.sql'), 'utf8');

describe('catálogo de terrenos del servidor', () => {
  it('es una copia exacta (si falla: regenera el bloque CATALOGO de la migración 20261208)', () => {
    const m = /\$cat\$(.*)\$cat\$/s.exec(SQL);
    expect(JSON.parse(m[1])).toEqual(catalogoTerrenosServidor());
  });
  it('tiene los terrenos de los dos mundos con su precio, y marca los del sistema anterior', () => {
    const { plots, regateoMax } = catalogoTerrenosServidor();
    const tower = buildShopContext({ world: 'lord100' });
    expect(plots['l100-p2-t1'].price).toBe(tower.estate.plots.get('l100-p2-t1').price);
    expect(plots['l100-p1-mediano'].legacy).toBe(true);
    expect(plots['plaza-esquina']).toBeTruthy();
    expect(regateoMax).toBeLessThanOrEqual(0.3);
  });
});

describe('permisos', () => {
  const a = { government: 'lider', members: [{ pcId: 'l', role: 'lider' }, { pcId: 'x', role: 'admin', perms: ['administrar'] }, { pcId: 'm', role: 'miembro', perms: ['ver'] }] };
  it('miembros: Líder/administrar en modo Líder; en Mesa redonda, sólo el DM', () => {
    expect(puedeGestionarMiembros(a, 'x')).toBe(true);
    expect(puedeGestionarMiembros(a, 'm')).toBe(false);
    expect(puedeGestionarMiembros({ ...a, government: 'mesa' }, 'l')).toBe(false);
    expect(puedeGestionarMiembros({ ...a, government: 'mesa' }, null, { esDm: true })).toBe(true);
  });
  it('los request_id no se repiten ni se adivinan', () => {
    const ids = new Set(Array.from({ length: 500 }, () => nuevoRequestId()));
    expect(ids.size).toBe(500);
  });
});

describe('migración', () => {
  it('cierra los agujeros encontrados', () => {
    expect(SQL).toMatch(/function agarias\.land_rules/);
    expect(SQL).toMatch(/withdrawn_recent\(campaign_id, ally\.alliance_id, pc_id\) > ally\.approval_cp/);
    expect(SQL).toMatch(/create trigger alliance_proposals_limit/);
    expect(SQL).toMatch(/or member_key like 'pnj:%' then/);
    expect(SQL).toMatch(/votes := case when cur\.member_key is null then true else cur\.votes end/);
  });
});
