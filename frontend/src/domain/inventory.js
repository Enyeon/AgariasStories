// Inventario avanzado: equipar, sintonizar, usar consumibles y carga.
//
// Campos opcionales de cada objeto (equipment.items[i]); sólo se guardan si
// están puestos (ver domain/validation.js):
//   equipped: true    lo lleva puesto / en la mano
//   attuned: true     sintonizado (máximo 3 a la vez, regla de D&D 5e)
//   consumable: true  se gasta al usarlo (pociones, raciones, munición…)
//   weight: n         peso por unidad, en libras
//
// Todo es puro: devuelve personajes nuevos.

import { abilityScores } from './rules.js';
import { coinsInCp } from './money.js';
import { createTrait } from './schema.js';

export const ATTUNE_LIMIT = 3;
/** 50 monedas pesan 1 libra (PHB). */
const COINS_PER_LB = 50;

const clone = (c) => structuredClone(c);

export function attunedCount(character) {
  return (character.equipment.items ?? []).filter((i) => i.attuned).length;
}

/** Equipar / sintonizar / marcar como consumible. Devuelve { character } o { error }. */
export function toggleItemFlag(character, index, flag) {
  if (!['equipped', 'attuned', 'consumable'].includes(flag)) return { error: 'Opción desconocida.' };
  const item = character.equipment.items[index];
  if (!item) return { error: 'Ese objeto ya no está en el inventario.' };
  if (flag === 'attuned' && !item.attuned && attunedCount(character) >= ATTUNE_LIMIT) {
    return { error: `Ya tienes ${ATTUNE_LIMIT} objetos sintonizados. Quita la sintonía de uno antes.` };
  }
  const c = clone(character);
  const it = c.equipment.items[index];
  if (it[flag]) delete it[flag];
  else it[flag] = true;
  return { character: c };
}

/**
 * Qué hacer al usar un objeto según su definición Homebrew (o null):
 *   'permanente' → sus efectos pasan a Rasgos;
 *   'preguntar'  → objeto anterior al campo «Al usarlo» con efectos: se pregunta;
 *   'gastar'     → sólo se gasta.
 */
export function homebrewUseMode(definition) {
  if (!definition) return 'gastar';
  if (definition.consumable === 'permanente') return 'permanente';
  if (!definition.consumable && (definition.effects ?? []).length) return 'preguntar';
  return 'gastar';
}

/**
 * Usa una unidad: resta 1 y, si era la última, quita la línea.
 * Con `permanent` (la definición del objeto Homebrew), sus efectos quedan para
 * siempre como un rasgo de origen «Objeto», editable en Rasgos.
 * Devuelve { character, event, left, trait? } (el evento es para el registro de la campaña).
 */
export function useItem(character, index, { permanent = null } = {}) {
  const item = character.equipment.items[index];
  if (!item) return { error: 'Ese objeto ya no está en el inventario.' };
  if ((Number(item.quantity) || 0) < 1) return { error: `No te quedan unidades de ${item.name || 'ese objeto'}.` };
  const c = clone(character);
  const it = c.equipment.items[index];
  it.quantity = (Number(it.quantity) || 1) - 1;
  if (it.quantity <= 0) c.equipment.items.splice(index, 1);
  const name = item.name.trim() || 'un objeto';
  let trait = null;
  let stacked = false;
  if (permanent) {
    const traits = [...(c.traits ?? [])];
    const at = consumedTraitIndex(c, item);
    if (at >= 0) {
      // Ya consumió otro igual: el mismo rasgo, con los bonos sumados.
      const prev = traits[at];
      const consumed = (prev.consumed ?? 1) + 1;
      trait = {
        ...prev,
        consumedFrom: consumedKey(item),
        consumed,
        effects: stackEffects(prev.effects ?? [], permanent.effects ?? []),
        originDetail: isAutoDetail(prev.originDetail, name) ? consumedDetail(name, consumed) : prev.originDetail,
      };
      traits[at] = trait;
      stacked = true;
    } else {
      trait = createTrait({
        name: String(permanent.name || name).slice(0, 120),
        description: String(permanent.description ?? ''),
        origin: 'objeto',
        originDetail: consumedDetail(name, 1),
        effects: structuredClone(permanent.effects ?? []),
        active: true,
        consumedFrom: consumedKey(item),
        consumed: 1,
      });
      traits.push(trait);
    }
    c.traits = traits;
  }
  return {
    character: c,
    left: Math.max(0, it.quantity),
    trait,
    stacked,
    event: { kind: 'uso', text: trait ? `Usa ${name}: sus efectos quedan para siempre${stacked ? ` (×${trait.consumed})` : ''}.` : `Usa ${name}.`, visibility: 'privado', data: { name, qty: 1 } },
  };
}

