// AgSt 2.49: aviso de atributos antes de la clase, el Grimorio con su «Mesa de
// trabajo» (Éxitos primero), el efecto que escribe el DM, y los diseños que
// completan el Teletransporte de Hafalth y el Movimiento cuasi Perpetuo.
import { describe, it, expect } from 'vitest';
import { CICLO, normalizarHoja, canonDe, hojasDe } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { paginaConEfecto, FALTA_DIAGRAMAR, efectoDeCirculo } from '../src/domain/oficios/ciclotecnia/descripcion.js';
import { normalizarPagina, normalizarGrimorio, paginasSinEfecto, dmEfectoPagina, grimoriosDe, editarPagina } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { pasarASoporte } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { libroHtml } from '../src/views/oficios/ciclotecnia/libro.js';
import { avisoAtributos, atributosSinDefinir } from '../src/views/components/aviso-atributos.js';

const canon = (id) => CICLO.canon.find((t) => t.id === id);
const GEN = 'Funciona: la estructura es estable. Nadie sabe todavía qué hace: el DM dirá su efecto.';
// Un diseño que no es de nadie: estable y desconocido.
const RARO = { base: 'creacion', mejoras: 0, canales: 1, centro: { id: 's', c: 'soporte' }, linea: [{ id: 'm', c: 'minimizar', dentro: [{ c: 'posicion', dir: '下' }] }, { c: 'soporte' }], dentro: [{ c: 'respaldar' }, { id: 'l', c: 'limitar' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'm' }, { tipo: 'conectar', de: 'l', a: 'm' }] };
const pag = (hoja, extra = {}) => normalizarPagina({ id: 'p1', tipo: 'exito', nombre: '', nota: '', dia: 13, hoja, res: { tipo: 'exito', texto: GEN }, gasto: '5 h', ...extra });

function pj(paginas = []) {
  const c = createCharacter();
  c.equipment.items.push(createItem({ name: 'Grimorio I', quantity: 1, ref: 'grimorio', grimorio: { n: 1, paginas } }),
    createItem({ name: 'Tinta arcana', quantity: 99, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 5, ref: 'papel' }));
  return c;
}

describe('aviso de atributos antes de la clase', () => {
  it('avisa del aleatorizador y de las tiradas hechas en otro lado', () => {
    const c = createCharacter();
    expect(atributosSinDefinir(c)).toBe(true);
    const out = String(avisoAtributos(c, { irAResumen: true }));
    expect(out).toContain('Antes de elegir la clase');
    expect(out).toContain('Tirar 4d6');
    expect(out).toContain('en otro lado');
    expect(out).toContain('callout--warning');
    expect(out).toContain('data-tab="resumen"');
    c.abilities.fuerza = 15;
    expect(atributosSinDefinir(c)).toBe(false);
    expect(String(avisoAtributos(c))).not.toContain('callout--warning');
  });
});

