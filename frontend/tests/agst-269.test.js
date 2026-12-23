// AgSt 2.69: partes y borrado de sesiones, Misiones con privacidad en el
// servidor, grupos fuera de Terrenos → Alianzas, CA calculada, detalle de
// armas y conjuros preparados en el analizador del grupo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { computeSheet } from '../src/domain/rules.js';
import { parseDocument } from '../src/domain/validation.js';
import { createCharacter, createDocument } from '../src/domain/schema.js';
import { caCalculada, leerCa, piezaDe } from '../src/domain/armadura.js';
import { normalizarDetalle, danoDetalle, detalleDesdeTexto, faltaEnArma } from '../src/domain/arma-detalle.js';
import { perfilPj, conjurosActivos } from '../src/domain/enemigos/perfil.js';
import { validarMision, objetivosDeTexto, textoDeObjetivos, porCategoria, progreso } from '../src/domain/misiones.js';
import { createCampaignApi } from '../src/services/api.js';
import { loadSpells } from '../src/data/index.js';

const root = path.resolve(__dirname, '..', '..');
const sql = readFileSync(path.join(root, 'supabase/migrations/20261223000000_misiones_partes.sql'), 'utf8');

function pj({ clase = 'guerrero', nivel = 5, des = 14, con = 14, sab = 10, ca = 10, items = [], armas = [] } = {}) {
  const c = createCharacter();
  c.identity.name = 'PJ';
  c.levels = Array.from({ length: nivel }, () => ({ classKey: clase }));
  c.abilities = { ...c.abilities, destreza: des, constitucion: con, sabiduria: sab };
  c.combat.armorClass = ca;
  c.equipment.items = items;
  c.equipment.weapons = armas;
  return c;
}
const item = (ref, name, extra = {}) => ({ name, quantity: 1, notes: '', ref, equipped: true, ...extra });
const ca = (c) => caCalculada(c, computeSheet(c));

describe('CA calculada', () => {
  it('lee las fórmulas del catálogo', () => {
    expect(leerCa('14 + Des (máx. 2)')).toEqual({ tipo: 'armadura', base: 14, des: true, maxDes: 2 });
    expect(leerCa('+2')).toEqual({ tipo: 'escudo', bono: 2 });
    expect(piezaDe(item('escudo', 'Escudo de hierro'))).toMatchObject({ tipo: 'escudo', bono: 2 });
    expect(piezaDe({ name: 'Cota rara', quantity: 1, notes: 'CA: 15 + Des (máx. 2)' })).toMatchObject({ tipo: 'intermedia', base: 15, maxDes: 2 });
  });

  it('sin armadura usa 10 + DES, nunca 8 + DES', () => {
    expect(ca(pj({ des: 16 })).valor).toBe(13);
  });

  it('armadura intermedia con máximo de DES, pesada sin DES, y escudo', () => {
    expect(ca(pj({ des: 18, items: [item('cota-escamas', 'Cota de escamas')] })).valor).toBe(16);
    const r = ca(pj({ des: 18, items: [item('armadura-placas', 'Armadura de placas'), item('escudo', 'Escudo de hierro')] }));
    expect(r.valor).toBe(20);
    expect(r.armadura).toEqual({ nombre: 'Armadura de placas', tipo: 'pesada' });
  });

  it('Bárbaro: 10 + DES + CON y admite escudo; Monje: 10 + DES + SAB sin escudo', () => {
    expect(ca(pj({ clase: 'barbaro', des: 14, con: 16 })).valor).toBe(15);
    expect(ca(pj({ clase: 'barbaro', des: 14, con: 16, items: [item('escudo', 'Escudo de hierro')] })).valor).toBe(17);
    expect(ca(pj({ clase: 'monje', des: 16, sab: 16 })).valor).toBe(16);
    const conEscudo = ca(pj({ clase: 'monje', des: 16, sab: 16, items: [item('escudo-madera', 'Escudo de madera')] }));
    expect(conEscudo.valor).toBe(16);
    expect(conEscudo.avisos.join(' ')).toMatch(/no lo admite/);
  });

  it('con armadura no cuenta la Defensa sin armadura; dos armaduras → una; sin equipar → aviso', () => {
    expect(ca(pj({ clase: 'barbaro', des: 14, con: 20, items: [item('armadura-cuero', 'Armadura de cuero')] })).valor).toBe(13);
    expect(ca(pj({ items: [item('armadura-cuero', 'Cuero'), item('coraza', 'Coraza')] })).avisos.join(' ')).toMatch(/2 armaduras/);
    expect(ca(pj({ items: [item('coraza', 'Coraza', { equipped: false })] })).avisos.join(' ')).toMatch(/no está marcada como equipada/);
  });
});

