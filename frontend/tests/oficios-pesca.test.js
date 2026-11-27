import { describe, it, expect } from 'vitest';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { DEF, ZONAS, especie } from '../src/domain/oficios/pesca/datos.js';
import { DEF as DEF_M } from '../src/domain/oficios/mineria/datos.js';
import { perfilPescador, canaDe } from '../src/domain/oficios/pesca/perfil.js';
import { nuevaSalida, actuar, acciones, resultado } from '../src/domain/oficios/pesca/lance.js';
import { pescarRapido } from '../src/domain/oficios/pesca/jornada.js';
import { aplicarRecompensa, pasarAlInventario, pasarABolsa, materialesEnInventario } from '../src/domain/oficios/core/recompensas.js';
import { compradorDelDia, multiplicador, LIMITE } from '../src/domain/oficios/core/compradores.js';
import { franjaDeHora, horasAlEmpezar, FRANJAS } from '../src/services/oficios.js';

const pescadora = () => {
  const c = createCharacter();
  c.identity.name = 'Maresa';
  c.race.key = 'Triton';
  c.abilities.destreza = 16;
  c.abilities.sabiduria = 14;
  c.abilities.constitucion = 14;
  c.levels = [{ classKey: 'guerrero', hpRoll: 6, improvement: null, featureChoices: {} }];
  c.notes.proficiencies = 'Aparejos de pesca';
  c.equipment.items.push({ name: 'Caña de calidad', quantity: 1, notes: '', ref: 'cana-calidad' });
  return c;
};
const pjDe = (c) => perfilPescador(c, computeSheet(c));

describe('Pesca · el PJ real', () => {
  it('B = mejor de DES/SAB + BC; caña del inventario; afinidad del tritón', () => {
    const c = pescadora();
    const sheet = computeSheet(c);
    const pj = pjDe(c);
    // Aparejos de pesca: oficio de origen → BC y un rango más (Aprendiz, +1).
    expect(pj.origen?.fuente).toMatch(/pesca/i);
    expect(pj.B).toBe(Math.max(sheet.scores.destreza.modifier, sheet.scores.sabiduria.modifier) + sheet.proficiency + 1);
    expect(pj.herramienta).toMatchObject({ id: 'cana-calidad', bono: 1, resistencia: 4 });
    expect(pj.ventajaLectura).toBe(true);
    const sin = pescadora();
    sin.equipment.items = [];
    expect(canaDe(sin).id).toBe('improvisada');
  });
});

describe('Pesca · la salida', () => {
  it('lanzar gasta 1 hora; la pelea no; termina capturando o perdiendo el pez sin romper invariantes', () => {
    const pj = pjDe(pescadora());
    let e = nuevaSalida({ seed: 'pj1:1:pesca:II:0', zonaId: 'II', dia: 1 });
    for (let lance = 0; lance < 6; lance += 1) {
      const antes = e.horas;
      e = actuar(e, 'lanzar', pj);
      expect(e.horas).toBe(antes + 1);
      for (let i = 0; i < 30 && e.fase === 'pelea'; i += 1) {
        const p = e.pez;
        const acc = p.tension + 2 > p.tensionMax ? 'aflojar' : 'recoger';
        e = actuar(e, acc, pj);
        expect(e.horas).toBe(antes + 1);
        if (e.pez) expect(e.pez.tension).toBeLessThanOrEqual(e.pez.tensionMax);
      }
      expect(e.fase).toBe('espera');
    }
    expect(acciones(e).lanzar.ok).toBe(true);
    e = actuar(e, 'volver', pj);
    expect(e.fase).toBe('fin');
    const res = resultado(e);
    expect(res.horas).toBe(6);
    expect(res.lotes.reduce((t, l) => t + l.n, 0)).toBe(e.capturas.reduce((t, l) => t + l.n, 0));
  });

  it('es reproducible y la práctica no deja horas, daño ni maestría', () => {
    const pj = pjDe(pescadora());
    const e0 = actuar(nuevaSalida({ seed: 's', zonaId: 'IV', dia: 2 }), 'lanzar', pj);
    expect(actuar(nuevaSalida({ seed: 's', zonaId: 'IV', dia: 2 }), 'lanzar', pj)).toEqual(e0);
    let p = nuevaSalida({ seed: 'x', zonaId: 'I', dia: 1, practica: true });
    p = actuar(actuar(p, 'lanzar', pj), 'cortar', pj);
    p = actuar(p, 'volver', pj);
    expect(resultado(p)).toMatchObject({ horas: 0, dano: 0, xp: 0 });
  });

  it('cada zona tiene 6 especies válidas y su hallazgo', () => {
    for (const z of ZONAS) {
      expect(z.lista).toHaveLength(6);
      for (const id of [...z.lista, z.hallazgo, z.especial]) expect(especie(id)).toBeTruthy();
    }
  });
});

describe('Pesca · jornada rápida', () => {
  it('nunca da trofeos y suma maestría por hora y zona', () => {
    const pj = pjDe(pescadora());
    for (let s = 0; s < 40; s += 1) {
      const r = pescarRapido({ pj, zonaId: 'III', horas: 6, seed: `r${s}` });
      expect(r.lotes.some((l) => l.calidad === 'excepcional')).toBe(false);
      expect(r.lotes.reduce((t, l) => t + l.n, 0)).toBeGreaterThanOrEqual(1);
      expect(r.xp).toBe(6 * 3);
    }
  });
});

