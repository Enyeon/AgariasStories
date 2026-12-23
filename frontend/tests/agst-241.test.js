// AgSt 2.41: sistema de enemigos (analizador del grupo, generador y guardado del DM).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createCharacter } from '../src/domain/schema.js';
import { loadSpells } from '../src/data/index.js';
import datos from '../src/data/bestiario/monstruos.json';
import {
  XP_POR_VD, PRESUPUESTO_SRD52, xpDeVd, competenciaDeVd, presupuestoPorPj, presupuestoGrupo, dificultadDe,
} from '../src/domain/enemigos/tablas.js';
import { perfilPj, perfilGrupo, danoMedio, bonoDe, ataquesPorTurno } from '../src/domain/enemigos/perfil.js';
import {
  generar, ajustar, evaluar, elegirBase, danoMaximoTurno, xpCriatura, rng, CATEGORIAS, FUNCIONES,
} from '../src/domain/enemigos/generador.js';

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const B = datos.criaturas;
const por = (id) => B.find((c) => c.id === id);

function pj({ nombre = 'PJ', clase = 'guerrero', nivel = 5, ca = 18, armas = [], spells = [], fue = 16, des = 14, con = 14 } = {}) {
  const c = createCharacter();
  c.identity.name = nombre;
  c.levels = Array.from({ length: nivel }, () => ({ classKey: clase }));
  c.abilities = { ...c.abilities, fuerza: fue, destreza: des, constitucion: con };
  c.combat.armorClass = ca;
  c.equipment.weapons = armas;
  c.spells.known = spells;
  return c;
}

describe('tablas oficiales (SRD)', () => {
  it('PX por VD y presupuesto del SRD 5.2', () => {
    expect(XP_POR_VD[5]).toBe(1800);
    expect(XP_POR_VD[30]).toBe(155000);
    expect(PRESUPUESTO_SRD52[5]).toEqual([500, 750, 1100]);
    expect(PRESUPUESTO_SRD52[20]).toEqual([6400, 13200, 22000]);
    expect(presupuestoGrupo([5, 5, 5, 5])).toMatchObject({ baja: 2000, moderada: 3000, alta: 4400, estimado: false });
  });
  it('lo que no es oficial se marca como estimado', () => {
    expect(xpDeVd(32).estimado).toBe(true);
    expect(presupuestoPorPj(22, 'alta')).toEqual({ xp: Math.round(22000 * 1.2), estimado: true });
    expect(competenciaDeVd(0.25)).toBe(2);
    expect(competenciaDeVd(17)).toBe(6);
    expect(competenciaDeVd(32)).toBe(10);
  });
  it('dificultad según presupuesto', () => {
    const p = presupuestoGrupo([3, 3, 3]);
    expect(dificultadDe(400, p)).toBe('baja');
    expect(dificultadDe(600, p)).toBe('moderada');
    expect(dificultadDe(1200, p)).toBe('alta');
    expect(dificultadDe(5000, p)).toBe('muy por encima de alta');
  });
});