describe('Grimorio: la página dice qué es; la Mesa de trabajo, qué hacer', () => {
  const g = { n: 1, paginas: [pag(RARO, { nota: 'Lo hice en el sótano.' }), { ...pag(RARO), id: 'p2', tipo: 'fracaso', res: { tipo: 'oculto', texto: 'No funciona.' } }] };
  it('Éxitos va antes que Fracasos', () => {
    const out = String(libroHtml(g, { seccion: 'exito' }));
    expect(out.indexOf('data-cl-sec="exito"')).toBeLessThan(out.indexOf('data-cl-sec="fracaso"'));
  });
  it('la página muestra Fecha, Resultado, Qué hace, Gasto y Notas del autor, sin campos', () => {
    const out = String(libroHtml(g, { seccion: 'exito', editable: true, soportes: [{ id: 'papel', nombre: 'Hoja de papel', ok: true }] }));
    for (const t of ['Fecha', 'Resultado', 'Qué hace', 'Gasto', 'Notas del autor', 'Lo hice en el sótano.']) expect(out).toContain(t);
    expect(out).not.toContain('data-cl-nombre');
    expect(out).not.toContain('data-cl-destino');
    expect(out).toContain('🪵 Mesa de trabajo');
    for (const a of ['editar', 'pasar', 'mover', 'copiar']) expect(out).toContain(`data-cl-accion="${a}"`);
    expect(out).toContain('data-cl-mesa="p1"');
    expect(out).toContain('data-cl-quitar="p1"');
  });
  it('cada botón abre sólo sus campos', () => {
    const otros = [{ n: 2, nombre: 'Grimorio II' }];
    const ed = String(libroHtml(g, { seccion: 'exito', editable: true, accion: 'editar', otros }));
    expect(ed).toContain('data-cl-nombre');
    expect(ed).toContain('data-cl-guardar="p1"');
    expect(ed).not.toContain('data-cl-destino');
    const mv = String(libroHtml(g, { seccion: 'exito', editable: true, accion: 'mover', otros }));
    expect(mv).toContain('data-cl-mover="p1"');
    expect(mv).not.toContain('data-cl-copiar="p1"');
    expect(mv).not.toContain('data-cl-nombre');
    // Sin otro grimorio, Mover no se abre.
    expect(String(libroHtml(g, { seccion: 'exito', editable: true, accion: 'mover' }))).not.toContain('data-cl-mover="p1"');
  });
  it('en sólo lectura (desde la ficha) no hay Mesa', () => {
    expect(String(libroHtml(g, { seccion: 'exito' }))).not.toContain('Mesa de trabajo');
  });
});

describe('el DM escribe el efecto', () => {
  it('la página lo guarda y lo muestra como «Qué hace»', () => {
    const p = pag(RARO, { efecto: 'Durante 1 minuto flotas a un palmo del suelo.' });
    expect(p.efecto).toBe('Durante 1 minuto flotas a un palmo del suelo.');
    expect(normalizarGrimorio({ n: 1, paginas: [p] }).paginas[0].efecto).toBe(p.efecto);
    const v = paginaConEfecto(p);
    expect(v.res.texto).toContain('flotas a un palmo');
    expect(v.res.texto).not.toContain('Nadie sabe');
  });
  it('sólo el Personaje DM ve «Efecto (DM)», y sólo para diseños desconocidos', () => {
    const g = { n: 1, paginas: [pag(RARO)] };
    expect(String(libroHtml(g, { seccion: 'exito', editable: true }))).not.toContain('data-cl-accion="efecto"');
    expect(String(libroHtml(g, { seccion: 'exito', editable: true, dm: true, accion: 'efecto' }))).toContain('data-cl-efecto-guardar="p1"');
    const conocido = { n: 1, paginas: [pag(canon('acelerador-cuerpos').hoja)] };
    expect(String(libroHtml(conocido, { seccion: 'exito', editable: true, dm: true }))).not.toContain('data-cl-accion="efecto"');
  });
  it('herramienta de campaña: lista las páginas sin efecto y lo escribe o lo borra', () => {
    const c = pj([pag(RARO, { nombre: 'Flotador' }), { ...pag(canon('acelerador-cuerpos').hoja), id: 'p2' }]);
    const lista = paginasSinEfecto(c);
    expect(lista.map((x) => x.id)).toEqual(['p1']);
    const r = dmEfectoPagina(c, { n: 1, id: 'p1', efecto: '  Flotas.  ' });
    expect(r.error).toBeUndefined();
    expect(grimoriosDe(r.character)[0].paginas[0].efecto).toBe('Flotas.');
    expect(r.events[0].text).toContain('Flotador');
    expect(dmEfectoPagina(r.character, { n: 1, id: 'p1', efecto: 'Flotas.' }).error).toBeTruthy();
    const b = dmEfectoPagina(r.character, { n: 1, id: 'p1', efecto: '' });
    expect('efecto' in grimoriosDe(b.character)[0].paginas[0]).toBe(false);
    expect(dmEfectoPagina(c, { n: 1, id: 'p2', efecto: 'x' }).error).toBeTruthy();
  });
  it('el círculo que se pasa a un soporte lleva ese efecto', () => {
    const c = pj();
    const p = pag(RARO, { nombre: 'Flotador', efecto: 'Flotas.' });
    const r = pasarASoporte(c, { pagina: p, soporte: 'papel' });
    expect(r.error).toBeUndefined();
    expect(efectoDeCirculo(r.item.circulo)).toBe('Flotas.');
    const c2 = pj([p]);
    editarPagina(c2, 1, 'p1', { nombre: 'Otro' });
    expect(grimoriosDe(c2)[0].paginas[0].efecto).toBe('Flotas.');
  });
});

