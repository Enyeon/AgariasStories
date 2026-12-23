// AgSt 2.70: Biblioteca de Agarias (libros narrativos de cada campaña).
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { textoABloques, bloquesATexto, normalizarBloque, normalizarBloques, palabras, aRomano, deRomano, imagenesDe, minutosDeLectura } from '../src/domain/libros/bloques.js';
import { importarCapitulo, hablanteDe } from '../src/domain/libros/importar.js';
import { ordenLectura, porcentaje, arbolIndice } from '../src/domain/libros/orden.js';
import { crearEpub, zip, bloquesXhtml, dataUrlBytes } from '../src/domain/libros/epub.js';
import { createLibros, libroError, lector, claveLibro } from '../src/services/libros.js';
import { createCampaignApi, ApiError } from '../src/services/api.js';

const root = path.resolve(__dirname, '..', '..');
const sql = readFileSync(path.join(root, 'supabase/migrations/20261224000000_biblioteca.sql'), 'utf8');

describe('bloques', () => {
  it('texto → bloques → texto conserva todo', () => {
    const txt = [
      'La niebla cubría el valle.',
      '@Sira —¿Oyes eso?',
      '—Nada —respondió Bram.',
      '## La torre',
      '> Quien guarda la llave, guarda la puerta.\n> — Proverbio del norte',
      '***',
      '::: sistema NOTIFICACIÓN DEL SISTEMA\nMisión actualizada\nLa torre rota\n[x] Cruzar el valle.\nSubir a la torre.\n:::',
      '::: revelacion TÍTULO OBTENIDO\nGuardián del Valle\n:::',
      '::: ritmo\nUn paso.\nOtro.\n:::',
      '![La torre al amanecer](img:abc123 "Dibujo propio")',
      '::: nota\nRevisar nombres.\n:::',
      'Con *cursiva* y **negrita**.',
    ].join('\n\n');
    const b = textoABloques(txt);
    expect(b.map((x) => x.type)).toEqual(['parrafo', 'dialogo', 'dialogo', 'escena', 'cita', 'separador', 'sistema', 'revelacion', 'ritmo', 'imagen', 'nota', 'parrafo']);
    expect(b[1]).toEqual({ type: 'dialogo', text: '¿Oyes eso?', speaker: 'Sira' });
    expect(b[4]).toEqual({ type: 'cita', text: 'Quien guarda la llave, guarda la puerta.', author: 'Proverbio del norte' });
    expect(b[6]).toMatchObject({ kicker: 'NOTIFICACIÓN DEL SISTEMA', title: 'Misión actualizada', lines: ['La torre rota', '[x] Cruzar el valle.', 'Subir a la torre.'] });
    expect(b[9]).toEqual({ type: 'imagen', imageId: 'abc123', caption: 'La torre al amanecer', credit: 'Dibujo propio' });
    expect(textoABloques(bloquesATexto(b))).toEqual(b);
  });

  it('las líneas de un párrafo se unen y las imágenes peligrosas se descartan', () => {
    expect(textoABloques('Una línea\nque sigue')).toEqual([{ type: 'parrafo', text: 'Una línea que sigue' }]);
    expect(normalizarBloque({ type: 'imagen', url: 'javascript:alert(1)' })).toBeNull();
    expect(normalizarBloque({ type: 'imagen', url: 'http://inseguro.com/a.png' })).toBeNull();
    expect(normalizarBloque({ type: 'script', text: 'x' })).toBeNull();
    expect(normalizarBloques([{ type: 'parrafo', text: '  ' }, { type: 'separador' }])).toEqual([{ type: 'separador' }]);
  });

  it('palabras, minutos, imágenes y números romanos', () => {
    const b = textoABloques('Uno dos tres.\n\n::: nota\nno cuenta\n:::\n\n![x](img:zzz999)');
    expect(palabras(b)).toBe(4);
    expect(minutosDeLectura(1100)).toBe(5);
    expect(imagenesDe(b)).toEqual(['zzz999']);
    expect(aRomano(1994)).toBe('MCMXCIV');
    expect(deRomano('III')).toBe(3);
    expect(deRomano('IIII')).toBeNull();
  });
});

