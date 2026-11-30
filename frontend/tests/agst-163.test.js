// AgSt 1.63: Forja fase 3 — minijuegos (temperatura, ritmo, calibrado) antes de la tirada de etapa.
import { describe, it, expect } from 'vitest';
import { createCharacter } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { bonoDeJuego, juegoDe, zonaTemperatura, puntosTemperatura, puntosGolpe, objetivosCalibrado, puntosCalibrado, dificultad } from '../src/domain/oficios/forja/juegos.js';
import { interpretar } from '../src/domain/oficios/forja/interprete.js';
import { nuevoDiseno, calcular } from '../src/domain/oficios/forja/diseno.js';
import { iniciarProyecto, trabajarProyecto } from '../src/domain/oficios/forja/proyecto.js';
import { perfilForja } from '../src/domain/oficios/forja/perfil.js';
import { forjaDe } from '../src/domain/oficios/forja/estado.js';

describe('Puntuación de los minijuegos', () => {
  it('de −1 a +3 según lo bien que salga', () => {
    expect([1, 0.92, 0.75, 0.5, 0.3, 0].map((p) => bonoDeJuego(p).bono)).toEqual([3, 3, 2, 1, 0, -1]);
  });
  it('temperatura: la zona depende del método y se estrecha con la CD', () => {
    expect(zonaTemperatura('cuidado', 10).centro).toBeLessThan(zonaTemperatura('arriesgado', 10).centro);
    expect(zonaTemperatura('normal', 25).ancho).toBeLessThan(zonaTemperatura('normal', 10).ancho);
    const z = zonaTemperatura('normal', 15);
    expect(puntosTemperatura(z.centro, z)).toBe(1);
    expect(puntosTemperatura(z.hasta, z)).toBeCloseTo(0.6);
    expect(puntosTemperatura(0, z)).toBe(0);
  });
  it('ritmo y calibrado', () => {
    expect(puntosGolpe(20, 15)).toBe(1);
    expect(puntosGolpe(400, 15)).toBe(0);
    expect(puntosGolpe(-150, 10)).toBeGreaterThan(puntosGolpe(-150, 25));
    const o = objetivosCalibrado('s');
    expect(objetivosCalibrado('s')).toEqual(o);
    expect(o.every((x) => x >= 15 && x <= 85)).toBe(true);
    expect(puntosCalibrado(o, o, 20)).toBe(1);
    expect(puntosCalibrado([0, 0, 0], [80, 80, 80], 20)).toBe(0);
    expect(dificultad(10)).toBe(0);
    expect(dificultad(30)).toBe(1);
  });
  it('cada etapa sabe su minijuego', () => {
    const c = calcular(nuevoDiseno({ forma: interpretar('espada larga').forma ?? 'espada-larga' }), { rango: 2 });
    expect(c.etapas.map(juegoDe)).toEqual([null, 'temperatura', 'ritmo', 'temperatura', 'calibrado']);
  });
});

describe('El trabajo se para en el minijuego', () => {
  it('con juegos: para sin tirar; luego, con el bono, tira y sigue con las horas que sobran', () => {
    let c = createCharacter();
    c.race.key = 'Enano de las Colinas';
    c.equipment.coins.gp = 300;
    c.levels = [{ classKey: 'guerrero', hpRoll: 10, improvement: null, featureChoices: {} }];
    const perfil = perfilForja(c, computeSheet(c));
    c = iniciarProyecto(c, { diseno: nuevoDiseno({ forma: 'espada-larga' }), taller: 'alquilado', dia: 1, rango: 0 }).character;
    const id = forjaDe(c).proyectos[0].id;
    const base = { proyectoId: id, metodo: 'cuidado', dia: 1, horasHoy: 0, seed: 'x', perfil, juegos: true };
    const a = trabajarProyecto(c, { ...base, horas: 8 });
    expect(a.esperaJuego).toBe('temperatura'); // «Preparar» no tiene juego; «Calentar» sí
    expect(a.tiradas.length).toBeGreaterThanOrEqual(1);
    expect(a.tiradas.every((t) => t.etapa === 'Preparar el metal')).toBe(true);
    expect(a.horasSobran).toBeGreaterThan(0);
    const b = trabajarProyecto(a.character, { ...base, horas: a.horasSobran, horasHoy: a.horasUsadas, bonoJuego: { bono: 3, texto: 'Temperatura: ¡Perfecto!' } });
    expect(b.tiradas[0].etapa).toBe('Calentar');
    const calentar = a.proyecto.calc.etapas[a.proyecto.etapa];
    expect(b.tiradas[0].bono).toBe(perfil.bono(calentar, { taller: 'alquilado' }).total + 3);
    expect(b.textos.join(' ')).toMatch(/Temperatura: ¡Perfecto! \(\+3 a la tirada\)/);
    // Con 0 horas sólo se resuelve la etapa que esperaba.
    const c0 = trabajarProyecto(a.character, { ...base, horas: 0, bonoJuego: { bono: 0, texto: 'sin jugar' } });
    expect(c0.error).toBeUndefined();
    expect(c0.horasUsadas).toBe(0);
    expect(c0.tiradas[0].etapa).toBe('Calentar');
    // Sin juegos, no se para.
    const d = trabajarProyecto(c, { ...base, horas: 8, juegos: false });
    expect(d.esperaJuego).toBeNull();
  });
});