// ── Consumibles permanentes acumulados (AgSt 1.42) ─────────────────────────

/** Qué objeto originó el rasgo: su referencia (Tienda u Homebrew) o, si no tiene, su nombre. */
export function consumedKey(item) {
  return String(item?.ref || `nombre:${String(item?.name ?? '').trim().toLowerCase()}`).slice(0, 120);
}

const consumedDetail = (name, n) => `Consumió ${name}${n > 1 ? ` (×${n})` : ''}.`;
/** ¿La nota es la automática («Consumió X.» o «Consumió X (×n).»)? Si el jugador la cambió, se respeta. */
function isAutoDetail(detail, name) {
  if (!detail) return true;
  const base = `Consumió ${name}`;
  if (detail === `${base}.`) return true;
  return detail.startsWith(`${base} `) && /^\(×\d+\)\.$/.test(detail.slice(base.length + 1));
}

/**
 * Rasgo creado al consumir antes este mismo objeto (o -1). Los de la 1.41 no
 * guardaban `consumedFrom`: se reconocen por su origen «Objeto» y su nota «Consumió …».
 */
export function consumedTraitIndex(character, item) {
  const traits = character.traits ?? [];
  const key = consumedKey(item);
  const byKey = traits.findIndex((t) => t.consumedFrom === key);
  if (byKey >= 0) return byKey;
  const name = String(item?.name ?? '').trim();
  return traits.findIndex((t) => !t.consumedFrom && t.origin === 'objeto' && Boolean(t.originDetail) && isAutoDetail(t.originDetail, name));
}

/**
 * Suma los efectos de otra unidad: los bonos fijos y las pericias se suman
 * (dentro de los límites de cada efecto); el resto (resistencias,
 * competencias…) no se repite.
 */
export function stackEffects(current, incoming) {
  const out = structuredClone(current);
  const sameBono = (a, b) => a.type === 'bono' && b.type === 'bono' && a.target === b.target && Number.isFinite(a.value) && Number.isFinite(b.value)
    && !a.desdeTabla && !a.desdeNivel && !a.desdeAtributo && !b.desdeTabla && !b.desdeNivel && !b.desdeAtributo;
  const samePericia = (a, b) => a.type === 'pericia' && b.type === 'pericia' && !a.habilidad && !b.habilidad;
  for (const e of incoming) {
    const bono = out.find((x) => sameBono(x, e));
    if (bono) { bono.value = Math.max(-30, Math.min(30, bono.value + e.value)); continue; }
    const pericia = out.find((x) => samePericia(x, e));
    if (pericia) { pericia.amount = Math.min(6, pericia.amount + e.amount); continue; }
    if (!out.some((x) => JSON.stringify(x) === JSON.stringify(e))) out.push(structuredClone(e));
  }
  return out;
}

