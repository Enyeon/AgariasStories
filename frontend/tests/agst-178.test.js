// AgSt 1.78: oficios (Fase A) — nombres, conjuros por nivel, Reparar, Sombra/Sequedad
// y el 📖 Libro de materiales.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import OFICIOS from '../src/data/oficios/index.json';
import MAT from '../src/data/oficios/forja-materiales.json';
import FORMAS from '../src/data/oficios/forja-formas.json';
import { spellAccess, grantSpellException } from '../src/domain/spell-access.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { conoceReparar, repararConConjuro } from '../src/domain/oficios/core/recompensas.js';
import { DAMAGE_TYPE_KEYS, DAMAGE_LABEL } from '../src/domain/effects.js';
import { libroMateriales, buscarEnLibro, partesQueAcepta } from '../src/domain/oficios/libro-materiales.js';
import { MATERIALES, materialesPara } from '../src/domain/oficios/forja/datos.js';
import { PRESETS_ACCION } from '../src/views/components/content-editor.js';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const oficio = (id) => OFICIOS.oficios.find((o) => o.id === id);

describe('nombres y «Próximamente»', () => {
  it('Exploración se divide en Recolector e Investigador', () => {
    expect(oficio('exploracion')).toBeUndefined();
    expect(oficio('recolector')?.estado).toBe('disponible'); // 1.80: fase C
    expect(oficio('investigador')?.estado).toBe('disponible'); // 1.81: fase D
  });
  it('Domesticador, Ganadero, Cocinero / Tabernero y Alquimista', () => {
    expect(oficio('domesticacion')?.nombre).toBe('Domesticador');
    // 2.26: el Ganadero ya está disponible.
    expect(oficio('ganadero')?.estado).toBe('disponible');
    expect(oficio('cocinero')?.estado).toBe('disponible'); // 2.31
    expect(oficio('cocinero').nombre).toMatch(/Tabernero/);
    expect(oficio('alquimia').nombre).toBe('Alquimista');
  });
});

describe('conjuros por nivel (mismo límite que la subida de nivel)', () => {
  const sheet = { spellcasting: { entries: [{ classKey: 'mago', level: 3, maxSpellLevel: 2 }] } };
  const can = spellAccess({ spells: { known: [] } }, sheet);
  it('deja aprender los de su clase hasta su nivel', () => {
    expect(can('Bola de prueba', { nivel: '2', conjuradorTrue: { mago: true } }).ok).toBe(true);
    expect(can('Truco', { nivel: 'Truco', conjuradorTrue: { mago: true } }).ok).toBe(true);
  });
  it('bloquea los de nivel superior y los de otras clases', () => {
    const alto = can('Alto', { nivel: '3', conjuradorTrue: { mago: true } });
    expect(alto.ok).toBe(false);
    expect(alto.motivo).toMatch(/nivel 3.*nivel 2/);
    expect(can('Ajeno', { nivel: '1', conjuradorTrue: { 'clérigo': true } }).ok).toBe(false);
  });
  it('el DM concede excepciones que quedan anotadas y aprendidas', () => {
    const r = grantSpellException({ spells: { known: [], prepared: [] } }, 'Alto', 'Regalo de un dios');
    expect(r.character.spells.known).toContain('Alto');
    expect(r.character.spells.excepciones).toEqual([{ name: 'Alto', motivo: 'Regalo de un dios' }]);
    const ok = spellAccess(r.character, sheet)('Alto', { nivel: '3', conjuradorTrue: { mago: true } });
    expect(ok.ok).toBe(true);
    expect(ok.excepcion).toBe('Regalo de un dios');
  });
  it('la validación conserva las excepciones', () => {
    const { character: c } = normalizeCharacter({ spells: { known: ['Alto'], excepciones: [{ name: 'Alto', motivo: 'Objeto' }, { name: 'Alto', motivo: 'x' }, { motivo: 'sin nombre' }] } });
    expect(c.spells.excepciones).toHaveLength(1);
    expect(c.spells.excepciones[0].name).toBe('Alto');
  });
  it('la Biblioteca muestra el candado y el aviso «Por encima de tu nivel»', () => {
    const src = read('../src/views/sheet/spells.js');
    expect(src).toMatch(/Por encima de tu nivel/);
    expect(src).toMatch(/Sólo los que puedo aprender/);
  });
});

