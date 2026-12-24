// PJ de una campaña: resumen público, registro automático y herramientas del DM.
//
// Todo es puro (no toca red ni almacenamiento): recibe personajes y devuelve
// personajes nuevos y los acontecimientos que hay que anotar en el registro.
//
// Privacidad por defecto de lo que se anota solo:
//   - dinero, objetos y compras → «privado» (el jugador dueño y el DM);
//   - nivel, experiencia, muerte y regreso a la vida → «publico».

import { XP_BY_LEVEL } from './constants.js';
import { abilityScores, hitPoints } from './rules.js';
import { coinsInCp, currencyOf, formatCp, pay, receiveCoins, CURRENCIES } from './money.js';
import { createItem } from './schema.js';
import { grantItem, inventoryName } from './shop/inventory.js';
import { ARMAS_FUEGO, MUNICION_DM } from './armas.js';
import { todasLasArmas, todasLasMuniciones, armaDeRef, municionDeRef, refMunicion, nombreMunicion, crearMunicion, textoMunicion, reglasDe } from './armas-fuego.js';
import { crearCelda } from './celdas.js';
import { armaDeInventario, hojaSegura, notaArma } from './homebrew-armas.js';
import { hbDeVehiculo } from './vehiculo-hb.js';
import { normalizarVehiculos, VEH } from './oficios/construccion/vehiculos-estado.js';
import shopData from '../data/shop/items.json';
import { raceName, getClass } from '../data/index.js';

export const VISIBILITY = Object.freeze({
  publico: { label: 'Toda la campaña', icon: '🌍' },
  privado: { label: 'Sólo el jugador y el DM', icon: '🔒' },
  dm: { label: 'Sólo el DM', icon: '🎲' },
});

export const PC_PRIVACY = Object.freeze({
  publico: { label: 'Ficha visible para la campaña', short: 'Ficha pública' },
  resumen: { label: 'Los demás sólo ven el resumen (nivel, clase, estado)', short: 'Sólo resumen' },
  privado: { label: 'Los demás sólo ven el nombre', short: 'Privada' },
});

export const PC_STATE = Object.freeze({
  vivo: { label: 'Vivo', icon: '❤' },
  muerto: { label: 'Muerto', icon: '💀' },
  retirado: { label: 'Retirado', icon: '🏳' },
});

export const EVENT_KINDS = Object.freeze({
  compra: '🛒', venta: '💰', dinero: '🪙', objeto: '🎒', nivel: '⬆', experiencia: '✨', vida: '❤',
  uso: '🧪', descubrimiento: '🔎', capitulo: '📚', muerte: '💀', revivir: '🌅', retiro: '🏳', mision: '📜', recompensa: '🏆', nota: '📝', sesion: '🎬',
  pj: '🧝', miembro: '👤', tienda: '🏪', gremio: '⚔', posada: '🛏', acontecimiento: '📖', oficio: '⚒️', conjuros: '🔮',
});

const MAX_TEXT = 480;
const cut = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);
const plural = (n, word) => `${n > 1 ? `${n}× ` : ''}${word}`;

/** Resumen que ven los demás (sin retrato: el servidor limita su tamaño). */
export function pcSummary(character) {
  const c = character;
  let maxHp = null;
  try { maxHp = hitPoints(c, abilityScores(c)).max || null; } catch { /* ficha incompleta */ }
  const counts = {};
  for (const l of c.levels ?? []) counts[l.classKey] = (counts[l.classKey] ?? 0) + 1;
  return {
    name: String(c.identity?.name ?? '').trim().slice(0, 80) || 'Personaje sin nombre',
    player: String(c.identity?.player ?? '').trim().slice(0, 60),
    race: c.race?.key ? raceName(c.race.key) : '',
    classes: Object.entries(counts).map(([k, n]) => `${getClass(k)?.nombre ?? k} ${n}`).join(' / ').slice(0, 120),
    level: c.levels?.length ?? 0,
    hp: c.combat?.currentHp ?? maxHp,
    maxHp,
  };
}

function itemCounts(character) {
  const out = new Map();
  for (const it of character?.equipment?.items ?? []) {
    const name = String(it?.name ?? '').trim();
    if (!name) continue;
    out.set(name, (out.get(name) ?? 0) + Math.max(1, Math.trunc(Number(it.quantity) || 1)));
  }
  return out;
}

