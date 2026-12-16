// AgSt 2.47: ⚙️ Armamentística en la Forja — armas y balas nuevas, calibres por
// peso, puntas especiales, partes raras para las armas fuertes, pólvora en el bol
// con materiales de otros oficios, cartuchos por categorías y dos minijuegos
// visuales (ensamblado y dosificar). El Manual sale del menú y vive en la Forja.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CALIBRES, CLASES, FAMILIAS, armaFuego, armaDeRef, municionDeRef, crearMunicion, compatible, reglasDe } from '../src/domain/armas-fuego.js';
import { balasRafaga, disparar, disponiblesPara } from '../src/domain/armas.js';
import { FORMAS, formaDe, materialesPara } from '../src/domain/oficios/forja/datos.js';
import { nuevoDiseno, calcular, partesDe } from '../src/domain/oficios/forja/diseno.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, entregarObra } from '../src/domain/oficios/forja/proyecto.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { planPolvora, hacerPolvora, planCartucho, hacerCartuchos, bolesDe, cargasDe, existencias, nombreRecurso, ARMERIA } from '../src/domain/oficios/forja/armeria.js';
import { ARQUETIPOS, arquetipoDe, arquetipoCartucho } from '../src/domain/oficios/forja/arquetipos.js';
import { juegoDe, partidaEnsamblado, encaja, puntosEnsamblado, puntosDosificar, JUEGOS } from '../src/domain/oficios/forja/juegos.js';
import { planBuild } from '../src/domain/workshop.js';
import { createCharacter } from '../src/domain/schema.js';
import { vistaArmamentistica } from '../src/views/oficios/forja/armamentistica.js';
import CANTERA from '../src/data/oficios/cantera.json';

const bolsas = (b) => Object.fromEntries(Object.entries(b).map(([o, c]) => [o, { contenido: c }]));
function pj({ bolsa = {}, items = [] } = {}) {
  const c = createCharacter();
  c.oficios = { bolsas: bolsas(bolsa) };
  c.equipment.items = items;
  c.equipment.coins.gp = 500;
  return c;
}
const BOL = { name: 'Bol de piedra', quantity: 1, ref: 'armeria:bol-piedra' };
const BOL_NOBLE = { name: 'Bol de piedra noble', quantity: 1, ref: 'armeria:bol-noble' };
const NEGRA = { cantera: { 'salitre|comun': 6, 'azufre|comun': 2 }, mineria: { 'carbon|comun': 2 } };

describe('armas y balas nuevas', () => {
  it('calibres por el peso del arma, con magnum, 40 mm y cohete', () => {
    expect(CLASES.map((c) => c.id)).toEqual(['ligera', 'media', 'pesada', 'muy pesada']);
    expect(CALIBRES.map((c) => c.id)).toEqual(['mosquete', 'pistola', 'magnum', 'defensa', 'intermedio', 'fusil', 'pesado', 'escopeta', 'granada', 'cohete']);
    for (const c of CALIBRES) expect(CLASES.map((k) => k.id)).toContain(c.clase);
  });
  it('las armas buscadas en la web, con sus números', () => {
    for (const id of ['pistola-chispa', 'arcabuz', 'derringer', 'pistola-semiautomatica', 'rifle-asalto', 'rifle-express', 'gatling', 'rotativa', 'lanzagranadas', 'lanzacohetes', 'pistola-bengalas']) {
      const a = armaFuego(id);
      expect(a, id).toBeTruthy();
      expect(reglasDe(a).length, id).toBeGreaterThan(0);
    }
    expect(armaFuego('revolver', 'magnum')).toMatchObject({ dano: '2d10 perforante', calibres: ['magnum'] });
    expect(armaFuego('escopeta', 'recortada')).toMatchObject({ alcance: '15/45', manos: 'una mano', recarga: 2 });
    expect(FAMILIAS).toHaveLength(33);
  });
  it('la ametralladora de manivela aguanta pólvora negra; la rotativa no', () => {
    expect(armaFuego('gatling').polvoras).toEqual(['negra', 'blanca']);
    expect(armaFuego('rotativa').polvoras).toEqual(['blanca']);
  });
  it('lanzadores: proyectiles explosivos y bengalas', () => {
    expect(compatible(armaFuego('lanzagranadas'), municionDeRef('mun:granada:explosiva:blanca')).ok).toBe(true);
    expect(compatible(armaFuego('lanzacohetes'), municionDeRef('mun:granada:explosiva:blanca')).ok).toBe(false);
    expect(compatible(armaFuego('pistola-bengalas'), municionDeRef('mun:escopeta:bengala:negra')).ok).toBe(true);
    expect(crearMunicion(municionDeRef('mun:cohete:explosiva:blanca'), 1).notes).toMatch(/Explosivo/);
  });
  it('puntas especiales con su regla en la munición', () => {
    const it = crearMunicion(municionDeRef('mun:fusil:metalica:blanca:perforante'), 10);
    expect(it.name).toBe('Cartuchos metálicos de fusil (pólvora blanca, punta perforante)');
    expect(it.notes).toMatch(/\+1 a la tirada de ataque contra criaturas con armadura media o pesada/);
    expect(municionDeRef('mun:escopeta:metalica:negra:expansiva')).toMatchObject({ punta: null });
  });
  it('la rotativa gasta 30 balas por ráfaga', () => {
    const c = createCharacter();
    c.equipment.weapons = [{ name: 'Rotativa', damage: '2d10', props: armaFuego('rotativa').props, ref: 'af:rotativa' }];
    c.equipment.items = [crearMunicion(municionDeRef('mun:fusil:metalica:blanca:redonda'), 40)];
    expect(balasRafaga(c.equipment.weapons[0])).toBe(30);
    expect(disparar(c, 0, 30)).toMatchObject({ ok: true, quedan: 10 });
    expect(disponiblesPara(c, c.equipment.weapons[0])).toBe(10);
  });
});

