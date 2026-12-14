// AgSt 2.39: Sastrería, fase 2 — patrones descubiertos, patronarios de Elsa
// Pato y prendas únicas; pieles y telas de la Torre; tallas, monturas y
// mascotas; bordados y uniformes en lote; y el DM (prendas rotas y desgaste).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { SASTRE as S, DEF, leer, prendaId, patron, itemDe, valorCp, pesoDe, nombreDe } from '../src/domain/oficios/sastreria/datos.js';
import { normalizarSastreria, sastreriaVacia } from '../src/domain/oficios/sastreria/estado.js';
import { perfilSastre, patronesConocidos } from '../src/domain/oficios/sastreria/perfil.js';
import { materialesDe, confeccionar, experimentar, motivoPatron, piezasDe } from '../src/domain/oficios/sastreria/taller.js';
import { bordar, notasConEmblema, dmPrendas, desgasteCombate } from '../src/domain/oficios/sastreria/arreglos.js';
import { ofertasDelDia, prendasPara, entregar } from '../src/domain/oficios/sastreria/encargos.js';
import { comprarPatronario, puestoTorre, comprarTorre } from '../src/domain/oficios/sastreria/compras.js';
import { pasarAlInventario } from '../src/domain/oficios/core/recompensas.js';
import { normalizeCharacter } from '../src/domain/validation.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';

function pj(bolsas = {}, { estado = {}, items = [], dm = false } = {}) {
  const c = createCharacter();
  c.identity.name = 'Ilse';
  c.abilities = { ...c.abilities, destreza: 16 };
  c.settings.personajeDm = dm;
  c.oficios = { bolsas: Object.fromEntries(Object.entries(bolsas).map(([o, cont]) => [o, { contenido: cont }])), estado: { sastreria: normalizarSastreria(estado) } };
  c.equipment.items.push(...items);
  return c;
}
const perfil = (c, dia = 1) => perfilSastre(c, computeSheet(c), c.oficios.estado.sastreria, { dia });
function conSemilla(fn, cond) {
  for (let i = 0; i < 400; i += 1) {
    const r = fn(`s${i}`);
    if (!r.error && cond(r)) return r;
  }
  throw new Error('sin semilla');
}

describe('ids, tallas y compatibilidad', () => {
  it('el patrón va por su código corto, la talla al final, y lo de la 2.37 se sigue leyendo', () => {
    expect(prendaId({ patron: 'armadura-cuero', talla: 'grande' })).toBe('arm-cuero-x-x-g');
    expect(leer('arm-cuero-x-x-g')).toMatchObject({ tipo: 'prenda', talla: 'grande' });
    expect(leer('armadura-cuero-x-x')).toMatchObject({ tipo: 'prenda', talla: 'mediana' });
    expect(leer('armadura-cuero-x-x').patron.id).toBe('armadura-cuero');
    expect(patron(undefined)).toBeNull();
    for (const p of S.patrones) for (const t of Object.keys(S.tallas)) for (const c of Object.keys(S.colores)) for (const pr of Object.keys(S.propiedades)) {
      const id = prendaId({ patron: p.id, color: c, prop: pr, talla: t });
      expect(id.length, id).toBeLessThanOrEqual(40);
    }
  });
  it('una prenda Grande pide el doble de piezas y de horas, y pesa y vale el doble', () => {
    const p = patron('capa-viaje');
    expect(piezasDe(p, 'grande').map((x) => x.n)).toEqual(p.piezas.map((x) => x.n * 2));
    expect(piezasDe(patron('collar'), 'grande')).toEqual(patron('collar').piezas);
    const g = prendaId({ patron: 'capa-viaje', talla: 'grande' });
    const m = prendaId({ patron: 'capa-viaje' });
    expect(valorCp(g, 'comun')).toBe(2 * valorCp(m, 'comun'));
    expect(pesoDe(g)).toBe(2 * pesoDe(m));
    expect(nombreDe(prendaId({ patron: 'capa-viaje', talla: 'pequena' }), 'buena')).toBe('Capa de viaje (Buena · Pequeña)');
    const c = pj({ sastreria: { 'tela-lana|comun': 4, 'hilo-lana|comun': 2 } });
    const r = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'capa-viaje', talla: 'grande', seed: s }), (x) => !x.arruinado);
    expect(r.horas).toBe(4);
    expect(r.lotes[0].recurso).toBe('capa-viaje-x-x-g');
    expect(motivoPatron(pj({ sastreria: { 'tela-lana|comun': 2, 'hilo-lana|comun': 1 } }), perfil(c), 'capa-viaje', {}, 'grande')).toMatch(/Faltan/);
  });
  it('monturas y mascotas: patrones de criatura sin talla', () => {
    const criaturas = S.patrones.filter((p) => p.criatura);
    expect(criaturas.map((p) => p.id)).toEqual(expect.arrayContaining(['manta-montura', 'collar', 'silla-montar', 'barda-acolchada', 'barda-cuero']));
    expect(patron('barda-cuero').ca).toMatch(/montura/);
  });
});

