/**
 * Maestros en el Gremio de Lord 100 (AgSt 1.59): aprender una profesión.
 *
 *   - Cobra por enseñar → se paga en el Gremio y se aprende en el acto.
 *   - Pide algo a cambio / quiere ver una obra / sólo con permiso del DM →
 *     el jugador deja una solicitud y el DM la aprueba (o la rechaza).
 *
 * Los datos y las reglas de acceso están en domain/oficios/core/maestros.js.
 */
import { cloneWorld, addShopCash } from './state.js';
import { pay, coinsInCp, formatCp } from '../money.js';
import { guildOfShop, atGuild } from './guild.js';
import { progressOf } from './floors.js';
import { maestrosDePiso, maestroPorId, accesoInnato, acceso } from '../oficios/core/maestros.js';
import { SABERES, saberDe, precioSaber, saberesConocidos } from '../oficios/forja/saberes.js';
import { rangoForja } from '../oficios/forja/perfil.js';
import { origenDe } from '../oficios/core/origen.js';
import { maestriaDe } from '../oficios/core/maestria.js';
import { computeSheet } from '../rules.js';
import { RECETAS, recetaDe } from '../oficios/alquimia/datos.js';
import { perfilAlquimia } from '../oficios/alquimia/perfil.js';
import { alcanzaReceta, precioReceta } from '../oficios/alquimia/ensenanza.js';
import { alquimiaMundo, registrarRecetaMaestro } from './alquimia-dm.js';
import { RANGOS } from '../oficios/core/maestria.js';

function ensure(w) {
  w.maestros ??= {};
  w.maestros.aprendidos ??= {};
  w.maestros.permisos ??= {};
  w.maestros.saberes ??= {};
  w.maestros.solicitudes = Array.isArray(w.maestros.solicitudes) ? w.maestros.solicitudes : [];
  return w.maestros;
}

const aprendidoDe = (world, charId, profesion) => world.maestros?.aprendidos?.[charId]?.[profesion] ?? null;

/** Lo que muestra la pestaña «Maestros» del Gremio de un piso. */
export function maestrosView(world, ctx, { shopId, charId, character, isDm }) {
  const g = guildOfShop(ctx, shopId);
  if (!g) return null;
  const prog = progressOf(world);
  const alcanzado = prog.enabled ? prog.current : 99;
  const pendientes = (world.maestros?.solicitudes ?? []).filter((s) => s.estado === 'pendiente');
  const forja = character && charId ? forjaDelPj(world, character, charId) : null;
  const alq = character && charId ? alquimiaDelPj(world, character, charId) : null;
  const lista = maestrosDePiso(g.floor).map((m) => ({
    ...m,
    aprendido: charId && !m.recetas && !m.lore ? Boolean(aprendidoDe(world, charId, m.profesion)) : false,
    innato: character && !m.recetas && !m.lore ? Boolean(accesoInnato(character, m.profesion)) : false,
    solicitud: charId ? pendientes.find((s) => s.charId === charId && s.maestroId === m.id && !s.saber && !s.receta) ?? null : null,
    // Alquimista (1.85): recetas que enseña, una por una.
    ensenaRecetas: m.recetas ? recetasQueEnsena(m, g.floor).map((r) => ({
      ...r,
      sabe: alq ? alq.conocidas.has(r.id) : false,
      alcance: alq ? alcanzaReceta(alq.pj, r) : false,
      solicitud: charId ? pendientes.find((x) => x.charId === charId && x.maestroId === m.id && x.receta === r.id) ?? null : null,
    })) : [],
    // Fase 2 de la Forja: los saberes que enseña un maestro de forja.
    saberes: m.profesion === 'forja' && m.ensena ? saberesQueEnsena(m, g.floor).map((sb) => ({
      ...sb,
      sabe: forja ? forja.conocidos.has(sb.id) : false,
      alcance: forja ? forja.rango.indice >= sb.rango - 1 : false,
      solicitud: charId ? pendientes.find((x) => x.charId === charId && x.maestroId === m.id && x.saber === sb.id) ?? null : null,
    })) : [],
  }));
  return {
    floor: g.floor,
    alcanzado,
    lista,
    aprendidos: charId ? world.maestros?.aprendidos?.[charId] ?? {} : {},
    forja: forja ? { rango: forja.rango, acceso: forja.acceso, conocidos: [...forja.conocidos] } : null,
    alquimia: alq ? { rango: alq.pj.rango } : null,
    solicitudes: isDm ? pendientes : pendientes.filter((s) => s.charId === charId),
  };
}

