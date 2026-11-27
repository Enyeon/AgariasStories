import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { DEF, cultivo } from '../src/domain/oficios/agricultura/datos.js';
import { perfilAgricultor } from '../src/domain/oficios/agricultura/perfil.js';
import { huertoDe, avanzar, trabajar, accionesDe } from '../src/domain/oficios/agricultura/huerto.js';
import {
  esSemilla, claveSemilla, idPropio, cultivoPropio, mediaDeTierra, normFicha, registrarSemillas,
  semillasEnInventario, gastarSemilla, tipoDeTierra,
} from '../src/domain/oficios/agricultura/semillas.js';
import { guardarEstado, pasarAlInventario, materialesEnInventario, aplicarRecompensa } from '../src/domain/oficios/core/recompensas.js';

const granjera = (items = []) => {
  const c = createCharacter();
  c.identity.name = 'Malva';
  c.abilities.sabiduria = 14;
  c.levels = [{ classKey: 'guerrero', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.notes.proficiencies = 'Herramientas de granjero';
  c.equipment.items.push(...items);
  return c;
};
const pjDe = (c) => perfilAgricultor(c, computeSheet(c));
const item = (name, quantity = 1, extra = {}) => ({ name, quantity, notes: '', ...extra });

describe('Semillas del inventario', () => {
  it('detecta semillas por el nombre (sin tildes ni mayúsculas)', () => {
    expect(esSemilla('Semilla de flor lunar')).toBe(true);
    expect(esSemilla('Bolsa de SEMILLAS')).toBe(true);
    expect(esSemilla('Bulbo de ajo negro')).toBe(true);
    expect(esSemilla('Esqueje de vid')).toBe(true);
    expect(esSemilla('Espora brillante')).toBe(true);
    expect(esSemilla('Simiente maldita')).toBe(true);
    expect(esSemilla('Espada larga')).toBe(false);
    expect(esSemilla('Semillero')).toBe(false);
    const c = granjera([item('Semilla de flor lunar', 2), item('semilla de flor lunar', 1), item('Cuerda'), item('Bulbo raro', 0)]);
    const inv = semillasEnInventario(c);
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ clave: 'semilla de flor lunar', n: 3, ficha: null });
  });

  it('la ficha fija los valores con la media de su tierra', () => {
    const f = normFicha({ nombre: '  Flor   lunar ', nivel: 4, riego: false, medio: 'agua' });
    expect(f).toEqual({ nombre: 'Flor lunar', tipo: tipoDeTierra(4), riego: false, medio: 'agua', nivel: 4 });
    expect(normFicha({ nombre: '', nivel: 2 })).toBeNull();
    expect(normFicha({ nombre: 'X', nivel: 9 })).toBeNull();
    const id = idPropio(f);
    expect(id).toBe('propio-4y-flor-lunar');
    registrarSemillas({ k: f });
    const c = cultivo(id);
    const m = mediaDeTierra(4);
    expect(c).toMatchObject({ nombre: 'Flor lunar', tierra: 'IV', dias: m.dias, rendimiento: m.rendimiento, precio: m.precio, categoria: 'hierba', propio: true });
    // Sin registro, el nombre sale del id.
    expect(cultivoPropio('propio-1h-tomate-azul').nombre).toBe('Tomate azul');
    expect(cultivo('propio-7h-x')).toBeNull();
    // La clave de la bolsa cabe en el formato admitido.
    expect(`${idPropio({ nombre: 'a'.repeat(60), nivel: 6, tipo: 'unico' })}|excepcional`).toMatch(/^[a-z0-9-]{1,40}\|[a-z]{3,12}$/);
  });

  it('sembrar una semilla propia no cuesta dinero y su medio cambia el cuidado', () => {
    const pj = pjDe(granjera());
    const agua = normFicha({ nombre: 'Loto', nivel: 1, medio: 'agua' });
    const aire = normFicha({ nombre: 'Musgo flotante', nivel: 1, medio: 'aire' });
    const seca = normFicha({ nombre: 'Cactus', nivel: 1, riego: false });
    let h = huertoDe(null, pj, 1);
    for (const [i, f] of [agua, aire, seca].entries()) {
      const r = trabajar(h, 'sembrar', i, pj, { dia: 1, horasLibres: 8, cultivoId: idPropio(f), cuidado: f, seed: 's' });
      expect(r.gastoCp).toBe(0);
      expect(r.semillaPropia).toBe(true);
      h = r.huerto;
    }
    expect(h.parcelas[0]).toMatchObject({ medio: 'agua', riego: true });
    expect(h.parcelas[2]).toMatchObject({ medio: 'tierra', riego: false });
    // Nada que regar: ninguna de las tres lo necesita.
    expect(accionesDe(h, 0, pj, { dia: 1, horasLibres: 8 }).regar.ok).toBe(false);
    // Sin regar nunca, ni la de agua ni la que «no se riega» pierden salud por sed.
    const a = avanzar(h, 3).huerto;
    for (const i of [0, 2]) {
      const p = a.parcelas[i];
      const castigos = (p.plaga ? 1 : 0);
      expect(p.salud).toBeGreaterThanOrEqual(5 - 2 - castigos * 2);
    }
    // A la de aire no le sale maleza (en muchos días).
    const largo = avanzar(trabajar(huertoDe(null, pj, 1), 'sembrar', 0, pj, { dia: 1, horasLibres: 8, cultivoId: 'propio-6r-musgo', cuidado: { medio: 'aire' }, seed: 's' }).huerto, 40).huerto;
    expect(largo.parcelas[0].maleza).toBe(0);
  });

  it('se guarda, se cosecha a la bolsa y pasa al inventario', () => {
    const f = normFicha({ nombre: 'Flor lunar', nivel: 2, riego: false });
    const c = granjera([item('Semilla de flor lunar', 2)]);
    const pj = pjDe(c);
    const r = trabajar(huertoDe(null, pj, 1), 'sembrar', 0, pj, { dia: 1, horasLibres: 8, cultivoId: idPropio(f), cuidado: f, seed: 's' });
    let c2 = guardarEstado(c, 'agricultura', { huerto: r.huerto, semillas: { 'semilla de flor lunar': f } });
    expect(gastarSemilla(c2, 'semilla de flor lunar')).toBe(true);
    expect(c2.equipment.items.find((x) => x.name === 'Semilla de flor lunar').quantity).toBe(1);
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c2)))).character;
    const est = back.oficios.estado.agricultura;
    expect(est.semillas['semilla de flor lunar']).toEqual(f);
    expect(est.huerto.parcelas[0]).toMatchObject({ cultivo: 'propio-2c-flor-lunar', riego: false, medio: 'tierra' });
    // Cosecha → bolsa → inventario → reconocido como material.
    const rec = aplicarRecompensa(back, {
      oficio: 'agricultura', def: DEF, modo: 'cosecha', titulo: 'x', lugar: '', lotes: [{ recurso: 'propio-2c-flor-lunar', calidad: 'fina', n: 3 }],
      xp: 1, dano: 0, gastoCp: 0, horas: 1, horasInicio: 0, dia: 1, hpMax: 10,
    });
    expect(Object.keys(rec.character.oficios.bolsas.agricultura.contenido)).toContain('propio-2c-flor-lunar|fina');
    c2 = pasarAlInventario(rec.character, { oficio: 'agricultura', def: DEF, recurso: 'propio-2c-flor-lunar', calidad: 'fina', n: 3 }).character;
    expect(materialesEnInventario(c2, 'agricultura', DEF)).toEqual([expect.objectContaining({ recurso: 'propio-2c-flor-lunar', calidad: 'fina', n: 3 })]);
    expect(DEF.valorCp('propio-2c-flor-lunar', 'comun')).toBe(Math.round(mediaDeTierra(2).precio * 100));
    // El material cosechado no cuenta como semilla.
    expect(semillasEnInventario(c2).map((x) => x.clave)).toEqual(['semilla de flor lunar']);
    expect(claveSemilla('Semilla de Flor Lunár')).toBe('semilla de flor lunar');
  });
});
