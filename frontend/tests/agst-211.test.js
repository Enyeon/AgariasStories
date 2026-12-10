// AgSt 2.11: Ciclotecnia — modelo de energía (pulsos, cargas, carreteras, causas legibles).
import { describe, it, expect } from 'vitest';
import C from '../src/data/oficios/ciclotecnia.json';
import { normalizarHoja, colocar, quitarCanal, condicionar, enlazar, canonica, ocupados, kDe, recorrer } from '../src/domain/oficios/ciclotecnia/hoja.js';
import { evaluar } from '../src/domain/oficios/ciclotecnia/evaluar.js';
import { simular, demandaDe } from '../src/domain/oficios/ciclotecnia/motor.js';
import { costosDe, probar } from '../src/domain/oficios/ciclotecnia/acciones.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

const H = (o) => normalizarHoja({ base: 'creacion', canales: 1, centro: null, linea: [], dentro: [], ...o });
const ev = (o) => evaluar(H(o));
const reglas = (r) => r.causas.map((c) => c.regla);

describe('el Canal: la única entrada', () => {
  it('sin Canal no entra energía; con dos, error inmediato; con uno, funciona', () => {
    expect(ev({ canales: 0, linea: [{ c: 'soporte' }] }).regla).toBe('R17');
    const dos = ev({ canales: 2, linea: [{ c: 'soporte' }] });
    expect([dos.regla, dos.causas[0].texto]).toEqual(['R17', expect.stringMatching(/2 Canales/)]);
    expect(ev({ linea: [{ c: 'soporte' }] }).estado).toBe('estable');
  });
  it('se enchufa al base (no es hijo de nadie) y se desenchufa', () => {
    let h = normalizarHoja({ base: 'creacion' });
    h = colocar(h, 'canal', { ruta: [], lugar: 'linea' });
    expect([h.canales, h.linea.length]).toEqual([1, 0]);
    expect(quitarCanal(h).canales).toBe(0);
  });
  it('un Canal viejo dentro de un círculo es un error de estructura', () => {
    expect(ev({ linea: [{ c: 'defensa', centro: { c: 'canal' } }] }).regla).toBe('R18');
  });
});

describe('cómo circula la energía', () => {
  it('entra por el centro del base, da la vuelta a la línea y el Tema base se activa último', () => {
    const r = ev({ centro: { id: 'c', c: 'soporte' }, linea: [{ id: 'a', c: 'soporte' }, { id: 'b', c: 'soporte' }] });
    expect(r.estado).toBe('estable');
    expect(r.sim.entrada).toBe('c');
    expect(r.sim.activo).toMatchObject({ c: 1, a: 2, b: 3 });
    expect(r.sim.activo.base).toBeGreaterThan(3);
  });
  it('sin centro, lo de dentro del base no recibe nada: el por qué lo dice', () => {
    const r = ev({ linea: [{ c: 'soporte' }], dentro: [{ id: 'x', c: 'limitar' }] });
    expect(r.regla).toBe('R9');
    expect(r.causas[0].texto).toMatch(/no recibe energía: el base no tiene centro/);
  });
  it('si la energía no vuelve al base, el circuito queda abierto', () => {
    const r = ev({ centro: { c: 'soporte' }, dentro: [{ c: 'limitar' }] });
    expect(reglas(r)).toContain('R20');
  });
  it('lo de dentro de un círculo se energiza cuando su padre se energiza', () => {
    const r = ev({ linea: [{ id: 'p', c: 'curacion', mejoras: 0, centro: { c: 'soporte' }, dentro: [{ id: 'h', c: 'limitar' }] }] });
    expect(r.sim.llega.h).toBeGreaterThan(r.sim.llega.p);
  });
});

describe('cargas: por qué a veces no alcanza', () => {
  it('Acelerar necesita 2 cargas: con una sola pasada no se activa', () => {
    const r = ev({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ id: 'a', c: 'acelerar' }, { c: 'limitar' }] });
    expect(r.regla).toBe('R19');
    expect(r.causas[0].texto).toMatch(/necesita 2 cargas y recibió 1/);
  });
  it('una carretera que le vuelve a llevar energía lo resuelve', () => {
    const r = ev({ centro: { id: 's', c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ id: 'a', c: 'acelerar' }, { c: 'limitar' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'a' }] });
    expect(r.estado).toBe('estable');
  });
  it('un Depósito guarda lo que sobra y el Núcleo se lo lleva a quien le falta', () => {
    // Una Conectar entre el centro y la línea les da a los dos una carga de más.
    const sinNucleo = { centro: { id: 's', c: 'soporte' }, linea: [{ id: 'a', c: 'soporte' }], dentro: [{ c: 'deposito' }, { c: 'curacion' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'a' }] };
    expect(ev(sinNucleo).causas.find((c) => c.regla === 'R19')?.texto).toMatch(/Núcleo/);
    const con = ev({ ...sinNucleo, dentro: [{ c: 'deposito' }, { c: 'nucleo' }, { c: 'curacion' }] });
    expect(con.sim.repartido.length).toBeGreaterThan(0);
    expect(con.estado).toBe('estable');
  });
  it('la Mejora pide una carga más; el Soporte que lo sostiene, una menos', () => {
    expect(demandaDe({ c: 'curacion', mejoras: 1 })).toBe(3);
    expect(demandaDe({ c: 'curacion', centro: { c: 'soporte' } })).toBe(1);
  });
  it('con más de 5 círculos en el base hace falta un Núcleo activo', () => {
    const seis = Array.from({ length: 6 }, () => ({ c: 'soporte' }));
    expect(reglas(ev({ mejoras: 1, linea: seis }))).toContain('R10');
    expect(reglas(ev({ mejoras: 1, linea: [...seis.slice(1), { c: 'nucleo' }] }))).not.toContain('R10');
  });
});

