// AgSt 2.10: Ciclotecnia — identidad individual de cada círculo, círculos y
// conexiones desconocidas, y el Círculo de Teletransporte de Hafalth.
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, colocar, canonica, recorrer, contarCirculos, profundidad, firmaDe, alternarConexiones, mover, quitar, enRuta } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { dibujarHoja } from '../src/views/oficios/ciclotecnia/dibujo.js';

const canon = (id) => C.canon.find((t) => t.id === id);
const hafalth = () => normalizarHoja(canon('hafalth-1').hoja); // 2.21: el principal de los tres
const H = (o) => normalizarHoja({ base: 'creacion', mejoras: 0, centro: null, linea: [], dentro: [], ...o });
const ets = (h) => recorrer(h).map((x) => x.nodo.et);

describe('identidad individual (et)', () => {
  it('cada círculo recibe una etiqueta propia según dónde está (EX sobre una línea, IN dentro o en un centro), sin repetir', () => {
    const h = H({ linea: [{ c: 'soporte' }, { c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'nucleo' }] });
    expect(ets(h)).toEqual(['EX-01', 'EX-02', 'IN-01', 'IN-02']);
  });
  it('una etiqueta repetida o que no corresponde a su lugar se reemplaza; las válidas se conservan', () => {
    const h = H({ linea: [{ c: 'soporte', et: 'EX-07' }, { c: 'soporte', et: 'EX-07' }, { c: 'defensa', et: 'IN-03' }] });
    expect(ets(h)).toEqual(['EX-07', 'EX-01', 'EX-02']);
  });
  it('colocar da la siguiente libre y mover no cambia la identidad', () => {
    let h = H({ linea: [{ c: 'soporte' }] });
    h = colocar(h, 'soporte', { ruta: [], lugar: 'linea' });
    expect(ets(h)).toEqual(['EX-01', 'EX-02']);
    h = mover(h, ['linea', 1], -1);
    expect(ets(h)).toEqual(['EX-02', 'EX-01']);
  });
  it('la etiqueta no cuenta para la firma (dos trazos iguales son el mismo)', () => {
    const a = H({ linea: [{ c: 'soporte', et: 'EX-01' }] });
    const b = H({ linea: [{ c: 'soporte', et: 'EX-09' }] });
    expect(firmaDe(a)).toBe(firmaDe(b));
  });
  it('las hojas viejas (sin etiquetas ni conexionesDesconocidas) conservan su firma y su resultado', () => {
    for (const t of C.canon.filter((x) => !x.incompleto)) {
      const h = normalizarHoja(t.hoja);
      expect(h.conexionesDesconocidas).toBe(false);
      expect(canonica(h)).not.toContain('e?');
      expect(evaluar(h).estado).toBe('estable');
    }
  });
});

describe('círculos y conexiones desconocidos', () => {
  it('hay un solo círculo desconocido (ᛯ), sólo en el grupo del DM; los desconocidos de 2.10 se convierten', () => {
    expect(C.circulos.filter((x) => x.desconocido).map((x) => [x.id, x.k])).toEqual([['desconocido', 'ᛯ']]);
    expect(C.grupos.find((g) => g.id === 'desconocido')?.soloDm).toBe(true);
    const h = H({ linea: [{ c: 'externo-desconocido' }], dentro: [{ c: 'interno-desconocido' }] });
    expect(recorrer(h).map((x) => x.nodo.c)).toEqual(['desconocido', 'desconocido']);
  });
  it('la capacidad se les aplica igual: seis sobre uno es fallo R15', () => {
    const r = evaluar(H({ canales: 1, linea: [{ c: 'desconocido', linea: Array.from({ length: 6 }, () => ({ c: 'desconocido' })) }] }));
    expect([r.estado, r.regla]).toEqual(['fallo', 'R15']);
  });
  it('sin romper nada pero con algo desconocido: «indeterminado», nunca «estable»', () => {
    const r = evaluar(H({ canales: 1, linea: [{ c: 'desconocido' }] }));
    expect(r.estado).toBe('indeterminado');
    expect(r.desconocidos).toEqual([['linea', 0]]);
  });
  it('«conexiones desconocidas» convierte la energía que no llega en dependencia, sin inventar carreteras', () => {
    const sin = H({ canales: 1, linea: [{ c: 'soporte' }], dentro: [{ c: 'limitar' }] });
    expect(evaluar(sin).regla).toBe('R9');
    const h = alternarConexiones(sin);
    const r = evaluar(h);
    expect(h.enlaces).toEqual([]);
    expect(r.estado).toBe('indeterminado');
    expect(r.dependencias[0].regla).toBe('R9');
    expect(canonica(h)).toContain('|e?');
  });
});

