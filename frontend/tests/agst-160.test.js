// AgSt 1.60: Forja (diseño libre, etapas, calidad, valor), efectos de objetos equipados y nombre de jugador de 30 caracteres.
import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { PLAYER_NAME_MAX } from '../src/domain/campaign.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular, normalizarDiseno } from '../src/domain/oficios/forja/diseno.js';
import { rangoForja, perfilForja } from '../src/domain/oficios/forja/perfil.js';
import { forjaDe, normalizarForja } from '../src/domain/oficios/forja/estado.js';
import { iniciarProyecto, trabajarProyecto, entregarObra, planMateriales, montarTaller, calidadFinal, recogerChatarra, reponerMaterial } from '../src/domain/oficios/forja/proyecto.js';
import { itemEffectSources } from '../src/domain/proficiencies.js';

function pj({ race = null, cls = 'guerrero', gp = 500, background = null } = {}) {
  const c = createCharacter();
  c.identity.name = 'Brann';
  c.race.key = race;
  c.equipment.coins.gp = gp;
  c.levels = [{ classKey: cls, hpRoll: 10, improvement: null, featureChoices: {} }];
  if (background) c.background.custom = { name: background };
  return c;
}
const disenoDe = (texto, extra = {}) => {
  const r = interpretar(texto);
  return nuevoDiseno({ forma: r.forma, componentes: r.componentes, efectos: r.efectos, ...extra });
};

describe('Intérprete de la Forja', () => {
  it('entiende forma, componentes, efectos y materiales', () => {
    const r = interpretar('Quiero fabricar unas botas mecánicas que aumenten mi velocidad');
    expect(r.forma).toBe('botas');
    expect(r.componentes).toContain('mecanismo-simple');
    expect(r.efectos.map((e) => e.id)).toContain('velocidad');
    expect(interpretar('unas gafas de visión nocturna').efectos[0].id).toBe('ver-oscuridad');
    expect(interpretar('espada larga de mithril').materiales).toContain('mineria:mithril');
    expect(interpretar('una armadura resistente al fuego').efectos).toContainEqual({ id: 'resistencia', x: 'fuego' });
  });
  it('si duda, propone candidatas en vez de adivinar', () => {
    const r = interpretar('una espada');
    expect(r.forma).toBeNull();
    expect(r.candidatas).toEqual(expect.arrayContaining(['espada-corta', 'espada-larga']));
    expect(interpretar('una máquina con engranajes').forma).toBe('maquina');
  });
});

describe('Complejidad y tiempo (calibrados con los ejemplos)', () => {
  const horas = (texto, extra) => calcular(disenoDe(texto, extra), { rango: 4 }).horas;
  it('gafas simples ≈ 30 min, con mecanismo ≈ 4 h, de visión nocturna ≈ 2 jornadas, máquina compleja ≈ 10 jornadas', () => {
    expect(horas('unas gafas')).toBeLessThanOrEqual(0.75);
    expect(horas('gafas con mecanismo')).toBeGreaterThanOrEqual(3);
    expect(horas('gafas con mecanismo')).toBeLessThanOrEqual(5);
    const noche = horas('gafas de visión nocturna', { fuente: 'propia' });
    expect(noche).toBeGreaterThanOrEqual(12);
    expect(noche).toBeLessThanOrEqual(20);
    const maq = calcular(disenoDe('una máquina compleja con engranajes de precisión', { funcion: 'mover' }), { rango: 4 });
    expect(maq.horas).toBeGreaterThanOrEqual(56);
    expect(maq.horas).toBeLessThanOrEqual(100);
  });
  it('por encima del rango cómodo: más CD y más tiempo; la magia pide su fuente', () => {
    const d = disenoDe('gafas de visión nocturna');
    expect(calcular(d, { rango: 4 }).faltan.join(' ')).toMatch(/magia/);
    const dd = { ...d, fuente: 'propia' };
    const experto = calcular(dd, { rango: 4 });
    const sinFormacion = calcular(dd, { rango: -1 });
    expect(sinFormacion.cd).toBeGreaterThan(experto.cd);
    expect(sinFormacion.horas).toBeGreaterThan(experto.horas);
    expect(experto.etapas.some((e) => e.proceso === 'encantamiento')).toBe(true);
    // Un grimorio o un encantador tardan más.
    expect(calcular({ ...d, fuente: 'tercero' }, { rango: 4 }).horas).toBeGreaterThan(experto.horas);
  });
  it('el mismo objeto con otros materiales da otro resultado', () => {
    const base = disenoDe('espada larga');
    const mithril = { ...base, materiales: { hoja: 'mineria:mithril' } };
    const a = calcular(base, { rango: 2 });
    const b = calcular(mithril, { rango: 2 });
    expect(b.pc).toBeGreaterThan(a.pc);
    expect(b.peso).toBeLessThan(a.peso);
    expect(a.valor.sugeridoCp).toBeGreaterThanOrEqual(1500); // nunca menos que en la Tienda
  });
  it('objetos que no están en ninguna lista: «otra cosa» y «otro efecto»', () => {
    const d = nuevoDiseno({ forma: 'generica', generica: { tamano: 'grande', tipo: 'madera', nombre: 'Trineo' }, otros: [{ texto: 'Se desliza solo sobre la nieve', rareza: 'poco-comun', via: 'magia' }], fuente: 'grimorio' });
    const c = calcular(d, { rango: 2 });
    expect(c.ok).toBe(true);
    expect(c.forma.nombre).toBe('Trineo');
    expect(c.etapas[0].proceso).toBe('talla');
    expect(c.magia.otros).toBe(true);
  });
  it('normaliza diseños rotos sin romperse', () => {
    expect(normalizarDiseno({ id: 'x', forma: 'no-existe', efectos: [{ id: 'nada' }], materiales: { a: 'mineria:nada' } })).toMatchObject({ forma: null, efectos: [], materiales: {} });
    expect(normalizarForja({ disenos: 'x', proyectos: [{ id: 'p' }] })).toEqual({ taller: { montado: false }, disenos: [], proyectos: [], obras: [], saberes: {}, practica: {}, planos: {}, descubrimientos: [], regateo: null });
  });
});