describe('las armas fuertes piden materiales raros', () => {
  it('metal duro, metal raro y piedra noble', () => {
    expect(materialesPara('metal-duro').map((m) => m.recurso).sort()).toEqual(['adamantium', 'cobalto', 'cromita', 'hierro-runico', 'wolframita']);
    expect(materialesPara('metal-raro').map((m) => m.recurso).sort()).toEqual(['adamantium', 'hierro-runico', 'mithril', 'wolframita']);
    expect(materialesPara('piedra-noble').every((m) => m.tipo === 'piedra' && m.pc >= 1)).toBe(true);
    expect(formaDe('af-rotativa').partes.map((p) => p.tipo)).toEqual(['metal-raro', 'cristal', 'metal-duro']);
    expect(formaDe('af-lanzacohetes').partes[0].tipo).toBe('metal-raro');
    expect(formaDe('af-trabuco').partes.every((p) => !/-(duro|raro)$/.test(p.tipo))).toBe(true);
  });
  it('el diseño no acepta hierro común para el cañón de la rotativa', () => {
    const d = nuevoDiseno({ forma: 'af-rotativa', materiales: { canon: 'mineria:hierro' } });
    const canon = partesDe(d).find((p) => p.id === 'canon');
    expect(canon.material.id).toBe('mineria:wolframita');
    expect(calcular(nuevoDiseno({ forma: 'af-rotativa', materiales: { canon: 'mineria:mithril' } }), { rango: 6 }).arma).toMatchObject({ damage: '2d10 perforante' });
  });
  it('en el Taller, las fuertes piden núcleo de energía', () => {
    const c = createCharacter();
    c.levels = Array.from({ length: 11 }, () => ({ classKey: 'ingeniero', hpRoll: 4, improvement: null, featureChoices: {} }));
    expect(planBuild(c, 'af-rotativa', [], { toolNames: ['Herramientas de armero'] }).materials).toMatchObject({ nucleo: 1 });
    expect(planBuild(c, 'municion-agarias', [], { toolNames: ['Herramientas de armero'], municion: { calibre: 'fusil', bala: 'metalica', polvora: 'negra', punta: 'perforante' } }).materials).toMatchObject({ precision: 1 });
  });
});

