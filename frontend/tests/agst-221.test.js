// AgSt 2.21: Ciclotecnia — Diagramar, y el Círculo de Hafalth como tres círculos diagramados.
import { describe, it, expect } from 'vitest';
import { CICLO, normalizarHoja, canonica, canonDe, firmaDe, recorrer, contarCirculos, circulosTotales, hojasDe, anclasLibres, motivoNoDiagrama, diagramar, quitarDiagramado, reanclar, quitar, rutaDe } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { costosDe, lugarTexto, paradasDe, probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { unidadesDe } from '../src/domain/oficios/ciclotecnia/energia.js';
import { tiposDe } from '../src/domain/oficios/ciclotecnia/saberes.js';
import { normalizarCiclotecnia } from '../src/domain/oficios/ciclotecnia/estado.js';
import { normalizarRes, asegurarGrimorios, anotar, grimoriosDe } from '../src/domain/oficios/ciclotecnia/grimorio.js';
import { diagramaHtml, candidatosDiagrama, panelDiagramar } from '../src/views/oficios/ciclotecnia/diagrama.js';
import { createCharacter, createItem, createDocument } from '../src/domain/schema.js';
import { parseDocument } from '../src/domain/validation.js';
import { computeSheet } from '../src/domain/rules.js';

const T = (id) => normalizarHoja(CICLO.canon.find((t) => t.id === id).hoja);
const H = (o) => normalizarHoja({ base: 'creacion', mejoras: 0, canales: 1, centro: null, linea: [], dentro: [], ...o });
const escudo = () => T('escudo-menor');
function dm() {
  const c = createCharacter();
  c.identity.name = 'DM';
  c.settings.personajeDm = true;
  c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
  c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 40, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 5, ref: 'papel' }));
  return c;
}
const unido = (host, otra, union = 'conectar') => diagramar(host, otra, { ancla: anclasLibres(host)[0], union, nombre: 'Otra' });

describe('el Círculo de Hafalth: tres círculos diagramados', () => {
  it('el canon son el Primer círculo con el Segundo y el Tercero diagramados; dónde se unen no se sabe', () => {
    const h = T('hafalth');
    expect(canonica(hojasDe(h)[0])).toBe(canonica(T('hafalth-1')));
    expect(h.diagrama.map((d) => canonica(d.hoja))).toEqual([canonica(T('hafalth-2')), canonica(T('hafalth-3'))]);
    expect(h.diagrama.map((d) => [d.ancla, d.union, d.nombre])).toEqual([[null, null, 'Hafalth · Segundo círculo'], [null, null, 'Hafalth · Tercer círculo']]);
    expect(['hafalth-1', 'hafalth-2', 'hafalth-3'].map((id) => contarCirculos(T(id)))).toEqual([29, 20, 27]);
    expect(circulosTotales(h)).toBe(76);
    expect(canonDe(h)?.id).toBe('hafalth');
    expect(canonDe(T('hafalth-1'))?.id).toBe('hafalth-1');
  });
  it('no se inventa nada: todos sus círculos son desconocidos y cada parte tiene conexiones desconocidas', () => {
    for (const p of hojasDe(T('hafalth'))) {
      expect(recorrer(p).every((x) => x.nodo.c === 'desconocido')).toBe(true);
      expect(p.conexionesDesconocidas).toBe(true);
      expect(p.enlaces).toEqual([]);
    }
  });
  it('se sostiene, sin afirmar que funcione: lo que falta queda como dependencia, también dónde se unen', () => {
    const r = evaluar(T('hafalth'));
    expect(r.estado).toBe('indeterminado');
    expect(r.circulos).toBe(76);
    expect(r.causas).toEqual([]);
    expect(r.dependencias.filter((d) => d.regla === 'R28').map((d) => d.ruta)).toEqual([['diagrama', 0, 'hoja'], ['diagrama', 1, 'hoja']]);
    expect(r.diagrama.map((d) => d.estado)).toEqual(['indeterminado', 'indeterminado']);
  });
  it('probado (DM) se sostiene, no da objeto, avisa al DM, y anotado sobrevive a la validación', () => {
    const c = dm();
    asegurarGrimorios(c);
    const r = probar(c, computeSheet(c), { hoja: T('hafalth'), soporte: 'papel', energia: 'dm', perfil: { bono: 60 }, seed: 'h' });
    expect(r.error).toBeUndefined();
    expect(r.res.tipo).toBe('indeterminado');
    expect(r.res.texto).toMatch(/Hafalth/);
    expect(r.res.texto).not.toMatch(/Funciona/);
    expect(r.eventos.some((e) => /se sostiene/.test(e.text))).toBe(true);
    expect(r.character.equipment.items.some((it) => it.circulo)).toBe(false);
    const n = grimoriosDe(r.character)[0].n;
    expect(anotar(r.character, n, { tipo: 'fracaso', nombre: 'Hafalth', nota: '', dia: 1, hoja: T('hafalth'), res: r.res, gasto: '' }).error).toBeUndefined();
    const vuelta = parseDocument(JSON.parse(JSON.stringify(createDocument(r.character))));
    const h = normalizarHoja(grimoriosDe(vuelta.character)[0].paginas[0].hoja);
    expect(canonica(h)).toBe(canonica(T('hafalth')));
    expect(canonica(normalizarCiclotecnia(JSON.parse(JSON.stringify(r.estado))).ultimo.hoja)).toBe(canonica(T('hafalth')));
  });
  it('las piezas son secretas y de genio, y la Guía las nombra', () => {
    for (const id of ['hafalth-1', 'hafalth-2', 'hafalth-3']) {
      const t = CICLO.canon.find((x) => x.id === id);
      expect([t.tipo, t.complejidad, t.pieza, t.incompleto, t.efecto]).toEqual(['secreto', 'de genio', 'hafalth', true, null]);
    }
  });
});

