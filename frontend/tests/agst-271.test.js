// AgSt 2.71: diseños del aviso del sistema (1–9) y espacio «___» en los libros.
import { describe, it, expect } from 'vitest';
import { textoABloques, bloquesATexto, normalizarBloque, VARIANTES_SISTEMA } from '../src/domain/libros/bloques.js';
import { importarCapitulo } from '../src/domain/libros/importar.js';
import { bloquesXhtml } from '../src/domain/libros/epub.js';
import { bloqueHtml } from '../src/views/libros/render.js';

const txt = (h) => String(h);

describe('aviso del sistema con número', () => {
  it('hay 9 diseños y el número elige el diseño', () => {
    expect(Object.keys(VARIANTES_SISTEMA)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    const b = textoABloques('::: sistema 3\nLa voz bajo la arena\nEncuentra la puerta.\n:::');
    expect(b[0]).toEqual({ type: 'sistema', variant: 3, kicker: 'MISIÓN OCULTA', title: 'La voz bajo la arena', lines: ['Encuentra la puerta.'] });
    expect(textoABloques('::: sistema 2 ORDEN DEL REY\nX\n:::')[0]).toMatchObject({ variant: 2, kicker: 'ORDEN DEL REY' });
  });

  it('sin número o con 1 queda el diseño de siempre (los avisos viejos no cambian)', () => {
    expect(textoABloques('::: sistema NOTIFICACIÓN DEL SISTEMA\nX\n:::')[0]).not.toHaveProperty('variant');
    expect(textoABloques('::: sistema 1 AVISO\nX\n:::')[0]).toEqual({ type: 'sistema', kicker: 'AVISO', title: 'X', lines: [] });
    expect(normalizarBloque({ type: 'sistema', title: 'X', variant: 42 })).not.toHaveProperty('variant');
    expect(normalizarBloque({ type: 'revelacion', title: 'X', variant: 3 })).not.toHaveProperty('variant');
  });

  it('ida y vuelta texto ↔ bloques', () => {
    const b = textoABloques('::: sistema 7\nBotín\n[x] 30 po.\n:::\n\n::: sistema 1 3 DÍAS RESTANTES\nX\n:::');
    expect(textoABloques(bloquesATexto(b))).toEqual(b);
  });

  it('se dibuja con su clase y su icono, también en el EPUB', () => {
    const h = txt(bloqueHtml({ type: 'sistema', variant: 5, kicker: 'ADVERTENCIA', title: 'Peligro', lines: [] }));
    expect(h).toContain('lib-sys--v5');
    expect(h).toContain('⚠');
    expect(txt(bloqueHtml({ type: 'sistema', kicker: 'NOTIFICACIÓN DEL SISTEMA', title: 'X', lines: [] }))).toContain('lib-sys--v1');
    expect(bloquesXhtml([{ type: 'sistema', variant: 2, kicker: 'K', title: 'T', lines: [] }])).toContain('class="sistema v2"');
  });

  it('el asistente reconoce los rótulos de los diseños', () => {
    const r = importarCapitulo('I. Uno\nTexto.\n\nMISIÓN PRINCIPAL\n\nEl rey caído\nVuelve al castillo.\n\n\nFin.');
    const sys = r.sections[0].blocks.find((b) => b.type === 'sistema');
    expect(sys).toMatchObject({ variant: 2, title: 'El rey caído' });
  });
});

describe('espacio «___»', () => {
  it('separa los textos una línea sin ornamento', () => {
    const b = textoABloques('Primero.\n___\nDespués.');
    expect(b).toEqual([{ type: 'parrafo', text: 'Primero.' }, { type: 'separador', espacio: true }, { type: 'parrafo', text: 'Después.' }]);
    expect(bloquesATexto(b)).toBe('Primero.\n\n___\n\nDespués.');
    expect(txt(bloqueHtml(b[1]))).toContain('lib-espacio');
    expect(txt(bloqueHtml({ type: 'separador' }))).toContain('❦');
    expect(bloquesXhtml([b[1]])).toBe('<p class="espacio">&#160;</p>');
    // «__» o una palabra con guiones bajos no son espacio.
    expect(textoABloques('__')[0].type).toBe('parrafo');
  });
});

describe('objetivos en los avisos (2.72)', () => {
  it('[x] cumplido, [-] fallido y tachado, [ ] pendiente', () => {
    const h = String(bloqueHtml({ type: 'sistema', title: 'T', lines: ['[x] Hecho.', '[-] Perdido.', '[ ] Falta.', 'Rótulo'] }));
    expect(h).toContain('is-done');
    expect(h).toMatch(/is-failed"><span aria-hidden="true">✗<\/span> <s>Perdido\.<\/s>/);
    expect(h).toMatch(/◆<\/span> Falta\./);
    expect(h).toContain('lib-sys__label">Rótulo');
    expect(bloquesXhtml([{ type: 'sistema', title: 'T', lines: ['[-] Perdido.'] }])).toContain('✗ <s>Perdido.</s>');
  });
});