describe('armaduras mecánicas y el bol', () => {
  it('tres armaduras mecánicas nuevas y los dos boles se reconocen', () => {
    for (const id of ['armadura-vapor', 'coraza-pistones', 'exoesqueleto-carga']) expect(formaDe(id)).toMatchObject({ categoria: 'armadura', proceso: 'mecanismo' });
    expect(interpretar('una armadura de vapor').forma).toBe('armadura-vapor');
    expect(interpretar('un exoesqueleto de carga').forma).toBe('exoesqueleto-carga');
    expect(interpretar('exoesqueleto').forma).toBe('armadura-energizada');
    expect(interpretar('un mortero de piedra').forma).toBe('bol-piedra');
    expect(interpretar('bol de marmol').forma).toBe('bol-noble');
  });
  it('el bol forjado sale con su referencia y sirve en la Polvorería', () => {
    let c = pj({ bolsa: { cantera: { 'marmol|comun': 4 } } });
    const d = nuevoDiseno({ forma: 'bol-noble', materiales: { cuerpo: 'cantera:marmol' } });
    const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: 2 });
    expect(ini.error).toBeUndefined();
    c = ini.character;
    const p = forjaDe(c).proyectos[0];
    p.estado = 'terminado';
    p.q = [0.2];
    c.oficios.estado.forja.proyectos[0] = p;
    const fin = entregarObra(c, { proyectoId: p.id, dia: 2, rangoIndice: 2, autor: 'Ilse' });
    expect(fin.item.ref).toBe('armeria:bol-noble');
    expect(bolesDe(fin.character)).toEqual({ piedra: true, noble: true });
    expect(bolesDe(pj({ items: [{ name: 'Mortero de granito', quantity: 1 }] }))).toEqual({ piedra: true, noble: false });
  });
});

describe('🧪 Polvorería', () => {
  it('el salitre sale de la Cantera', () => {
    expect(CANTERA.recursos.salitre.nombre).toBe('Salitre');
    expect(CANTERA.zonas.find((z) => z.id === 'III').lista.some(([id]) => id === 'salitre')).toBe(true);
    expect(nombreRecurso('agricultura:lino')).toBe('Lino');
  });
  it('pólvora negra: salitre, carbón (o leña seca) y azufre en un bol de piedra', () => {
    const sinBol = planPolvora(pj({ bolsa: NEGRA }), 'negra');
    expect(sinBol.faltan).toEqual(['bol de piedra']);
    const c = pj({ bolsa: { ...NEGRA, mineria: {}, lenador: { 'lena-seca|pobre': 3 } }, items: [BOL] });
    const plan = planPolvora(c, 'negra');
    expect(plan.faltan).toEqual([]);
    expect(plan.insumos.find((x) => x.nombre === 'Carbón').id).toBe('lenador:lena-seca');
    const r = hacerPolvora(c, { id: 'negra', bono: 30, seed: 'ok' });
    expect(r.error).toBeUndefined();
    expect(r.cargas).toBeGreaterThanOrEqual(10);
    expect(cargasDe(r.character, 'negra')).toBe(r.cargas);
    expect(existencias(r.character, 'cantera:salitre')).toBe(3);
    expect(existencias(r.character, 'lenador:lena-seca')).toBe(2);
    expect(existencias(c, 'cantera:salitre')).toBe(6);
  });
  it('pólvora blanca: pide bol noble y rango Oficial', () => {
    const bolsa = { agricultura: { 'lino|comun': 2 }, cantera: { 'salitre|comun': 2, 'azufre|comun': 1 }, recolector: { 'resina-pino|comun': 1 } };
    expect(planPolvora(pj({ bolsa, items: [BOL] }), 'blanca', { rango: 2 }).faltan).toEqual(['bol de piedra noble']);
    expect(planPolvora(pj({ bolsa, items: [BOL_NOBLE] }), 'blanca', { rango: 1 }).faltan).toEqual(['rango Oficial en la Forja']);
    const r = hacerPolvora(pj({ bolsa, items: [BOL_NOBLE] }), { id: 'blanca', bono: 30, seed: 'ok', rango: 2 });
    expect(r.cargas).toBeGreaterThanOrEqual(6);
    expect(hacerPolvora(pj({ bolsa: {}, items: [BOL] }), { id: 'negra' }).error).toMatch(/Te falta: 3 salitre/);
  });
  it('una pifia gasta los materiales y no deja pólvora', () => {
    const c = pj({ bolsa: NEGRA, items: [BOL] });
    const r = hacerPolvora(c, { id: 'negra', bono: -40, seed: 'mal' });
    expect(r.cargas).toBe(0);
    expect(r.texto).toMatch(/se prende/);
    expect(existencias(r.character, 'cantera:salitre')).toBe(3);
  });
});