describe('analizador del grupo', () => {
  it('lee armas en texto', () => {
    expect(danoMedio('1d8+3')).toBe(7.5);
    expect(danoMedio('2d6 + 4 cortante')).toBe(11);
    expect(danoMedio('')).toBeNull();
    expect(bonoDe('+7')).toBe(7);
    expect(bonoDe('−1')).toBe(-1);
    expect(ataquesPorTurno({ guerrero: 11 })).toBe(3);
    expect(ataquesPorTurno({ mago: 11 })).toBe(1);
  });

  it('perfil de un guerrero: CA manual, ataque extra y avisos', () => {
    const c = pj({ armas: [{ name: 'Espada larga', attackBonus: '+6', damage: '1d8+3 cortante' }, { name: 'Arco largo', attackBonus: '+5', damage: '1d8+2 perforante' }] });
    // 2.69: con la armadura equipada, la CA calculada coincide con la escrita (18) → confianza alta.
    c.equipment.items = [{ name: 'Armadura de placas', quantity: 1, notes: '', ref: 'armadura-placas', equipped: true }];
    const p = perfilPj(c);
    expect(p.ataques).toBe(2);
    expect(p.mejorArma.nombre).toBe('Espada larga');
    expect(p.distancia).toBe(true);
    expect(p.tiposDano).toEqual(expect.arrayContaining(['cortante', 'perforante']));
    expect(p.dimensiones.defensiva.confianza).toBe('alta');
    expect(p.dimensiones.ofensiva.valor).toBeGreaterThan(0);
  });

  it('avisa si la CA o las armas no se pueden leer, sin tocar la ficha', () => {
    const c = pj({ ca: 10, armas: [{ name: 'Rara', attackBonus: '', damage: 'mucho' }] });
    const antes = JSON.stringify(c);
    const p = perfilPj(c);
    expect(p.avisos.join(' ')).toMatch(/no tiene CA escrita/);
    expect(p.incompleto.map((x) => x.texto).join(' ')).toMatch(/«Rara»/);
    expect(p.dimensiones.ofensiva.confianza).toBe('baja');
    expect(JSON.stringify(c)).toBe(antes);
  });

  it('usa las etiquetas de los conjuros (control y curación)', async () => {
    const spells = await loadSpells();
    const curar = Object.keys(spells).find((n) => spells[n].tipo?.includes('Curación'));
    const ctrl = Object.keys(spells).filter((n) => spells[n].tipo?.includes('Control')).slice(0, 3);
    const c = pj({ clase: 'clerigo', spells: [curar, ...ctrl] });
    c.spells.prepared = [curar, ...ctrl];
    const p = perfilPj(c, { spells });
    expect(p.conjuros.curacion).toBeGreaterThanOrEqual(1);
    expect(p.conjuros.control).toBeGreaterThanOrEqual(2);
    expect(p.funciones).toContain('curación');
  });

  it('el grupo detecta huecos y estima su poder', () => {
    const g = perfilGrupo([
      perfilPj(pj({ nombre: 'A', armas: [{ name: 'Hacha', attackBonus: '+6', damage: '1d12+3' }] })),
      perfilPj(pj({ nombre: 'B', armas: [{ name: 'Maza', attackBonus: '+5', damage: '1d6+3' }] })),
    ]);
    expect(g.tamano).toBe(2);
    expect(g.huecos.join(' ')).toMatch(/curación/);
    expect(g.huecos.join(' ')).toMatch(/distancia/);
    expect(g.poder).toBeGreaterThanOrEqual(0.6);
    expect(g.poder).toBeLessThanOrEqual(1.5);
    expect(g.dimensiones.sinergia.valor).toBeGreaterThanOrEqual(0);
  });
});