describe('carreteras', () => {
  const base = { linea: [{ id: 'a', c: 'soporte' }], dentro: [{ id: 'x', c: 'limitar' }] };
  it('Conectar y Puente llevan energía en los dos sentidos; Direccional, sólo de A a B', () => {
    expect(ev({ ...base, enlaces: [{ tipo: 'conectar', de: 'x', a: 'a' }] }).estado).toBe('estable');
    expect(ev({ ...base, enlaces: [{ tipo: 'traspasar', de: 'x', a: 'a' }] }).estado).toBe('estable');
    expect(ev({ ...base, enlaces: [{ tipo: 'direccional', de: 'a', a: 'x' }] }).estado).toBe('estable');
    const contra = ev({ ...base, enlaces: [{ tipo: 'direccional', de: 'x', a: 'a' }] });
    expect(contra.regla).toBe('R9');
    expect(contra.incoherentes.some((i) => /no lleva nada/.test(i.texto))).toBe(true);
  });
  it('Desconectar corta todo paso entre A y B, aunque haya otra carretera', () => {
    const r = ev({ ...base, enlaces: [{ tipo: 'conectar', de: 'a', a: 'x' }, { tipo: 'desconectar', de: 'x', a: 'a' }] });
    expect(r.regla).toBe('R9');
    expect(r.causas[0].texto).toMatch(/carretera cortada/);
  });
  it('Condicional: pasa sólo si se cumple su condición (interna)', () => {
    let h = H({ ...base, linea: [{ id: 'a', c: 'soporte' }, { id: 'b', c: 'soporte' }] });
    h = enlazar(h, 'condicional', 'a', 'x');
    expect(h.enlaces[0].si).toEqual({ tipo: 'activo', ref: 'a' });
    expect(evaluar(h).estado).toBe('estable');
    const espera = condicionar(h, 0, { ref: 'b' });
    const r = evaluar(espera);
    expect(r.sim.llega.x).toBeGreaterThan(r.sim.activo.b);
    const nunca = condicionar(h, 0, { tipo: 'inactivo', ref: 'a' });
    expect(evaluar(nunca).regla).toBe('R9');
    expect(canonica(espera)).not.toBe(canonica(h));
  });
});

describe('funciones: orden y conexión', () => {
  const acel = (resto) => ({ centro: { id: 's', c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ id: 'a', c: 'acelerar' }, ...resto], enlaces: [{ tipo: 'conectar', de: 's', a: 'a' }] });
  it('Acelerar sin freno: acelera y nunca para', () => {
    expect(ev(acel([])).causas[0].texto).toMatch(/nunca para/);
  });
  it('el freno tiene que activarse DESPUÉS', () => {
    const r = ev({ centro: { id: 's', c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'detener' }, { id: 'a', c: 'acelerar' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'a' }] });
    expect(r.regla).toBe('R5');
    expect(r.causas[0].texto).toMatch(/frena antes de que haya algo que frenar/);
  });
  it('Acelerar y Frenar en el mismo pulso se anulan', () => {
    const r = ev({ centro: { id: 's', c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ id: 'a', c: 'acelerar' }, { id: 'f', c: 'frenar' }], enlaces: [{ tipo: 'conectar', de: 's', a: 'a' }, { tipo: 'conectar', de: 's', a: 'f' }] });
    expect(r.regla).toBe('R8');
    expect(r.causas[0].texto).toMatch(/mismo pulso/);
  });
  it('Maximizar necesita un Limitar CONECTADO y activo antes; el Puente no lleva la función', () => {
    const def = (tipo) => ({ centro: { id: 's', c: 'soporte' }, linea: [{ id: 'd', c: 'defensa', centro: { c: 'soporte' }, dentro: [{ id: 'm', c: 'maximizar' }] }], dentro: [{ id: 'l', c: 'limitar' }], enlaces: [{ tipo, de: 'l', a: 'm' }] });
    const puente = ev(def('traspasar'));
    expect(puente.causas.find((c) => c.regla === 'R6')?.texto).toMatch(/Puente .* no la función/);
    expect(reglas(ev(def('conectar')))).not.toContain('R6');
  });
  it('la Bomba de Agua sigue siendo la Bomba de Agua', () => {
    const t = C.canon.find((x) => x.id === 'bomba-de-agua');
    const r = evaluar(normalizarHoja(t.hoja));
    expect([r.estado, r.especial, r.canon?.id]).toEqual(['estable', 'bomba', 'bomba-de-agua']);
  });
  it('Concentrar y Dispersar sobre el mismo objetivo se anulan', () => {
    const r = ev({ centro: { c: 'soporte' }, linea: [{ c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'concentrar' }, { c: 'dispersar' }] }] });
    expect(reglas(r)).toContain('R22');
  });
  it('Retardar: su objetivo se activa dos pulsos más tarde', () => {
    const sin = ev({ linea: [{ id: 'c', c: 'curacion', centro: { c: 'soporte' } }] });
    const con = ev({ linea: [{ id: 'c', c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'retardar' }] }] });
    expect(con.sim.activo.c).toBe(sin.sim.activo.c + C.motor.retardo);
  });
});