/** Saberes de forja que enseña un maestro: los de su rango o menos (los de Novato no se enseñan: se saben). */
export function saberesQueEnsena(m, piso) {
  const tope = m.rangoInfo.indice;
  return SABERES.filter((sb) => sb.rango >= 1 && sb.rango <= tope).map((sb) => ({ ...sb, precio: m.condicion === 'pago' ? precioSaber(sb.id, piso) : 0 }));
}

/** Recetas que enseña un maestro alquimista: las no iniciales de su rango o menos. */
export function recetasQueEnsena(m, piso) {
  const tope = m.rangoInfo.indice;
  return RECETAS.filter((r) => !r.inicial && r.rango <= tope).map((r) => ({ ...r, rangoNombre: RANGOS[r.rango]?.nombre ?? '', precio: m.condicion === 'pago' ? precioReceta(r, piso) : 0 }));
}

/** Rango y recetas del Alquimista, vistos desde el mercado. */
function alquimiaDelPj(world, character, charId) {
  const pj = perfilAlquimia(character, computeSheet(character), { mundo: alquimiaMundo(world), charId });
  return { pj, conocidas: new Set(pj.recetas.map((r) => r.id)) };
}

function comprobarReceta(world, ctx, { shopId, maestroId, recetaId, charId, character, here }) {
  if (!charId || !character) return { error: 'Elige un personaje.' };
  const g = guildOfShop(ctx, shopId);
  if (!g) return { error: 'Aquí no hay un Gremio.' };
  const closed = atGuild(world, ctx, g, here);
  if (closed) return { error: closed };
  const m = maestroPorId(maestroId);
  if (!m || m.piso !== g.floor) return { error: 'Ese maestro no está en el Gremio de este piso.' };
  const r = m.recetas ? recetasQueEnsena(m, g.floor).find((x) => x.id === recetaId) : null;
  if (!r) return { error: `${m.nombre} no enseña esa receta.` };
  const alq = alquimiaDelPj(world, character, charId);
  if (alq.conocidas.has(r.id)) return { error: `Ya sabes «${r.nombre}».` };
  if (!alcanzaReceta(alq.pj, r)) return { error: `«${r.nombre}» es de ${r.rangoNombre}: todavía te queda grande (eres ${alq.pj.rango.nombre} en alquimia).` };
  return { g, m, r };
}

/** Aprender una receta pagando: va a la ficha. */
export function aprenderRecetaPagando(world, ctx, { shopId, maestroId, recetaId, charId, character, here = undefined }) {
  const c = comprobarReceta(world, ctx, { shopId, maestroId, recetaId, charId, character, here });
  if (c.error) return c;
  const { m, r } = c;
  if (m.condicion !== 'pago') return { error: `${m.nombre} no enseña por dinero.` };
  const paid = pay(character.equipment.coins, r.precio);
  if (!paid.ok) return { error: `Aprender «${r.nombre}» cuesta ${formatCp(r.precio)} y tienes ${formatCp(coinsInCp(character.equipment.coins))}.` };
  const w = cloneWorld(world);
  addShopCash(w, shopId, r.precio);
  const next = structuredClone(character);
  next.equipment.coins = paid.coins;
  next.oficios ??= {};
  next.oficios.estado ??= {};
  const e = next.oficios.estado.alquimia ?? {};
  next.oficios.estado.alquimia = { ...e, recetas: [...new Set([...(Array.isArray(e.recetas) ? e.recetas : []), r.id])] };
  return { world: w, character: next, message: `${m.nombre} te enseña «${r.nombre}».` };
}

