// AgSt 2.35: conjuros del SRD 5.2 que faltaban, cerdos de cuatro tipos con
// calidad propia y consumibles de verdad en los objetos de Homebrew.
import { describe, it, expect } from 'vitest';
import SPELLS from '../src/data/spells.json';
import { validateContent } from '../src/content/schema.js';
import { createCharacter, createTrait } from '../src/domain/schema.js';
import { useItem, homebrewUseMode, rollDice } from '../src/domain/inventory.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { especie, GANADERO as G } from '../src/domain/oficios/ganadero/datos.js';
import { comprarAnimal, precioVenta, calidadAnimal, calidadesEnVenta, trabajar } from '../src/domain/oficios/ganadero/corral.js';

const NUEVOS = ['Elementalismo', 'Estallido hechicero', 'Fuego fatuo estelar', 'Orbe cromático', 'Castigo divino', 'Golpe atrapador', 'Maleficio', 'Cuchillo de hielo', 'Rayo nauseabundo',
  'Castigo abrasador', 'Aliento de dragón', 'Púa mental', 'Castigo radiante', 'Hechizar monstruo', 'Esfera vitriólica', 'Invocar dragón', 'Palabra de poder: sanar'];

describe('conjuros del SRD 5.2', () => {
  it('están los que faltaban, con su lista de clases', () => {
    for (const n of NUEVOS) {
      expect(SPELLS[n], n).toBeTruthy();
      expect(SPELLS[n].origen).toBe('SRD 5.2');
      expect(Object.keys(SPELLS[n].conjuradorTrue).length, n).toBeGreaterThan(0);
    }
    expect(SPELLS['Castigo divino'].conjuradorTrue).toEqual({ paladin: true });
    expect(SPELLS.Maleficio.conjuradorTrue).toEqual({ brujo: true });
    expect(SPELLS['Estallido hechicero'].nivel).toBe('Truco');
    // Los de antes siguen: True Strike es «Impacto certero».
    expect(SPELLS['Impacto certero'] && SPELLS.Santuario).toBeTruthy();
  });
  it('arreglos: claves de clase sin tilde, etiquetas y Susurros disonantes del bardo', () => {
    for (const [n, s] of Object.entries(SPELLS)) {
      expect(Object.keys(s.conjuradorTrue).some((k) => /[áéíóú]/.test(k)), n).toBe(false);
      expect(s.tipo.every((t) => t && !['Curacuón', 'Solcial', 'Acido'].includes(t)), n).toBe(true);
    }
    expect(SPELLS['Susurros disonantes'].conjuradorTrue.bardo).toBe(true);
  });
});

describe('cerdos: cuatro tipos con calidad propia', () => {
  const corral = () => ({ dia: 1, forraje: 20, sig: 1, animales: [], log: [] });
  const pj = { lugares: 40, dineroCp: 1e6, esp: new Set() };
  it('pequeño, mediano, grande y pesado: más grande, más sitio, comida y carne', () => {
    const ids = ['cerdo-pequeno', 'cerdo', 'cerdo-grande', 'cerdo-pesado'];
    const es = ids.map(especie);
    expect(es.map((e) => e.nombre)).toEqual(['Cerdo pequeño', 'Cerdo mediano', 'Cerdo grande', 'Cerdo pesado']);
    for (let i = 1; i < es.length; i++) {
      expect(es[i].sacrificio[0][1]).toBeGreaterThan(es[i - 1].sacrificio[0][1]);
      expect(es[i].lugares).toBeGreaterThanOrEqual(es[i - 1].lugares);
      expect(es[i].precio).toBeGreaterThan(es[i - 1].precio);
    }
    expect(es.every((e) => e.calidades && e.bloque.atributos.length === 6)).toBe(true);
    expect(calidadAnimal({ especie: 'vaca' })).toBeNull(); // las demás especies, sin calidad propia
  });
  it('se compran por calidad: cuesta y vale según ella', () => {
    const oferta = [{ id: 'cerdo-grande' }];
    expect(calidadesEnVenta('cerdo-grande', 1)).toEqual(expect.arrayContaining(['pobre', 'comun', 'fina']));
    const buena = comprarAnimal(corral(), 'cerdo-grande', pj, { dia: 1, oferta, cal: 'comun' });
    const selecta = comprarAnimal(corral(), 'cerdo-grande', pj, { dia: 1, oferta, cal: 'fina' });
    expect(selecta.gastoCp).toBe(Math.round(buena.gastoCp * G.calidades.fina.mult));
    const a = selecta.corral.animales[0];
    expect(a.cal).toBe('fina');
    expect(precioVenta(a)).toBe(Math.round(precioVenta(buena.corral.animales[0]) * 1.5));
    // De concurso sólo los días que lo hay.
    const dia = Array.from({ length: 60 }, (_, i) => i + 1).find((d) => !calidadesEnVenta('cerdo-grande', d).includes('excepcional'));
    expect(comprarAnimal(corral(), 'cerdo-grande', pj, { dia, oferta, cal: 'excepcional' }).error).toMatch(/calidad/);
  });
  it('su carne sale de su calidad (un punto mejor si está bien gordo)', () => {
    const c = comprarAnimal(corral(), 'cerdo-pesado', pj, { dia: 1, oferta: [{ id: 'cerdo-pesado' }], cal: 'fina' }).corral;
    c.animales[0].gordura = G.gordura.max;
    c.animales[0].nace = undefined;
    const r = trabajar(c, 'sacrificar', pj, { dia: 1, horasLibres: 10, sel: 0, seed: 'x' });
    expect(r.error).toBeUndefined();
    expect(r.lotes.find((l) => l.recurso === 'carne').calidad).toBe('excepcional');
  });
});

