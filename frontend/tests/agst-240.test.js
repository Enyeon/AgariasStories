// AgSt 2.40: Manual de monstruos (bestiario de reglas básicas + Dragones del Vacío).
import { describe, it, expect } from 'vitest';
import datos from '../src/data/bestiario/monstruos.json';
import {
  ordenar, filtrar, grupoDe, tiposCon, vdDesdeTexto, vdTexto, desafioTexto, esEpica, lineaTipo,
  modificador, conSigno, VALORES_VD, VD_MAX,
} from '../src/domain/monstruos.js';

const C = datos.criaturas;
const por = (id) => C.find((c) => c.id === id);

describe('datos del bestiario', () => {
  it('319 criaturas de las reglas básicas (sin duplicados) y 48 de Agarias (2.48: tres dragones caídos; 2.66: dos pesadillas; 2.68: Clorofula y Grumbergir; 2.73: plantas enlazadas y Bosquícoras; 2.75: minions de Sobek)', () => {
    expect(C.filter((c) => c.origen === 'Reglas básicas')).toHaveLength(319);
    expect(C.filter((c) => c.origen === 'Agarias')).toHaveLength(48);
    expect(new Set(C.map((c) => c.id)).size).toBe(C.length);
    expect(datos.atribucion).toMatch(/System Reference Document 5\.1.*Creative Commons/);
  });

  it('cada criatura tiene los campos básicos válidos', () => {
    for (const c of C) {
      expect(c.id).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(['Diminuto', 'Pequeño', 'Mediano', 'Grande', 'Enorme', 'Gargantuesco']).toContain(c.tamano);
      expect(Number.isInteger(c.ca) && Number.isInteger(c.pg)).toBe(true);
      expect(c.vdNum).toBeGreaterThanOrEqual(0);
      expect(c.vdNum).toBeLessThanOrEqual(VD_MAX);
      expect(vdDesdeTexto(c.vd)).toBe(c.vdNum);
      expect(Object.keys(c.atributos)).toEqual(['fue', 'des', 'con', 'int', 'sab', 'car']);
      expect(['Monstruo', 'Bestia', 'PNJ']).toContain(c.categoria);
      for (const s of ['rasgos', 'acciones', 'reacciones', 'legendarias']) {
        for (const r of c[s] ?? []) expect(typeof r.texto).toBe('string');
      }
    }
  });

  it('limpia los restos del texto original', () => {
    const t = JSON.stringify(C);
    expect(t).not.toMatch(/Ver más|\.\s\./);
    // El Pegaso tenía su ataque entre los rasgos.
    expect(por('pegaso').acciones.map((a) => a.nombre)).toContain('Pezuñas');
    expect(por('rata-gigante').variante.nombre).toBe('Rata gigante enferma');
  });

  it('las descripciones son propias (no las del texto de origen)', () => {
    expect(por('zombi').descripcion).toMatch(/nigromancia/);
    expect(por('zombi').descripcion).not.toMatch(/espolean/);
  });
});

describe('Dragones del Vacío', () => {
  const ids = ['cria-de-dragon-del-vacio', 'dragon-del-vacio-joven', 'dragon-del-vacio-adulto', 'dragon-del-vacio-antiguo', 'grhagur'];

  it('cuatro edades y Grhagur, todos neutrales e inmunes al Vacío', () => {
    const ds = ids.map(por);
    expect(ds.map((d) => d.tamano)).toEqual(['Mediano', 'Grande', 'Enorme', 'Gargantuesco', 'Gargantuesco']);
    for (const d of ds) {
      expect(d.alineamiento).toBe('Neutral');
      expect(d.tipo).toBe('Dragón');
      expect(d.inmunidades).toBe('Vacío');
      expect(d.acciones.some((a) => /Aliento del Vacío/.test(a.nombre))).toBe(true);
    }
    expect(ds.map((d) => d.vdNum)).toEqual([3, 8, 15, 22, 32]);
  });

  it('el lore une a Grhagur con Grhagur Bael y a Umbrael', () => {
    const lore = JSON.stringify(por('dragon-del-vacio-adulto').lore);
    expect(lore).toMatch(/Umbrael/);
    expect(lore).toMatch(/Grhagur Bael/);
    expect(por('grhagur').unico).toBe(true);
    expect(JSON.stringify(C)).not.toMatch(/Lord ?100/i);
  });

  it('Grhagur es épica y sin PX oficiales', () => {
    const g = por('grhagur');
    expect(esEpica(g)).toBe(true);
    expect(g.px).toBeUndefined();
    expect(desafioTexto(g)).toBe('32 (épica, sin PX oficiales)');
    expect(desafioTexto(por('dragon-del-vacio-adulto'))).toBe('15 (13.000 PX)');
  });

  it('las CD siguen 8 + competencia + modificador', () => {
    const a = por('dragon-del-vacio-antiguo');
    const aliento = a.acciones.find((x) => x.nombre.startsWith('Aliento')).texto;
    expect(aliento).toMatch(/Destreza CD 22/); // 8 + 7 + 7 (Con 25)
    expect(a.acciones.find((x) => x.nombre === 'Presencia de la Quietud').texto).toMatch(/CD 19/); // 8 + 7 + 4 (Car 19)
  });
});