/** Pedir una receta a un maestro alquimista que no cobra (favor u obra): decide el DM. */
export function solicitarReceta(world, ctx, { shopId, maestroId, recetaId, charId, charName, character, nota = '', here = undefined }) {
  const c = comprobarReceta(world, ctx, { shopId, maestroId, recetaId, charId, character, here });
  if (c.error) return c;
  const { m, r } = c;
  if (m.condicion === 'pago') return { error: `${m.nombre} cobra por enseñar: paga la lección.` };
  if ((world.maestros?.solicitudes ?? []).some((x) => x.estado === 'pendiente' && x.charId === charId && x.maestroId === m.id && x.receta === r.id)) return { error: 'Ya se lo pediste: espera a que el DM decida.' };
  const w = cloneWorld(world);
  const M = ensure(w);
  M.solicitudes.push({
    id: `${m.id}-${charId}-${r.id}-${w.day}-${M.solicitudes.length}`,
    charId, charName: String(charName ?? '').slice(0, 80), maestroId: m.id, maestro: m.nombre, profesion: 'alquimia', receta: r.id,
    condicion: m.condicion, texto: `Receta: ${r.nombre}. ${m.favor ?? m.obra ?? ''}`.trim(), nota: String(nota ?? '').slice(0, 300), dia: w.day, estado: 'pendiente',
  });
  M.solicitudes = M.solicitudes.slice(-100);
  return { world: w, message: `Pides a ${m.nombre} que te enseñe «${r.nombre}». Decide el DM.` };
}

/** Rango, acceso y saberes de forja del PJ, vistos desde el mercado. */
function forjaDelPj(world, character, charId) {
  const sheet = computeSheet(character);
  const rango = rangoForja(character, sheet, { maestros: world.maestros, charId });
  const acc = acceso({ character, charId, oficio: 'forja', torre: world.mode === 'torre', maestros: world.maestros, origen: origenDe(character, sheet, 'forja'), xp: maestriaDe(character, 'forja').xp });
  return { rango, acceso: acc, conocidos: saberesConocidos(character, { rangoIndice: rango.indice, maestros: world.maestros, charId }) };
}

function comprobarSaber(world, ctx, { shopId, maestroId, saberId, charId, character, here }) {
  if (!charId || !character) return { error: 'Elige un personaje.' };
  const g = guildOfShop(ctx, shopId);
  if (!g) return { error: 'Aquí no hay un Gremio.' };
  const closed = atGuild(world, ctx, g, here);
  if (closed) return { error: closed };
  const m = maestroPorId(maestroId);
  if (!m || m.piso !== g.floor) return { error: 'Ese maestro no está en el Gremio de este piso.' };
  const sb = saberesQueEnsena(m, g.floor).find((x) => x.id === saberId);
  if (m.profesion !== 'forja' || !m.ensena || !sb) return { error: `${m.nombre} no enseña eso.` };
  const pj = forjaDelPj(world, character, charId);
  if (!pj.acceso.ok) return { error: 'Primero tienes que aprender Herrería (pídeselo a un maestro de forja).' };
  if (pj.conocidos.has(sb.id)) return { error: `Ya sabes «${sb.nombre}».` };
  if (pj.rango.indice < sb.rango - 1) return { error: `«${sb.nombre}» es de ${sb.rangoNombre}: todavía te queda grande (eres ${pj.rango.nombre}).` };
  return { g, m, sb };
}

function registrarSaber(w, { charId, m, saberId }) {
  const M = ensure(w);
  M.saberes[charId] ??= {};
  M.saberes[charId][saberId] = { maestro: m.id, nombre: m.nombre, dia: w.day };
}