describe('consumibles de Homebrew', () => {
  it('el objeto guarda usos, curación, PG temporales y duración', () => {
    const v = validateContent('objeto', { name: 'Poción de troll', description: 'Sabe fatal.', consumable: 'temporal', doses: 3, heal: '2d4 + 2', tempHp: '5', duration: '1 hora', effects: [] });
    expect(v.ok ?? true).toBeTruthy();
    const item = v.item ?? v.value ?? v;
    expect(item).toMatchObject({ consumable: 'temporal', doses: 3, heal: '2d4+2', tempHp: '5', duration: '1 hora' });
    const mal = validateContent('objeto', { name: 'X', consumable: 'si', heal: 'mucho' });
    expect((mal.item ?? mal.value ?? mal).heal).toBeUndefined();
    expect(homebrewUseMode({ consumable: 'temporal' })).toBe('temporal');
  });
  it('usarlo cura, da PG temporales y gasta un uso de la unidad', () => {
    const c = createCharacter();
    c.combat.currentHp = 5;
    c.equipment.items = [{ name: 'Poción de troll', quantity: 2, consumable: true, notes: '' }];
    const def = { name: 'Poción de troll', doses: 3, heal: '4', tempHp: '6' };
    let r = useItem(c, 0, { consumible: def, hpMax: 8 });
    expect(r.cura).toBe(4);
    expect(r.character.combat.currentHp).toBe(8); // no pasa del máximo
    expect(r.character.combat.tempHp).toBe(6);
    expect(r.character.equipment.items[0]).toMatchObject({ quantity: 2, dosis: 2 });
    r = useItem(r.character, 0, { consumible: def, hpMax: 8 });
    r = useItem(r.character, 0, { consumible: def, hpMax: 8 });
    expect(r.character.equipment.items[0].quantity).toBe(1);
    expect(r.character.equipment.items[0].dosis).toBeUndefined();
    const norm = (x) => { const o = normalizeCharacter(x); return o.character ?? o.data ?? o; };
    expect(norm({ ...r.character, equipment: { ...r.character.equipment, items: [{ name: 'P', quantity: 1, dosis: 2 }] } }).equipment.items[0].dosis).toBe(2);
  });
  it('si es temporal, sus efectos pasan a Rasgos marcados como temporales', () => {
    const c = createCharacter();
    c.equipment.items = [{ name: 'Elixir de fuerza', quantity: 1, consumable: true, notes: '' }];
    const def = { name: 'Elixir de fuerza', description: 'Te sientes fuerte.', consumable: 'temporal', duration: '1 hora', effects: [{ type: 'bonificador', stat: 'fuerza', value: 2 }] };
    const r = useItem(c, 0, { temporal: def, consumible: def });
    expect(r.trait).toMatchObject({ temporal: true, duration: '1 hora', origin: 'objeto' });
    expect(r.trait.name).toMatch(/temporal/);
    expect(r.character.equipment.items).toHaveLength(0);
    expect(r.event.text).toMatch(/temporal/);
    const t = createTrait({ name: 'X', description: 'y', temporal: true, duration: '1 hora' });
    const n = normalizeCharacter({ ...createCharacter(), traits: [t] });
    const traits = (n.character ?? n).traits;
    expect(traits[0]).toMatchObject({ temporal: true, duration: '1 hora' });
  });
  it('tira dados', () => {
    expect(rollDice('10')).toBe(10);
    const r = rollDice('2d4+2', () => 0.999);
    expect(r).toBe(10);
    expect(rollDice('patata')).toBe(0);
  });
});