describe('Círculo de Teletransporte de Hafalth', () => {
  const h = hafalth();
  const por = new Map(recorrer(h).map((x) => [x.nodo.et, x]));

  it('29 círculos más el base, sin duplicados artificiales, y 3 niveles', () => {
    expect(contarCirculos(h)).toBe(29);
    expect(new Set(ets(h)).size).toBe(29);
    expect(profundidad(h)).toBe(3);
    expect(h.base).toBe('creacion');
    expect(recorrer(h).every((x) => x.nodo.c === 'desconocido')).toBe(true);
    expect(h.canales).toBe(1);
  });
  it('23 Externos (EX-01…EX-23) y 6 Internos (IN-01…IN-06), cada uno con su lugar', () => {
    const ex = ets(h).filter((e) => e.startsWith('EX')).sort();
    const inn = ets(h).filter((e) => e.startsWith('IN')).sort();
    expect(ex).toEqual(Array.from({ length: 23 }, (_, i) => `EX-${String(i + 1).padStart(2, '0')}`));
    expect(inn).toEqual(Array.from({ length: 6 }, (_, i) => `IN-${String(i + 1).padStart(2, '0')}`));
  });
  it('conserva la jerarquía del documento', () => {
    const hijos = (et, lugar) => (por.get(et).nodo[lugar] ?? []).map((n) => n.et);
    expect(h.linea.map((n) => n.et)).toEqual(['EX-01', 'EX-02', 'EX-03', 'EX-04', 'EX-05']);
    expect(hijos('EX-01', 'linea')).toEqual(['EX-06', 'EX-07']);
    expect(hijos('EX-02', 'linea')).toEqual(['EX-08', 'EX-09', 'EX-10', 'EX-11', 'EX-12']);
    expect(hijos('EX-03', 'linea')).toEqual(['EX-13', 'EX-14']);
    expect(hijos('EX-04', 'linea')).toEqual(['EX-15', 'EX-16', 'EX-17']);
    expect(hijos('EX-05', 'dentro')).toEqual(['IN-03', 'IN-04', 'IN-05', 'IN-06']);
    expect(h.centro.et).toBe('IN-01');
    expect(hijos('IN-01', 'linea')).toEqual(['EX-18', 'EX-19', 'EX-20']);
    expect(hijos('IN-01', 'dentro')).toEqual(['IN-02']);
    expect(hijos('IN-02', 'linea')).toEqual(['EX-21', 'EX-22', 'EX-23']);
  });
  it('no inventa conexiones: ninguna carretera, conexiones marcadas como desconocidas', () => {
    expect(h.enlaces).toEqual([]);
    expect(h.conexionesDesconocidas).toBe(true);
  });
  it('se sostiene (ninguna regla conocida se rompe) pero queda «indeterminado», con sus dependencias', () => {
    const r = evaluar(h);
    expect(r.estado).toBe('indeterminado');
    expect(r.regla).toBeNull();
    expect(r.desconocidos).toHaveLength(29);
    // 2.11: la energía llega a los 29 por su jerarquía; sólo queda sin confirmar el Núcleo.
    // 2.19: con 29 círculos pedirían Protección y Vacío; no se sabe si algún desconocido cumple esa función.
    expect(r.dependencias.map((d) => `${d.regla}:${d.ruta ? enRuta(h, d.ruta)?.et : '-'}`)).toEqual(['R23:-', 'R24:-', 'R10:IN-01']);
    expect(Object.keys(r.sim.activo)).toHaveLength(30);
    expect(r.canon?.id).toBe('hafalth-1');
  });
  it('sobrevive a guardar y recuperar sin cambiar identidad ni firma', () => {
    const vuelta = normalizarHoja(JSON.parse(JSON.stringify(h)));
    expect(ets(vuelta)).toEqual(ets(h));
    expect(firmaDe(vuelta)).toBe(firmaDe(h));
  });
  it('quitar un componente se lleva sólo lo suyo (EX-02 y sus 5)', () => {
    const sin = quitar(h, ['linea', 1]);
    expect(contarCirculos(sin)).toBe(23);
    expect(ets(sin)).not.toContain('EX-08');
    expect(ets(sin)).toContain('EX-07');
  });
  it('se dibuja con cada círculo identificado (title con su etiqueta)', () => {
    const d = dibujarHoja(h, { interactivo: true });
    for (const et of ets(h)) expect(String(d.svg)).toContain(`<title>${et}`);
  });
});

