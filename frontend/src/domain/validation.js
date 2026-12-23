// Validación y normalización de personajes.
//
// `normalizeCharacter` acepta cualquier valor (un archivo importado, una respuesta
// del servidor, un registro antiguo de IndexedDB...) y devuelve SIEMPRE un
// personaje con la forma de createCharacter(): rellena campos ausentes con sus
// valores predeterminados, corrige tipos, recorta textos y descarta basura.
// Los problemas no fatales se devuelven como `warnings` legibles para el usuario.
// Sólo se lanza error cuando el documento no es un personaje en absoluto.

import { normalizePersonality } from './personality.js';
import { normalizeFeatChoices } from './feat-choices.js';
import { normalizeAffiliations } from './affiliations.js';
import { sanitizeStoredChoices } from './class-choices.js';
import { ABILITY_KEYS, SKILL_NAMES, SPEED_KEYS, MAX_LEVEL, MIN_ABILITY_SCORE, MAX_ABILITY_SCORE } from './constants.js';
import {
  createCharacter, createItem, createWeapon, createBackgroundDefinition, BACKGROUND_ABILITY_MODES,
  DOCUMENT_FORMAT, LIMITS, SCHEMA_VERSION, createTrait, createCompanion, TRAIT_ORIGIN_KEYS, BOND_TYPES,
} from './schema.js';
import { normalizeEffects, CONDITIONS } from './effects.js';
import { registerSnapshots, engineOf } from '../content/registry.js';
import { migrateDocument } from './migrations.js';
import { normalizeWorkshop } from './workshop.js';
import { normalizeSlotsUsed } from './spell-slots.js';
import { normalizarGrimorio, normalizarCirculo } from './oficios/ciclotecnia/grimorio.js';
import { esCelda, normalizarCelda } from './celdas.js';
import { normalizarMod } from './oficios/forja/modificar.js';
import { esEnergizador, normalizarEnergizador } from './oficios/ciclotecnia/energizador.js';
import { normalizePacificar } from './pacificar.js';
import { actualizarRasgosRaza } from './race-traits-update.js';
import { normalizarOficios } from './oficios/core/estado.js';
import { normalizeResourcesState } from './resources.js';
import { normalizeCandyState } from './candy.js';
import { CATEGORIA_KEYS } from './inventory.js';

/** (2.37) Datos de sastrería de un objeto: sólo ids sencillos y textos cortos. */
function normalizarCostura(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const id = (x) => (typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x) ? x : null);
  const out = {
    ...(id(v.patron) ? { patron: v.patron } : {}),
    ...(id(v.calidad) ? { calidad: v.calidad } : {}),
    ...(id(v.color) ? { color: v.color } : {}),
    ...(id(v.prop) ? { prop: v.prop } : {}),
    ...(v.rota === true ? { rota: true } : {}),
    ...(typeof v.ajuste === 'string' && v.ajuste.trim() ? { ajuste: v.ajuste.trim().slice(0, 80) } : {}),
    // (2.39) Talla y bordado.
    ...(id(v.talla) ? { talla: v.talla } : {}),
    ...(typeof v.emblema === 'string' && v.emblema.trim() ? { emblema: v.emblema.trim().slice(0, 50) } : {}),
  };
  return Object.keys(out).length ? out : null;
}

/** (2.51) Datos de carpintería de un objeto: sólo ids sencillos. */
function normalizarCarpinteria(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const id = (x) => (typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x) ? x : null);
  const out = {
    ...(id(v.patron) ? { patron: v.patron } : {}),
    ...(id(v.madera) ? { madera: v.madera } : {}),
    ...(id(v.calidad) ? { calidad: v.calidad } : {}),
    ...(id(v.acabado) ? { acabado: v.acabado } : {}),
  };
  return out.patron ? out : null;
}

/** Firma de una obra de la Forja (AgSt 1.60). */
function normalizeForjaFirma(f) {
  const s = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const n = (v) => Math.max(0, Math.min(1_000_000, Math.trunc(Number(v) || 0)));
  return {
    calidad: ['defectuoso', 'comun', 'bueno', 'excelente', 'obra-maestra'].includes(f.calidad) ? f.calidad : 'comun',
    autor: s(f.autor, 60), dia: n(f.dia), diseno: /^[a-z0-9-]{1,40}$/i.test(f.diseno ?? '') ? f.diseno : '', version: n(f.version) || 1,
    ...(['comun', 'poco-comun', 'raro', 'muy-raro', 'legendario'].includes(f.rareza) ? { rareza: f.rareza } : {}),
    ...(Number(f.sugeridoCp) > 0 ? { sugeridoCp: Math.min(1e9, Math.round(Number(f.sugeridoCp))) } : {}),
  };
}
import { getClass, getRace, getFeat, getEpicBoon, getOfficialBackground } from '../data/index.js';
import { normalizarDetalle } from './arma-detalle.js';

