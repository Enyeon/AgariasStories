// AgSt 2.07: Ciclotecnia — hoja, reglas ocultas, Probar (costos y energía) y grimorio.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, colocar, quitar, mover, canonica, firmaDe, contarCirculos, profundidad, hojaVacia, quitarMejora } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';

const H = (o) => normalizarHoja({ base: 'creacion', mejoras: 0, centro: null, linea: [], dentro: [], ...o });

describe('caracteres', () => {
  it('cada círculo tiene un solo carácter y no se repiten', () => {
    const ks = C.circulos.map((x) => x.k);
    expect(new Set(ks).size).toBe(ks.length);
    for (const k of ks) expect([...k].length).toBe(1);
  });
});

describe('hoja', () => {
  it('colocar, mover y quitar', () => {
    let h = colocar(hojaVacia(), 'creacion', { ruta: [], lugar: 'base' });
    h = colocar(h, 'defensa', { ruta: [], lugar: 'linea' });
    h = colocar(h, 'canal', { ruta: ['linea', 0], lugar: 'centro' });
    h = colocar(h, 'limitar', { ruta: ['linea', 0], lugar: 'dentro' });
    expect(canonica(h)).toBe(canonica(C.canon[0].hoja));
    h = colocar(h, 'acelerar', { ruta: [], lugar: 'dentro' });
    h = colocar(h, 'limitar', { ruta: [], lugar: 'dentro' });
    h = mover(h, ['dentro', 1], -1);
    expect(h.dentro.map((x) => x.c)).toEqual(['limitar', 'acelerar']);
    h = quitar(h, ['linea', 0, 'dentro', 0]);
    expect(h.linea[0].dentro).toBeUndefined();
    h = colocar(h, 'mejora', { ruta: [], lugar: 'mejora' });
    expect(h.mejoras).toBe(1);
    expect(quitarMejora(h, []).mejoras).toBe(0);
    expect(contarCirculos(h)).toBe(4);
    expect(profundidad(h)).toBe(2);
  });
  it('la firma no depende de cómo se escribió la hoja', () => {
    expect(firmaDe(C.canon[1].hoja)).toBe(firmaDe(JSON.parse(JSON.stringify(C.canon[1].hoja))));
    expect(firmaDe(C.canon[1].hoja)).not.toBe(firmaDe(C.canon[0].hoja));
  });
  it('normalizar descarta lo desconocido', () => {
    const h = normalizarHoja({ base: 'xx', dentro: [{ c: 'nada' }, { c: 'limitar', dentro: [{ c: 'canal' }] }] });
    expect(h.base).toBe(null);
    const sinIds = (n) => ({ c: n.c, ...(n.dentro ? { dentro: n.dentro.map(sinIds) } : {}) });
    expect(h.dentro.map(sinIds)).toEqual([{ c: 'limitar', dentro: [{ c: 'canal' }] }]);
  });
});

describe('trazos canon', () => {
  // Los incompletos (Hafalth, 2.10) quedan «indeterminado»: ver agst-210.
  for (const t of C.canon.filter((x) => !x.incompleto)) {
    it(`${t.nombre} es estable`, () => {
      const r = evaluar(normalizarHoja(t.hoja));
      expect(r.estado, `${r.regla}`).toBe('estable');
      expect(r.canon?.id).toBe(t.id);
    });
  }
  it('la Bomba de Agua se reconoce y lleva Salvar', () => {
    const r = evaluar(normalizarHoja(C.canon[2].hoja));
    expect(r.especial).toBe('bomba');
    expect(r.riesgos.salvar).toEqual([]);
  });
});