/** Diferencias de inventario por nombre: { added: [[nombre, n]], removed: [[nombre, n]] }. */
export function itemChanges(before, after) {
  const a = itemCounts(before);
  const b = itemCounts(after);
  const added = [];
  const removed = [];
  for (const [name, n] of b) { const d = n - (a.get(name) ?? 0); if (d > 0) added.push([name, d]); }
  for (const [name, n] of a) { const d = n - (b.get(name) ?? 0); if (d > 0) removed.push([name, d]); }
  return { added, removed };
}

const money = (amount, coins) => formatCp(Math.abs(amount), { system: currencyOf(coins) });

/**
 * Acontecimientos que se deducen de comparar dos versiones de la ficha.
 * `skip`: tipos que ya anotó quien hizo el cambio (p. ej. la Tienda anota la
 * compra con el vendedor y el precio; no hace falta repetir «−5 po» y «+cuerda»).
 */
export function diffEvents(before, after, { skip = [], used = [] } = {}) {
  if (!before || !after) return [];
  const out = [];
  const skipping = new Set(skip);
  const lv0 = before.levels?.length ?? 0;
  const lv1 = after.levels?.length ?? 0;
  if (lv1 > lv0 && !skipping.has('nivel')) {
    const cls = getClass(after.levels[lv1 - 1]?.classKey)?.nombre;
    out.push({ kind: 'nivel', text: `Sube a nivel ${lv1}${cls ? ` (${cls})` : ''}.`, visibility: 'publico', data: { from: lv0, to: lv1 } });
  } else if (lv1 < lv0 && !skipping.has('nivel')) {
    out.push({ kind: 'nivel', text: `Pasa de nivel ${lv0} a nivel ${lv1}.`, visibility: 'privado', data: { from: lv0, to: lv1 } });
  }
  const xp = (after.experience ?? 0) - (before.experience ?? 0);
  if (xp !== 0 && !skipping.has('experiencia')) {
    out.push({ kind: 'experiencia', text: `${xp > 0 ? '+' : '−'}${Math.abs(xp)} PX (total ${after.experience}).`, visibility: 'publico', data: { delta: xp } });
  }
  if (!skipping.has('dinero')) {
    const c0 = before.equipment?.coins;
    const c1 = after.equipment?.coins;
    if (currencyOf(c0) !== currencyOf(c1)) {
      out.push({ kind: 'dinero', text: `Cambia sus monedas a ${CURRENCIES[currencyOf(c1)].label}.`, visibility: 'privado' });
    } else {
      const d = coinsInCp(c1) - coinsInCp(c0);
      if (d !== 0) out.push({ kind: 'dinero', text: `${d > 0 ? 'Recibe' : 'Gasta'} ${money(d, c1)}.`, visibility: 'privado', data: { delta: d } });
    }
  }
  if (!skipping.has('objeto')) {
    const changes = itemChanges(before, after);
    // Lo que se gastó con «Usar» ya tiene su propia entrada en el registro.
    const spent = new Map();
    for (const [name, qty] of used) spent.set(name, (spent.get(name) ?? 0) + qty);
    const added = changes.added;
    const removed = changes.removed.map(([n, q]) => [n, q - (spent.get(n) ?? 0)]).filter(([, q]) => q > 0);
    const parts = [];
    if (added.length) parts.push(`Consigue: ${added.map(([n, q]) => plural(q, n)).join(', ')}.`);
    if (removed.length) parts.push(`Ya no tiene: ${removed.map(([n, q]) => plural(q, n)).join(', ')}.`);
    if (parts.length) out.push({ kind: 'objeto', text: cut(parts.join(' ')), visibility: 'privado' });
  }
  return out;
}

// ── Herramientas rápidas del DM ─────────────────────────────────────────────
// Cada una devuelve { character, events } o { error }.

const clone = (c) => structuredClone(c);