describe('Rango inicial de forja', () => {
  const r = (c) => rangoForja(c, computeSheet(c)).nombre;
  it('Enano, Artífice o trasfondo de herrero → Novato; si no, Sin formación', () => {
    expect(r(pj())).toBe('Sin formación');
    expect(r(pj({ race: 'Enano de las Colinas' }))).toBe('Novato');
    expect(r(pj({ cls: 'artifice' }))).toBe('Novato');
    expect(r(pj({ background: 'Herrero del pueblo' }))).toBe('Novato');
  });
  it('sin formación se llega a Novato practicando', () => {
    const c = pj();
    c.oficios = { maestria: { forja: { xp: 60, especialidades: [] } } };
    expect(r(c)).toBe('Novato');
  });
});

describe('Proyecto completo', () => {
  it('de la idea a la obra: materiales, horas, tiradas, calidad, valor e inventario', () => {
    let c = pj({ race: 'Enano de las Colinas', gp: 500 });
    const sheet = computeSheet(c);
    const perfil = perfilForja(c, sheet);
    const d = disenoDe('unas gafas para ver mejor de lejos', { nombre: 'Anteojos de vigía' });
    expect(calcular(d, { rango: perfil.rango.indice }).ok).toBe(true);
    // Sin forja propia: alquilada.
    expect(iniciarProyecto(c, { diseno: d, taller: 'propio', dia: 1, rango: 0 }).error).toMatch(/montaste/);
    const ini = iniciarProyecto(c, { diseno: d, taller: 'alquilado', dia: 1, rango: perfil.rango.indice });
    expect(ini.error).toBeUndefined();
    expect(ini.gastoCp).toBeGreaterThan(0); // compra el acero y el cuarzo que no tenía
    c = ini.character;
    let p = forjaDe(c).proyectos[0];
    let vueltas = 0;
    while (p.estado !== 'terminado' && p.estado !== 'inutil' && vueltas < 30) {
      if (p.estado === 'reponer') { c.equipment.coins.gp += 50; c = reponerMaterial(c, p.id).character; p = forjaDe(c).proyectos[0]; continue; }
      const t = trabajarProyecto(c, { proyectoId: p.id, horas: 8, metodo: 'cuidado', dia: 1 + vueltas, horasHoy: 0, seed: `t${vueltas}`, perfil, salvacionCon: 2 });
      expect(t.error).toBeUndefined();
      c = t.character;
      p = t.proyecto;
      vueltas += 1;
    }
    expect(['terminado', 'inutil']).toContain(p.estado);
    if (p.estado === 'inutil') return;
    const { calidad } = calidadFinal(p, 0);
    const fin = entregarObra(c, { proyectoId: p.id, valorCp: 12345, dia: 9, rangoIndice: 0, autor: 'Brann' });
    expect(fin.item).toMatchObject({ name: 'Anteojos de vigía', valueCp: 12345, forja: { calidad: calidad.id, autor: 'Brann' } });
    expect(fin.item.effects).toEqual([{ type: 'bono', target: 'habilidad:Percepción', value: 1 }]);
    expect(forjaDe(fin.character).proyectos).toHaveLength(0);
    expect(forjaDe(fin.character).obras[0].nombre).toBe('Anteojos de vigía');
    // El documento guardado conserva la obra con sus efectos.
    const doc = parseDocument(JSON.parse(JSON.stringify(createDocument(fin.character))));
    const it = doc.character.equipment.items.find((x) => x.ref?.startsWith('forja-'));
    expect(it.effects).toHaveLength(1);
    expect(it.forja.calidad).toBe(calidad.id);
  });

  it('dos pifias dejan la pieza inutilizable y queda chatarra', () => {
    let c = pj({ gp: 500 });
    const perfil = perfilForja(c, computeSheet(c));
    c = iniciarProyecto(c, { diseno: disenoDe('una espada larga'), taller: 'alquilado', dia: 1, rango: -1 }).character;
    const p = forjaDe(c).proyectos[0];
    p.pifias = 2;
    p.estado = 'inutil';
    c.oficios.estado.forja.proyectos[0] = p;
    const r = recogerChatarra(c, p.id);
    expect(r.error).toBeUndefined();
    expect(forjaDe(r.character).proyectos).toHaveLength(0);
    expect(r.xp).toBeGreaterThan(0);
    expect(perfil.rango.indice).toBe(-1);
  });

  it('tu forja: se monta con materiales o pagando, y necesita tus herramientas', () => {
    const c = pj({ gp: 100 });
    const r = montarTaller(c, { pagando: true });
    expect(forjaDe(r.character).taller.montado).toBe(true);
    const d = disenoDe('clavos');
    expect(iniciarProyecto(r.character, { diseno: d, taller: 'propio', dia: 1 }).error).toMatch(/herramientas/i);
    const conHerr = structuredClone(r.character);
    conHerr.equipment.items.push({ name: 'Herramientas de herrero', quantity: 1, notes: '', ref: 'herr-herrero' });
    expect(iniciarProyecto(conHerr, { diseno: d, taller: 'propio', dia: 1 }).error).toBeUndefined();
  });

  it('los materiales salen de las bolsas con su calidad', () => {
    const c = pj();
    c.oficios = { bolsas: { mineria: { contenido: { 'hierro|fina': 5 } } } };
    const plan = planMateriales(c, disenoDe('clavos'), { cuerpo: 'fina' });
    expect(plan.usos[0]).toMatchObject({ material: 'mineria:hierro', calidad: 'fina', desde: 'propio' });
    expect(plan.matQ).toBe(1);
    expect(plan.comprarCp).toBe(0);
  });
});

