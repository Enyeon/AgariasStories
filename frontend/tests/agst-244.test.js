// AgSt 2.44: Ciclotecnia — dos diseños ocultos nuevos (de tres Mejoras, que el
// DM da por buenos), la Trinidad sin sus conexiones y el Grimorio que dice qué
// hace un círculo conocido (también en páginas y círculos guardados antes).
import { describe, it, expect } from 'vitest';
import { CICLO, normalizarHoja, canonDe, firmaDe } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { paginaConEfecto, textoConEfecto, efectoDeCirculo, conocidoDe, conocidoPorFirma, pistaDe, textoPista } from '../src/domain/oficios/ciclotecnia/descripcion.js';
import { normalizarPagina } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { libroHtml } from '../src/views/oficios/ciclotecnia/libro.js';

const canon = (id) => CICLO.canon.find((t) => t.id === id);
const GENERICO = 'Funciona: la estructura es estable. Nadie sabe todavía qué hace: el DM dirá su efecto.';

function pj() {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.settings.personajeDm = true;
  c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 99, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 30, ref: 'papel' }));
  return c;
}
const pagina = (hoja, texto = GENERICO, extra = {}) => normalizarPagina({ tipo: 'exito', nombre: '', nota: '', dia: 14, hoja, res: { tipo: 'exito', texto }, gasto: '7 h', ...extra });

describe('diseños ocultos nuevos', () => {
  for (const id of ['baluarte-manantial', 'tres-galopes']) {
    it(`${id}: secreto, con efecto y lore, y funciona aunque tenga tres Mejoras`, () => {
      const t = canon(id);
      expect(t.tipo).toBe('secreto');
      expect(t.efecto.length).toBeGreaterThan(40);
      expect(t.lore).toBeTruthy();
      const h = normalizarHoja(t.hoja);
      expect(h.mejoras).toBe(3);
      const ev = evaluar(h);
      expect(ev.estado).toBe('estable');
      expect(ev.canon.id).toBe(id);
      expect(ev.resuelto).toBe('R14');
    });
  }
  it('el Baluarte es el dibujo: Defensa al centro, Núcleo, Depósito y Curación dentro', () => {
    const h = normalizarHoja(canon('baluarte-manantial').hoja);
    expect(h.centro.c).toBe('defensa');
    expect(h.dentro.map((x) => x.c)).toEqual(['nucleo', 'deposito', 'curacion']);
    expect(h.linea.map((x) => x.c)).toEqual(['soporte']);
    expect(h.piso.map((x) => x.c)).toEqual(['limitar']);
    expect(h.enlaces).toHaveLength(4);
  });
  it('la Rueda es el árbol: Núcleo al centro y tres Acelerar con su Limitar', () => {
    const h = normalizarHoja(canon('tres-galopes').hoja);
    expect(h.centro.c).toBe('nucleo');
    expect(h.dentro.map((x) => x.c)).toEqual(['acelerar', 'acelerar', 'acelerar', 'deposito']);
    expect(h.dentro.slice(0, 3).every((x) => x.linea[0].c === 'limitar')).toBe(true);
    expect(h.piso[0].linea[0].c).toBe('deposito');
  });
  it('cualquier otra hoja de tres Mejoras sigue siendo imprevisible', () => {
    const t = canon('tres-galopes');
    const otra = normalizarHoja({ ...t.hoja, dentro: t.hoja.dentro.slice(0, 3) });
    expect(evaluar(otra).estado).toBe('desconocido');
  });
  it('un fallo de verdad no lo arregla el diseño', () => {
    const t = canon('baluarte-manantial');
    const rota = normalizarHoja({ ...t.hoja, canales: 0 });
    expect(evaluar(rota).estado).not.toBe('estable');
  });
  it('trazarlo bien da el círculo con su efecto', () => {
    const t = canon('baluarte-manantial');
    let r = null;
    for (let i = 0; i < 30 && !r?.exito; i += 1) {
      r = probar(pj(), computeSheet(pj()), { hoja: t.hoja, soporte: 'papel', energia: 'dm', perfil: { bono: 20, inspiracion: false }, seed: `s${i}` });
      expect(r.error).toBeUndefined();
    }
    expect(r.exito).toBe(true);
    expect(r.res.texto).toContain('Baluarte del Manantial');
    expect(r.character.equipment.items.find((it) => it.circulo)?.circulo.efecto).toBe(t.efecto);
  });
});

describe('la Trinidad sin sus conexiones', () => {
  it('se reconoce también trazada sin las tres carreteras', () => {
    const t = canon('tres-corrientes');
    const sin = normalizarHoja({ ...t.hoja, enlaces: [] });
    expect(evaluar(sin).estado).toBe('estable');
    expect(canonDe(sin)?.id).toBe('tres-corrientes');
    expect(canonDe(normalizarHoja(t.hoja))?.id).toBe('tres-corrientes');
  });
});