describe('importar un capítulo', () => {
  const texto = `CAPÍTULO II — LA TORMENTA
PARTE I
El paso helado
Montañas del Norte · La cornisa
ejemplo.com


I. El viento
La caravana avanzaba despacio.

—No me gusta este cielo —murmuró Sira.

—A mí tampoco.

II. La señal
Algo brilló en la nieve.
otrositio.net


NOTIFICACIÓN DEL SISTEMA

Misión nueva
El paso helado
Cruzar la cornisa.


Bram respiró hondo.`;

  it('detecta capítulo, parte, secciones, diálogos, avisos y créditos', () => {
    const r = importarCapitulo(texto);
    expect(r.chapter).toEqual({ number: 2, title: 'La tormenta' });
    expect(r.part).toEqual({ number: 1, title: 'El paso helado', subtitle: 'Montañas del Norte · La cornisa' });
    expect(r.portadaCredito).toBe('ejemplo.com');
    expect(r.sections.map((s) => s.title)).toEqual(['I. El viento', 'II. La señal']);
    expect(r.sections[0].blocks[1]).toMatchObject({ type: 'dialogo', speaker: 'Sira' });
    expect(r.sections[0].blocks[2]).toEqual({ type: 'dialogo', text: 'A mí tampoco.' });
    const tipos = r.sections[1].blocks.map((b) => b.type);
    expect(tipos).toEqual(['parrafo', 'nota', 'sistema', 'parrafo']);
    expect(r.sections[1].blocks[2]).toMatchObject({ title: 'Misión nueva', lines: ['El paso helado', 'Cruzar la cornisa.'] });
    expect(r.avisos.join(' ')).toMatch(/1 ilustración con crédito/);
  });

  it('hablante sólo cuando el verbo lo nombra', () => {
    expect(hablanteDe('—Vamos —dijo Bram.')).toBe('Bram');
    expect(hablanteDe('—Vamos.')).toBe('');
    expect(importarCapitulo('').avisos[0]).toMatch(/No se encontró texto/);
  });
});

describe('orden de lectura', () => {
  const book = {
    chapters: [{ chapterId: 1, number: 1, title: 'A' }, { chapterId: 2, number: 2, title: 'B' }],
    parts: [{ partId: 7, chapterId: 1, number: 1, title: 'P1' }],
    sections: [
      { sectionId: 10, chapterId: 1, partId: 7, title: 's1', words: 100 },
      { sectionId: 11, chapterId: 1, partId: null, title: 'intro', words: 50 },
      { sectionId: 12, chapterId: 2, partId: null, title: 's3', words: 50 },
    ],
  };
  it('primero lo que no tiene parte, luego cada parte; abre capítulo y parte', () => {
    const o = ordenLectura(book);
    expect(o.map((x) => x.section.sectionId)).toEqual([11, 10, 12]);
    expect(o.map((x) => [x.abreCapitulo, x.abreParte])).toEqual([[true, false], [false, true], [true, false]]);
    expect(porcentaje(o, 1, 0.5)).toBe((50 + 50) / 200);
    expect(arbolIndice(book, o)[0].parts[0].sections[0].i).toBe(1);
  });
});