describe('Teletransporte de Hafalth: los siete círculos', () => {
  const piezas = ['hafalth-corazon', 'hafalth-distancia', 'hafalth-peso', 'hafalth-tamano', 'hafalth-movimiento', 'hafalth-cantidad', 'hafalth-precision'];
  it('el completo es el Corazón con sus seis círculos de cálculo diagramados, y funciona', () => {
    const t = canon('hafalth-completo');
    const h = normalizarHoja(t.hoja);
    expect(hojasDe(h)).toHaveLength(7);
    expect(h.diagrama.map((d) => d.nombre)).toEqual(piezas.slice(1).map((id) => canon(id).nombre));
    expect(h.diagrama.every((d) => d.ancla && d.union === 'conectar')).toBe(true);
    expect(evaluar(h).estado).toBe('estable');
    expect(canonDe(h)?.id).toBe('hafalth-completo');
    expect(t.efecto).toMatch(/Teletransporte/);
    expect(t.lore).toMatch(/máximo exponente/);
    expect(t.lore).not.toMatch(/Lord/i);
  });
  it('cada pieza funciona sola y se reconoce', () => {
    for (const id of piezas) {
      const h = normalizarHoja(canon(id).hoja);
      expect(evaluar(h).estado, id).toBe('estable');
      expect(canonDe(h)?.id, id).toBe(id);
    }
  });
  it('el Hafalth incompleto (y sus tres piezas) dicen que les faltan diagramados', () => {
    for (const id of ['hafalth', 'hafalth-1', 'hafalth-2', 'hafalth-3', 'hafalth-corazon']) expect(canon(id).faltaDiagramar, id).toBe(true);
    const p = normalizarPagina({ id: 'h', tipo: 'fracaso', nombre: '', nota: '', dia: 2, hoja: canon('hafalth').hoja, res: { tipo: 'indeterminado', texto: 'Se sostiene.' }, gasto: '' });
    const v = paginaConEfecto(p);
    expect(v.pendiente).toBe(FALTA_DIAGRAMAR);
    expect(String(libroHtml({ n: 1, paginas: [p] }, { seccion: 'fracaso' }))).toContain(FALTA_DIAGRAMAR);
  });
});

describe('Movimiento cuasi Perpetuo → Movimiento Perpetuo', () => {
  it('la página del jugador (por su nombre) y el diseño dicen que faltan diagramados', () => {
    const suya = normalizarPagina({ id: 'm', tipo: 'exito', nombre: 'Movimiento cuasi Perpetuo', nota: '', dia: 13, hoja: RARO, res: { tipo: 'exito', texto: GEN }, gasto: '' });
    expect(paginaConEfecto(suya).pendiente).toBe(FALTA_DIAGRAMAR);
    const t = canon('movimiento-cuasi-perpetuo');
    expect(evaluar(normalizarHoja(t.hoja)).estado).toBe('estable');
    expect(paginaConEfecto(pag(t.hoja)).nombre).toBe('Movimiento cuasi Perpetuo');
  });
  it('diagramado con la Rueda de retorno y el Sostén del giro funciona y tiene efecto', () => {
    const t = canon('movimiento-perpetuo');
    const h = normalizarHoja(t.hoja);
    expect(h.diagrama.map((d) => d.nombre)).toEqual(['Rueda de retorno', 'Sostén del giro']);
    expect(evaluar(h).estado).toBe('estable');
    expect(canonDe(h)?.id).toBe('movimiento-perpetuo');
    expect(t.efecto).toMatch(/24 horas/);
    expect(t.faltaDiagramar).toBeUndefined();
  });
});