describe('el Grimorio dice qué hace un círculo conocido', () => {
  const t = canon('tres-corrientes');
  const sin = { ...t.hoja, enlaces: [] };
  it('una página guardada con el texto genérico muestra el efecto (sin tocar lo guardado)', () => {
    const p = pagina(sin);
    const v = paginaConEfecto(p);
    expect(v.res.texto).toBe(`Funciona: ${t.nombre}. ${t.efecto}`);
    expect(v.nombre).toBe(t.nombre);
    expect(p.res.texto).toBe(GENERICO);
    expect(p.nombre).toBe('');
  });
  it('respeta el nombre que le puso el autor y lo que se notó al probarlo', () => {
    const p = pagina(sin, `${GENERICO} Se forma una turbina en EX-02.`, { nombre: 'Mi Trinidad' });
    const v = paginaConEfecto(p);
    expect(v.nombre).toBe('Mi Trinidad');
    expect(v.res.texto).toBe(`Funciona: ${t.nombre}. ${t.efecto} Se forma una turbina en EX-02.`);
  });
  it('un efecto que quedó cortado a 300 caracteres se muestra entero', () => {
    const largo = { nombre: 'X', efecto: 'a'.repeat(320) };
    expect(textoConEfecto(`Funciona: X. ${'a'.repeat(280)}`, largo)).toBe(`Funciona: X. ${largo.efecto}`);
    expect(textoConEfecto(`Funciona: X. ${largo.efecto}`, largo)).toBe(`Funciona: X. ${largo.efecto}`);
    expect(textoConEfecto('Funciona: X. Su efecto aún es un misterio: el DM dirá qué hace.', largo)).toBe(`Funciona: X. ${largo.efecto}`);
  });
  it('lo desconocido, los fracasos y los diseños sin efecto quedan igual', () => {
    const otra = pagina({ base: 'creacion', canales: 1, linea: [{ c: 'soporte' }] });
    expect(conocidoDe(otra.hoja)).toBeNull();
    expect(paginaConEfecto(otra)).toBe(otra);
    const fracaso = { ...pagina(sin), tipo: 'fracaso', res: { tipo: 'oculto', texto: 'No funciona.' } };
    expect(paginaConEfecto(fracaso)).toBe(fracaso);
    const hafalth = pagina(canon('hafalth').hoja);
    // 2.49: Hafalth no tiene efecto, pero avisa que le faltan diagramados.
    expect(paginaConEfecto(hafalth).res).toBe(hafalth.res);
    expect(paginaConEfecto(hafalth).pendiente).toBeTruthy();
  });
  it('el libro lo muestra en «Qué pasó» y en el título', () => {
    const g = { n: 1, paginas: [pagina(sin)] };
    const out = String(libroHtml(g, { seccion: 'exito', editable: true, accion: 'editar' }));
    expect(out).toContain(t.efecto.slice(0, 40));
    expect(out).toContain(`<h3 class="cl-titulo">${t.nombre}</h3>`);
    expect(out).not.toContain('Nadie sabe todavía');
    // El campo Nombre sigue con lo guardado (vacío): no se guarda nada solo.
    expect(out).toMatch(/value=""\s+data-cl-nombre/);
  });
  it('un círculo en su soporte guardado sin efecto lo toma de su diseño', () => {
    const firma = firmaDe(normalizarHoja(sin));
    expect(conocidoPorFirma(firma)?.id).toBe('tres-corrientes');
    expect(efectoDeCirculo({ firma, nombre: 'Círculo estable', efecto: '' })).toBe(t.efecto);
    expect(efectoDeCirculo({ firma, nombre: 'Propio', efecto: 'Lo que dijo el DM.' })).toBe('Lo que dijo el DM.');
    expect(efectoDeCirculo({ firma: 'cc-nada', efecto: '' })).toBe('');
  });
});

describe('la pista cuando sólo faltan carreteras', () => {
  const bal = canon('baluarte-manantial');
  const tri = canon('tres-corrientes');
  it('al Baluarte le falta una ᛖ Conectar: lo dice sin nombrar el diseño', () => {
    const p = pistaDe({ ...bal.hoja, enlaces: bal.hoja.enlaces.slice(1) });
    expect(p).toMatchObject({ faltan: 1, diseno: null });
    expect(p.tipos).toEqual([{ tipo: 'conectar', k: 'ᛖ', nombre: 'Conectar', n: 1 }]);
    expect(textoPista(p)).toBe('✨ Este trazo te suena. Todos sus círculos están en su lugar… pero le falta una carretera (ᛖ Conectar). ¿Entre cuáles?');
  });
  it('si ya conoces el diseño, lo nombra', () => {
    const p = pistaDe({ ...tri.hoja, enlaces: tri.hoja.enlaces.slice(0, 1) }, { conoce: () => true });
    expect(p).toMatchObject({ faltan: 2, diseno: tri.nombre });
    expect(textoPista(p)).toContain('2 ᛖ Conectar');
    expect(textoPista(p)).toContain('es casi «Trinidad de las Tres Corrientes»');
  });
  it('sin pista: completo, con una carretera de más o con un círculo distinto', () => {
    expect(pistaDe(bal.hoja)).toBeNull();
    expect(pistaDe({ ...tri.hoja, enlaces: [] })).toBeNull(); // la Trinidad sin conexiones ya es la Trinidad
    const mal = { ...bal.hoja, enlaces: [...bal.hoja.enlaces.slice(1), { tipo: 'conectar', de: 'de', a: 'cu' }] };
    expect(pistaDe(mal)).toBeNull();
    const otro = { ...bal.hoja, centro: { c: 'curacion', id: 'df' }, enlaces: bal.hoja.enlaces.slice(1) };
    expect(pistaDe(otro)).toBeNull();
    expect(pistaDe({ base: 'creacion', canales: 1, linea: [{ c: 'soporte' }] })).toBeNull();
  });
});

describe('efectos ajustados por el DM', () => {
  it('Baluarte: +1 a la CA y 1d6 una vez por turno, hasta 3 veces', () => {
    const e = canon('baluarte-manantial').efecto;
    expect(e).toContain('+1 a la CA');
    expect(e).toContain('una vez por turno');
    expect(e).toContain('1d6 PG');
    expect(e).toContain('hasta 3 veces');
  });
  it('Rueda: 5 pies de velocidad a 15 pies, sin ventaja', () => {
    const e = canon('tres-galopes').efecto;
    expect(e).toContain('15 pies (3 casillas)');
    expect(e).toContain('5 pies (1 casilla) de velocidad');
    expect(e).not.toMatch(/ventaja/);
  });
});