describe('Diagramar', () => {
  it('una hoja sin diagramados no cambia: ni clave nueva, ni firma, ni resultado', () => {
    const e = escudo();
    expect('diagrama' in e).toBe(false);
    expect(canonica(e)).not.toContain('|dg:');
    expect(evaluar(e).diagrama).toBeUndefined();
  });
  it('encaja si tiene su Tema y un Canal, y si queda un Externo libre donde apoyarlo', () => {
    expect(motivoNoDiagrama(escudo(), T('impulso'))).toBe('');
    expect(motivoNoDiagrama(escudo(), H({ canales: 0, linea: [{ c: 'soporte' }] }))).toMatch(/Canal/);
    expect(motivoNoDiagrama(escudo(), H({ canales: 2 }))).toMatch(/más de un/);
    expect(motivoNoDiagrama(H({ dentro: [{ c: 'soporte' }] }), T('impulso'))).toMatch(/Externo libre/);
    const d = unido(escudo(), T('impulso'));
    expect(anclasLibres(d).some((a) => a.en === 0)).toBe(false); // el Externo del escudo ya sostiene uno
    expect(anclasLibres(d).some((a) => a.en === 1)).toBe(true); // el Externo del Impulso, libre
  });
  it('bien diagramado funciona; cuesta lo de todos y la CD sube con cada uno', () => {
    const e = escudo();
    const d = unido(e, T('impulso'));
    const r = evaluar(d);
    expect(r.estado).toBe('estable');
    expect(r.diagrama[0]).toMatchObject({ estado: 'estable', llega: true });
    const c0 = costosDe(e);
    const c1 = costosDe(d);
    expect(c1.circulos).toBe(contarCirculos(e) + contarCirculos(T('impulso')));
    // 2.22: se traza por partes (cada una con su CD) y las uniones con una tirada fácil.
    expect(c1.cdTrazar).toBe(c0.cdTrazar);
    expect(c1.partes.map((p) => p.nombre)).toEqual(['Principal', 'Otra']);
    expect(c1.cdUnir).toBe(CICLO.diagramar.cdUnir + CICLO.diagramar.cdUnirPorDiagramado);
    expect(unidadesDe(d)).toBe(unidadesDe(e) + unidadesDe(T('impulso')));
    expect(tiposDe(d)).toEqual(expect.arrayContaining([...tiposDe(T('impulso')), 'conectar']));
    expect(canonica(d)).not.toBe(canonica(e));
    expect(firmaDe(d)).not.toBe(firmaDe(e));
  });
  it('suelto no le llega la energía (R28); con el ancla apagada, tampoco', () => {
    const d = reanclar(unido(escudo(), T('impulso')), 0, { ancla: null });
    const r = evaluar(d);
    expect([r.estado, r.regla, r.culpable]).toEqual(['fallo', 'R28', ['diagrama', 0, 'hoja']]);
    const host = H({ linea: [{ id: 'a', c: 'soporte' }, { id: 'b', c: 'soporte' }], enlaces: [{ tipo: 'desconectar', de: 'a', a: 'b' }] });
    const r2 = evaluar(diagramar(host, T('impulso'), { ancla: { en: 0, id: 'b' } }));
    expect(r2.causas.find((c) => c.regla === 'R28')?.ruta).toEqual(['linea', 1]);
  });
  it('Creación y Destrucción unidas por algo que lleva funciones chocan (R29); con un Puente, no', () => {
    const r = evaluar(unido(escudo(), T('restaurador'), 'conectar'));
    expect(r.causas.map((c) => c.regla)).toContain('R29');
    expect(r.tipo).toBe('catastrofico');
    expect(evaluar(unido(escudo(), T('restaurador'), 'traspasar')).estado).toBe('estable');
  });
  it('diagramar mal no tiene techo: en un diagrama grande, el fallo arrastra a todos (R32, catastrófico)', () => {
    const grande = reanclar(unido(T('tres-corrientes'), T('impulso')), 0, { ancla: null });
    const r = evaluar(grande);
    expect(r.causas.at(-1).regla).toBe('R32');
    expect(r.tipo).toBe('catastrofico');
  });
  it('lo que falla dentro de un diagramado se nombra y se pinta en su lugar', () => {
    const otra = H({ linea: [{ id: 'a', c: 'soporte' }, { id: 'b', c: 'soporte' }], enlaces: [{ tipo: 'desconectar', de: 'a', a: 'b' }] });
    const d = diagramar(escudo(), otra, { ancla: { en: 0, id: anclasLibres(escudo())[0].id } });
    const r = evaluar(d);
    const c = r.causas.find((x) => x.regla === 'R9');
    expect(c.ruta).toEqual(['diagrama', 0, 'hoja', 'linea', 1]);
    expect(c.texto).toMatch(/^En el diagramado 1:/);
    expect(lugarTexto(d, c.ruta)).toMatch(/del diagramado 1$/);
    expect(paradasDe(d, r, { trazoOk: true })).toContainEqual(['diagrama', 0, 'hoja', 'linea', 1]);
    expect(normalizarRes({ tipo: 'funcional', culpable: c.ruta }).culpable).toEqual(c.ruta);
    expect(normalizarCiclotecnia({ ultimo: { paradas: [c.ruta, ['piso', 0]] } }).ultimo.paradas).toEqual([c.ruta, ['piso', 0]]);
  });
  it('un diagrama se suma entero: sus diagramados se apoyan donde estaban', () => {
    const dos = unido(T('impulso'), T('acelerador-cuerpos'));
    const tres = unido(escudo(), dos);
    expect(tres.diagrama.length).toBe(2);
    expect(tres.diagrama[1].ancla.en).toBe(1);
    expect(rutaDe(hojasDe(tres)[1], tres.diagrama[1].ancla.id)).not.toBeNull();
  });
  it('quitar un diagramado deja sueltos a los que se apoyaban en él; quitar su ancla, también (no se pierde nada)', () => {
    const tres = unido(escudo(), unido(T('impulso'), T('acelerador-cuerpos')));
    const q = quitarDiagramado(tres, 0);
    expect(q.diagrama.length).toBe(1);
    expect(q.diagrama[0].ancla).toBeNull();
    const d = unido(escudo(), T('impulso'));
    const sin = quitar(d, rutaDe(d, d.diagrama[0].ancla.id));
    expect(sin.diagrama[0].ancla).toBeNull();
    expect(normalizarHoja(sin).diagrama.length).toBe(1);
    expect('diagrama' in quitarDiagramado(d, 0)).toBe(false);
  });
  it('al normalizar, un ancla que no existe deja el diagramado suelto y uno sin Tema se descarta', () => {
    const e = escudo();
    const n = normalizarHoja({ ...e, diagrama: [{ hoja: T('impulso'), ancla: { en: 0, id: 'nada' }, union: 'conectar' }, { hoja: { base: null } }, 'basura'] });
    expect(n.diagrama.length).toBe(1);
    expect([n.diagrama[0].ancla, n.diagrama[0].union]).toEqual([null, 'conectar']); // la unión elegida se guarda para cuando se vuelva a apoyar
  });
});