describe('truco Reparar: gratis, 1 minuto, quita todas las muescas', () => {
  const pj = (known, wear = 3) => ({ spells: { known, prepared: [] }, equipment: { coins: { po: 0 }, items: [{ name: 'Pico', quantity: 1, wear }] } });
  it('sólo si conoce el truco', () => {
    expect(conoceReparar(pj(['Reparar']))).toBe(true);
    expect(conoceReparar(pj([]))).toBe(false);
    expect(conoceReparar(pj([]), { spellcasting: { alwaysPrepared: [{ name: 'Reparar' }] } })).toBe(true);
    expect(repararConConjuro(pj([]), 0).error).toBeTruthy();
  });
  it('rota o desgastada, queda sin muescas y sin gastar dinero', () => {
    for (const w of [5, 2]) {
      const r = repararConConjuro(pj(['Reparar'], w), 0);
      expect(r.character.equipment.items[0].wear).toBeUndefined();
      expect(r.character.equipment.coins).toEqual({ po: 0 });
    }
    expect(repararConConjuro(pj(['Reparar'], 0), 0).error).toMatch(/no tiene muescas/);
  });
  it('las pantallas de oficio ofrecen el botón', () => {
    expect(read('../src/views/oficios/lateral.js')).toMatch(/data-reparar-conjuro/);
    for (const o of ['faena', 'mineria', 'pesca', 'agricultura']) expect(read(`../src/views/oficios/${o}/pantalla.js`), o).toMatch(/repararConjuroUI\(app/);
  });
});

describe('Sombra y daño de Sequedad', () => {
  it('Sequedad es un tipo de daño de Agarias', () => {
    expect(DAMAGE_TYPE_KEYS).toContain('sequedad');
    expect(DAMAGE_LABEL.sequedad).toBe('Sequedad');
  });
  it('la Forja tiene el Toque de Sombra (1d6 de sequedad + CON o agotamiento)', () => {
    const e = FORMAS.efectos.find((x) => x.id === 'sombra');
    expect(e.arma.dano).toBe('+1d6 sequedad');
    expect(e.texto).toMatch(/Constitución[\s\S]*agotamiento/);
    expect(FORMAS.danos.sequedad).toContain('sombra');
    expect(FORMAS.danos.necrotico).not.toContain('sombra');
  });
  it('las criaturas Homebrew tienen la plantilla de acción', () => {
    const p = PRESETS_ACCION.find((x) => x.id === 'sombra');
    expect(p.row.text).toMatch(/1d6 de daño de sequedad[\s\S]*Constitución[\s\S]*agotamiento/);
  });
});

describe('📖 Libro de materiales', () => {
  it('todo material de los oficios de recolección va a la Forja o explica por qué no', () => {
    const libro = libroMateriales();
    expect(libro.length).toBeGreaterThan(60);
    for (const m of libro) expect(m.enForja || Boolean(MAT.fueraDeForja[m.id] ?? MAT.fueraDeForja[`${m.oficio}:*`]), m.id).toBe(true);
  });
  it('se añadieron las maderas, piedras y partes de caza olvidadas', () => {
    const ids = new Set(MATERIALES.map((m) => m.id));
    for (const id of ['lenador:castano', 'lenador:olmo', 'lenador:cipres', 'lenador:cedro', 'lenador:sandalo', 'lenador:secuoya', 'caza:garras', 'caza:aguijon', 'cantera:granito', 'cantera:basalto', 'cantera:marmol']) {
      expect(ids.has(id), id).toBe(true);
    }
    expect(materialesPara('piedra').some((m) => m.id === 'cantera:granito')).toBe(true);
    expect(partesQueAcepta('hueso')).toEqual(expect.arrayContaining(['madera', 'hueso']));
  });
  it('dice de dónde sale, para qué sirve y por qué no va a la Forja', () => {
    const roble = libroMateriales().find((m) => m.id === 'lenador:roble');
    expect(roble.donde.length).toBeGreaterThan(0);
    expect(roble.usos.map((u) => u.oficio)).toEqual(expect.arrayContaining(['forja', 'alianzas']));
    const lena = libroMateriales().find((m) => m.id === 'lenador:lena-seca');
    expect(lena.enForja).toBe(false);
    expect(lena.usos.map((u) => u.icono)).toEqual(expect.arrayContaining(['🔥', '🏺']));
    expect(lena.motivo).toMatch(/combustible/);
    expect(buscarEnLibro('', { soloFuera: true }).every((m) => !m.enForja)).toBe(true);
    expect(buscarEnLibro('', { oficio: 'caza' }).every((m) => m.oficio === 'caza')).toBe(true);
  });
  it('la Forja y la Alfarería abren el libro', () => {
    expect(read('../src/views/oficios/forja/pantalla.js')).toMatch(/data-libro/);
    expect(read('../src/views/oficios/faena/pantalla.js')).toMatch(/cfg\.insumos\?\.length[\s\S]*data-libro/);
    expect(read('../src/views/oficios/index.js')).toMatch(/abrirLibroMateriales/);
  });
});