export function dmGiveItem(character, { name, quantity = 1, notes = '' }) {
  const clean = String(name ?? '').trim().slice(0, 120);
  const qty = Math.max(1, Math.min(9999, Math.trunc(Number(quantity) || 1)));
  if (!clean) return { error: 'Escribe el nombre del objeto.' };
  const c = clone(character);
  const same = c.equipment.items.find((i) => i.name.trim().toLowerCase() === clean.toLowerCase() && !i.ref);
  if (same) same.quantity = (Number(same.quantity) || 1) + qty;
  else c.equipment.items.push(createItem({ name: clean, quantity: qty, notes: String(notes ?? '').slice(0, 500) }));
  return { character: c, events: [{ kind: 'objeto', text: `El DM le da ${plural(qty, clean)}.`, visibility: 'privado', data: { name: clean, quantity: qty } }] };
}

/** 2.46: cada «una» munición de Agarias que da el DM son 10 balas. */
const MUNICION_AGARIAS = 10;

/**
 * Objetos de la Tienda y de la Guía del DM que el DM puede dar aunque no
 * estén a la venta: útiles de oficio (picos, cañas, azadas, semillas), armas
 * de fuego (también las modernas y futuristas) y su munición.
 * → [{ label, entries: [{ value, name }] }]
 */
export function dmCatalogGifts() {
  const items = shopData.items;
  const oficio = items.filter((i) => (i.tags ?? []).includes('oficio') || i.id === 'semillas');
  const municion = items.filter((i) => i.category === 'armas' && i.sub === 'municion');
  const fuego = ARMAS_FUEGO.map((a) => ({ value: `fuego:${a.id}`, name: `${a.nombre} (${a.epoca.toLowerCase()})` }));
  return [
    { label: 'Útiles de oficio', entries: oficio.map((i) => ({ value: `tienda:${i.id}`, name: i.name })) },
    { label: 'Armas de fuego (Guía del DM)', entries: fuego },
    { label: 'Munición', entries: [...municion.map((i) => ({ value: `tienda:${i.id}`, name: i.name })), ...MUNICION_DM.map((m) => ({ value: `fuego:${m.id}`, name: `${m.nombre}${m.cantidad > 1 ? ` (${m.cantidad})` : ''}` }))] },
    // 2.46: armas de fuego de Agarias y su munición (calibre, bala y pólvora).
    { label: 'Armas de fuego de Agarias', entries: todasLasArmas().map((a) => ({ value: `agarias:${a.ref}`, name: a.nombre })) },
    { label: 'Munición de armas de fuego de Agarias', entries: todasLasMuniciones().map((m) => ({ value: `agarias:${refMunicion(m)}`, name: `${nombreMunicion(m)} (${MUNICION_AGARIAS})` })) },
  ].filter((g) => g.entries.length);
}