describe('Diagramar en la Mesa', () => {
  it('los candidatos salen de los grimorios y de la Guía, con el motivo si no encajan', () => {
    const c = dm();
    c.settings.personajeDm = false;
    asegurarGrimorios(c);
    const n = grimoriosDe(c)[0].n;
    anotar(c, n, { tipo: 'exito', nombre: 'Mi impulso', nota: '', dia: 1, hoja: T('impulso'), res: { tipo: 'exito' }, gasto: '' });
    anotar(c, n, { tipo: 'fracaso', nombre: 'Sin canal', nota: '', dia: 1, hoja: H({ canales: 0, linea: [{ c: 'soporte' }] }), res: { tipo: 'oculto' }, gasto: '' });
    const cands = candidatosDiagrama(c, { circulos: {}, disenos: [] }, escudo());
    expect(cands.find((x) => x.nombre === 'Mi impulso')?.motivo).toBe('');
    expect(cands.find((x) => x.nombre === 'Sin canal')?.motivo).toMatch(/Canal/);
    expect(cands.some((x) => x.origen === 'Diseño cotidiano')).toBe(true);
    const app = { ui: {} };
    const panel = String(panelDiagramar(app, escudo(), cands));
    expect(panel).toContain('data-cc-dg-hacer');
    expect(app.ui.cicloDgUnion).toBe('conectar');
  });
  it('la lista del diagrama dibuja cada diagramado y dice dónde se apoya (o que no se sabe)', () => {
    const out = String(diagramaHtml(unido(escudo(), T('impulso'))));
    expect(out).toContain('Se apoya en');
    expect(out).toContain('cc-svg--mini');
    expect(String(diagramaHtml(T('hafalth'), { editable: false }))).toContain('No se sabe dónde se une');
    expect(diagramaHtml(escudo())).toBe('');
  });
});