describe('Posición', () => {
  it('se dibuja «ᛥ+ᚣ» (runa de Posición + runa de la dirección), no ocupa lugar y se activa con su contenedor', () => {
    let h = H({ linea: [{ id: 'c', c: 'curacion', centro: { c: 'soporte' } }] });
    h = colocar(h, 'posicion', { ruta: ['linea', 0], lugar: 'dentro' }, { dir: '上' });
    const pos = h.linea[0].dentro[0];
    expect(pos.dir).toBe('上'); // se guarda la clave de la dirección
    expect(kDe(pos)).toBe('ᛥ+ᚣ');
    expect(ocupados(h.linea[0])).toBe(1);
    const r = evaluar(h);
    expect(r.estado).toBe('estable');
    expect(r.sim.activo[pos.id]).toBe(r.sim.activo.c);
  });
  it('direcciones opuestas sobre el mismo círculo se anulan', () => {
    const r = ev({ linea: [{ c: 'curacion', centro: { c: 'soporte' }, dentro: [{ c: 'posicion', dir: '前' }, { c: 'posicion', dir: '後' }] }] });
    expect(reglas(r)).toContain('R21');
  });
  it('sobre algo sin efecto que orientar no hace nada: sube la CD', () => {
    const h = H({ linea: [{ c: 'soporte', dentro: [{ c: 'posicion', dir: '前' }] }] });
    const r = evaluar(h);
    expect(r.incoherentes.length).toBe(1);
    expect(costosDe(h).cdTrazar - costosDe(H({ linea: [{ c: 'soporte' }] })).cdTrazar).toBeGreaterThanOrEqual(C.motor.incoherente);
  });
});

describe('Probar explica el por qué', () => {
  function pj() {
    const c = createCharacter();
    c.identity.name = 'Ilse';
    c.levels = Array.from({ length: 3 }, () => ({ classKey: 'mago', hpRoll: 4, improvement: null, featureChoices: {} }));
    c.equipment.items.push(createItem({ name: 'Tinta arcana', quantity: 9, ref: 'tinta-arcana' }), createItem({ name: 'Hoja de papel', quantity: 3, ref: 'papel' }));
    return c;
  }
  it('quien entiende el fallo lee la causa; quien no, sólo «No funciona»', () => {
    const hoja = H({ centro: { c: 'soporte' }, linea: [{ c: 'soporte' }], dentro: [{ c: 'acelerar' }, { c: 'limitar' }] });
    const c = pj();
    const sabe = probar(c, computeSheet(c), { hoja, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 30 }, seed: 'a' });
    expect(sabe.res.texto).toMatch(/^Fallo energético: IN-\d+ \(ᚱ Acelerar\) necesita 2 cargas y recibió 1/);
    expect(sabe.res.texto.length).toBeLessThanOrEqual(300);
    const no = probar(c, computeSheet(c), { hoja, soporte: 'papel', energia: 'conjuro:n:1', perfil: { bono: 11 }, seed: 'b' });
    if (no.tiradas.entender && !no.tiradas.entender.exito) expect(no.res.texto).toBe('No funciona.');
  });
  it('la energía que se paga depende de las cargas que pide la hoja', () => {
    const chica = costosDe(H({ linea: [{ c: 'soporte' }] }));
    const grande = costosDe(H({ linea: Array.from({ length: 5 }, () => ({ c: 'maximizar' })), mejoras: 1 }));
    expect(chica.unidades).toBe(1);
    expect(grande.unidades).toBeGreaterThan(chica.unidades);
  });
});

describe('determinista', () => {
  it('la misma hoja da siempre lo mismo', () => {
    const t = C.canon.find((x) => x.id === 'hafalth');
    const a = simular(normalizarHoja(t.hoja));
    const b = simular(normalizarHoja(JSON.parse(JSON.stringify(t.hoja))));
    expect([...a.activo]).toEqual([...b.activo]);
    expect(recorrer(normalizarHoja(t.hoja)).length).toBe(29);
  });
});
