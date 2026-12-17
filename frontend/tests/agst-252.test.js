// AgSt 2.52: tiradas de los oficios que cambian aunque la hora no avance,
// muebles de la Carpintería (efectos, casillas y colocarlos en la Alianza) y
// encargos de clientes de la Carpintería.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CARP as C, obraId, itemDe } from '../src/domain/oficios/carpinteria/datos.js';
import { casillasMueble, efectoMueble, bonoMueble, mueblesDe, normalizarMueblesColocados, patronMueble } from '../src/domain/oficios/carpinteria/muebles.js';
import { normalizarCarpinteria } from '../src/domain/oficios/carpinteria/estado.js';
import { perfilCarpintero } from '../src/domain/oficios/carpinteria/perfil.js';
import { ofertasDelDia, aceptar, entregar, obraPara, textoEncargo } from '../src/domain/oficios/carpinteria/encargos.js';
import { normalizarOficios } from '../src/domain/oficios/core/estado.js';
import { perfilSastre } from '../src/domain/oficios/sastreria/perfil.js';
import { normalizarSastreria } from '../src/domain/oficios/sastreria/estado.js';
import { CONTENEDORES } from '../src/domain/alianzas/casillas.js';
import { createCharacter, createItem } from '../src/domain/schema.js';
import { computeSheet } from '../src/domain/rules.js';
import { allianceApi } from '../src/services/api.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const mueble = (patron, calidad = 'comun') => createItem({ name: patron, quantity: 1, carpinteria: { patron, madera: 'roble', calidad } });

describe('tiradas de los oficios', () => {
  it('la semilla lleva la marca de la última actividad guardada', () => {
    expect(read('../src/views/oficios/faena/pantalla.js')).toMatch(/\$\{j\.horas\}:\$\{app\.marcaTirada\(\)\}:\$\{z\.id\}/);
    for (const f of ['mineria', 'pesca', 'agricultura', 'caza']) expect(read(`../src/views/oficios/${f}/pantalla.js`), f).toMatch(/app\.marcaTirada\(\)/);
    expect(read('../src/views/oficios/index.js')).toMatch(/app\.marcaTirada = \(\) => app\.state\.character\?\.oficios\?\.historial\?\.\[0\]\?\.id/);
  });
});

describe('muebles', () => {
  it('casillas con la calidad y su efecto', () => {
    expect(casillasMueble('cofre')).toEqual({ objetos: 10, armas: 2 });
    expect(casillasMueble('armario', 'maestra')).toEqual({ objetos: 31, armas: 4 });
    expect(casillasMueble('cama')).toEqual({ objetos: 0, armas: 0 });
    expect(efectoMueble('baul', 'buena')).toMatch(/22 objetos y 4 armas/);
    expect(efectoMueble('cama')).toMatch(/descanso largo/);
    expect(patronMueble('clava')).toBeNull();
    expect(itemDe(obraId({ patron: 'estanteria', madera: 'roble' }), 'excelente').notes).toMatch(/16 objetos/);
  });
  it('el banco de trabajo da +1 a los oficios de taller (en el inventario o colocado)', () => {
    const c = createCharacter();
    c.abilities = { ...c.abilities, destreza: 14 };
    const sinBanco = perfilCarpintero(c, computeSheet(c), normalizarCarpinteria({})).B;
    c.equipment.items.push(mueble('banco-tal'));
    expect(bonoMueble(c, 'carpinteria')).toBe(1);
    expect(bonoMueble(c, 'mineria')).toBe(0);
    expect(perfilCarpintero(c, computeSheet(c), normalizarCarpinteria({})).B).toBe(sinBanco + 1);
    const c2 = createCharacter();
    c2.oficios = normalizarOficios({ muebles: [{ patron: 'banco-tal', calidad: 'buena', containerId: 'abc123', allianceId: 'xy12ab' }, { patron: 'clava' }] });
    expect(c2.oficios.muebles).toHaveLength(1);
    expect(mueblesDe(c2)).toEqual([{ patron: 'banco-tal', calidad: 'buena' }]);
    expect(perfilSastre(c2, computeSheet(c2), normalizarSastreria({})).B).toBe(perfilSastre(createCharacter(), computeSheet(createCharacter()), normalizarSastreria({})).B + 1);
    // El escritorio, al Investigador y a la Ciclotecnia.
    const c3 = createCharacter();
    c3.equipment.items.push(mueble('escritorio'));
    expect(bonoMueble(c3, 'investigador')).toBe(1);
    expect(bonoMueble(c3, 'carpinteria')).toBe(0);
    expect(normalizarMueblesColocados('x')).toEqual([]);
  });
  it('en la Alianza: un tipo de inventario propio, que el DM no crea a mano', () => {
    expect(CONTENEDORES.mueble.soloMueble).toBe(true);
    expect(typeof allianceApi.furniturePlace).toBe('function');
    expect(typeof allianceApi.furnitureRemove).toBe('function');
  });
  it('el servidor calcula las mismas casillas y conoce los mismos muebles', () => {
    const sql = read('../../supabase/migrations/20261218000000_muebles.sql');
    expect(sql).toMatch(/check \(kind in \('sede','casa','carreta','almacen','granero','herreria','otro','mueble'\)\)/);
    const lista = /array\[([^\]]+)\]/.exec(sql)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(lista.sort()).toEqual(C.patrones.filter((p) => p.mueble).map((p) => p.id).sort());
    for (const p of C.patrones.filter((x) => x.cap)) {
      expect(sql, p.id).toMatch(new RegExp(`when '${p.id}' then items := ${p.cap} \\+ extra; weapons := ${p.armas};`));
    }
    for (const [cal, n] of Object.entries(C.muebles.extra).filter(([, n]) => n)) expect(sql).toMatch(new RegExp(`when '${cal}' then ${n}`));
    expect(sql).toMatch(/'kind', c\.kind, 'mueble', c\.mueble,/);
    expect(sql).toMatch(/perform agarias\.fail\('not_empty'\)/);
  });
});

describe('encargos de la Carpintería', () => {
  const patrones = C.patrones.filter((p) => p.maestria === 0);
  it('las ofertas del día no cambian en el día; se aceptan y se entregan', () => {
    const o1 = ofertasDelDia({ seed: 'pj', dia: 4, patrones, estado: {} });
    expect(o1).toEqual(ofertasDelDia({ seed: 'pj', dia: 4, patrones, estado: {} }));
    expect(o1).toHaveLength(C.encargos.ofertas);
    const oferta = { ...o1[0], patron: 'cofre', calidad: 'comun', acabado: undefined };
    delete oferta.acabado;
    const a = aceptar(normalizarCarpinteria({}), oferta, 4);
    expect(textoEncargo(oferta)).toMatch(/^Cofre, al menos común/);
    const c = createCharacter();
    c.oficios = { bolsas: { carpinteria: { contenido: { 'cofre-roble-x|buena': 1 } } } };
    expect(obraPara(c, oferta)).toMatchObject({ recurso: 'cofre-roble-x', calidad: 'buena' });
    const r = entregar(c, a.estado, oferta.id, 5);
    expect(r.pagoCp).toBe(Math.round(oferta.pagoCp * 1.2));
    expect(r.estado.encargos).toHaveLength(0);
    expect(entregar(c, a.estado, oferta.id, oferta.hasta + 1).error).toMatch(/venció/);
    expect(normalizarCarpinteria(a.estado).encargos).toHaveLength(1);
  });
});
