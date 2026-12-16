// AgSt 1.79: troncos especiales del Leñador (fase B de la ampliación de oficios).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { crearDef } from '../src/domain/oficios/faena/datos.js';
import { perfilFaena } from '../src/domain/oficios/faena/perfil.js';
import { trabajar } from '../src/domain/oficios/faena/trabajo.js';
import { troncosDelPiso, troncosDisponibles, tirarTronco, encajaEnPiso, biomasDePiso } from '../src/domain/oficios/faena/troncos.js';
import { decidirTronco } from '../src/domain/lord100/torre.js';
import { calcular, nuevoDiseno } from '../src/domain/oficios/forja/diseno.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { MATERIALES, materialDe } from '../src/domain/oficios/forja/datos.js';
import { libroMateriales } from '../src/domain/oficios/libro-materiales.js';
import LENADOR from '../src/data/oficios/lenador.json';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const T = (id) => LENADOR.troncos.lista.find((t) => t.id === id);
const zona = (n) => LENADOR.zonas.find((z) => z.n === n);
const DEF = crearDef(LENADOR);

describe('la lista de troncos del DM', () => {
  it('están los 16 con su probabilidad por tala', () => {
    const pct = Object.fromEntries(LENADOR.troncos.lista.map((t) => [t.id, t.pct]));
    expect(pct).toEqual({
      gigante: 8, 'roble-ancestral': 5, hierro: 3, luminoso: 4, sombrio: 2, vampiro: 0.5, igneo: 1, glacial: 1,
      relampago: 0.8, resonante: 2, cristal: 0.3, feerico: 0.5, infernal: 0.2, celestial: 0.1, vacio: 0.05, mundial: 0.01,
    });
  });
  it('cada tronco es un recurso del Leñador y un material de la Forja', () => {
    for (const t of LENADOR.troncos.lista) {
      expect(LENADOR.recursos[t.recurso], t.id).toBeTruthy();
      expect(materialDe(`lenador:${t.recurso}`)?.tipo, t.id).toBe('madera');
    }
  });
  it('el árbol gigante da 3 haces', () => expect(T('gigante').haces).toBe(3));
});

describe('dónde aparecen', () => {
  it('los normales, en cualquier piso con bosque', () => {
    expect(biomasDePiso(1)).toContain('bosque');
    expect(encajaEnPiso(T('roble-ancestral'), 1)).toBe(true);
    expect(encajaEnPiso(T('roble-ancestral'), 12)).toBe(false); // Catacumbas: sin bosque
  });
  it('los temáticos, en su bioma', () => {
    expect(encajaEnPiso(T('igneo'), 28)).toBe(true); // Forjallama (volcán)
    expect(encajaEnPiso(T('igneo'), 1)).toBe(false);
    expect(encajaEnPiso(T('glacial'), 31)).toBe(true); // tundra
    expect(encajaEnPiso(T('vampiro'), 6)).toBe(true); // bosque oscuro
  });
  it('Vacío y Mundial sólo en pisos altos', () => {
    expect(encajaEnPiso(T('vacio'), 67)).toBe(false); // llanura vacía, pero piso bajo
    expect(encajaEnPiso(T('vacio'), 91)).toBe(true);
    expect(encajaEnPiso(T('mundial'), 35)).toBe(false);
    for (let p = 1; p < 86; p += 1) expect(encajaEnPiso(T('vacio'), p)).toBe(false);
  });
  it('hace falta su zona mínima del bosque', () => {
    expect(troncosDisponibles(LENADOR, { zona: zona(1), piso: 1 })).toEqual([]);
    expect(troncosDisponibles(LENADOR, { zona: zona(2), piso: 1 }).map((t) => t.id)).toEqual(expect.arrayContaining(['gigante', 'roble-ancestral']));
  });
  it('fuera de la Torre (D&D) son raros: salen todos desde su zona', () => {
    const vi = troncosDisponibles(LENADOR, { zona: zona(6), piso: null });
    expect(vi).toHaveLength(16);
    expect(troncosDisponibles(LENADOR, { zona: zona(3), piso: null }).some((t) => t.id === 'vampiro')).toBe(false);
  });
});