describe('detalle de armas', () => {
  it('se normaliza y sobrevive al guardar', () => {
    const c = pj({ armas: [{ name: 'Pistola', attackBonus: '+5', damage: '1d10', detalle: { tipo: 'fuego', dados: { n: 1, cara: 10 }, bonoDano: 3, tipoDano: 'perforante', extras: [{ n: 2, cara: 6, frecuencia: 'turno', condicion: 'con ventaja' }, { n: 1, cara: 4, frecuencia: 'nada' }], fuego: { alcance: 30, alcanceMax: 90, cargador: 6, recarga: 'adicional' } } }] });
    const back = parseDocument(JSON.parse(JSON.stringify(createDocument(c)))).character.equipment.weapons[0].detalle;
    expect(back.fuego).toMatchObject({ alcance: 30, alcanceMax: 90, cargador: 6, recarga: 'adicional' });
    expect(back.extras[1].frecuencia).toBe('condicion');
    expect(normalizarDetalle('x')).toBeNull();
    expect(normalizarDetalle({ tipo: 'cac', dados: { n: 1, cara: 7 } }).dados.cara).toBe(8);
  });

  it('sólo los extras «en cada impacto» suman siempre; los demás son potencial', () => {
    const w = { detalle: normalizarDetalle({ tipo: 'cac', dados: { n: 1, cara: 8 }, bonoDano: 3, tipoDano: 'cortante', extras: [{ n: 1, cara: 6, frecuencia: 'siempre', tipoDano: 'fuego' }, { n: 3, cara: 6, frecuencia: 'turno' }] }) };
    const d = danoDetalle(w);
    expect(d.porImpacto).toBe(4.5 + 3 + 3.5);
    expect(d.potencial).toBe(10.5);
    expect(d.tipos).toEqual(['cortante', 'fuego']);
  });

  it('sale del texto y dice qué falta', () => {
    expect(detalleDesdeTexto({ name: 'Espada', damage: '2d6+4 cortante' })).toMatchObject({ dados: { n: 2, cara: 6 }, bonoDano: 4, tipoDano: 'cortante', tipo: 'cac' });
    expect(detalleDesdeTexto({ name: 'Rifle de chispa', damage: '1d12' }).tipo).toBe('fuego');
    expect(faltaEnArma({ name: 'Algo', attackBonus: '', damage: '' })).toEqual(['daño', 'bonificador de ataque']);
  });
});