describe('patrones nuevos', () => {
  it('se descubren probando la combinación justa en la mesa (sin gastar nada)', () => {
    const c = pj({ sastreria: { 'tela-lana|comun': 3 }, mineria: { 'hierro|comun': 1 } });
    const keys = ['sastreria:tela-lana|comun', 'sastreria:tela-lana|comun', 'mineria:hierro|comun'];
    const r = conSemilla((s) => experimentar({ character: c, pj: perfil(c), keys, seed: s }), (x) => x.descubre);
    expect(r.descubre).toBe('tabardo');
    expect(r.gasta).toEqual([]);
    expect(r.horas).toBe(1);
    const nada = experimentar({ character: c, pj: perfil(c), keys: keys.slice(0, 2), seed: 'x' });
    expect(nada.descubre).toBeUndefined();
    expect(nada.log).toMatch(/ninguna prenda|ya lo sabes/);
    expect(experimentar({ character: c, pj: perfil(c), keys: [keys[0]], seed: 'x' }).error).toMatch(/dos materiales/);
    // Una vez descubierto, lo conoce.
    const c2 = pj({}, { estado: { patrones: ['tabardo'] } });
    expect(perfil(c2).patrones.some((p) => p.id === 'tabardo')).toBe(true);
    expect(normalizarSastreria({ patrones: ['tabardo', 'camisa', 'nada'] }).patrones).toEqual(['tabardo']);
  });
  it('los patronarios de Elsa Pato piden rango y enseñan sus patrones', () => {
    const e = sastreriaVacia();
    expect(comprarPatronario(e, 'corte', { dineroCp: 1e7, rangoIndice: 0 }).error).toMatch(/Elsa Pato/);
    expect(comprarPatronario(e, 'corte', { dineroCp: 10, rangoIndice: 2 }).error).toMatch(/No te alcanza/);
    const r = comprarPatronario(e, 'corte', { dineroCp: 1e7, rangoIndice: 2 });
    expect(r.estado.patronarios).toEqual(['corte']);
    expect(patronesConocidos(0, false, r.estado).map((p) => p.id)).toEqual(expect.arrayContaining(['traje-noble', 'mascara', 'guantes-seda']));
    expect(comprarPatronario(e, 'secretos', { dineroCp: 1e7, rangoIndice: 0, dm: true }).estado.patronarios).toEqual(['secretos']);
  });
  it('una prenda única: sólo sale con la tirada, y no se puede coser otra mientras la tengas', () => {
    const mats = { sastreria: { 'tela-seda|fina': 3, 'hilo-seda|fina': 2 }, ganadero: { 'pelaje|comun': 1 } };
    const c = pj(mats, { estado: { patronarios: ['secretos'] } });
    const mal = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'capa-sombras-elsa', seed: s }), (x) => !x.tirada.exito && x.tirada.natural !== 1 && x.tirada.margen > -5);
    expect(mal.arruinado).toBe(true);
    expect(mal.log).toMatch(/Elsa/);
    const bien = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'capa-sombras-elsa', seed: s }), (x) => x.tirada.exito);
    expect(bien.lotes[0].recurso).toBe('u-sombras-x-x');
    const conUna = pj({ ...mats, sastreria: { ...mats.sastreria, 'u-sombras-x-x|buena': 1 } }, { estado: { patronarios: ['secretos'] } });
    expect(motivoPatron(conUna, perfil(conUna), 'capa-sombras-elsa')).toMatch(/única/);
    const it = itemDe('u-sombras-x-x', 'buena');
    expect(it.notes).toMatch(/Única: Ventaja en las pruebas de Sigilo/);
  });
});