/** Aprender un saber de forja pagando. Cambia el mercado y la ficha (monedas). */
export function aprenderSaberPagando(world, ctx, { shopId, maestroId, saberId, charId, character, here = undefined }) {
  const c = comprobarSaber(world, ctx, { shopId, maestroId, saberId, charId, character, here });
  if (c.error) return c;
  const { m, sb } = c;
  if (m.condicion !== 'pago') return { error: `${m.nombre} no enseña por dinero.` };
  const paid = pay(character.equipment.coins, sb.precio);
  if (!paid.ok) return { error: `Aprender «${sb.nombre}» cuesta ${formatCp(sb.precio)} y tienes ${formatCp(coinsInCp(character.equipment.coins))}.` };
  const w = cloneWorld(world);
  registrarSaber(w, { charId, m, saberId: sb.id });
  addShopCash(w, shopId, sb.precio);
  const next = structuredClone(character);
  next.equipment.coins = paid.coins;
  return { world: w, character: next, message: `${m.nombre} te enseña «${sb.nombre}».` };
}

/** Pedir un saber a un maestro que no cobra (favor, obra o permiso del DM). */
export function solicitarSaber(world, ctx, { shopId, maestroId, saberId, charId, charName, character, nota = '', here = undefined }) {
  const c = comprobarSaber(world, ctx, { shopId, maestroId, saberId, charId, character, here });
  if (c.error) return c;
  const { m, sb } = c;
  if (m.condicion === 'pago') return { error: `${m.nombre} cobra por enseñar: paga la lección.` };
  if ((world.maestros?.solicitudes ?? []).some((x) => x.estado === 'pendiente' && x.charId === charId && x.maestroId === m.id && x.saber === sb.id)) return { error: 'Ya se lo pediste: espera a que el DM decida.' };
  const w = cloneWorld(world);
  const M = ensure(w);
  M.solicitudes.push({
    id: `${m.id}-${charId}-${sb.id}-${w.day}-${M.solicitudes.length}`,
    charId, charName: String(charName ?? '').slice(0, 80), maestroId: m.id, maestro: m.nombre, profesion: m.profesion, saber: sb.id,
    condicion: m.condicion, texto: `Saber: ${sb.nombre}. ${m.favor ?? m.obra ?? ''}`.trim(), nota: String(nota ?? '').slice(0, 300), dia: w.day, estado: 'pendiente',
  });
  M.solicitudes = M.solicitudes.slice(-100);
  return { world: w, message: `Pides a ${m.nombre} que te enseñe «${sb.nombre}». Decide el DM.` };
}

function comprobar(world, ctx, { shopId, maestroId, charId, here }) {
  if (!charId) return { error: 'Elige un personaje.' };
  const g = guildOfShop(ctx, shopId);
  if (!g) return { error: 'Aquí no hay un Gremio.' };
  const closed = atGuild(world, ctx, g, here);
  if (closed) return { error: closed };
  const m = maestroPorId(maestroId);
  if (!m || m.piso !== g.floor) return { error: 'Ese maestro no está en el Gremio de este piso.' };
  if (!m.ensena) return { error: `${m.nombre} es ${m.rangoInfo.nombre}: todavía no puede enseñar nada.` };
  if (m.recetas) return { error: 'La alquimia no necesita maestro: pídele una receta concreta.' };
  if (m.lore) return { error: `${m.prof.nombre} no necesita maestro: ${m.nombre} sólo te cuenta los secretos del oficio.` };
  if (aprendidoDe(world, charId, m.profesion)) return { error: `Ya aprendiste ${m.prof.nombre}.` };
  return { g, m };
}

function registrar(w, { charId, m }) {
  const M = ensure(w);
  M.aprendidos[charId] ??= {};
  M.aprendidos[charId][m.profesion] = { maestro: m.id, nombre: m.nombre, dia: w.day };
}