describe('analizador: armas, CA y conjuros', () => {
  it('el detalle manda y no se cuenta dos veces', () => {
    const texto = perfilPj(pj({ ca: 16, armas: [{ name: 'Hacha', attackBonus: '+6', damage: '1d12+3' }] }));
    const det = perfilPj(pj({ ca: 16, armas: [{ name: 'Hacha', attackBonus: '+6', damage: '1d12+3', detalle: { tipo: 'cac', dados: { n: 1, cara: 12 }, bonoDano: 3, extras: [{ n: 2, cara: 6, frecuencia: 'turno' }] } }] }));
    expect(det.mejorArma.dano).toBe(texto.mejorArma.dano);
    expect(det.mejorArma.potencial).toBe(7);
    expect(det.dimensiones.ofensiva.confianza).toBe('alta');
  });

  it('distingue sin armas, sólo conjuros y armas a medio cargar', async () => {
    const spells = await loadSpells();
    const sinArmas = perfilPj(pj({ ca: 16 }));
    expect(sinArmas.incompleto.map((x) => x.tipo)).toEqual(['sin_armas']);
    expect(sinArmas.incompleto[0].texto).toMatch(/Personajes → Equipo → Armas y ataques/);
    const truco = Object.keys(spells).find((n) => spells[n].nivel === 'Truco' && spells[n].tipo?.includes('Daño') && /\dd\d/.test(String(spells[n].ataque ?? '') + spells[n].descripcion));
    const mago = pj({ clase: 'mago', ca: 12 });
    mago.spells.known = [truco];
    const pm = perfilPj(mago, { spells });
    expect(pm.incompleto).toEqual([]);
    expect(pm.atacaConConjuros).toBe(true);
    const medio = perfilPj(pj({ ca: 16, armas: [{ name: 'Daga', attackBonus: '+4', damage: '' }] }));
    expect(medio.incompleto[0]).toMatchObject({ tipo: 'datos' });
    expect(medio.incompleto[0].texto).toMatch(/«Daga» \(falta daño\)/);
  });

  it('la CA: usa la escrita, avisa si no coincide y si falta usa la calculada', () => {
    const igual = perfilPj(pj({ ca: 16, des: 14, items: [item('cota-mallas', 'Cota de mallas')] }));
    expect(igual.dimensiones.defensiva.confianza).toBe('alta');
    const distinta = perfilPj(pj({ ca: 19, items: [item('cota-mallas', 'Cota de mallas')] }));
    expect(distinta.ca).toBe(19);
    expect(distinta.avisos.join(' ')).toMatch(/no coincide con la calculada \(16/);
    const falta = perfilPj(pj({ clase: 'monje', ca: 0, des: 16, sab: 14 }));
    expect(falta.ca).toBe(15);
  });

  it('quien prepara sólo cuenta lo preparado; avisa si no preparó nada y lista lo que no preparó', async () => {
    const spells = await loadSpells();
    const nivel1 = Object.keys(spells).filter((n) => spells[n].nivel === '1' || spells[n].nivel === 1 || spells[n].nivel === 'Nivel 1').slice(0, 3);
    const c = pj({ clase: 'clerigo', nivel: 3 });
    c.spells.known = nivel1;
    const s = computeSheet(c);
    const sin = conjurosActivos(c, s, spells);
    expect(sin.sistema).toBe('prepara');
    expect(sin.sinPreparar).toEqual(nivel1);
    expect(sin.avisos.join(' ')).toMatch(/No tiene conjuros preparados/);
    c.spells.prepared = [nivel1[0]];
    const con = conjurosActivos(c, computeSheet(c), spells);
    expect(con.activos).toContain(nivel1[0]);
    expect(con.activos).not.toContain(nivel1[1]);
    expect(con.avisos).toEqual([]);
  });
});

describe('misiones (reglas puras)', () => {
  it('valida categoría y destinatarios del tipo correcto', () => {
    expect(validarMision({ category: 'grupal', title: 'X', targets: [] }).ok).toBe(false);
    expect(validarMision({ category: 'grupal', title: 'X', targets: [{ kind: 'pc', id: 'a' }] }).ok).toBe(false);
    const ok = validarMision({ category: 'grupal', title: '  Escoltar   la carreta ', targets: [{ kind: 'grupo', id: 'g1' }, { kind: 'grupo', id: 'g1' }], kind: 'raro' });
    expect(ok.mision).toMatchObject({ title: 'Escoltar la carreta', kind: 'mision', targets: [{ kind: 'grupo', id: 'g1' }] });
    expect(validarMision({ category: 'general', title: 'Y', targets: [{ kind: 'pc', id: 'x' }] }).mision.targets).toEqual([]);
  });

  it('objetivos de texto y progreso', () => {
    const objs = objetivosDeTexto('[x] Llegar al puerto\nHablar con la capitana\n\n');
    expect(objs).toEqual([{ id: 'o1', text: 'Llegar al puerto', done: true }, { id: 'o2', text: 'Hablar con la capitana', done: false }]);
    expect(textoDeObjetivos(objs)).toBe('[x] Llegar al puerto\n[ ] Hablar con la capitana');
    expect(progreso({ objectives: objs })).toEqual({ hechos: 1, total: 2 });
    expect(Object.keys(porCategoria([{ category: 'gremial' }]))).toEqual(['personal', 'grupal', 'gremial', 'general']);
  });
});

describe('servidor: partes, sesiones y privacidad de las misiones', () => {
  it('las RPC nuevas existen en el cliente con sus parámetros', async () => {
    const calls = [];
    const api = createCampaignApi(async (fn, params) => { calls.push([fn, params]); return {}; });
    await api.missionsList('c', 'k');
    await api.missionSave('c', 'dm', { category: 'grupal', title: 'T', targets: [{ kind: 'grupo', id: 'g' }], kind: 'evento' });
    await api.sessionDelete('c', 'dm', 3);
    await api.partUpsert('c', 'dm', { chapterId: 1, title: 'P' });
    await api.sessionUpdate('c', 'dm', 1, { title: 'x' });
    expect(calls.map((c) => c[0])).toEqual(['missions_list', 'mission_save', 'session_delete', 'part_upsert', 'session_update']);
    expect(calls[1][1]).toMatchObject({ kind: 'evento', targets: [{ kind: 'grupo', id: 'g' }] });
    // Sin Partes elegidas no se manda part_id (sirve con el servidor sin la migración).
    expect(calls[4][1]).not.toHaveProperty('part_id');
  });

  it('la migración protege los datos y filtra en el servidor', () => {
    expect(sql).toMatch(/if s\.ended_at is null then perform agarias\.fail\('in_progress'\)/);
    expect(sql).toMatch(/update agarias\.campaign_events e set session_id = null/);
    expect(sql).toMatch(/on delete set null \(part_id\)/);
    expect(sql).toMatch(/is_dm or \(not m\.hidden and/);
    expect(sql).toMatch(/m\.left_at is null/);
    expect(sql).toMatch(/'dmNotes', case when is_dm then m\.dm_notes end/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).not.toMatch(/drop table/i);
  });

  it('las Alianzas de Terrenos ya no muestran grupos; Personajes muestra su fondo', () => {
    const hub = readFileSync(path.join(root, 'frontend/src/views/alianzas-hub.js'), 'utf8');
    const camp = readFileSync(path.join(root, 'frontend/src/views/campaigns.js'), 'utf8');
    expect(hub).toMatch(/modo: 'alianzas'/);
    expect(camp).toMatch(/modo: 'grupos'/);
    expect(camp).toMatch(/id: 'misiones'/);
  });
});