describe('reglas', () => {
  const regla = (h) => { const r = evaluar(h); return [r.estado, r.tipo, r.regla]; };
  it('R1 sin base', () => expect(regla(normalizarHoja({ dentro: [{ c: 'limitar' }] }))).toEqual(['fallo', 'ejecucion', 'R1']));
  it('R14 tres Mejoras', () => expect(regla(H({ mejoras: 3 }))).toEqual(['desconocido', 'desconocido', 'R14']));
  it('R15 dos Mejoras en un Externo', () => expect(regla(H({ linea: [{ c: 'defensa', mejoras: 2 }] }))[2]).toBe('R15'));
  it('R3 Externo fuera de la línea', () => expect(regla(H({ dentro: [{ c: 'defensa' }] }))).toEqual(['fallo', 'estructural', 'R3']));
  it('R4 auxiliar sobre la línea', () => expect(regla(H({ linea: [{ c: 'limitar' }] }))).toEqual(['fallo', 'ejecucion', 'R4']));
  it('R13 el base sostiene 5 por anillo', () => {
    const seis = Array.from({ length: 6 }, () => ({ c: 'canal' }));
    expect(regla(H({ dentro: seis }))[2]).toBe('R13');
    expect(regla(H({ dentro: seis, mejoras: 1 }))[2]).not.toBe('R13');
  });
  it('R15 capacidad 5, 7 con Mejora en un Externo', () => {
    const seis = Array.from({ length: 5 }, () => ({ c: 'limitar' }));
    const def = (m) => ({ c: 'defensa', centro: { c: 'canal' }, dentro: seis, ...(m ? { mejoras: 1 } : {}) });
    expect(regla(H({ linea: [def(false)] }))[2]).toBe('R15');
    expect(regla(H({ linea: [def(true)] }))[2]).toBe('R10'); // ya no R15: ahora le falta el Núcleo
  });
  it('R2 el Tema contrario necesita ida y vuelta', () => {
    expect(regla(H({ dentro: [{ c: 'conectar' }, { c: 'destruccion' }] }))).toEqual(['fallo', 'estructural', 'R2']);
  });
  it('R11 Desconectar sin Conectar (2.08: carreteras)', () => expect(regla(H({ dentro: [{ id: 'a', c: 'canal' }, { id: 'b', c: 'deposito' }], enlaces: [{ tipo: 'desconectar', de: 'a', a: 'b' }] }))[2]).toBe('R11'));
  it('R6 Maximizar fuera de un Externo', () => expect(regla(H({ dentro: [{ c: 'maximizar' }] }))).toEqual(['fallo', 'estructural', 'R6']));
  it('R6 Maximizar sin Limitar', () => expect(regla(H({ linea: [{ c: 'maximizar' }] }))).toEqual(['fallo', 'energetico', 'R6']));
  it('R7 sin Defensa: catastrófico', () => {
    const h = H({ centro: { c: 'limitar' }, linea: [{ c: 'soporte', centro: { c: 'canal' }, dentro: [{ c: 'maximizar' }, { c: 'minimizar' }] }] });
    expect(regla(h)).toEqual(['fallo', 'catastrofico', 'R7']);
  });
  it('R8 Acelerar y Frenar contiguos se anulan', () => expect(regla(H({ dentro: [{ c: 'acelerar' }, { c: 'frenar' }] }))).toEqual(['fallo', 'funcional', 'R8']));
  it('R5 Acelerar sin freno', () => {
    const r = evaluar(H({ dentro: [{ c: 'limitar' }, { c: 'acelerar' }] }));
    expect([r.tipo, r.regla, r.culpable]).toEqual(['energetico', 'R5', ['dentro', 1]]);
    expect(regla(H({ centro: { c: 'limitar' }, dentro: [{ c: 'acelerar' }] }))[0]).toBe('estable');
  });
  it('R9 sub-anillo sin Canal ni Traspasar', () => expect(regla(H({ linea: [{ c: 'defensa', dentro: [{ c: 'limitar' }] }] }))).toEqual(['fallo', 'energetico', 'R9']));
  it('R10 siete círculos sin Núcleo', () => {
    const siete = Array.from({ length: 4 }, () => ({ c: 'canal' }));
    const h = H({ mejoras: 1, linea: [{ c: 'soporte' }, { c: 'defensa' }, { c: 'curacion' }], dentro: siete });
    expect(regla(h)[2]).toBe('R10');
    expect(regla(H({ ...h, dentro: [...siete.slice(1), { c: 'nucleo' }] }))[0]).toBe('estable');
  });
  it('determinista', () => {
    const h = H({ dentro: [{ c: 'acelerar' }] });
    expect(evaluar(h)).toEqual(evaluar(JSON.parse(JSON.stringify(h))));
  });
});

