// AgSt 2.48: armas cuerpo a cuerpo y de asta nuevas en la Forja (y la
// lanza-pistola), la Rueda de los Tres Galopes con sus conexiones, la Rueda de
// los Cinco Galopes, y tres dragones caídos en el Manual de monstruos.
import { describe, it, expect } from 'vitest';
import { formaDe, FORMAS } from '../src/domain/oficios/forja/datos.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { arquetipoDe } from '../src/domain/oficios/forja/arquetipos.js';
import { armaFuego, reglasDe } from '../src/domain/armas-fuego.js';
import { allRecipes } from '../src/domain/workshop.js';
import { CICLO, normalizarHoja, canonDe } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { createCharacter } from '../src/domain/schema.js';
import BESTIARIO from '../src/data/bestiario/monstruos.json';

describe('armas de la Forja', () => {
  it('las que ya existían siguen ahí', () => {
    for (const [t, id] of [['espadon', 'espadon'], ['espada larga', 'espada-larga'], ['escudo de hierro', 'escudo'],
      ['lanza', 'lanza'], ['lanza de caballeria', 'lanza-de-caballeria'],
      ['martillo de guerra', 'martillo-de-guerra'], ['martillo ligero', 'martillo-ligero'], ['mazo', 'mazo']]) expect(interpretar(t).forma, t).toBe(id);
  });
  it('las nuevas se reconocen por cualquiera de sus nombres', () => {
    const casos = {
      'un mandoble': 'gran-espada', montante: 'gran-espada', 'gran espada': 'gran-espada', 'hoja colosal': 'hoja-colosal', 'espada gigante': 'hoja-colosal',
      katana: 'katana', 'espada bastarda': 'espada-bastarda', 'espada de mano y media': 'espada-bastarda', claymore: 'claymore',
      broquel: 'broquel', rodela: 'broquel', 'escudo de torre': 'paves', 'escudo de puas': 'escudo-puas', 'escudo de cometa': 'escudo-cometa',
      'lanza de punta ancha': 'lanza-punta-ancha', 'lanza de doble punta': 'lanza-doble', 'lanza con hoja lateral': 'lanza-hoja-lateral', 'lanza nunchaku': 'lanza-nunchaku',
      nunchakus: 'nunchaku',
      'hacha espada': 'hacha-espada', 'martillo pesado': 'martillo-pesado', 'martillo gigante': 'martillo-gigante', 'martillo arrojadizo': 'martillo-arrojadizo',
      'hacha cargada': 'hacha-cargada', 'lanza ballesta': 'lanza-ballesta', 'lanza pistola': 'af-lanza-pistola',
    };
    for (const [t, id] of Object.entries(casos)) expect(interpretar(t).forma, t).toBe(id);
    // 2.51: los arcos y las ballestas pasaron a la Carpintería.
    for (const t of ['arco largo', 'arco corto', 'ballesta pesada', 'gran ballesta', 'arco pequeno', 'arco pesado', 'arco gigante']) expect(String(interpretar(t).forma ?? ''), t).not.toMatch(/^(arco|ballesta|gran-ballesta)/);
  });
  it('cada una tiene su daño o su CA, y se puede calcular', () => {
    for (const id of ['gran-espada', 'hoja-colosal', 'katana', 'nunchaku', 'arco-gigante', 'hacha-cargada', 'lanza-ballesta', 'martillo-gigante']) {
      const calc = calcular(nuevoDiseno({ forma: id }), { rango: 6 });
      expect(calc.arma?.damage, id).toMatch(/^\d+d\d+ \w+/);
    }
    for (const id of ['broquel', 'paves', 'escudo-puas', 'escudo-cometa']) expect(formaDe(id)).toMatchObject({ categoria: 'escudo', armadura: { ca: expect.stringMatching(/^\+\d$/) } });
  });
  it('las muy fuertes piden metal duro', () => {
    for (const id of ['hoja-colosal', 'gran-ballesta', 'arco-gigante', 'hacha-espada', 'martillo-gigante', 'hacha-cargada', 'lanza-ballesta']) {
      expect(formaDe(id).partes.some((p) => p.tipo === 'metal-duro'), id).toBe(true);
    }
    expect(formaDe('nunchaku').partes.some((p) => /-(duro|raro)$/.test(p.tipo))).toBe(false);
  });
  it('el ensamblado tiene plano para todas', () => {
    expect(arquetipoDe(formaDe('nunchaku'))).toBe('nunchaku');
    expect(arquetipoDe(formaDe('katana'))).toBe('espada');
    expect(arquetipoDe(formaDe('hacha-cargada'))).toBe('hacha');
    expect(arquetipoDe(formaDe('lanza-ballesta'))).toBe('asta');
    expect(arquetipoDe(formaDe('gran-ballesta'))).toBe('ballesta');
    expect(arquetipoDe(formaDe('martillo-gigante'))).toBe('maza');
    expect(arquetipoDe(formaDe('af-lanza-pistola'))).toBe('asta');
  });
  it('la lanza-pistola es un arma de fuego: dispara cartuchos de fusil y pincha', () => {
    const a = armaFuego('lanza-pistola');
    expect(a).toMatchObject({ dano: '2d10 perforante', alcance: '150/600', calibres: ['fusil'], recarga: 1 });
    expect(reglasDe(a).join(' ')).toMatch(/lanza cuerpo a cuerpo \(1d10 perforante, alcance\)/);
    expect(allRecipes(createCharacter()).some((r) => r.familia === 'lanza-pistola')).toBe(true);
    expect(formaDe('af-lanza-pistola').partes[0].tipo).toBe('metal-duro');
  });
  it('no hay ids repetidos en la Forja', () => {
    const ids = FORMAS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('círculos', () => {
  const canon = (id) => CICLO.canon.find((t) => t.id === id);
  it('la Rueda de los Tres Galopes, con sus 6 conexiones', () => {
    const h = normalizarHoja(canon('tres-galopes').hoja);
    expect(h.enlaces).toHaveLength(6);
    expect(evaluar(h)).toMatchObject({ estado: 'estable', canon: { id: 'tres-galopes' } });
    // También como se agregó en 2.44 (sin conexiones), y con o sin anillos que el árbol no muestra.
    expect(canonDe({ ...h, enlaces: [] })?.id).toBe('tres-galopes');
    expect(canonDe({ ...h, detallador: 0, canales: 0 })?.id).toBe('tres-galopes');
    expect(canonDe({ ...h, enlaces: h.enlaces.slice(1) })).toBeNull();
  });
  it('la Rueda de los Cinco Galopes: Maximizar en el núcleo, cinco Acelerar y 10 conexiones', () => {
    const t = canon('cinco-galopes');
    const h = normalizarHoja(t.hoja);
    expect(h.centro.linea[0].c).toBe('maximizar');
    expect(h.dentro.filter((x) => x.c === 'acelerar')).toHaveLength(5);
    expect(h.enlaces).toHaveLength(10);
    expect(evaluar(h)).toMatchObject({ estado: 'estable', canon: { id: 'cinco-galopes' }, resuelto: 'R14' });
    expect(t.efecto).toMatch(/hasta cinco criaturas/);
    expect(canonDe({ ...h, proteccion: 1, detallador: 0 })?.id).toBe('cinco-galopes');
  });
  it('los canon que no son flexibles siguen pidiendo la hoja exacta', () => {
    const h = normalizarHoja(canon('baluarte-manantial').hoja);
    expect(canonDe({ ...h, detallador: 0 })).toBeNull();
  });
});

describe('dragones caídos', () => {
  const m = (id) => BESTIARIO.criaturas.find((x) => x.id === id);
  it('zombi y esqueleto: no muertos con aliento necrótico', () => {
    for (const id of ['dragon-zombi', 'dragon-esqueleto']) {
      const x = m(id);
      expect(x.tipo).toBe('No muerto');
      expect(x.acciones.find((a) => /Aliento necrótico/.test(a.nombre)).texto).toMatch(/daño necrótico/);
      expect(x.origen).toBe('Agarias');
    }
  });
  it('el enraizado: planta, aliento de polen venenoso y débil al fuego', () => {
    const x = m('dragon-enraizado');
    expect(x).toMatchObject({ nombre: 'Dragón enraizado', tipo: 'Planta', vulnerabilidades: 'Fuego', vdNum: 15 });
    expect(x.acciones.find((a) => /Aliento de polen/.test(a.nombre)).texto).toMatch(/daño de veneno/);
  });
  it('distancias con casillas', () => {
    for (const id of ['dragon-zombi', 'dragon-esqueleto', 'dragon-enraizado']) {
      const txt = JSON.stringify(m(id));
      expect(txt.match(/\d+ pies(?! \()/g) ?? [], id).toEqual([]);
    }
  });
});