/** Claves de raza renombradas (vieja → nueva). AgSt 1.37: «INK» pasa a ser el Experimento 043 de Vacío (Sujeto: Conejo). */
const RACE_RENAMES = Object.freeze({ INK: 'Experimento 043 (Conejo)' });

export class InvalidDocumentError extends Error {
  constructor(userMessage, detail) {
    super(userMessage);
    this.name = 'InvalidDocumentError';
    this.userMessage = userMessage;
    this.detail = detail;
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function text(value, max = LIMITS.shortText) {
  if (value === null || value === undefined) return '';
  const s = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
  // Elimina caracteres de control (excepto saltos de línea y tabulaciones).
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max);
}

function int(value, { min = -Infinity, max = Infinity, fallback = 0 } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function optionalInt(value, opts) {
  if (value === null || value === undefined || value === '') return null;
  const n = int(value, { ...opts, fallback: NaN });
  return Number.isNaN(n) ? null : n;
}

function list(value, mapItem, max = LIMITS.listItems) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, max).map(mapItem).filter((v) => v !== undefined && v !== null);
}

function uniqueStrings(value, allowed) {
  const out = [];
  for (const v of list(value, (x) => (typeof x === 'string' ? x : null))) {
    if (allowed && !allowed.includes(v)) continue;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

const PORTRAIT_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function portrait(value, warnings) {
  if (typeof value !== 'string' || value === '') return null;
  if (value.length > LIMITS.portraitBytes * 1.4) {
    warnings.push('El retrato era demasiado grande y se descartó.');
    return null;
  }
  if (!PORTRAIT_RE.test(value)) {
    warnings.push('El retrato no tenía un formato de imagen válido y se descartó.');
    return null;
  }
  return value;
}

function abilityMap(value, { min = 0, max = MAX_ABILITY_SCORE } = {}) {
  const out = {};
  if (!isObject(value)) return out;
  for (const key of ABILITY_KEYS) {
    if (value[key] === undefined) continue;
    const n = int(value[key], { min, max, fallback: 0 });
    if (n) out[key] = n;
  }
  return out;
}

function abilityOrNull(value) {
  return ABILITY_KEYS.includes(value) ? value : null;
}

function improvement(value, warnings, levelNumber) {
  if (!isObject(value)) return null;
  if (value.type === 'asi') {
    const increases = abilityMap(value.increases, { min: 0, max: 2 });
    const total = Object.values(increases).reduce((a, b) => a + b, 0);
    if (total === 0 || total > 2) {
      warnings.push(`La mejora de atributos del nivel ${levelNumber} no era válida y se descartó.`);
      return null;
    }
    return { type: 'asi', increases };
  }
  if (value.type === 'feat') {
    const name = text(value.name);
    if (!name) return null;
    if (!getFeat(name)) warnings.push(`La dote «${name}» no existe en los datos actuales; se conserva sin efectos.`);
    return { type: 'feat', name, ability: abilityOrNull(value.ability) };
  }
  return null;
}

function level(value, index, warnings) {
  if (!isObject(value)) return null;
  const classKey = text(value.classKey, 120);
  if (!classKey) {
    warnings.push(`El nivel ${index + 1} no tenía clase y se descartó (y los siguientes).`);
    return null;
  }
  if (!getClass(classKey)) {
    warnings.push(`La clase «${classKey}» no existe en los datos actuales; se conserva el nivel pero sin rasgos.`);
  }
  const featureChoices = {};
  if (isObject(value.featureChoices)) {
    const sc = uniqueStrings(value.featureChoices.statAmount, ABILITY_KEYS);
    if (sc.length) featureChoices.statAmount = sc;
    const el = sanitizeStoredChoices(value.featureChoices.elecciones);
    if (Object.keys(el).length) featureChoices.elecciones = el;
  }
  return {
    classKey,
    hpRoll: int(value.hpRoll, { min: 1, max: 20, fallback: 1 }),
    improvement: improvement(value.improvement, warnings, index + 1),
    featureChoices,
  };
}

/**
 * Normaliza una definición de trasfondo (oficial u homebrew). Nunca lanza.
 * Es deliberadamente permisiva: el homebrew puede tener cualquier combinación.
 */
export function normalizeBackgroundDefinition(raw) {
  const src = isObject(raw) ? raw : {};
  const def = createBackgroundDefinition();
  def.name = text(src.name).trim();
  def.description = text(src.description, LIMITS.longText);
  def.abilityOptions = uniqueStrings(src.abilityOptions, ABILITY_KEYS);
  def.feat = text(src.feat).trim() || null;
  def.skills = uniqueStrings(src.skills, SKILL_NAMES);
  def.skillChoices = list(src.skillChoices, (ch) => {
    if (!isObject(ch)) return null;
    const options = uniqueStrings(ch.options, SKILL_NAMES);
    if (!options.length) return null;
    return { count: int(ch.count, { min: 1, max: Math.min(4, options.length), fallback: 1 }), options };
  }, 4);
  def.featOptions = list(src.featOptions, (f) => text(f).trim() || null, 40);
  def.tools = list(src.tools, (t) => text(t).trim() || null, 20);
  def.languages = int(src.languages, { min: 0, max: 10, fallback: 0 });
  def.equipment = list(src.equipment, (e) => {
    if (!isObject(e) || !text(e.text, LIMITS.mediumText).trim()) return null;
    return { label: text(e.label, 20).trim() || '?', text: text(e.text, LIMITS.mediumText).trim() };
  }, 6);
  if (isObject(src.feature) && (text(src.feature.name).trim() || text(src.feature.text).trim())) {
    def.feature = { name: text(src.feature.name).trim(), text: text(src.feature.text, LIMITS.longText) };
  }
  return def;
}

/** Normaliza un rasgo con origen genérico. Nunca lanza; null si está vacío. */
export function normalizeTrait(raw) {
  if (!isObject(raw)) return null;
  const name = text(raw.name).trim();
  const description = text(raw.description, LIMITS.longText);
  if (!name && !description.trim()) return null;
  const id = text(raw.id, 60);
  return createTrait({
    ...(id ? { id } : {}),
    name: name || 'Rasgo sin nombre',
    description,
    origin: TRAIT_ORIGIN_KEYS.includes(raw.origin) ? raw.origin : 'otro',
    originDetail: text(raw.originDetail, LIMITS.mediumText),
    ref: text(raw.ref, 120) || null,
    effects: normalizeEffects(raw.effects),
    active: raw.active !== false,
    // Consumible permanente (AgSt 1.42): de qué objeto viene y cuántos se consumieron.
    ...(text(raw.consumedFrom, 120) ? { consumedFrom: text(raw.consumedFrom, 120), consumed: int(raw.consumed, { min: 1, max: 9999, fallback: 1 }) } : {}),
    // Efecto temporal de un consumible (2.35): se quita con «Terminar efecto».
    ...(raw.temporal === true ? { temporal: true, ...(text(raw.duration, 60) ? { duration: text(raw.duration, 60) } : {}) } : {}),
  });
}

/** Normaliza un vínculo con una criatura. Nunca lanza. */
export function normalizeCompanion(raw) {
  if (!isObject(raw)) return null;
  const id = text(raw.id, 60);
  const c = createCompanion({
    ...(id ? { id } : {}),
    bond: Object.hasOwn(BOND_TYPES, raw.bond) ? raw.bond : 'companero',
    name: text(raw.name).trim(),
    creatureRef: text(raw.creatureRef, 120) || null,
    currentHp: optionalInt(raw.currentHp, { min: -999, max: 9999 }),
    tempHp: int(raw.tempHp, { min: 0, max: 9999, fallback: 0 }),
    conditions: uniqueStrings(raw.conditions, CONDITIONS),
    present: raw.present !== false,
    origin: TRAIT_ORIGIN_KEYS.includes(raw.origin) ? raw.origin : 'otro',
    originDetail: text(raw.originDetail, LIMITS.mediumText),
    notes: text(raw.notes, LIMITS.longText),
  });
  if (isObject(raw.custom)) {
    const x = raw.custom;
    const entries = (list) => (Array.isArray(list) ? list : []).filter(isObject).slice(0, 20)
      .map((e) => ({ name: text(e.name, 120).trim(), text: text(e.text, LIMITS.mediumText) }))
      .filter((e) => e.name || e.text);
    const abilities = isObject(x.abilities) ? Object.fromEntries(ABILITY_KEYS.map((k) => [k, int(x.abilities[k], { min: 1, max: 30, fallback: 10 })])) : null;
    c.custom = {
      size: text(x.size, 40),
      type: text(x.type, 60),
      alignment: text(x.alignment, 60),
      ac: optionalInt(x.ac, { min: 0, max: 99 }),
      acNote: text(x.acNote, 80),
      hpMax: optionalInt(x.hpMax, { min: 1, max: 9999 }),
      hitDice: text(x.hitDice, 40),
      speed: text(x.speed, 120),
      abilities,
      saves: text(x.saves, 200),
      skills: text(x.skills, 300),
      resistances: text(x.resistances, 200),
      immunities: text(x.immunities, 200),
      vulnerabilities: text(x.vulnerabilities, 200),
      conditionImmunities: text(x.conditionImmunities, 200),
      senses: text(x.senses, 200),
      languages: text(x.languages, 200),
      challenge: text(x.challenge, 40),
      text: text(x.text, LIMITS.longText),
      multiattack: text(x.multiattack, LIMITS.mediumText),
      traits: entries(x.traits),
      actions: entries(x.actions),
      bonusActions: entries(x.bonusActions),
      reactions: entries(x.reactions),
      legendary: entries(x.legendary),
    };
  }
  // Sombra del Shadow Knight: desafío de la criatura de origen, sus PG originales…
  if (c.bond === 'sombra' && isObject(raw.sombra)) {
    const cr = text(raw.sombra.cr, 6).trim();
    c.sombra = {
      cr: /^(0|1\/8|1\/4|1\/2|[1-9]|[12]\d|30)$/.test(cr) ? cr : '0',
      hpOriginal: optionalInt(raw.sombra.hpOriginal, { min: 1, max: 9999 }),
    };
    // Elevación de la Calidad (índice 1–3), mejoras ganadas y capacidades elegidas.
    const nivel = int(raw.sombra.nivel, { min: 0, max: 3, fallback: 0 });
    if (nivel) c.sombra.nivel = nivel;
    const mejoras = (Array.isArray(raw.sombra.mejoras) ? raw.sombra.mejoras : []).filter(isObject).slice(0, 3)
      .filter((m) => ABILITY_KEYS.includes(m.a) && [1, 2, 4].includes(m.n)).map((m) => ({ a: m.a, n: m.n }));
    if (mejoras.length) c.sombra.mejoras = mejoras;
    if (raw.sombra.multiataque === true) c.sombra.multiataque = true;
    if (isObject(raw.sombra.elegidas)) {
      c.sombra.elegidas = Object.fromEntries(['habilidades', 'acciones', 'reacciones'].map((k) => [k,
        [...new Set((Array.isArray(raw.sombra.elegidas[k]) ? raw.sombra.elegidas[k] : []).map((x) => text(x, 160)).filter(Boolean))].slice(0, 10)]));
    }
  }
  if (!c.name && !c.creatureRef && !c.custom) return null;
  if (!c.name) c.name = 'Criatura';
  return c;
}

/**
 * Normaliza un objeto «personaje» (sin sobre). Nunca lanza.
 * @returns {{ character: ReturnType<typeof createCharacter>, warnings: string[] }}
 */
export function normalizeCharacter(raw) {
  const warnings = [];
  const d = createCharacter();
  const src = isObject(raw) ? raw : {};

  // Identidad
  const id = isObject(src.identity) ? src.identity : {};
  for (const key of Object.keys(d.identity)) {
    if (key === 'portrait') continue;
    d.identity[key] = text(id[key]);
  }
  d.identity.portrait = portrait(id.portrait, warnings);

  // Raza
  const race = isObject(src.race) ? src.race : {};
  // Razas renombradas: la clave vieja se traduce a la nueva al abrir la ficha.
  const raceKey = RACE_RENAMES[text(race.key)] ?? text(race.key);
  if (raceKey) {
    d.race.key = raceKey;
    if (!getRace(raceKey)) warnings.push(`La raza «${raceKey}» no existe en los datos actuales; se conserva sin bonificaciones.`);
  }
  d.race.abilityChoices = list(race.abilityChoices, (g) => uniqueStrings(g, ABILITY_KEYS), 10);
  d.race.languages = uniqueStrings(race.languages).map((l) => text(l)).slice(0, 30);
  // (1.30) Anatomía de los dracónidos: sólo se guarda si tiene alas o cola.
  if (isObject(race.anatomy) && (race.anatomy.alas === true || race.anatomy.cola === true)) {
    d.race.anatomy = { alas: race.anatomy.alas === true, cola: race.anatomy.cola === true };
  }
  if (isObject(race.feat) && text(race.feat.name)) {
    d.race.feat = { name: text(race.feat.name), ability: abilityOrNull(race.feat.ability) };
  }

  // Trasfondo
  const bg = isObject(src.background) ? src.background : {};
  if (bg.source === 'official' && text(bg.key)) {
    d.background.source = 'official';
    d.background.key = text(bg.key);
    if (!getOfficialBackground(d.background.key)) warnings.push(`El trasfondo «${d.background.key}» no existe en los datos actuales.`);
  } else if (bg.source === 'custom' && isObject(bg.custom)) {
    d.background.source = 'custom';
    d.background.custom = normalizeBackgroundDefinition(bg.custom);
    // Trasfondo de una campaña: referencia + copia (la copia viaja con el personaje).
    if (typeof bg.ref === 'string' && bg.ref.startsWith('hb:')) d.background.ref = text(bg.ref, 120);
    if (!d.background.custom.name) d.background.custom.name = 'Trasfondo propio';
  }
  if (d.background.source) {
    d.background.abilityMode = BACKGROUND_ABILITY_MODES.includes(bg.abilityMode) ? bg.abilityMode : 'none';
    d.background.abilityChoices = d.background.abilityMode === 'none' ? [] : uniqueStrings(bg.abilityChoices, ABILITY_KEYS).slice(0, 3);
    d.background.featAbility = abilityOrNull(bg.featAbility);
    d.background.equipmentChoice = text(bg.equipmentChoice, 20) || null;
    d.background.equipmentApplied = text(bg.equipmentApplied, 20) || null;
    d.background.featPick = text(bg.featPick).trim() || null;
    d.background.skillPicks = list(bg.skillPicks, (g) => uniqueStrings(g, SKILL_NAMES).slice(0, 4), 4);
    d.background.featureAlt = text(bg.featureAlt, 60).trim() || null;
  }

  // Atributos base
  const abilities = isObject(src.abilities) ? src.abilities : {};
  for (const key of ABILITY_KEYS) {
    d.abilities[key] = int(abilities[key], { min: MIN_ABILITY_SCORE, max: MAX_ABILITY_SCORE, fallback: 10 });
    const rawValue = Number(abilities[key]);
    if (abilities[key] !== undefined && Number.isFinite(rawValue) && rawValue !== d.abilities[key]) {
      warnings.push(`La puntuación de ${key} (${abilities[key]}) estaba fuera de rango y se ajustó a ${d.abilities[key]}.`);
    }
  }

  // Niveles: si uno es inválido se corta ahí, porque los posteriores dependen de él.
  const levels = Array.isArray(src.levels) ? src.levels.slice(0, MAX_LEVEL) : [];
  if (Array.isArray(src.levels) && src.levels.length > MAX_LEVEL) {
    warnings.push(`El personaje tenía más de ${MAX_LEVEL} niveles; se conservaron los primeros ${MAX_LEVEL}.`);
  }
  for (let i = 0; i < levels.length; i++) {
    const l = level(levels[i], i, warnings);
    if (!l) break;
    d.levels.push(l);
  }

  if (isObject(src.subclasses)) {
    for (const [rawClass, sub] of Object.entries(src.subclasses)) {
      const c = text(rawClass, 120);
      const s = text(sub, 120);
      if (!c || !s || !d.levels.some((l) => l.classKey === c)) continue;
      const cls = getClass(c);
      // Subclase-extensión Homebrew: se resuelve por referencia (o su instantánea).
      if (s.startsWith('hb:')) {
        const ext = engineOf('extension', s);
        if (!ext || ext.classKey === c) d.subclasses[c] = s;
        continue;
      }
      const options = cls ? Object.values(cls.niveles ?? {}).find((l) => l.subClase)?.subClase : null;
      if (cls && (!options || !Object.hasOwn(options, s))) {
        // La subclase ya no existe en los datos (p. ej. era un relleno copiado
        // de otra clase): se quita para que se pueda elegir de nuevo al subir.
        warnings.push(`${cls.subclaseNombre ?? 'Subclase'} de ${cls.nombre}: la opción elegida ya no existe en los datos; podrás elegir otra al subir de nivel.`);
        continue;
      }
      d.subclasses[c] = s;
    }
  }

  d.epicBoons = list(src.epicBoons, (b) => {
    if (!isObject(b) || !text(b.name)) return null;
    if (!getEpicBoon(text(b.name))) warnings.push(`La bendición «${text(b.name)}» no existe en los datos actuales.`);
    return { name: text(b.name), ability: abilityOrNull(b.ability) };
  }, 20);

  d.experience = int(src.experience, { min: 0, max: 10_000_000, fallback: 0 });

  const prof = isObject(src.proficiencies) ? src.proficiencies : {};
  d.proficiencies.skills = uniqueStrings(prof.skills, SKILL_NAMES);
  d.proficiencies.saves = uniqueStrings(prof.saves, ABILITY_KEYS);
  d.proficiencies.expertise = uniqueStrings(prof.expertise, SKILL_NAMES);

  const combat = isObject(src.combat) ? src.combat : {};
  d.combat.armorClass = int(combat.armorClass, { min: 0, max: 99, fallback: 10 });
  d.combat.armor = text(combat.armor);
  d.combat.inspiration = combat.inspiration === true;
  d.combat.currentHp = optionalInt(combat.currentHp, { min: -999, max: 9999 });
  d.combat.tempHp = int(combat.tempHp, { min: 0, max: 9999, fallback: 0 });
  d.combat.hpMaxReduction = int(combat.hpMaxReduction, { min: 0, max: 999, fallback: 0 });
  d.combat.exhaustion = int(combat.exhaustion, { min: 0, max: 6, fallback: 0 });
  if (isObject(combat.speedOverrides)) {
    for (const key of SPEED_KEYS) {
      const v = optionalInt(combat.speedOverrides[key], { min: 0, max: 999 });
      if (v !== null) d.combat.speedOverrides[key] = v;
    }
  }

  const eq = isObject(src.equipment) ? src.equipment : {};
  if (Array.isArray(eq.weapons)) {
    d.equipment.weapons = list(eq.weapons, (w) => (isObject(w)
      ? createWeapon({
        name: text(w.name), attackBonus: text(w.attackBonus, 20), damage: text(w.damage),
        // (1.56) Propiedades (munición, recarga…) y referencia al catálogo, si las tiene.
        ...(text(w.props, 200) ? { props: text(w.props, 200) } : {}),
        ...(typeof w.ref === 'string' && /^[\w:.-]{1,120}$/.test(w.ref) ? { ref: w.ref } : {}),
        ...(Number.isFinite(Number(w.weight)) && Number(w.weight) > 0 ? { weight: Math.min(9999, Math.round(Number(w.weight) * 100) / 100) } : {}),
        // (1.56) Disparos cargados de un arma con «Recarga N».
        ...(Number.isInteger(w.loaded) && w.loaded >= 0 ? { loaded: Math.min(999, w.loaded) } : {}),
        // (2.69) Detalle estructurado opcional (tipo, dados, extras, arma de fuego).
        ...(normalizarDetalle(w.detalle) ? { detalle: normalizarDetalle(w.detalle) } : {}),
      })
      : null), 30);
  }
  d.equipment.attacksNotes = text(eq.attacksNotes, LIMITS.longText);
  const coins = isObject(eq.coins) ? eq.coins : {};
  for (const key of Object.keys(d.equipment.coins)) {
    if (key === 'system') continue;
    d.equipment.coins[key] = int(coins[key], { min: 0, max: 99_999_999, fallback: 0 });
  }
  // Sistema monetario de estas monedas (ver domain/money.js). Sin él: D&D.
  d.equipment.coins.system = coins.system === 'lord100' ? 'lord100' : 'dnd';
  d.equipment.items = list(eq.items, (it) => (isObject(it)
    ? createItem({
      name: text(it.name), quantity: int(it.quantity, { min: 0, max: 99_999, fallback: 1 }), notes: text(it.notes, LIMITS.mediumText),
      // (2.23) Tipo del objeto (lo que es, aunque se llame distinto: «Mack bullet» de tipo «Balas de plomo»).
      ...(text(it.tipo, 60) ? { tipo: text(it.tipo, 60) } : {}),
      // (v3.2) Referencia opcional al catálogo de la Tienda: sólo se guarda si existe.
      ...(typeof it.ref === 'string' && /^[\w:.-]{1,120}$/.test(it.ref) ? { ref: it.ref } : {}),
      // (1.26) Inventario avanzado: sólo se guardan si están puestos.
      ...(it.equipped === true ? { equipped: true } : {}),
      ...(it.attuned === true ? { attuned: true } : {}),
      ...(it.consumable === true ? { consumable: true } : {}),
      // (2.35) Usos que le quedan a la unidad empezada de un consumible de varios usos.
      ...(int(it.dosis, { min: 0, max: 20, fallback: 0 }) > 0 ? { dosis: int(it.dosis, { min: 0, max: 20, fallback: 0 }) } : {}),
      // (1.35) Caramelo de atributo: qué atributo da (ver domain/candy.js).
      ...(ABILITY_KEYS.includes(it.candy) ? { candy: it.candy } : {}),
      ...(Number.isFinite(Number(it.weight)) && Number(it.weight) > 0 ? { weight: Math.min(9999, Math.round(Number(it.weight) * 100) / 100) } : {}),
      // (1.53) Guardado en una bolsa dimensional e icono elegido para la vista en casillas.
      ...(it.bag === 'dim' ? { bag: 'dim' } : {}),
      ...(typeof it.icon === 'string' && it.icon.length <= 8 && /^\p{Extended_Pictographic}/u.test(it.icon) ? { icon: it.icon } : {}),
      // (1.56) Categoría del objeto y, si es un arma guardada, sus datos de ataque.
      ...(CATEGORIA_KEYS.includes(it.cat) ? { cat: it.cat } : {}),
      ...(isObject(it.arma) && (text(it.arma.damage) || text(it.arma.attackBonus, 20)) ? {
        arma: { attackBonus: text(it.arma.attackBonus, 20), damage: text(it.arma.damage), ...(text(it.arma.props, 200) ? { props: text(it.arma.props, 200) } : {}),
          ...(normalizarDetalle(it.arma.detalle) ? { detalle: normalizarDetalle(it.arma.detalle) } : {}) },
      } : {}),
      // (1.43) Muescas de una herramienta de oficio (1.57: con 5 se rompe).
      ...(int(it.wear, { min: 0, max: 5, fallback: 0 }) > 0 ? { wear: int(it.wear, { min: 0, max: 5, fallback: 0 }) } : {}),
      // (1.60) Obra de la Forja: efectos que aplica equipada, sintonía, valor y firma.
      ...(Array.isArray(it.effects) && normalizeEffects(it.effects, 6).length ? { effects: normalizeEffects(it.effects, 6) } : {}),
      ...(it.requiresAttunement === true ? { requiresAttunement: true } : {}),
      ...(Number.isFinite(Number(it.valueCp)) && Number(it.valueCp) > 0 ? { valueCp: Math.min(1e9, Math.round(Number(it.valueCp))) } : {}),
      ...(isObject(it.forja) ? { forja: normalizeForjaFirma(it.forja) } : {}),
      // (2.37) Sastrería: la prenda (patrón, calidad, color, propiedad) y sus arreglos (rota, ajustada).
      ...(normalizarCostura(it.costura) ? { costura: normalizarCostura(it.costura) } : {}),
      // (2.51) Carpintería: la obra (patrón, madera, calidad, acabado).
      ...(normalizarCarpinteria(it.carpinteria) ? { carpinteria: normalizarCarpinteria(it.carpinteria) } : {}),
      // (2.23) Arma modificada en la Forja: su base y lo que se le hizo.
      ...(normalizarMod(it.mod) ? { mod: normalizarMod(it.mod) } : {}),
      // (1.99) Molde de la Forja (durabilidad) y plano de forja sin aprender.
      ...(isObject(it.molde) && /^[a-z0-9-]{1,40}$/.test(it.molde.id ?? '') ? { molde: {
        id: it.molde.id, max: int(it.molde.max, { min: 1, max: 9999, fallback: 50 }),
        dur: Math.min(int(it.molde.max, { min: 1, max: 9999, fallback: 50 }), int(it.molde.dur, { min: 0, max: 9999, fallback: 0 })),
        ...(typeof it.molde.mat === 'string' && /^[a-z]+:[a-z0-9-]{1,40}$/.test(it.molde.mat) ? { mat: it.molde.mat } : {}),
      } } : {}),
      ...(isObject(it.plano) && /^plano-[a-z0-9-]{1,40}$/.test(it.plano.id ?? '') ? { plano: { id: it.plano.id } } : {}),
      // (2.07) Ciclotecnia: grimorio con sus páginas y círculo trazado en su soporte.
      ...(isObject(it.grimorio) || it.ref === 'grimorio-ciclotecnia' ? { grimorio: normalizarGrimorio(it.grimorio) } : {}),
      ...(normalizarCirculo(it.circulo) ? { circulo: normalizarCirculo(it.circulo) } : {}),
      // (2.13) Cristal energizador: sus cargas.
      ...(esEnergizador(it) ? { energizador: normalizarEnergizador(it.energizador, it.quantity) } : {}),
      // (2.23) Celda de energía: su nivel y las cargas gastadas.
      ...(esCelda(it) && normalizarCelda(it.celda, it) ? { celda: normalizarCelda(it.celda, it) } : {}),
    })
    : null));
  d.equipment.treasure = text(eq.treasure, LIMITS.longText);

  const spells = isObject(src.spells) ? src.spells : {};
  d.spells.known = uniqueStrings(spells.known).map((s) => text(s)).slice(0, 400);
  d.spells.prepared = uniqueStrings(spells.prepared).map((s) => text(s)).slice(0, 400);
  // (2.07) Espacios de conjuro gastados.
  const slotsUsed = normalizeSlotsUsed(spells.slotsUsed);
  if (slotsUsed) d.spells.slotsUsed = slotsUsed;
  // Conjuros que el DM concedió fuera de las reglas (AgSt 1.78).
  if (Array.isArray(spells.excepciones)) {
    const seen = new Set();
    d.spells.excepciones = spells.excepciones
      .filter((x) => isObject(x) && typeof x.name === 'string' && x.name.trim() && !seen.has(x.name.trim()) && seen.add(x.name.trim()))
      .map((x) => ({ name: text(x.name).slice(0, 120), motivo: typeof x.motivo === 'string' ? text(x.motivo).slice(0, 120) : '' }))
      .slice(0, 100);
  }

  const notes = isObject(src.notes) ? src.notes : {};
  d.notes.languages = text(notes.languages, LIMITS.mediumText);
  d.notes.proficiencies = text(notes.proficiencies, LIMITS.mediumText);
  // Si conserva el texto original anterior de su raza (sin editar), pasa al nuevo formato.
  d.notes.raceTraits = actualizarRasgosRaza(d.race.key, text(notes.raceTraits, LIMITS.longText));
  d.notes.backstory = text(notes.backstory, LIMITS.longText);
  if (isObject(notes.classNotes)) {
    for (const [k, v] of Object.entries(notes.classNotes).slice(0, 30)) {
      d.notes.classNotes[text(k, 120)] = text(v, LIMITS.longText);
    }
  }

  // Competencias elegidas por dote (2.28).
  d.featChoices = normalizeFeatChoices(src.featChoices);

  // Elecciones de clase (sólo para clases que el personaje tiene).
  if (isObject(src.classChoices)) {
    for (const [cls, ch] of Object.entries(src.classChoices).slice(0, 30)) {
      const key = text(cls, 80);
      if (!key || !d.levels.some((l) => l.classKey === key) || !isObject(ch)) continue;
      d.classChoices[key] = { skills: uniqueStrings(ch.skills, SKILL_NAMES).slice(0, 18), saves: uniqueStrings(ch.saves, ABILITY_KEYS).slice(0, 6) };
    }
  }

  d.traits = list(src.traits, (t) => normalizeTrait(t), 100);
  // Extensiones de clase asignadas: { ref, code, at }. El código (si lo hay) se
  // conserva para que el servidor pueda comprobarlo al publicar.
  d.unlocks = list(src.unlocks, (u) => {
    if (!isObject(u)) return null;
    const ref = text(u.ref, 120);
    if (!ref.startsWith('hb:')) return null;
    const code = typeof u.code === 'string' && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(u.code) ? u.code : null;
    return { ref, code, at: text(u.at, 40) };
  }, 60).filter((u, i, all) => all.findIndex((x) => x.ref === u.ref) === i);
  // (v3.2) Personalidad: rasgos, ideal, vínculo, defecto y tablas del trasfondo.
  // Sólo se guarda si hay algo definido (las fichas viejas no cambian de huella).
  const personality = normalizePersonality(src.personality);
  if (personality) d.personality = personality;
  const affiliations = normalizeAffiliations(src.affiliations);
  if (affiliations) d.affiliations = affiliations;
  d.companions = list(src.companions, (x) => normalizeCompanion(x), 30);
  d.workshop = normalizeWorkshop(src.workshop);
  d.pacificar = normalizePacificar(src.pacificar);
  d.oficios = normalizarOficios(src.oficios);
  d.resources = normalizeResourcesState(src.resources);
  d.candy = normalizeCandyState(src.candy);

  if (isObject(src.campaign) && text(src.campaign.id, 40)) {
    d.campaign = { id: text(src.campaign.id, 40), name: text(src.campaign.name) };
  }

  if (isObject(src.content)) {
    for (const [ref, snap] of Object.entries(src.content).slice(0, 100)) {
      const r = text(ref, 120);
      if (!r.startsWith('hb:') || !isObject(snap) || !isObject(snap.data)) continue;
      d.content[r] = {
        type: text(snap.type, 20),
        version: int(snap.version, { min: 1, max: 1_000_000, fallback: 1 }),
        name: text(snap.name),
        data: snap.data,
      };
    }
  }

  const settings = isObject(src.settings) ? src.settings : {};
  d.settings.allowEpicBoons = settings.allowEpicBoons === true;
  // (2.09) Personaje DM: oficios al máximo y materiales infinitos (sólo fuera de campañas).
  if (settings.personajeDm === true) d.settings.personajeDm = true;

  return { character: d, warnings };
}

/**
 * Valida un documento completo (sobre + personaje), aplicando migraciones.
 * Lanza InvalidDocumentError si no es un documento de personaje utilizable.
 */
export function parseDocument(raw) {
  if (!isObject(raw)) {
    throw new InvalidDocumentError('El archivo no contiene un personaje válido.');
  }
  const migrated = migrateDocument(raw);
  if (migrated.format !== DOCUMENT_FORMAT) {
    throw new InvalidDocumentError('El archivo no es un personaje de Stories of Agarias.');
  }
  if (migrated.schemaVersion !== SCHEMA_VERSION) {
    throw new InvalidDocumentError(
      'Este personaje se creó con una versión más nueva de la aplicación. Actualiza la aplicación para abrirlo.',
    );
  }
  // Las instantáneas de Homebrew se registran ANTES de normalizar, para que la
  // validación reconozca la raza, clase o dotes Homebrew del personaje.
  const rawContent = isObject(migrated.character?.content) ? migrated.character.content : {};
  registerSnapshots(Object.fromEntries(Object.entries(rawContent).filter(([, v]) => isObject(v)).slice(0, 100)));
  const { character, warnings } = normalizeCharacter(migrated.character);
  return { character, warnings: [...(migrated.warnings ?? []), ...warnings] };
}

/** Problemas que impiden considerar «completo» un personaje (no impiden guardar). */
export function findIncompleteFields(character) {
  const issues = [];
  if (!character.identity.name.trim()) issues.push('El personaje no tiene nombre.');
  if (!character.race.key) issues.push('Falta elegir una raza.');
  if (character.levels.length === 0) issues.push('El personaje todavía no tiene nivel (elige una clase).');
  return issues;
}