describe('Oficios · bolsa ⇄ inventario', () => {
  it('pasa peces al inventario con el peso de su especie y los devuelve a la bolsa', () => {
    let c = pescadora();
    c = aplicarRecompensa(c, { oficio: 'pesca', def: DEF, modo: 'salida', titulo: 't', lotes: [{ recurso: 'salmon', calidad: 'fina', n: 3 }], xp: 0, dano: 0, horas: 0, dia: 1, hpMax: 10 }).character;
    const p = pasarAlInventario(c, { oficio: 'pesca', def: DEF, recurso: 'salmon', calidad: 'fina', n: 3 });
    const it = p.character.equipment.items.find((x) => x.ref === 'oficio-pesca-salmon-fina');
    expect(it).toMatchObject({ name: 'Salmón (Grande)', quantity: 3, weight: especie('salmon').pesoLb });
    const mats = materialesEnInventario(p.character, 'pesca', DEF);
    expect(mats).toEqual([expect.objectContaining({ recurso: 'salmon', calidad: 'fina', n: 3 })]);
    const back = pasarABolsa(p.character, { oficio: 'pesca', def: DEF, index: mats[0].index, n: 2 });
    expect(back.n).toBe(2);
    expect(back.character.oficios.bolsas.pesca.contenido['salmon|fina']).toBe(2);
    expect(back.character.equipment.items.find((x) => x.ref === 'oficio-pesca-salmon-fina').quantity).toBe(1);
    const all = pasarABolsa(back.character, { oficio: 'pesca', def: DEF, index: mats[0].index, n: 99 });
    expect(all.character.equipment.items.some((x) => x.ref === 'oficio-pesca-salmon-fina')).toBe(false);
    expect(all.character.oficios.bolsas.pesca.contenido['salmon|fina']).toBe(3);
  });

  it('reconoce materiales por su nombre, respeta la capacidad y las referencias de recursos con guiones', () => {
    const c = pescadora();
    c.equipment.items.push({ name: 'Cuarzo resonante (Fina)', quantity: 2, notes: '' });
    c.equipment.items.push({ name: 'x', quantity: 500, notes: '', ref: 'oficio-mineria-hierro-comun' });
    const mats = materialesEnInventario(c, 'mineria', DEF_M);
    expect(mats.map((m) => [m.recurso, m.calidad])).toEqual([['cuarzo-resonante', 'fina'], ['hierro', 'comun']]);
    // La saca de minero tiene 10 casillas de 20 cargas: 200 de hierro como mucho.
    const r = pasarABolsa(c, { oficio: 'mineria', def: DEF_M, index: mats[1].index, n: 500 });
    expect(r.n).toBe(200);
    expect(r.noCabe).toBe(300);
  });

  it('la ficha conserva el estado de pesca y la bolsa al guardar', () => {
    let c = pescadora();
    c = aplicarRecompensa(c, { oficio: 'pesca', def: DEF, modo: 'jornada', titulo: 't', lotes: [{ recurso: 'atun', calidad: 'comun', n: 2 }], xp: 12, dano: 0, horas: 3, dia: 4, hpMax: 10, estado: { escena: nuevaSalida({ seed: 'z', zonaId: 'V', dia: 4 }) } }).character;
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character;
    expect(back.oficios.bolsas.pesca.contenido).toEqual({ 'atun|comun': 2 });
    expect(back.oficios.maestria.pesca.xp).toBe(12);
    expect(back.oficios.estado.pesca.escena).toMatchObject({ zona: 'V', fase: 'espera' });
  });
});

describe('Oficios · tiempo y compradores', () => {
  it('la franja de la Tienda adelanta el inicio de la jornada', () => {
    expect(FRANJAS.map((f) => f.id)).toEqual(['manana', 'tarde', 'anochecer', 'noche']);
    expect(horasAlEmpezar(0)).toBe(0);
    expect(horasAlEmpezar(1)).toBe(6);
    expect(franjaDeHora(6 + 8)).toBe(1);
    expect(franjaDeHora(6 + 12)).toBe(2);
    let c = pescadora();
    c = aplicarRecompensa(c, { oficio: 'pesca', def: DEF, modo: 'jornada', titulo: 't', lotes: [], xp: 0, dano: 0, horas: 2, horasInicio: 6, dia: 3, hpMax: 10 }).character;
    expect(c.oficios.jornada).toMatchObject({ dia: 3, horas: 8 });
  });

  it('el pescadero habla de pesca, puede ser tritón y respeta el ±5 %', () => {
    const vistos = new Set();
    for (let d = 1; d < 80; d += 1) {
      const b = compradorDelDia('pesca', 'pj', d);
      vistos.add(b.raza.id);
      expect(b.personalidad.saludo).not.toMatch(/roca|mena|piedra/i);
      for (const cat of ['pez', 'marisco', 'rareza']) expect(Math.abs(multiplicador(b, { categoria: cat, calidad: 'comun' }, 0.05) - 1)).toBeLessThanOrEqual(LIMITE + 1e-9);
    }
    expect([...vistos].some((r) => r === 'triton' || r === 'tortle')).toBe(true);
  });
});
