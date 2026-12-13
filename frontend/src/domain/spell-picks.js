/**
 * Elegir conjuros desde la Biblioteca (AgSt 2.34).
 *
 * Las elecciones de conjuros de los rasgos (el Libro de conjuros del Mago, la
 * Maestría en conjuros, los Secretos mágicos…) ya no se hacen en una lista
 * aparte: se añaden desde la Biblioteca, que sabe qué conjuro sirve para qué
 * elección pendiente. Además se calcula si el personaje se pasó de la
 * cantidad de trucos, conocidos o preparados (se avisa al DM, que decide).
 */
import { getClass } from '../data/index.js';
import { classChoiceStatus, choiceOptions, fillMissingChoices, listSource, knownChoices } from './class-choices.js';

const nivelDe = (s) => (s?.nivel === 'Truco' ? 0 : Number(s?.nivel));
const clasesKeys = (c) => [...new Set(c.levels.map((l) => l.classKey))];

/**
 * Elecciones de conjuros que faltan, agrupadas por clase y lista.
 * → [{ key 'clase|lista', classKey, lista, def, titulo, clase, cantidad, nivelMax, pendientes: [{ level, levelIndex, cantidad, nivelMax }] }]
 */
export function spellChoiceSlots(c) {
  const out = new Map();
  for (const classKey of clasesKeys(c)) {
    for (const m of classChoiceStatus(c, classKey).missing) {
      if (listSource(m.def) !== 'conjuros' || m.cantidad <= 0) continue;
      const key = `${classKey}|${m.lista}`;
      const cur = out.get(key) ?? {
        key, classKey, lista: m.lista, def: m.def, titulo: m.def.titulo ?? m.lista, clase: getClass(classKey)?.nombre ?? classKey,
        cantidad: 0, nivelMax: null, pendientes: [],
      };
      cur.cantidad += m.cantidad;
      if (m.nivelMax != null) cur.nivelMax = Math.max(cur.nivelMax ?? 0, m.nivelMax);
      cur.pendientes.push({ level: m.level, levelIndex: m.levelIndex, cantidad: m.cantidad, nivelMax: m.nivelMax ?? null });
      out.set(key, cur);
    }
  }
  return [...out.values()];
}

/** «2 conjuros de Mago de nivel 1 a 3», «1 truco de Clérigo», «1 conjuro de Ilusión». */
export function describeSlot(slot) {
  const def = slot.def;
  const niveles = (Array.isArray(def.niveles) ? def.niveles : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).filter((n) => slot.nivelMax == null || n <= slot.nivelMax);
  const soloTrucos = niveles.length && niveles.every((n) => n === 0);
  const clases = (Array.isArray(def.clase) ? def.clase : [def.clase]).filter(Boolean).map((k) => getClass(String(k).toLowerCase())?.nombre ?? k);
  const n = slot.cantidad;
  const que = soloTrucos ? (n === 1 ? 'truco' : 'trucos') : (n === 1 ? 'conjuro' : 'conjuros');
  const conj = niveles.filter((x) => x > 0);
  const rango = soloTrucos || !conj.length ? ''
    : conj.length === 1 ? ` de nivel ${conj[0]}`
      : ` de nivel ${Math.min(...conj)} a ${Math.max(...conj)}`;
  return `${n} ${que}${clases.length ? ` de ${clases.join(' o ')}` : ''}${def.escuela ? ` de ${def.escuela}` : ''}${rango}`;
}

/** ¿Sirve este conjuro para la elección? (clase, nivel, escuela y que no lo tengas ya en esa lista) */
export function slotAccepts(c, slot, name, spell) {
  if (!spell) return false;
  const known = knownChoices(c, slot.classKey)[slot.lista] ?? [];
  if (known.includes(name)) return false;
  // El nivel máximo de algún nivel pendiente que todavía acepte este conjuro.
  return slot.pendientes.some((p) => (choiceOptions(slot.def, { nivelMax: p.nivelMax ?? slot.nivelMax, spells: { [name]: spell } }) ?? []).length > 0);
}

/** Elecciones pendientes para las que sirve el conjuro. */
export const slotsFor = (c, slots, name, spell) => slots.filter((s) => slotAccepts(c, s, name, spell));

/**
 * Añade el conjuro a una elección pendiente (en el primer nivel que lo acepte).
 * → { character, errors }
 */
export function addSpellToSlot(c, key, name, spells) {
  const slot = spellChoiceSlots(c).find((s) => s.key === key);
  const spell = spells?.[name];
  if (!slot) return { character: c, errors: ['Esa elección ya está completa.'] };
  if (!slotAccepts(c, slot, name, spell)) return { character: c, errors: [`«${name}» no sirve para ${slot.titulo}.`] };
  const p = slot.pendientes.find((x) => (choiceOptions(slot.def, { nivelMax: x.nivelMax ?? slot.nivelMax, spells: { [name]: spell } }) ?? []).length > 0);
  return fillMissingChoices(c, slot.classKey, { [`${p.level}:${slot.lista}`]: [name] }, { spells });
}

/**
 * Cuánto se pasó de cada límite (trucos, conocidos, preparados). Lo que dan
 * los rasgos como «siempre preparado» no cuenta.
 * → [{ tipo, nombre, usados, limite }]
 */
export function spellOverage(c, sheet, spells) {
  if (!spells || !sheet?.spellcasting) return [];
  const sc = sheet.spellcasting;
  const always = new Set((sc.alwaysPrepared ?? []).map((x) => x.name));
  const isCantrip = (n) => spells[n]?.nivel === 'Truco';
  const own = c.spells.known.filter((n) => !always.has(n));
  const sum = (key) => sc.entries.reduce((t, e) => (e[key] === null || e[key] === undefined ? t : (t ?? 0) + e[key]), null);
  const filas = [
    ['trucos', 'Trucos', sum('cantrips'), own.filter(isCantrip).length],
    ['conocidos', 'Conjuros conocidos', sum('known'), own.filter((n) => !isCantrip(n)).length],
    ['preparados', 'Conjuros preparados', sum('prepared'), c.spells.prepared.filter((n) => !isCantrip(n) && !always.has(n)).length],
  ];
  return filas.filter(([, , limite, usados]) => limite !== null && usados > limite).map(([tipo, nombre, limite, usados]) => ({ tipo, nombre, usados, limite }));
}

/** Texto para el registro de la campaña (lo ve el DM). */
export function overageEvent(c, overage) {
  const nombre = String(c.identity?.name ?? '').trim() || 'El personaje';
  const partes = overage.map((o) => `${o.nombre.toLowerCase()}: ${o.usados} de ${o.limite}`).join('; ');
  return {
    kind: 'conjuros',
    text: `⚠️ ${nombre} tiene más conjuros de los que le corresponden (${partes}). El DM decide si está bien.`,
    visibility: 'privado',
    data: { overage: overage.map(({ tipo, usados, limite }) => ({ tipo, usados, limite })) },
  };
}

/** ¿Empeoró el exceso? (para avisar una sola vez por cambio, no en cada dibujo) */
export function overageGrew(before, after) {
  return after.some((a) => a.usados > (before.find((b) => b.tipo === a.tipo)?.usados ?? a.limite));
}

/** Nivel de un conjuro (0 = truco). */
export { nivelDe as spellLevelOf };