describe('pieles y telas de la Torre', () => {
  it('el puesto del piso vende lo del Atlas, con su pieza y su propiedad fuerte', () => {
    expect(puestoTorre(37).find((r) => r.id === 'p37-seda-de-arana-de-bruma')).toMatchObject({ nivel: 'unico', prop: 'brumosa', calidad: 'excepcional' });
    expect(puestoTorre(28)[0]).toMatchObject({ id: 'p28-escamas-de-salamandra', tipos: ['cuero'], prop: 'ignifuga' });
    expect(puestoTorre(null)).toEqual([]);
    const r = comprarTorre(28, 'p28-escamas-de-salamandra', 3, { dineroCp: 1e7 });
    expect(r.lotes).toEqual([{ recurso: 'p28-escamas-de-salamandra', calidad: 'fina', n: 3 }]);
    expect(r.gastoCp).toBe(3 * S.torre.precioCp.escaso);
    expect(comprarTorre(37, 'p37-seda-de-arana-de-bruma', 5, { dineroCp: 1e7 }).lotes[0].n).toBe(1);
    expect(comprarTorre(28, 'p2-lana', 1, { dineroCp: 1e7 }).error).toBeTruthy();
  });
  it('en el Costurero cubren su pieza, y su propiedad da efectos reales a la prenda', () => {
    const c = pj({ sastreria: { 'p28-escamas-de-salamandra|fina': 4, 'hilo-lana|comun': 2 } }, { dm: true });
    const m = materialesDe(c).find((x) => x.recurso === 'p28-escamas-de-salamandra');
    expect(m).toMatchObject({ tipos: ['cuero'], prop: 'ignifuga', torre: true });
    const r = conSemilla((s) => confeccionar({ character: c, pj: perfil(c), patronId: 'armadura-cuero', extra: 'sastreria:p28-escamas-de-salamandra|fina', seed: s }), (x) => !x.arruinado);
    expect(r.prenda.prop).toBe('ignifuga');
    expect(itemDe(prendaId(r.prenda), 'comun').effects).toEqual([{ type: 'resistencia', value: 'fuego' }]);
    expect(itemDe(prendaId({ patron: 'armadura-cuero', prop: 'acorazada' }), 'maestra').effects).toEqual([{ type: 'bono', target: 'ca', value: 2 }]);
    expect(itemDe(prendaId({ patron: 'capa-viaje', prop: 'acorazada' }), 'comun').effects).toBeUndefined();
    expect(DEF.nombreDe('p28-escamas-de-salamandra')).toBe('Escamas de salamandra (piso 28)');
    const v = normalizeCharacter(c).character;
    expect(v.oficios.bolsas.sastreria.contenido['p28-escamas-de-salamandra|fina']).toBe(4);
  });
});

describe('bordados y uniformes', () => {
  it('bordar deja el emblema en la prenda y en sus notas (sin repetir el anterior)', () => {
    const capa = createItem({ name: 'Capa de viaje', quantity: 1, notes: 'De lana.' });
    const c = pj({ sastreria: { 'hilo-lana|comun': 2 } }, { items: [capa] });
    const i = c.equipment.items.length - 1;
    const r = conSemilla((s) => bordar({ character: c, pj: perfil(c), index: i, icono: '🦁', texto: 'Alianza del Alba', seed: s }), (x) => x.exito);
    expect(r.costura.emblema).toBe('🦁 Alianza del Alba');
    expect(r.notes).toBe('De lana. 🪡 Bordado: 🦁 Alianza del Alba.');
    expect(notasConEmblema(r.notes, '🐉 Gremio')).toBe('De lana. 🪡 Bordado: 🐉 Gremio.');
    expect(bordar({ character: c, pj: perfil(c), index: i, icono: '🦁', texto: ' ', seed: 'x' }).error).toMatch(/Escribe/);
    const it = { ...capa, costura: { emblema: r.costura.emblema, talla: 'grande' } };
    expect(normalizeCharacter({ ...c, equipment: { ...c.equipment, items: [it] } }).character.equipment.items[0].costura).toEqual({ emblema: '🦁 Alianza del Alba', talla: 'grande' });
  });
  it('a veces llega un pedido de uniformes en lote; se entrega con varias prendas', () => {
    const pats = S.patrones.filter((p) => (p.fuente ?? 'inicial') === 'inicial' && p.maestria === 0);
    let lote = null;
    for (let d = 1; d < 60 && !lote; d += 1) lote = ofertasDelDia({ seed: 'pj9', dia: d, patrones: pats, estado: {} }).find((o) => o.n > 1);
    expect(lote).toBeTruthy();
    expect(lote.n).toBeGreaterThanOrEqual(S.encargos.lotes.n[0]);
    expect(lote.color).toBeTruthy();
    const id = prendaId({ patron: lote.patron, color: lote.color });
    const c = pj({ sastreria: { [`${id}|comun`]: lote.n - 1, [`${id}|buena`]: 1 } });
    expect(prendasPara(c, lote)).toEqual([{ recurso: id, calidad: 'comun', n: lote.n - 1 }, { recurso: id, calidad: 'buena', n: 1 }]);
    const e = entregar(c, { ...sastreriaVacia(), encargos: [lote] }, lote.id, lote.hasta);
    expect(e.gasta.reduce((t, g) => t + g.n, 0)).toBe(lote.n);
    expect(e.pagoCp).toBeGreaterThan(lote.pagoCp);
    expect(prendasPara(pj({ sastreria: { [`${id}|comun`]: lote.n - 1 } }), lote)).toBeNull();
  });
});