describe('🔩 Cartuchería', () => {
  const polvora = (id, n) => ({ name: 'Pólvora', quantity: n, ref: `armeria:polvora-${id}` });
  it('las categorías que pidió el DM', () => {
    expect(ARMERIA.recetas.map((r) => r.nombre)).toEqual(expect.arrayContaining([
      'Bala de pólvora negra (rifle)', 'Bala de pólvora negra (pistola/revólver)',
      'Pólvora blanca · calibre de pistola', 'Pólvora blanca · calibre intermedio', 'Pólvora blanca · calibre poderoso', 'Pólvora blanca · calibre sin casquillo',
    ]));
  });
  it('un lote de cartuchos metálicos de pistola con pólvora negra', () => {
    const c = pj({ bolsa: { mineria: { 'galena|comun': 2, 'cobre|comun': 2 } }, items: [polvora('negra', 3)] });
    const sel = { receta: 'negra-pistola', opcion: 1, punta: 'puntiaguda' };
    const plan = planCartucho(c, sel);
    expect(plan).toMatchObject({ lote: 10, cargas: 1, cd: 13, faltan: [] });
    const r = hacerCartuchos(c, { ...sel, bono: 30, seed: 'ok' });
    expect(r.n).toBeGreaterThanOrEqual(10);
    const it = r.character.equipment.items.find((x) => x.ref === 'mun:pistola:metalica:negra:puntiaguda');
    expect(it.quantity).toBe(r.n);
    expect(cargasDe(r.character, 'negra')).toBe(2);
    expect(existencias(r.character, 'mineria:galena')).toBe(1);
    // Y el revólver la dispara.
    r.character.equipment.weapons = [{ name: 'Revólver', props: armaFuego('revolver').props, ref: 'af:revolver' }];
    expect(disponiblesPara(r.character, r.character.equipment.weapons[0])).toBe(r.n);
  });
  it('calibre poderoso pesado: menos balas y más materiales; perforante pide metal duro', () => {
    const c = pj({ bolsa: { mineria: { 'galena|comun': 9, 'cobre|comun': 9, 'wolframita|comun': 1 } }, items: [polvora('blanca', 5)] });
    const plan = planCartucho(c, { receta: 'blanca-poderoso', opcion: 1, punta: 'perforante' }, { rango: 2 });
    expect(plan).toMatchObject({ lote: 3, cargas: 3, faltan: [] });
    expect(plan.insumos.map((x) => [x.nombre, x.n, x.id])).toEqual([['Plomo (galena)', 3, 'mineria:galena'], ['Cobre para casquillos', 3, 'mineria:cobre'], ['Metal duro para el núcleo', 1, 'mineria:wolframita']]);
    expect(planCartucho(c, { receta: 'blanca-poderoso', opcion: 1 }, { rango: 0 }).faltan).toContain('rango Oficial en la Forja');
  });
  it('sin pólvora, avisa dónde se hace', () => {
    const plan = planCartucho(pj(), { receta: 'blanca-intermedio', opcion: 0 }, { rango: 2 });
    expect(plan.faltan[0]).toMatch(/se hacen en la Polvorería/);
    expect(hacerCartuchos(pj(), { receta: 'nada' }).error).toBeTruthy();
  });
  it('escopeta: la pólvora se elige', () => {
    const plan = planCartucho(pj({ items: [polvora('blanca', 1)] }), { receta: 'escopeta', opcion: 2, polvora: 'blanca' });
    expect(plan.municion).toEqual({ calibre: 'escopeta', bala: 'bengala', polvora: 'blanca', punta: null });
  });
});

