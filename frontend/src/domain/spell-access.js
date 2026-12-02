// Qué conjuros puede aprender un personaje (AgSt 1.78). Usa el mismo límite que la
// subida de nivel (nivel de conjuro más alto con espacios de cada clase, o el máximo
// de los lanzadores por puntos) y las listas de su clase, más las listas extra que le
// dan sus rasgos. El DM puede conceder excepciones (un objeto, el regalo de un dios):
// quedan en `character.spells.excepciones` con su motivo.

import { getClass } from '../data/index.js';
import { highestSlotLevel } from './class-choices.js';

const CLASS_ALIASES = { artífice: 'artifice', paladín: 'paladin' };

/** Claves de clase en la marca del conjuro (`conjuradorTrue`). */
export const spellClasses = (spell) => Object.keys(spell?.conjuradorTrue ?? {}).map((k) => CLASS_ALIASES[k] ?? k);

/** Nivel numérico de un conjuro (los trucos, 0). */
export const spellLevelOf = (spell) => (spell?.nivel === 'Truco' ? 0 : Number(spell?.nivel) || 0);

/** Excepciones concedidas por el DM: [{ name, motivo }]. */
export const exceptionsOf = (character) => (Array.isArray(character?.spells?.excepciones) ? character.spells.excepciones : []);

/** Nivel de conjuro más alto que puede aprender con una entrada de lanzador de la ficha. */
export const entryMaxLevel = (e) => (e.maxSpellLevel ?? highestSlotLevel(e.classKey, e.level)) || 0;

/**
 * Comprobador de acceso: (nombre, conjuro) → { ok, motivo, nivelMax, excepcion }.
 * `sheet`: lo que calcula `computeSheet` (necesita `spellcasting`).
 */
export function spellAccess(character, sheet) {
  const sc = sheet?.spellcasting ?? {};
  const entries = sc.entries ?? [];
  const overall = entries.reduce((m, e) => Math.max(m, entryMaxLevel(e)), 0);
  const extra = new Set(sc.extraLists ?? []);
  const free = new Set([...(sc.bookSpells ?? []), ...(sc.alwaysPrepared ?? []).map((x) => x.name)]);
  const exc = new Map(exceptionsOf(character).map((x) => [x.name, x.motivo ?? '']));
  return (name, spell) => {
    if (exc.has(name)) return { ok: true, motivo: null, nivelMax: overall, excepcion: exc.get(name) || 'Concedido por el DM' };
    if (free.has(name)) return { ok: true, motivo: null, nivelMax: overall };
    const lvl = spellLevelOf(spell);
    if (!entries.length) {
      // Sin clase lanzadora: los conjuros llegan por rasgos, dotes u objetos (o por el DM).
      if (sheet?.spellcasting?.featGranted && lvl <= 1) return { ok: true, motivo: null, nivelMax: 1 };
      return { ok: false, motivo: 'Tu personaje no lanza conjuros: los da el DM (objeto, rasgo, regalo).', nivelMax: 0 };
    }
    const classes = spellClasses(spell);
    const mine = entries.filter((e) => classes.includes(e.classKey) || getClass(e.classKey)?.listaConjuros?.includes(name));
    // Conjuros Homebrew del DM: valen para cualquier clase lanzadora (sólo cuenta el nivel).
    const fromLists = spell?.ref || classes.some((k) => extra.has(k));
    const max = mine.length ? Math.max(...mine.map(entryMaxLevel)) : fromLists ? overall : null;
    if (max == null) return { ok: false, motivo: 'No está en las listas de tus clases.', nivelMax: overall };
    if (lvl > max) return { ok: false, motivo: max ? `Es de nivel ${lvl}: por ahora llegas hasta el nivel ${max}.` : 'Aún no tienes espacios de conjuro.', nivelMax: max };
    return { ok: true, motivo: null, nivelMax: max };
  };
}

/** DM: concede un conjuro fuera de las reglas (queda anotado con su motivo y aprendido). */
export function grantSpellException(character, name, motivo = '') {
  const n = String(name ?? '').trim().slice(0, 120);
  if (!n) return { error: 'Indica el conjuro.' };
  const c = structuredClone(character);
  c.spells ??= { known: [], prepared: [] };
  const list = exceptionsOf(c).filter((x) => x.name !== n);
  list.push({ name: n, motivo: String(motivo ?? '').trim().slice(0, 120) });
  c.spells.excepciones = list.slice(-100);
  if (!c.spells.known.includes(n)) c.spells.known.push(n);
  return { character: c, events: [{ kind: 'nota', text: `El DM le concede el conjuro «${n}»${motivo ? ` (${String(motivo).trim().slice(0, 120)})` : ''}.`, visibility: 'publico', data: { spell: n } }] };
}