/** Aprender pagando (maestros que cobran). Cambia el mercado y la ficha. */
export function aprenderPagando(world, ctx, { shopId, maestroId, charId, character, here = undefined }) {
  const c = comprobar(world, ctx, { shopId, maestroId, charId, here });
  if (c.error) return c;
  const { m } = c;
  if (m.condicion !== 'pago') return { error: `${m.nombre} no enseña por dinero.` };
  if (!character) return { error: 'Elige un personaje.' };
  const paid = pay(character.equipment.coins, m.precio);
  if (!paid.ok) return { error: `La enseñanza cuesta ${formatCp(m.precio)} y tienes ${formatCp(coinsInCp(character.equipment.coins))}.` };
  const w = cloneWorld(world);
  registrar(w, { charId, m });
  addShopCash(w, shopId, m.precio);
  const next = structuredClone(character);
  next.equipment.coins = paid.coins;
  return { world: w, character: next, message: `${m.nombre} te enseña ${m.prof.nombre}. Ya puedes trabajar en ese oficio.` };
}

/** Pedir a un maestro que te enseñe (favor, obra o permiso del DM): queda pendiente para el DM. */
export function solicitar(world, ctx, { shopId, maestroId, charId, charName, nota = '', here = undefined }) {
  const c = comprobar(world, ctx, { shopId, maestroId, charId, here });
  if (c.error) return c;
  const { m } = c;
  if (m.condicion === 'pago') return { error: `${m.nombre} cobra por enseñar: paga la matrícula.` };
  if ((world.maestros?.solicitudes ?? []).some((s) => s.estado === 'pendiente' && s.charId === charId && s.maestroId === m.id)) return { error: 'Ya tienes una solicitud pendiente con este maestro.' };
  const w = cloneWorld(world);
  const M = ensure(w);
  M.solicitudes.push({
    id: `${m.id}-${charId}-${w.day}-${M.solicitudes.length}`,
    charId, charName: String(charName ?? '').slice(0, 80), maestroId: m.id, maestro: m.nombre, profesion: m.profesion,
    condicion: m.condicion, texto: m.favor ?? m.obra ?? '', nota: String(nota ?? '').slice(0, 300), dia: w.day, estado: 'pendiente',
  });
  M.solicitudes = M.solicitudes.slice(-100);
  return { world: w, message: m.condicion === 'dm' ? `Pides a ${m.nombre} que te tome de aprendiz. Decide el DM.` : `Le cuentas a ${m.nombre} lo que hiciste. El DM confirmará si cumple.` };
}

/** El DM aprueba o rechaza una solicitud (aprobar = el maestro enseña). */
export function resolverSolicitud(world, { id, aprobar, isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide si un maestro acepta un aprendiz.' };
  const s = (world.maestros?.solicitudes ?? []).find((x) => x.id === id);
  if (!s || s.estado !== 'pendiente') return { error: 'Esa solicitud ya no está pendiente.' };
  const m = maestroPorId(s.maestroId);
  const w = cloneWorld(world);
  const M = ensure(w);
  const t = M.solicitudes.find((x) => x.id === id);
  t.estado = aprobar ? 'aprobada' : 'rechazada';
  t.resuelta = w.day;
  if (aprobar && m && s.receta) registrarRecetaMaestro(w, { charId: s.charId, recetaId: s.receta, maestro: m });
  else if (aprobar && m && s.saber && saberDe(s.saber)) registrarSaber(w, { charId: s.charId, m, saberId: s.saber });
  else if (aprobar && m) registrar(w, { charId: s.charId, m });
  const que = s.receta ? `«${recetaDe(s.receta)?.nombre ?? s.receta}»` : s.saber ? `«${saberDe(s.saber)?.nombre ?? s.saber}»` : m?.prof?.nombre ?? s.profesion;
  return { world: w, message: aprobar ? `${s.maestro} enseña ${que} a ${s.charName || 'el personaje'}.` : `${s.maestro} rechaza a ${s.charName || 'el personaje'}.` };
}

/** El DM retira una profesión aprendida (por si se concedió por error). */
export function olvidar(world, { charId, profesion, isDm }) {
  if (!isDm) return { error: 'Sólo el DM puede hacerlo.' };
  if (!aprendidoDe(world, charId, profesion)) return { error: 'No la tenía aprendida.' };
  const w = cloneWorld(world);
  delete ensure(w).aprendidos[charId][profesion];
  return { world: w, message: 'Profesión retirada.' };
}
