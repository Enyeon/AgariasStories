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
import { maestrosDePiso, maestroPorId, accesoInnato } from '../oficios/core/maestros.js';

function ensure(w) {
  w.maestros ??= {};
  w.maestros.aprendidos ??= {};
  w.maestros.permisos ??= {};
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
  const lista = maestrosDePiso(g.floor).map((m) => ({
    ...m,
    aprendido: charId ? Boolean(aprendidoDe(world, charId, m.profesion)) : false,
    innato: character ? Boolean(accesoInnato(character, m.profesion)) : false,
    solicitud: charId ? pendientes.find((s) => s.charId === charId && s.maestroId === m.id) ?? null : null,
  }));
  return {
    floor: g.floor,
    alcanzado,
    lista,
    aprendidos: charId ? world.maestros?.aprendidos?.[charId] ?? {} : {},
    solicitudes: isDm ? pendientes : pendientes.filter((s) => s.charId === charId),
  };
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
  if (aprobar && m) registrar(w, { charId: s.charId, m });
  return { world: w, message: aprobar ? `${s.maestro} enseña ${m?.prof?.nombre ?? s.profesion} a ${s.charName || 'el personaje'}.` : `${s.maestro} rechaza a ${s.charName || 'el personaje'}.` };
}

/** El DM retira una profesión aprendida (por si se concedió por error). */
export function olvidar(world, { charId, profesion, isDm }) {
  if (!isDm) return { error: 'Sólo el DM puede hacerlo.' };
  if (!aprendidoDe(world, charId, profesion)) return { error: 'No la tenía aprendida.' };
  const w = cloneWorld(world);
  delete ensure(w).aprendidos[charId][profesion];
  return { world: w, message: 'Profesión retirada.' };
}