/** El DM da un objeto de `dmCatalogGifts` («tienda:<id>», «fuego:<id>» o «agarias:<ref>»). */
export function dmGiveCatalogItem(character, value, { quantity = 1, notes = '' } = {}) {
  const qty = Math.max(1, Math.min(9999, Math.trunc(Number(quantity) || 1)));
  // El id puede llevar «:» (2.46: «agarias:af:cerrojo:lineal»).
  const v = String(value ?? '');
  const kind = v.includes(':') ? v.slice(0, v.indexOf(':')) : v;
  const id = v.includes(':') ? v.slice(v.indexOf(':') + 1) : '';
  const extra = String(notes ?? '').trim().slice(0, 500);
  let c;
  let name;
  if (kind === 'tienda') {
    const item = shopData.items.find((i) => i.id === id);
    if (!item) return { error: 'Ese objeto ya no existe.' };
    c = grantItem(character, item, qty);
    name = inventoryName(item);
    if (extra) {
      const it = c.equipment.items.find((e) => e.ref === item.id);
      if (it) it.notes = `${it.notes ? `${it.notes} · ` : ''}${extra}`.slice(0, 2000);
    }
  } else if (kind === 'fuego') {
    const arma = ARMAS_FUEGO.find((a) => a.id === id);
    const mun = MUNICION_DM.find((m) => m.id === id);
    if (!arma && !mun) return { error: 'Ese objeto ya no existe.' };
    c = clone(character);
    name = arma?.nombre ?? mun.nombre;
    const pieces = qty * (mun?.cantidad ?? 1);
    const same = c.equipment.items.find((e) => e.ref === id && !(Number(e.wear) > 0));
    if (same) same.quantity = Math.min(99999, (Number(same.quantity) || 0) + pieces);
    // 2.23: las celdas de energía llegan llenas, con su nivel.
    else if (mun?.celda) c.equipment.items.push(crearCelda(mun.celda, pieces));
    else {
      c.equipment.items.push(createItem(arma ? {
        name, quantity: pieces, ref: id, cat: 'arma', weight: arma.peso,
        arma: { attackBonus: '', damage: arma.dano, props: arma.props },
        notes: [`Daño: ${arma.dano}`, `Propiedades: ${arma.props}`, `Arma de fuego ${arma.epoca.toLowerCase()}`, extra].filter(Boolean).join(' · '),
      } : { name, quantity: pieces, ref: id, cat: 'municion', weight: mun.peso, notes: [mun.nota, extra].filter(Boolean).join(' · ') }));
    }
  } else if (kind === 'agarias') {
    const arma = armaDeRef(id);
    const mun = municionDeRef(id);
    if (!arma && !mun) return { error: 'Ese objeto ya no existe.' };
    c = clone(character);
    name = arma?.nombre ?? nombreMunicion(mun);
    const pieces = qty * (mun ? MUNICION_AGARIAS : 1);
    const same = c.equipment.items.find((e) => e.ref === id && !(Number(e.wear) > 0));
    if (same) same.quantity = Math.min(99999, (Number(same.quantity) || 0) + pieces);
    else if (mun) {
      const it = crearMunicion(mun, pieces);
      if (extra) it.notes = `${it.notes} · ${extra}`.slice(0, 2000);
      c.equipment.items.push(it);
    } else {
      c.equipment.items.push(createItem({
        name, quantity: pieces, ref: id, cat: 'arma', weight: arma.peso,
        arma: { attackBonus: '', damage: arma.dano, props: arma.props },
        notes: [`Daño: ${arma.dano}`, `Propiedades: ${arma.props}`, `Munición: ${textoMunicion(arma)}`, ...reglasDe(arma), extra].filter(Boolean).join(' · ').slice(0, 2000),
      }));
    }
  } else return { error: 'Elige un objeto.' };
  return { character: c, events: [{ kind: 'objeto', text: cut(`El DM le da ${plural(qty, name)}.`), visibility: 'privado', data: { name, quantity: qty, ref: id } }] };
}

/** Peso Homebrew («2 lb», «1,5 libras», «3 kg») → libras por unidad, o null si no se entiende. */
export function homebrewWeightLb(text) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|kilos?|kilogramos?|lb|lbs|libras?)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const lb = /^k/i.test(m[2] ?? '') ? n * 2.2 : n;
  return lb > 0 && lb <= 9999 ? Math.round(lb * 100) / 100 : null;
}

/** Nota corta del inventario para un objeto Homebrew (la descripción completa se ve con «📜»). */
export function homebrewItemNote(item) {
  return ['Homebrew', item.kind, item.rarity, item.attunement ? 'requiere sintonía' : '', item.consumable === 'permanente' ? 'efecto permanente al usarlo' : '',
    item.consumable === 'temporal' ? `efecto temporal al usarlo${item.duration ? ` (${item.duration})` : ''}` : '', item.doses > 1 ? `${item.doses} usos` : '', item.heal ? `cura ${item.heal}` : '', item.tempHp ? `${item.tempHp} PG temporales` : '']
    .filter(Boolean).join(' · ').slice(0, 500);
}

/**
 * El DM le da un objeto Homebrew (`entry`: entrada del registro, tipo objeto).
 * Va al inventario con su referencia y su peso, y la ficha guarda una copia de
 * la definición (`content`), así el jugador lo ve aunque el objeto sólo esté en
 * la biblioteca del DM o la campaña lo retire más adelante.
 */