describe('el DM abre o cierra cada tronco por piso', () => {
  it('abrir, cerrar y volver a lo del piso', () => {
    const w = { day: 1 };
    expect(decidirTronco(w, 12, 'roble-ancestral', true).ok).toBe(true);
    expect(decidirTronco(w, 1, 'gigante', false).ok).toBe(true);
    const en12 = troncosDelPiso(LENADOR, 12, w.lord100).find((t) => t.id === 'roble-ancestral');
    expect(en12).toMatchObject({ porDefecto: false, dm: true, abierto: true });
    expect(troncosDisponibles(LENADOR, { zona: zona(6), piso: 1, lord100: w.lord100 }).some((t) => t.id === 'gigante')).toBe(false);
    decidirTronco(w, 1, 'gigante', null);
    expect(w.lord100.troncos[1]).toBeUndefined();
    expect(decidirTronco(w, 120, 'gigante', true).error).toBeTruthy();
    expect(decidirTronco(w, 3, '<x>', true).error).toBeTruthy();
  });
  it('el panel del piso de la Tienda tiene los controles', () => {
    expect(read('../src/views/shop/guild-panel.js')).toMatch(/troncosDm\(\)/);
    expect(read('../src/services/shop.js')).toMatch(/Sólo el DM abre o cierra los troncos/);
  });
});

describe('la tala', () => {
  const pj = () => { const c = createCharacter(); c.abilities.fuerza = 16; return perfilFaena(c, computeSheet(c), LENADOR); };
  it('gana el más raro de los que salen', () => {
    const r = { d: () => 1 };
    const res = tirarTronco(r, [T('gigante'), T('vampiro'), T('roble-ancestral')]);
    expect(res.tronco.id).toBe('vampiro');
    expect(tirarTronco({ d: () => 100000 }, [T('gigante')])).toBeNull();
    expect(tirarTronco({ d: () => 8000 }, [T('gigante')])).not.toBeNull();
    expect(tirarTronco({ d: () => 8001 }, [T('gigante')])).toBeNull();
    expect(tirarTronco({ d: () => 16000 }, [T('gigante')], { hallazgo: true })).not.toBeNull();
  });
  it('una tala con éxito puede traer el tronco (y la práctica no)', () => {
    const seguro = [{ ...T('vampiro'), pct: 100 }];
    let vista = null;
    for (let i = 0; i < 40 && !vista; i += 1) {
      const r = trabajar({ def: DEF, pj: pj(), zonaId: 'IV', horas: 2, seed: `t${i}`, troncos: seguro });
      if (r.tirada.exito) vista = r;
    }
    expect(vista.lotes.some((l) => l.recurso === 'tronco-vampiro' && l.calidad === 'fina')).toBe(true);
    expect(vista.eventos.some((e) => /Tronco especial/.test(e.texto))).toBe(true);
    const p = trabajar({ def: DEF, pj: pj(), zonaId: 'IV', horas: 2, seed: 'p', troncos: seguro, practica: true });
    expect(p.lotes.some((l) => l.recurso === 'tronco-vampiro')).toBe(false);
    expect(DEF.categoriaDe('tronco-vampiro')).toBe('especial');
  });
});

describe('en la Forja y en el libro', () => {
  it('el árbol vampiro da +1d4 necrótico al arma', () => {
    const m = MATERIALES.find((x) => x.id === 'lenador:tronco-vampiro');
    expect(m.propiedad.arma.dano).toMatch(/1d4 necr/);
    expect(m.propiedad.texto).toMatch(/una vez por turno/);
    const r = interpretar('clava de madera de árbol vampiro');
    expect(r.materiales).toContain('lenador:tronco-vampiro');
    const parte = r.forma && calcular(nuevoDiseno({ forma: r.forma })).partes.find((x) => x.tipo === 'madera');
    const d = nuevoDiseno({ forma: r.forma, materiales: { [parte.id]: 'lenador:tronco-vampiro' } });
    const c = calcular(d);
    expect(c.arma.extra).toContain('+1d4 necrótico (cura la mitad)');
    expect(c.efectosTexto.join(' ')).toMatch(/Árbol vampiro/);
    const normal = calcular(nuevoDiseno({ forma: r.forma }));
    expect(normal.arma.extra).toEqual([]);
  });
  it('las claves no roban palabras comunes (fuego, luz, sangre…)', () => {
    const claves = MATERIALES.filter((m) => m.recurso.startsWith('tronco-')).flatMap((m) => m.claves);
    for (const k of ['fuego', 'luz', 'sangre', 'hielo', 'rayo', 'oscur', 'vacio', 'madera de hierro']) expect(claves).not.toContain(k);
  });
  it('el libro dice dónde salen', () => {
    const v = libroMateriales().find((m) => m.id === 'lenador:tronco-vampiro');
    expect(v.donde.join(' ')).toMatch(/0,5 % por tala/);
    expect(v.usos[0].texto).toMatch(/necrótico/);
  });
  it('la guía del Leñador y la pantalla los muestran', () => {
    expect(read('../src/views/oficios/guia.js')).toMatch(/Troncos especiales/);
    expect(read('../src/views/oficios/faena/pantalla.js')).toMatch(/troncosDisponibles\(cfg, \{ zona, piso/);
  });
});