// ── Probar, energía, espacios de conjuro y grimorios ─────────────────────
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { createDocument } from '../src/domain/schema.js';
import { probar, costosDe } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { opcionesEnergia } from '../src/domain/oficios/ciclotecnia/energia.js';
import { perfilCiclo } from '../src/domain/oficios/ciclotecnia/perfil.js';
import { espaciosDe, gastarEspacio, recuperarEspacios } from '../src/domain/spell-slots.js';
import { asegurarGrimorios, grimoriosDe, anotar, pasarPagina, nombreGrimorio } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';

function mago(nivel = 3) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.levels = Array.from({ length: nivel }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 3, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 2, ref: 'papel' }));
  return c;
}

describe('espacios de conjuro gastados', () => {
  it('se gastan, se recuperan y sobreviven a la validación', () => {
    const c = mago(3);
    const sheet = computeSheet(c);
    const n1 = espaciosDe(c, sheet).find((e) => e.nivel === 1);
    expect(n1.libres).toBe(n1.max);
    expect(gastarEspacio(c, sheet, 1)).toBe(true);
    expect(espaciosDe(c, sheet).find((e) => e.nivel === 1).libres).toBe(n1.max - 1);
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(c))));
    expect(doc.character.spells.slotsUsed.n[0]).toBe(1);
    expect(recuperarEspacios(c)).toBe(true);
    expect(c.spells.slotsUsed).toBeUndefined();
  });
});

describe('Probar', () => {
  const impulso = C.canon[1].hoja;
  it('cuesta horas, tinta, soporte y energía (un espacio de conjuro)', () => {
    const c = mago(3);
    const sheet = computeSheet(c);
    const cost = costosDe(impulso);
    expect(cost).toMatchObject({ circulos: 3, horas: 1, tinta: 1, unidades: 1 });
    const ops = opcionesEnergia(c, sheet, cost.unidades);
    const op = ops.find((o) => o.ok);
    expect(op.id).toBe('conjuro:n:1');
    const r = probar(c, sheet, { hoja: impulso, soporte: 'papel', energia: op.id, perfil: { bono: 30 }, seed: 'x' });
    expect(r.error).toBeUndefined();
    expect(r.exito).toBe(true);
    expect(r.res.texto).toMatch(/Impulso/);
    const items = r.character.equipment.items;
    expect(items.find((it) => it.ref === 'tinta-arcana').quantity).toBe(2);
    expect(items.find((it) => it.ref === 'papel').quantity).toBe(1);
    const circ = items.find((it) => it.circulo);
    expect(circ.circulo.nombre).toBe('Impulso');
    expect(espaciosDe(r.character, sheet).find((e) => e.nivel === 1).usados).toBe(1);
    // El original no se toca.
    expect(c.spells.slotsUsed).toBeUndefined();
  });
  it('un trazo fallido no dice si el diseño era bueno', () => {
    const c = mago(3);
    const sheet = computeSheet(c);
    const r = probar(c, sheet, { hoja: impulso, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: -40 }, seed: 'y' });
    expect(r.exito).toBe(false);
    // Falló por mucho y a Acelerar le faltaba Respaldar: fallo energético, pero sin entenderlo sólo ve «No funciona».
    expect(r.res.tipo).toBe('oculto');
    expect(r.res.culpable).toBe(null);
    expect(r.character.equipment.items.some((it) => it.circulo)).toBe(false);
  });
  it('sin tinta o sin energía, no se prueba', () => {
    const c = mago(3);
    c.equipment.items = c.equipment.items.filter((it) => it.ref !== 'tinta-arcana');
    expect(probar(c, computeSheet(c), { hoja: impulso, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 5 }, seed: 'z' }).error).toMatch(/tinta/i);
    const g = mago(1);
    g.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
    const sg = computeSheet(g);
    expect(opcionesEnergia(g, sg, 1)).toEqual([]);
    expect(probar(g, sg, { hoja: impulso, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 5 }, seed: 'z' }).error).toBeTruthy();
  });
  it('perfil: la mejor de INT o SAB', () => {
    const c = mago(1);
    c.abilities = { ...c.abilities };
    const p = perfilCiclo(c, computeSheet(c));
    expect(p.rango.nombre).toBe('Novato');
    expect(typeof p.bono).toBe('number');
  });
});