export function dmGiveHomebrewItem(character, entry, { quantity = 1, notes = '' } = {}) {
  if (entry?.type === 'arma') return dmGiveHomebrewWeapon(character, entry, { quantity, notes });
  if (entry?.type === 'vehiculo') return dmGiveHomebrewVehicle(character, entry, { notes });
  if (!entry || entry.type !== 'objeto' || !entry.item?.name) return { error: 'Ese objeto Homebrew ya no existe.' };
  if (entry.status === 'retirado') return { error: `«${entry.item.name}» está retirado: restáuralo antes de darlo.` };
  const qty = Math.max(1, Math.min(9999, Math.trunc(Number(quantity) || 1)));
  const name = String(entry.item.name).trim().slice(0, 120);
  const c = clone(character);
  const extra = String(notes ?? '').trim();
  const same = c.equipment.items.find((i) => i.ref === entry.ref);
  if (same) {
    same.quantity = Math.min(99999, (Number(same.quantity) || 0) + qty);
    if (extra) same.notes = `${same.notes ? `${same.notes} · ` : ''}${extra}`.slice(0, 2000);
  } else {
    const weight = homebrewWeightLb(entry.item.weight);
    c.equipment.items.push(createItem({
      name, quantity: qty, ref: entry.ref,
      notes: [homebrewItemNote(entry.item), extra].filter(Boolean).join(' · ').slice(0, 2000),
      ...(weight ? { weight } : {}),
      ...(entry.item.consumable ? { consumable: true } : {}),
    }));
  }
  c.content = { ...(c.content ?? {}), [entry.ref]: { type: 'objeto', version: entry.version ?? 1, name, data: entry.item } };
  return { character: c, events: [{ kind: 'objeto', text: cut(`El DM le da ${plural(qty, name)}.`), visibility: 'privado', data: { name, quantity: qty, ref: entry.ref } }] };
}

/**
 * AgSt 2.73: arma Homebrew. Va al inventario con sus datos de ataque (el
 * bonificador se calcula con los atributos del PJ) para pasarla a «Armas».
 */
export function dmGiveHomebrewWeapon(character, entry, { quantity = 1, notes = '' } = {}) {
  if (!entry?.item?.name) return { error: 'Esa arma Homebrew ya no existe.' };
  if (entry.status === 'retirado') return { error: `«${entry.item.name}» está retirada: restáurala antes de darla.` };
  const qty = Math.max(1, Math.min(9999, Math.trunc(Number(quantity) || 1)));
  const name = String(entry.item.name).trim().slice(0, 120);
  const c = clone(character);
  const extra = String(notes ?? '').trim();
  const same = c.equipment.items.find((i) => i.ref === entry.ref);
  if (same) {
    same.quantity = Math.min(99999, (Number(same.quantity) || 0) + qty);
    if (extra) same.notes = `${same.notes ? `${same.notes} · ` : ''}${extra}`.slice(0, 2000);
  } else {
    const weight = homebrewWeightLb(entry.item.weight);
    c.equipment.items.push(createItem({
      name, quantity: qty, ref: entry.ref, cat: 'arma',
      arma: armaDeInventario(entry.item, hojaSegura(character)),
      notes: [notaArma(entry.item), extra].filter(Boolean).join(' · ').slice(0, 2000),
      ...(weight ? { weight } : {}),
    }));
  }
  c.content = { ...(c.content ?? {}), [entry.ref]: { type: 'arma', version: entry.version ?? 1, name, data: entry.item } };
  return { character: c, events: [{ kind: 'objeto', text: cut(`El DM le da ${plural(qty, name)}.`), visibility: 'privado', data: { name, quantity: qty, ref: entry.ref } }] };
}