describe('el DM y las prendas', () => {
  const armadura = createItem({ name: 'Armadura de cuero', quantity: 1, equipped: true, cat: 'armadura' });
  const capa = createItem({ name: 'Capa de viaje', quantity: 1, equipped: true });
  it('marca y desmarca rotas (y no toca nada si el inventario cambió)', () => {
    const c = pj({}, { items: [armadura, capa] });
    const r = dmPrendas(c, [{ index: 0, name: 'Armadura de cuero', rota: true }, { index: 1, name: 'Otra cosa', rota: true }]);
    expect(r.character.equipment.items[0].costura).toEqual({ rota: true });
    expect(r.character.equipment.items[1].costura).toBeUndefined();
    expect(r.events[0].text).toMatch(/Se rompe: Armadura de cuero/);
    expect(dmPrendas(c, []).error).toBeTruthy();
    expect(dmPrendas(r.character, [{ index: 0, name: 'Armadura de cuero', rota: false }]).character.equipment.items[0].costura).toEqual({});
  });
  it('el desgaste tras el combate rompe a veces lo equipado (menos lo reforzado)', () => {
    const c = pj({}, { items: [armadura, capa, createItem({ name: 'Mochila', quantity: 1 })] });
    let rotas = 0;
    let mochila = 0;
    for (let i = 0; i < 300; i += 1) {
      const r = desgasteCombate(c, `x${i}`);
      rotas += r.rotas.length;
      if (r.rotas.includes('Mochila')) mochila += 1;
    }
    expect(mochila).toBe(0);
    expect(rotas / 600).toBeGreaterThan(0.1);
    expect(rotas / 600).toBeLessThan(0.25);
    const fuerte = pj({}, { items: [{ ...armadura, costura: { prop: 'reforzada' } }] });
    let n = 0;
    for (let i = 0; i < 600; i += 1) n += desgasteCombate(fuerte, `y${i}`).rotas.length;
    expect(n / 600).toBeLessThan(0.13);
    expect(desgasteCombate(pj({}, { items: [] }), 'z').events[0].text).toMatch(/aguantan/);
  });
  it('la herramienta «Prendas rotas» está en el panel del DM', () => {
    const v = fs.readFileSync('src/views/campaigns.js', 'utf8');
    expect(v).toContain("tool('prendas', '🧵', 'Prendas rotas')");
    expect(v).toContain('desgasteCombate(c, semilla)');
  });
});

describe('pasar al inventario', () => {
  it('una prenda Grande con propiedad de la Torre llega con su talla y su efecto', () => {
    const id = prendaId({ patron: 'capa-viaje', prop: 'polar', talla: 'grande' });
    const c = pj({ sastreria: { [`${id}|buena`]: 1 } });
    const it = pasarAlInventario(c, { oficio: 'sastreria', def: DEF, recurso: id, calidad: 'buena', n: 1 }).character.equipment.items.at(-1);
    expect(it.name).toBe('Capa de viaje (Buena · Polar · Grande)');
    expect(it.costura).toEqual({ patron: 'capa-viaje', calidad: 'buena', prop: 'polar', talla: 'grande' });
    expect(it.effects).toEqual([{ type: 'resistencia', value: 'frio' }]);
    expect(it.notes).toMatch(/Talla grande/);
  });
});