describe('grimorios', () => {
  it('el primero se crea al abrir, los comprados se numeran y se separan', () => {
    const c = mago(1);
    expect(asegurarGrimorios(c)).toBe(true);
    expect(grimoriosDe(c).map((g) => g.n)).toEqual([1]);
    expect(asegurarGrimorios(c)).toBe(false);
    c.equipment.items.push(createItem({ name: 'Grimorio de Ciclotecnia', quantity: 2, ref: 'grimorio-ciclotecnia' }));
    asegurarGrimorios(c);
    expect(grimoriosDe(c).map((g) => g.n)).toEqual([1, 2, 3]);
    expect(grimoriosDe(c)[2].item.name).toBe(nombreGrimorio(3));
  });
  it('anotar hasta 30 páginas, mover y copiar', () => {
    const c = mago(1);
    asegurarGrimorios(c);
    c.equipment.items.push(createItem({ name: 'x', quantity: 1, ref: 'grimorio-ciclotecnia' }));
    asegurarGrimorios(c);
    const pag = { tipo: 'fracaso', dia: 3, hoja: C.canon[0].hoja, res: { tipo: 'oculto', texto: 'No funciona.' }, gasto: '1 h' };
    for (let i = 0; i < 30; i += 1) expect(anotar(c, 1, pag).error).toBeUndefined();
    expect(anotar(c, 1, pag).error).toMatch(/lleno/);
    const id = grimoriosDe(c)[0].paginas[0].id;
    expect(pasarPagina(c, { de: 1, a: 2, id }).ok).toBe(true);
    expect(grimoriosDe(c).map((g) => g.paginas.length)).toEqual([29, 1]);
    const id2 = grimoriosDe(c)[0].paginas[0].id;
    expect(pasarPagina(c, { de: 1, a: 2, id: id2, copiar: true }).ok).toBe(true);
    expect(grimoriosDe(c).map((g) => g.paginas.length)).toEqual([29, 2]);
  });
  it('los grimorios y el estado sobreviven a la validación', () => {
    const c = mago(1);
    asegurarGrimorios(c);
    anotar(c, 1, { tipo: 'exito', nombre: 'Escudo', dia: 1, hoja: C.canon[0].hoja, res: { tipo: 'exito', texto: 'Funciona.', culpable: null }, gasto: '' });
    c.oficios = normalizarOficios({ estado: { ciclotecnia: { hoja: C.canon[2].hoja, activo: 1, intentos: 4 } } });
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(c))));
    const g = grimoriosDe(doc.character)[0];
    expect(g.paginas[0].nombre).toBe('Escudo');
    expect(g.paginas[0].hoja.linea[0].c).toBe('defensa');
    expect(doc.character.oficios.estado.ciclotecnia.intentos).toBe(4);
    expect(doc.character.oficios.estado.ciclotecnia.hoja.centro.c).toBe('limitar');
  });
});