/** AgSt 2.73: vehículo Homebrew. Se suma a sus vehículos (Oficios → Construcción). */
export function dmGiveHomebrewVehicle(character, entry, { notes = '' } = {}) {
  if (!entry?.item?.name) return { error: 'Ese vehículo Homebrew ya no existe.' };
  if (entry.status === 'retirado') return { error: `«${entry.item.name}» está retirado: restáuralo antes de darlo.` };
  const c = clone(character);
  c.oficios ??= {};
  c.oficios.estado ??= {};
  c.oficios.estado.construccion ??= {};
  const lista = normalizarVehiculos(c.oficios.estado.construccion.vehiculos);
  if (lista.length >= VEH.max) return { error: `Ya tiene ${VEH.max} vehículos: que entregue o deje alguno antes.` };
  const hb = hbDeVehiculo(entry);
  const extra = String(notes ?? '').trim().slice(0, 80);
  const uid = `vh${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  lista.push({ uid, tipo: 'hb', nombre: (extra || hb.nombre).slice(0, 60), calidad: 'comun', contents: [], hb });
  c.oficios.estado.construccion.vehiculos = lista;
  c.content = { ...(c.content ?? {}), [entry.ref]: { type: 'vehiculo', version: entry.version ?? 1, name: hb.nombre, data: entry.item } };
  return { character: c, events: [{ kind: 'objeto', text: cut(`El DM le da un vehículo: ${hb.nombre}.`), visibility: 'privado', data: { name: hb.nombre, quantity: 1, ref: entry.ref } }] };
}

/** Suma (amount > 0) o quita (amount < 0) dinero, en pc. Quitar más de lo que tiene falla. */
export function dmMoney(character, amount, reason = '') {
  const delta = Math.trunc(Number(amount) || 0);
  if (!delta) return { error: 'Indica una cantidad.' };
  const c = clone(character);
  const bag = c.equipment.coins;
  const why = String(reason ?? '').trim().slice(0, 120);
  if (delta > 0) {
    c.equipment.coins = receiveCoins(bag, delta);
  } else {
    const res = pay(bag, -delta);
    if (!res.ok) return { error: `No tiene tanto dinero (tiene ${formatCp(coinsInCp(bag), { system: currencyOf(bag) })}).` };
    c.equipment.coins = res.coins;
  }
  const text = `${delta > 0 ? 'El DM le da' : 'El DM le quita'} ${money(delta, bag)}${why ? ` (${why})` : ''}.`;
  return { character: c, events: [{ kind: delta > 0 ? 'recompensa' : 'dinero', text, visibility: 'privado', data: { delta } }] };
}

/** Fija los PG actuales (o los cambia en ±n con `relative`). */
export function dmSetHp(character, value, { relative = false } = {}) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return { error: 'Indica los puntos de golpe.' };
  const c = clone(character);
  let max = null;
  try { max = hitPoints(c, abilityScores(c)).max || null; } catch { /* sin niveles */ }
  const current = c.combat.currentHp ?? max ?? 0;
  let next = relative ? current + n : n;
  next = Math.max(0, Math.min(max ?? 9999, next));
  c.combat.currentHp = next;
  const text = relative ? `${n >= 0 ? 'Recupera' : 'Pierde'} ${Math.abs(n)} PG (${next}${max ? `/${max}` : ''}).` : `PG fijados en ${next}${max ? `/${max}` : ''} por el DM.`;
  return { character: c, events: [{ kind: 'vida', text, visibility: 'publico', data: { hp: next, max } }] };
}

/** Experiencia necesaria para el siguiente nivel (null si ya está al máximo). */
export function nextLevelXp(character) {
  const lv = character.levels?.length ?? 0;
  return lv > 0 && lv < XP_BY_LEVEL.length ? XP_BY_LEVEL[lv] : null;
}

/**
 * El DM autoriza subir de nivel: le da la experiencia justa para el siguiente.
 * La subida en sí (clase, PG, elecciones) la hace el jugador en su ficha.
 */
export function dmLevelUp(character) {
  const need = nextLevelXp(character);
  if (need == null) return { error: (character.levels?.length ?? 0) === 0 ? 'El personaje todavía no tiene nivel 1.' : 'Ya está en el nivel máximo.' };
  const c = clone(character);
  const lv = c.levels.length;
  c.experience = Math.max(c.experience ?? 0, need);
  return { character: c, events: [{ kind: 'nivel', text: `El DM autoriza subir a nivel ${lv + 1}.`, visibility: 'publico', data: { to: lv + 1 } }] };
}

export function dmGrantXp(character, amount) {
  const n = Math.trunc(Number(amount) || 0);
  if (n <= 0) return { error: 'Indica cuánta experiencia.' };
  const c = clone(character);
  c.experience = Math.min(10_000_000, (c.experience ?? 0) + n);
  return { character: c, events: [{ kind: 'experiencia', text: `Gana ${n} PX (total ${c.experience}).`, visibility: 'publico', data: { delta: n } }] };
}
