// AgSt 2.61: armas finas y armaduras ligeras en la Herrería delicada; gráfica
// de araña de los atributos; guía «Cómo crear tu PJ»; los botones de Raza,
// Clase y Trasfondo del Resumen se ocultan cuando ya están elegidos.
import { describe, it, expect } from 'vitest';
import { FORMAS_FORJA } from '../src/domain/oficios/forja/datos.js';
import { ramaDe, esFina } from '../src/domain/oficios/forja/ajustes.js';
import { datosArana, svgArana } from '../src/views/sheet/arana.js';
import { renderSummary } from '../src/views/sheet/summary.js';
import { mountGuiaPj } from '../src/views/guia-pj.js';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const forma = (id) => FORMAS_FORJA.find((f) => f.id === id);

describe('Herrería delicada', () => {
  it('las armas finas, las de fuego pequeñas y las armaduras ligeras van a la delicada', () => {
    for (const id of ['estoque', 'daga', 'hoz', 'cimitarra', 'espada-corta', 'af-derringer', 'armadura-acolchada', 'armadura-cuero', 'armadura-cuero-tachonado']) {
      expect(forma(id), id).toBeTruthy();
      expect(ramaDe(forma(id)), id).toBe('delicada');
    }
  });
  it('las pesadas siguen en la pesada', () => {
    for (const id of ['espada-larga', 'espadon', 'hacha-de-mano', 'martillo-ligero', 'maza', 'hacha-cargada', 'coraza', 'armadura-pieles', 'armadura-placas', 'escudo', 'af-revolver', 'af-pistola-chispa']) {
      expect(forma(id), id).toBeTruthy();
      expect(ramaDe(forma(id)), id).toBe('pesada');
    }
  });
  it('por categoría sigue igual (lo de siempre de la delicada)', () => {
    expect(ramaDe('arma')).toBe('pesada');
    expect(ramaDe('accesorio')).toBe('delicada');
    expect(esFina({ categoria: 'accesorio' })).toBe(false);
  });
});

describe('gráfica de araña', () => {
  const pj = () => {
    const c = createCharacter();
    Object.assign(c.abilities, { fuerza: 8, destreza: 16, constitucion: 14, inteligencia: 10, sabiduria: 12, carisma: 18 });
    return c;
  };
  it('seis atributos y una escala de al menos 20', () => {
    const { filas, max } = datosArana(computeSheet(pj()));
    expect(filas.map((f) => f.short)).toEqual(['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR']);
    expect(filas.find((f) => f.key === 'carisma')).toMatchObject({ total: 18, modifier: 4 });
    expect(max).toBe(20);
    const c = pj();
    c.abilities.fuerza = 27;
    expect(datosArana(computeSheet(c)).max).toBe(30);
  });
  it('el SVG tiene un punto con su valor por atributo', () => {
    const svg = String(svgArana(computeSheet(pj()), 'Kael'));
    expect(svg.match(/class="arana__dot"/g)).toHaveLength(6);
    expect(svg).toContain('Carisma: 18 (+4)');
    expect(svg).toContain('aria-label="Gráfica de araña de los atributos de Kael"');
  });
  it('el botón está junto a «Atributos» y dice «Ver Gráfica»', () => {
    const c = createCharacter();
    const out = String(renderSummary({ character: c, sheet: computeSheet(c), readOnly: false, ui: {}, permissions: {}, campaigns: [] }));
    expect(out).toMatch(/Atributos <button[^>]*data-ver-arana[^>]*title="Ver Gráfica"/);
  });
});

describe('Resumen: los botones de lo ya elegido se ocultan', () => {
  const resumen = (c) => String(renderSummary({ character: c, sheet: computeSheet(c), readOnly: false, ui: {}, permissions: {}, campaigns: [] }));
  const botones = (s) => (s.match(/data-action="goto-tab" data-tab="progresion">([^<]+)</g) ?? []).map((x) => x.split('>')[1].replace('<', ''));
  it('sin nada elegido, están los tres', () => {
    expect(botones(resumen(createCharacter()))).toEqual(expect.arrayContaining(['Elegir', 'Elegir clase']));
    expect(botones(resumen(createCharacter())).filter((b) => b === 'Elegir')).toHaveLength(2);
  });
  it('con raza, clase y trasfondo, ninguno', () => {
    const c = createCharacter();
    c.race.key = 'humano';
    c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
    c.background = { ...c.background, source: 'official', key: 'acolito' };
    expect(computeSheet(c).background).toBeTruthy();
    const s = resumen(c);
    expect(s).not.toMatch(/>Cambiar</);
    expect(s).not.toMatch(/>Subir de nivel</);
    expect(botones(s)).not.toContain('Elegir clase');
  });
});

describe('guía «Cómo crear tu PJ»', () => {
  it('tiene los pasos en orden y enlaza a crear el personaje', () => {
    const el = document.createElement('div');
    mountGuiaPj(el);
    const pasos = [...el.querySelectorAll('.guia-pj__titulo')].map((h) => h.textContent.trim());
    expect(pasos.length).toBeGreaterThanOrEqual(8);
    const orden = ['Crea el personaje', 'Reparte los atributos', 'Elige la raza', 'Elige el trasfondo', 'Sube a nivel 1'];
    const idx = orden.map((t) => pasos.findIndex((p) => p.includes(t)));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(el.querySelector('a[href="/"][data-link]')).toBeTruthy();
  });
});
