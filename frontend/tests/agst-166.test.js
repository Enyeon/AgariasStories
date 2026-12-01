// AgSt 1.66: nombres largos.
import { describe, it, expect } from 'vitest';
import { shortName, isLongName, cleanName, initialOf, NAME_SOFT_MAX, PLAYER_NAME_MAX } from '../src/domain/names.js';
import fs from 'node:fs';
import path from 'node:path';

describe('shortName', () => {
  it('no toca los nombres que caben', () => {
    expect(shortName('Kael', 32)).toBe('Kael');
    expect(shortName('  Kael   de  la   Tormenta ', 32)).toBe('Kael de la Tormenta');
  });
  it('conserva palabras enteras cuando puede', () => {
    const s = shortName('Kael, hija de la Tormenta del Norte y del Sur', 28);
    expect(s.endsWith('…')).toBe(true);
    expect([...s].length).toBeLessThanOrEqual(28);
    expect(s.startsWith('Kael, hija de la Tormenta')).toBe(true);
  });
  it('una palabra enorme se corta por el medio y deja el final', () => {
    const s = shortName(`K${'O'.repeat(80)}BOLD`, 30);
    expect([...s].length).toBeLessThanOrEqual(30);
    expect(s).toMatch(/^KO+…O*BOLD$/);
  });
  it('avisos y limpieza', () => {
    expect(PLAYER_NAME_MAX).toBe(30);
    expect(isLongName('x'.repeat(NAME_SOFT_MAX + 1))).toBe(true);
    expect(isLongName('x'.repeat(31), PLAYER_NAME_MAX)).toBe(true);
    expect(cleanName(' a\n b ')).toBe('a b');
    expect(initialOf('  ana')).toBe('A');
    expect(initialOf('')).toBe('?');
  });
});

describe('member_rename (migración)', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261201000000_renombrar_miembro.sql'), 'utf8');
  it('sólo el DM, 1–30 caracteres, queda en el registro y tiene permisos', () => {
    expect(sql).toMatch(/role_for\(campaign_id, dm_key\) <> 'dm'/);
    expect(sql).toMatch(/char_length\(clean\) > 30/);
    expect(sql).toMatch(/log_event/);
    expect(sql).toMatch(/grant execute on function public\.member_rename/);
  });
});