/** Peso total, capacidad de carga (FUE × 15) y contadores. */
export function inventoryTotals(character) {
  const items = character.equipment.items ?? [];
  let itemsWeight = 0;
  let unknown = 0;
  for (const it of items) {
    if (it.weight) itemsWeight += it.weight * (Number(it.quantity) || 0);
    else if (it.name?.trim()) unknown++;
  }
  const coins = ['cp', 'sp', 'gp', 'pp'].reduce((n, k) => n + (Number(character.equipment.coins?.[k]) || 0), 0);
  const coinsWeight = coins / COINS_PER_LB;
  let strength = 10;
  try { strength = abilityScores(character).fuerza.total; } catch { /* ficha incompleta */ }
  const weight = Math.round((itemsWeight + coinsWeight) * 10) / 10;
  const capacity = strength * 15;
  return {
    weight,
    coinsWeight: Math.round(coinsWeight * 10) / 10,
    capacity,
    load: weight > capacity ? 'excedida' : weight > capacity * (2 / 3) ? 'pesada' : 'normal',
    unknown,
    equipped: items.filter((i) => i.equipped).length,
    attuned: attunedCount(character),
    wealthCp: coinsInCp(character.equipment.coins),
  };
}

/**
 * Casillas del inventario (sistema de mochilas de Agarias):
 *   - sin mochila, el PJ lleva 4 objetos y 3 armas encima;
 *   - la mejor mochila del inventario suma sus casillas:
 *     pequeña +18 objetos / +2 armas · mediana («Mochila») +27 / +3 · grande +36 / +4.
 * Cada línea del inventario ocupa una casilla (las armas, una de arma). La
 * mochila no ocupa casilla. Es una guía: nada se bloquea ni se mueve.
 */
export const MOCHILAS = Object.freeze([
  { id: 'grande', nombre: 'Mochila grande', patron: /mochila\s+grande/i, objetos: 36, armas: 4 },
  { id: 'mediana', nombre: 'Mochila mediana', patron: /mochila\s+mediana|^mochila$|^mochila\s*\(/i, objetos: 27, armas: 3 },
  { id: 'pequena', nombre: 'Mochila pequeña', patron: /mochila\s+peque/i, objetos: 18, armas: 2 },
]);
export const CASILLAS_PERSONALES = Object.freeze({ objetos: 4, armas: 3 });
const RE_ARMA = /\b(espada|daga|hacha|arco|ballesta|lanza|maza|martillo|mangual|alabarda|guja|pica|tridente|l[áa]tigo|cimitarra|estoque|florete|garrote|clava|honda|jabalina|cerbatana|gran(espada|hacha)|lucero del alba|pico de guerra|kukri|katana|alfanje|bast[óo]n de combate|rapier|arma)\b/i;

export const esArma = (it) => RE_ARMA.test(it?.name ?? '') || /^(arma-|armas?:)/.test(it?.ref ?? '');
export const mochilaDe = (it) => MOCHILAS.find((m) => m.patron.test(String(it?.name ?? '').trim())) ?? null;

export function inventorySlots(character) {
  const items = (character?.equipment?.items ?? []).filter((it) => String(it.name ?? '').trim() && (Number(it.quantity) || 0) > 0);
  const mochilas = items.map(mochilaDe).filter(Boolean);
  const mochila = MOCHILAS.find((m) => mochilas.includes(m)) ?? null;
  let objetos = 0;
  let armas = 0;
  for (const it of items) {
    if (mochilaDe(it)) continue;
    if (esArma(it)) armas += 1;
    else objetos += 1;
  }
  const cap = {
    objetos: CASILLAS_PERSONALES.objetos + (mochila?.objetos ?? 0),
    armas: CASILLAS_PERSONALES.armas + (mochila?.armas ?? 0),
  };
  return { mochila, objetos, armas, cap, lleno: objetos > cap.objetos || armas > cap.armas };
}

/** Filtros del inventario. */
export const INVENTORY_FILTERS = Object.freeze({
  todo: { label: 'Todo', test: () => true },
  equipado: { label: 'Equipado', test: (i) => i.equipped },
  sintonizado: { label: 'Sintonizado', test: (i) => i.attuned },
  consumibles: { label: 'Consumibles', test: (i) => i.consumable },
});