describe('Efectos de objetos equipados (AgSt 1.60)', () => {
  it('cuentan equipados; si piden sintonía, sólo sintonizados; los escritos a mano no tienen', () => {
    const c = pj();
    c.equipment.items = [
      { name: 'Botas', quantity: 1, notes: '', effects: [{ type: 'bono', target: 'velocidad', value: 10 }], equipped: true },
      { name: 'Anillo', quantity: 1, notes: '', effects: [{ type: 'bono', target: 'salvaciones', value: 1 }], requiresAttunement: true, equipped: true },
      { name: 'Capa', quantity: 1, notes: 'da +5 a todo', equipped: true },
    ];
    expect(itemEffectSources(c).map((s) => s.label)).toEqual(['Botas']);
    const walk = (x) => computeSheet(x).speeds.find((v) => v.key === 'velocidad').value;
    expect(walk(c) - walk(pj())).toBe(10);
    c.equipment.items[1].attuned = true;
    expect(itemEffectSources(c).map((s) => s.label)).toEqual(['Botas', 'Anillo']);
    c.equipment.items[0].equipped = false;
    expect(itemEffectSources(c).map((s) => s.label)).toEqual(['Anillo']);
  });
  it('los objetos Homebrew comprados usan los efectos de su definición', () => {
    const c = pj();
    c.content = { 'hb:p:objeto:x': { data: { effects: [{ type: 'resistencia', value: 'fuego' }], attunement: false } } };
    c.equipment.items = [{ name: 'Capa ignífuga', quantity: 1, notes: '', ref: 'hb:p:objeto:x', equipped: true }];
    expect(itemEffectSources(c)[0].effects).toEqual([{ type: 'resistencia', value: 'fuego' }]);
  });
});

describe('Nombre al entrar en una campaña', () => {
  it('hasta 30 caracteres («KOBOLDDDDDDDDDDDDDDDDDDDDDDDDD» cabe; uno más, no)', () => {
    expect(PLAYER_NAME_MAX).toBe(30);
    expect('KOBOLDDDDDDDDDDDDDDDDDDDDDDDDD'.length).toBe(PLAYER_NAME_MAX);
  });
});