describe('minijuegos', () => {
  it('ensamblado: plano por arma, orden y piezas que sobran', () => {
    expect(arquetipoDe(formaDe('af-cerrojo'))).toBe('rifle');
    expect(arquetipoDe(formaDe('af-revolver--magnum'))).toBe('revolver');
    expect(arquetipoDe(formaDe('af-lanzacohetes'))).toBe('lanzador');
    expect(arquetipoDe(formaDe('espada-larga') ?? FORMAS.find((f) => /espada/.test(f.id)))).toBe('espada');
    expect(arquetipoCartucho('papel')).toBe('cartucho-papel');
    const p = partidaEnsamblado('rifle', { cd: 20, seed: 's' });
    expect(p.piezas.filter((x) => !x.sobra)).toHaveLength(5);
    expect(p.piezas.filter((x) => x.sobra).length).toBeGreaterThanOrEqual(2);
    expect(encaja(p, 'canon', 'canon', [])).toMatchObject({ ok: false, motivo: 'orden' });
    expect(encaja(p, 'cajon', 'canon', [])).toMatchObject({ ok: false, motivo: 'lugar' });
    expect(encaja(p, p.piezas.find((x) => x.sobra).id, 'cajon', [])).toMatchObject({ ok: false, motivo: 'sobra' });
    expect(encaja(p, 'cajon', 'cajon', [])).toEqual({ ok: true });
    expect(encaja(p, 'canon', 'canon', ['cajon'])).toEqual({ ok: true });
    expect(puntosEnsamblado({ errores: 0, segundos: 10, limite: 20 })).toBe(1);
    expect(puntosEnsamblado({ errores: 2, segundos: 10, limite: 20 })).toBeCloseTo(0.7);
    expect(puntosEnsamblado({ errores: 0, segundos: 40, limite: 20 })).toBe(0.5);
    for (const a of Object.values(ARQUETIPOS)) expect(new Set(a.piezas.map((x) => x.orden)).size).toBe(a.piezas.length);
  });
  it('el ensamblado sale al ensamblar armas de fuego y al acabar las demás armas', () => {
    expect(JUEGOS.ensamblado && JUEGOS.dosificar).toBeTruthy();
    expect(juegoDe({ id: 'mecanismo:ensamblar' }, formaDe('af-cerrojo'))).toBe('ensamblado');
    expect(juegoDe({ id: 'mecanismo:ensamblar' })).toBeNull();
    const espada = FORMAS.find((f) => /espada/.test(f.id) && f.categoria === 'arma');
    expect(juegoDe({ id: 'forjado:acabado' }, espada)).toBe('ensamblado');
    expect(juegoDe({ id: 'forjado:acabado' })).toBe('calibrado');
    expect(juegoDe({ id: 'forjado:calentar' }, espada)).toBe('temperatura');
  });
  it('dosificar: en la marca suma, lejos no', () => {
    expect(puntosDosificar([75, 15, 10], [75, 15, 10], 12)).toBeCloseTo(1);
    expect(puntosDosificar([95, 5, 0], [75, 15, 10], 12)).toBeLessThan(0.5);
    expect(puntosDosificar([100, 0, 0], [75, 15, 10], 12)).toBeLessThan(0.2);
  });
});

describe('pantalla', () => {
  const app = (sub) => ({ state: { character: pj({ items: [BOL] }), ctx: { puede: true } }, ui: { forjaArm: sub } });
  const perfil = { rango: { indice: 0 }, inspiracion: false, bono: () => ({ total: 3, texto: 'Des +3' }) };
  const texto = (sub) => { const el = document.createElement('div'); el.innerHTML = String(vistaArmamentistica(app(sub), perfil)); return el; };
  it('Armas y armaduras, Polvorería, Cartuchería y Manual', () => {
    const a = texto('armas');
    expect(a.querySelectorAll('[data-farm]')).toHaveLength(4);
    expect(a.querySelectorAll('[data-ftab-ir][data-forma^="af-"]').length).toBeGreaterThan(50);
    expect(a.textContent).toMatch(/Armaduras mecánicas/);
    expect(a.textContent).toMatch(/materiales raros/);
    expect(texto('polvoreria').querySelectorAll('[data-arm-mezclar]')).toHaveLength(2);
    const cart = texto('cartucheria');
    expect(cart.querySelectorAll('[data-arm-receta]')).toHaveLength(ARMERIA.recetas.length);
    expect(cart.querySelector('[data-arm-cartuchos]').disabled).toBe(true);
    expect(texto('manual').querySelector('[data-af-manual]')).toBeTruthy();
  });
  it('el Manual ya no está en el menú principal', () => {
    const index = readFileSync('index.html', 'utf8');
    const main = readFileSync('src/main.js', 'utf8');
    expect(index).not.toMatch(/armas-de-fuego/);
    expect(main).not.toMatch(/armas-de-fuego/);
  });
});

describe('las referencias de 2.46 siguen valiendo', () => {
  it('armas y municiones de antes', () => {
    expect(armaDeRef('af:cerrojo:lineal').nombre).toBe('Rifle de cerrojo lineal');
    expect(municionDeRef('mun:fusil:metalica:negra:puntiaguda')).toBeTruthy();
    expect(municionDeRef('mun:mosquete:papel:negra')).toBeTruthy();
  });
});