describe('ordenador y filtros', () => {
  it('VD: texto y número', () => {
    expect(vdDesdeTexto('1/4')).toBe(0.25);
    expect(vdDesdeTexto('40')).toBe(40);
    expect(vdDesdeTexto('41')).toBeNull();
    expect(vdTexto(0.125)).toBe('1/8');
    expect(VALORES_VD.at(-1)).toBe(40);
  });

  it('ordena por nombre en ambos sentidos', () => {
    const az = ordenar(C, 'nombre').map((c) => c.nombre);
    const za = ordenar(C, 'nombre-desc').map((c) => c.nombre);
    expect(za).toEqual([...az].reverse());
    expect(az[0]).toBe('Aboleth');
  });

  it('ordena por VD de 0 a 40 y de 40 a 0', () => {
    const up = ordenar(C, 'vd');
    expect(up[0].vdNum).toBe(0);
    expect(up.at(-1).id).toBe('grhagur');
    expect(ordenar(C, 'vd-desc')[0].id).toBe('grhagur');
    for (let i = 1; i < up.length; i++) expect(up[i].vdNum).toBeGreaterThanOrEqual(up[i - 1].vdNum);
  });

  it('ordena por tipo y agrupa', () => {
    const t = ordenar(C, 'tipo');
    expect(t[0].tipo).toBe('Aberración');
    expect(grupoDe(t[0], 'tipo')).toBe('Aberración');
    expect(grupoDe(por('grhagur'), 'vd')).toBe('Desafío 32 · épica');
    expect(tiposCon(C).find((x) => x.tipo === 'Dragón').n).toBe(48);
  });

  it('filtra por texto, categoría, tipo, tamaño, origen y rango de VD', () => {
    expect(filtrar(C, { texto: 'vacio' }).map((c) => c.id)).toEqual(expect.arrayContaining(['grhagur', 'cria-de-dragon-del-vacio']));
    expect(filtrar(C, { categoria: 'PNJ' }).every((c) => c.categoria === 'PNJ')).toBe(true);
    expect(filtrar(C, { origen: 'Agarias' })).toHaveLength(48);
    const f = filtrar(C, { tipo: 'Dragón', tamano: 'Gargantuesco', vdMin: 22, vdMax: 40 });
    expect(f.length).toBeGreaterThan(3);
    expect(f.every((c) => c.tipo === 'Dragón' && c.tamano === 'Gargantuesco' && c.vdNum >= 22)).toBe(true);
    expect(f.map((c) => c.id)).toEqual(expect.arrayContaining(['dragon-del-vacio-antiguo', 'grhagur', 'dragon-rojo-antiguo']));
    expect(filtrar(C, { vdMin: 31 }).map((c) => c.id)).toEqual(['grhagur']);
  });

  it('ayudas del bloque', () => {
    expect(lineaTipo(por('vrock'))).toBe('Infernal (demonio) Grande, Caótico malvado');
    expect(modificador(25)).toBe(7);
    expect(conSigno(-2)).toBe('−2');
  });
});

describe('2.66: la manada de pesadillas y la Gigantificación del Goliath', () => {
  it('las dos pesadillas nuevas tienen el aura de miedo, sus salvaciones y su daño', () => {
    for (const id of ['pesadilla-abismal', 'madre-de-las-pesadillas']) {
      const c = C.find((x) => x.id === id);
      expect(c.origen).toBe('Agarias');
      expect(c.rasgos.some((r) => /Asustada/.test(r.texto) && /Sabiduría CD \d+/.test(r.texto))).toBe(true);
      expect(c.acciones.some((a) => /\d+ \(\d+d\d+\) puntos de daño/.test(a.texto))).toBe(true);
    }
    expect(C.find((x) => x.id === 'madre-de-las-pesadillas').legendarias).toHaveLength(3);
  });
});