describe('generador', () => {
  const grupo = { niveles: [5, 5, 5, 5], poder: 1, pgMinimo: 30, aDistancia: 0, salvacionesDebiles: ['sabiduria'] };

  it('siete categorías y siete funciones', () => {
    expect(CATEGORIAS.map((c) => c.id)).toEqual(['debil', 'comun', 'fuerte', 'alfa', 'minijefe', 'jefe', 'jefefinal']);
    expect(FUNCIONES.map((f) => f.id)).toEqual(['hibrido', 'tanque', 'dano', 'distancia', 'controlador', 'apoyo', 'asesino']);
  });

  it('misma semilla, mismo encuentro; respeta el presupuesto aproximado', () => {
    const pedido = { dificultad: 'moderada', enemigos: [{ categoria: 'comun', funcion: 'dano' }, { categoria: 'jefe', funcion: 'tanque' }], semilla: 42 };
    const a = generar(B, grupo, pedido);
    const b = generar(B, grupo, pedido);
    expect(a.enemigos.map((e) => e.base.id)).toEqual(b.enemigos.map((e) => e.base.id));
    expect(a.enemigos).toHaveLength(2);
    expect(a.objetivo).toBe(3000);
    expect(a.evaluacion.xpEfectiva).toBeLessThanOrEqual(3000 * 1.05);
    expect(a.enemigos[1].legendarias?.length).toBeGreaterThan(0);
  });

  it('filtra por tipo y nunca usa criaturas únicas como base', () => {
    const r = generar(B, grupo, { dificultad: 'alta', enemigos: [{ categoria: 'jefefinal', funcion: 'hibrido' }], filtros: { tipo: 'Dragón' }, semilla: 7 });
    expect(r.enemigos[0].tipo).toBe('Dragón');
    for (let s = 1; s < 30; s++) {
      const x = elegirBase(B, { xpObjetivo: 10 ** 7, funcion: 'dano', filtros: { origen: 'Agarias' }, azar: rng(s) });
      expect(x.id).not.toBe('grhagur');
    }
  });

  it('ajustar no cambia la criatura original y marca lo agregado', () => {
    const ogro = por('ogro');
    const antes = JSON.stringify(ogro);
    const e = ajustar(ogro, { categoria: 'minijefe', funcion: 'controlador' });
    expect(JSON.stringify(ogro)).toBe(antes);
    expect(e.pg).toBe(Math.round(ogro.pg * 1.5));
    expect(e.acciones.find((a) => a.nombre === 'Traba (recarga 5-6)').ajuste).toBe(true);
    expect(e.reacciones.some((r) => r.nombre === 'Contraataque')).toBe(true);
    expect(e.rasgos.some((r) => /Resistencia legendaria \(1\/día\)/.test(r.nombre))).toBe(true);
    // +1 al ataque por Mini-Jefe en los ataques de la base.
    const b0 = /\+(\d+) al ataque/.exec(ogro.acciones[0].texto)[1];
    const b1 = /\+(\d+) al ataque/.exec(e.acciones[0].texto)[1];
    expect(Number(b1)).toBe(Number(b0) + 1);
    expect(e.nombre).toBe('Ogro (Mini-Jefe, Controlador)');
    expect(e.base).toMatchObject({ id: 'ogro', vd: ogro.vd });
  });

  it('la acción nueva de Distancia no se sube dos veces', () => {
    const lobo = por('lobo');
    const e = ajustar(lobo, { categoria: 'jefe', funcion: 'distancia' });
    const proy = e.acciones.find((a) => a.nombre === 'Proyectil');
    expect(proy).toBeTruthy();
    const b = Number(/\+(\d+) al ataque/.exec(proy.texto)[1]);
    expect(b).toBeLessThan(10);
    expect(proy.texto).toMatch(/pies \(16\/64 casillas\)/);
  });

  it('avisos: un enemigo solo, daño que tumba y voladores sin respuesta', () => {
    const e = ajustar(por('dragon-rojo-adulto'), { categoria: 'comun', funcion: 'hibrido' });
    expect(danoMaximoTurno(e)).toBeGreaterThan(50);
    const ev = evaluar([e], grupo);
    expect(ev.avisos.join(' ')).toMatch(/tumbar/);
    expect(ev.avisos.join(' ')).toMatch(/vuela/);
    const solo = evaluar([ajustar(por('ogro'))], grupo);
    expect(solo.avisos.join(' ')).toMatch(/Un solo enemigo/);
  });

  it('las dos dificultades: oficial con PX base y estimada con ajustes', () => {
    const e = [ajustar(por('ogro'), { categoria: 'jefe' })];
    const ev = evaluar(e, { ...grupo, poder: 1 });
    expect(ev.xpBase).toBe(xpCriatura(por('ogro')));
    expect(ev.xpEfectiva).toBe(Math.round(ev.xpBase * 2.2));
    expect(ev.oficial).toBeTruthy();
    expect(ev.estimada).toBeTruthy();
  });
});

describe('guardado y permisos', () => {
  const sql = read('../../supabase/migrations/20261215000000_enemigos.sql');
  it('la tabla es sólo del DM', () => {
    expect(sql).toMatch(/create table if not exists agarias\.campaign_enemies/);
    expect(sql).toMatch(/alter table agarias\.campaign_enemies enable row level security/);
    for (const f of ['enemies_list', 'enemies_get', 'enemies_upsert', 'enemies_delete']) {
      const body = sql.slice(sql.indexOf(`function public.${f}`));
      expect(body.slice(0, body.indexOf('end $$'))).toMatch(/perform agarias\.require_dm\(campaign_id, key\)/);
    }
    expect(sql).toMatch(/->>'role' <> 'dm'/);
  });

  it('la app usa la clave del DM y la pestaña es sólo del DM', () => {
    const play = read('../src/services/campaign-play.js');
    expect(play).toMatch(/enemies: \(id\) => wrap\(api\.enemiesList\(id, dmKey\(id\)\)\)/);
    expect(play).toMatch(/\[\/\^enemies_\/, '20261215000000_enemigos\.sql/);
    const camp = read('../src/views/campaigns.js');
    expect(camp).toMatch(/\{ id: 'enemigos', label: 'Enemigos', icon: '👹', dm: true \}/);
    expect(camp).toMatch(/\(state\.tab === 'dm' \|\| state\.tab === 'enemigos'\) && !isDm\(\)/);
  });
});