describe('EPUB', () => {
  it('es un ZIP con mimetype primero, sin comprimir, y sin notas', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const bytes = crearEpub({
      libro: { title: 'Crónicas', campaign: 'Mesa' },
      capitulos: [{ chapter: { chapterId: 1, number: 1, title: 'Inicio' }, sections: [{ title: 'I. Uno', blocks: [{ type: 'parrafo', text: 'Hola & <adiós>' }, { type: 'nota', text: 'SECRETO' }, { type: 'imagen', imageId: 'abc123', caption: 'x' }], part: null }] }],
      imagenes: new Map([['abc123', png]]),
    });
    const txt = new TextDecoder().decode(bytes);
    expect(bytes[0]).toBe(0x50);
    expect(txt.slice(30, 38)).toBe('mimetype');
    expect(txt.slice(38, 58)).toBe('application/epub+zip');
    expect(txt).toContain('OEBPS/img/abc123.png');
    expect(txt).toContain('Hola &amp; &lt;adiós&gt;');
    expect(txt).not.toContain('SECRETO');
    expect(dataUrlBytes(png).ext).toBe('png');
    expect(bloquesXhtml([{ type: 'dialogo', text: 'a\nb' }])).toBe('<p class="dialogo">—a<br/>b</p>');
    expect(zip([{ name: 'a', data: 'b' }]).length).toBeGreaterThan(22);
  });
});

describe('servicio de libros', () => {
  beforeEach(() => localStorage.clear());

  it('pide la clave de la membresía y traduce errores', async () => {
    const calls = [];
    const api = createCampaignApi(async (fn, params) => { calls.push([fn, params]); return { books: [] }; });
    const homebrew = { membership: (id) => (id === 'c1' ? { key: 'k1', role: 'jugador' } : null), memberships: () => [] };
    const l = createLibros({ api, homebrew });
    await l.list('c1');
    await l.saveSection('c1', 'b1', { chapterId: 1, title: 'x', blocks: [], expectedRevision: 3 });
    expect(calls[0]).toEqual(['books_list', { campaign_id: 'c1', key: 'k1' }]);
    expect(calls[1][1]).toMatchObject({ expected_revision: 3, chapter_id: 1, book_id: 'b1' });
    await expect(l.save('c1', { title: 'x' })).rejects.toMatchObject({ code: 'forbidden' });
    expect(libroError(new ApiError('not_empty', 'x')).userMessage).toMatch(/todavía tiene secciones/);
  });

  it('progreso, marcadores y preferencias en el dispositivo', () => {
    const k = claveLibro({ campaignId: 'c1', bookId: 'b1' });
    expect(claveLibro({ publicId: 'P'.repeat(20) })).toBe(`pub/${'P'.repeat(20)}`);
    lector.guardarProgreso(k, { sectionId: 4, offset: 2, pct: 0.3 });
    expect(lector.progreso(k)).toMatchObject({ sectionId: 4, offset: 1, pct: 0.3 });
    lector.guardarMarcadores(k, [{ sectionId: 4 }]);
    expect(lector.marcadores(k)).toHaveLength(1);
    lector.guardarPrefs({ tamano: 99, tema: 'raro' });
    expect(lector.prefs()).toMatchObject({ tamano: 26, tema: 'noche' });
  });
});

describe('servidor', () => {
  it('permisos y protección de datos en la migración', () => {
    expect(sql).toMatch(/can_edit or c\.status = 'publicado'/);
    expect(sql).toMatch(/where b->>'type' <> 'nota'/);
    expect(sql).toMatch(/expected_revision <> old\.revision then perform agarias\.fail\('conflict'\)/);
    expect(sql).toMatch(/perform agarias\.fail\('not_empty'\)/);
    expect(sql).toMatch(/r\.revision <= old\.revision - 20/);
    expect(sql).toMatch(/x\.visibility = 'publico'/);
    expect(sql).not.toMatch(/(update|delete from) agarias\.campaign_(events|sessions)/);
    expect(sql).not.toMatch(/drop table/i);
  });

  it('rutas y menú', () => {
    const main = readFileSync(path.join(root, 'frontend/src/main.js'), 'utf8');
    const index = readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
    expect(main).toMatch(/\\\/biblioteca\$/);
    expect(main).toMatch(/\\\/leer\\\//);
    expect(index).toMatch(/data-nav="biblioteca"/);
  });
});