import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { parseDocument } from '../src/domain/validation.js';
import { createDocument } from '../src/domain/schema.js';
import { asegurarGrimorios, anotar, grimoriosDe } from '../src/domain/oficios/ciclotecnia/grimorio.js';

function dm() {
  const c = createCharacter();
  c.identity.name = 'DM';
  c.settings.personajeDm = true;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 20, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 5, ref: 'papel' }));
  return c;
}

describe('Probar Hafalth', () => {
  it('con el trazo bien hecho: se sostiene, no da objeto, no dice que funcione y avisa al DM', () => {
    const c = dm();
    const r = probar(c, computeSheet(c), { hoja: hafalth(), soporte: 'papel', energia: 'dm', perfil: { bono: 40 }, seed: 'h' });
    expect(r.error).toBeUndefined();
    expect(r.exito).toBe(false);
    expect(r.res.tipo).toBe('indeterminado');
    expect(r.res.texto).toMatch(/Hafalth/);
    expect(r.res.texto).not.toMatch(/Funciona/);
    expect(r.res.texto.length).toBeLessThanOrEqual(300);
    expect(r.character.equipment.items.some((it) => it.circulo)).toBe(false);
    expect(r.eventos.some((e) => e.text.includes('❔'))).toBe(true);
    expect(r.tiradas.trazo.cd).toBe(18); // 2.22: 8 + 29/4 + 3 niveles
  });
  it('con el trazo mal hecho: trazo defectuoso, como cualquier otro', () => {
    const c = dm();
    const r = probar(c, computeSheet(c), { hoja: hafalth(), soporte: 'papel', energia: 'dm', perfil: { bono: -40 }, seed: 'h' });
    expect(r.res.tipo).toBe('trazo');
  });
  it('se anota en el grimorio con sus etiquetas y sobrevive a la validación del documento', () => {
    const c = dm();
    asegurarGrimorios(c);
    const r = probar(c, computeSheet(c), { hoja: hafalth(), soporte: 'papel', energia: 'dm', perfil: { bono: 40 }, seed: 'h' });
    const n = grimoriosDe(r.character)[0].n;
    expect(anotar(r.character, n, { tipo: 'fracaso', nombre: 'Hafalth', nota: '', dia: 1, hoja: hafalth(), res: r.res, gasto: '' }).error).toBeUndefined();
    const doc = createDocument(r.character);
    const vuelta = parseDocument(JSON.parse(JSON.stringify(doc)));
    const p = grimoriosDe(vuelta.character)[0].paginas[0];
    const h = normalizarHoja(p.hoja);
    expect(ets(h)).toEqual(ets(hafalth()));
    expect(h.conexionesDesconocidas).toBe(true);
    expect(p.res.tipo).toBe('indeterminado');
  });
});
