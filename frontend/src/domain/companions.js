// Criaturas vinculadas: la criatura (estadísticas) y el vínculo (relación).
//
// - La CRIATURA vive en el registro: Homebrew del DM («hb:…:criatura:…»), las
//   criaturas de sangre de Agarias («sangre:<id>») o un bloque propio guardado
//   en el propio vínculo (`custom`) cuando no está en ningún catálogo.
// - El VÍNCULO vive en el personaje: tipo (mascota, familiar…), nombre propio,
//   PG actuales, condiciones, si está presente, origen y notas.
// El tipo de vínculo es una etiqueta: las reglas concretas (un familiar no
// ataca, una invocación desaparece…) las da el rasgo o conjuro que la origina.

import { data } from '../data/index.js';
import { engineOf, getEntry } from '../content/registry.js';
import { createCompanion } from './schema.js';
import { normalizeCompanion } from './validation.js';
import { hitPoints, abilityScores, classLevels } from './rules.js';
import { getClass } from '../data/index.js';

const BLOOD_PREFIX = 'sangre:';
const CLASS_PREFIX = 'clase:';

/** Grupos de invocaciones de clase o raza habilitados (efecto `habilita: invocaciones_<grupo>`). */
export function enabledCreatureGroups(enabled) {
  return Object.keys(data.classCreatures).filter((g) => enabled?.has?.(`invocaciones_${g}`));
}

const evalAc = (ac, prof) => (typeof ac === 'number' ? ac : ac && typeof ac === 'object' ? (ac.base ?? 10) + (ac.bc ? prof : 0) : null);

function evalHp(hp, owner) {
  if (typeof hp === 'number') return hp;
  if (!hp || typeof hp !== 'object' || !owner) return null;
  const level = Math.max(1, owner.levels?.length ?? 0);
  const scores = abilityScores(owner);
  const mod = hp.atributo ? scores[hp.atributo]?.modifier ?? 0 : 0;
  return Math.max(1, (hp.base ?? 0) + (hp.porNivel ?? 0) * level + mod);
}

/** Opciones de criatura para un personaje: [{ ref, name, group }] */
export function creatureOptions({ blood = false, catalog = [], groups = [], raceKey = null } = {}) {
  const out = catalog.map((e) => ({ ref: e.ref, name: e.item.name, group: e.packName ?? 'Homebrew' }));
  for (const g of groups) {
    const grp = data.classCreatures[g];
    for (const [id, cr] of Object.entries(grp?.criaturas ?? {})) {
      // Grupos «porRaza» (Sujetos de origen): sólo la criatura de tu raza.
      if (grp.porRaza && !(cr.razas ?? []).includes(raceKey)) continue;
      out.push({ ref: `${CLASS_PREFIX}${g}:${id}`, name: cr.name, group: grp.nombre ?? g });
    }
  }
  if (blood) {
    for (const [id, c] of Object.entries(data.bloodCreatures)) out.push({ ref: `${BLOOD_PREFIX}${id}`, name: c.name, group: 'Criaturas de sangre' });
  }
  return out;
}

/**
 * Bloque de estadísticas de un vínculo, venga de donde venga.
 * @returns {{ name, source, size?, creatureType?, ac?, hpMax?, speed?, abilities?, lines: Array<{label,text}>, traits, actions, reactions, resistances, immunities, vulnerabilities, conditionImmunities, missing? }}
 */
export function creatureBlock(companion, owner) {
  return aplicarSombra(creatureBlockBase(companion, owner), companion, owner);
}

function creatureBlockBase(companion, owner) {
  const ref = companion.creatureRef;
  if (ref?.startsWith(BLOOD_PREFIX)) {
    const b = data.bloodCreatures[ref.slice(BLOOD_PREFIX.length)];
    if (!b) return { name: companion.name, source: 'Criatura de sangre', missing: true, lines: [], traits: [], actions: [], reactions: [] };
    const ownerHp = owner ? hitPoints(owner, abilityScores(owner)).max : 0;
    return {
      name: b.name,
      source: 'Criatura de sangre (Cazador · Orden del Invocador)',
      hpMax: Math.max(1, Math.floor((ownerHp * b.hpPercent) / 100)),
      hpNote: `${b.hpPercent}% de los PG máximos del invocador`,
      lines: [
        { label: 'Daño', text: b.damage },
        { label: `Ataque${b.attackName ? `: ${b.attackName}` : ''}`, text: b.attack },
        { label: 'Amplificación', text: b.amplification },
        ...(b.quirk && b.quirk !== '——' ? [{ label: 'Peculiaridad', text: b.quirk }] : []),
        ...(b.requirement && b.requirement !== '——' ? [{ label: 'Requisito', text: b.requirement }] : []),
      ],
      traits: [], actions: [], reactions: [],
    };
  }
  if (ref?.startsWith(CLASS_PREFIX)) {
    const [g, id] = ref.slice(CLASS_PREFIX.length).split(':');
    const grp = data.classCreatures[g];
    const b = grp?.criaturas?.[id];
    if (!b) return { name: companion.name, source: grp?.nombre ?? 'Invocación', missing: true, lines: [], traits: [], actions: [], reactions: [] };
    const level = Math.max(1, owner?.levels?.length ?? 0);
    const prof = 2 + Math.floor((level - 1) / 4);
    const mejoras = (b.mejoras ?? []).filter((m) => level >= m.nivel);
    return {
      name: b.name,
      source: grp.fuente ?? grp.nombre,
      size: b.size, creatureType: b.creatureType,
      ac: evalAc(b.ac, prof), hpMax: evalHp(b.hp, owner),
      hpNote: b.hp && typeof b.hp === 'object' ? b.hpTexto : undefined,
      speed: b.speed, abilities: b.abilities,
      capacity: b.capacidad !== false,
      lines: [
        ...(b.senses ? [{ label: 'Sentidos', text: b.senses }] : []),
        ...(b.languages ? [{ label: 'Idiomas', text: b.languages }] : []),
        ...(b.capacidad === false ? [{ label: 'Capacidad', text: 'No ocupa la Capacidad de Manifestación' }] : []),
      ],
      description: b.description,
      traits: [...(b.traits ?? []), ...mejoras.map((m) => ({ name: `Mejora (nivel ${m.nivel})`, text: m.texto }))],
      actions: b.actions ?? [], reactions: b.reactions ?? [],
    };
  }
  const item = ref ? engineOf('criatura', ref) : null;
  if (ref && (item || !companion.custom)) {
    const entry = getEntry(ref);
    if (!item) return { name: companion.name, source: 'Criatura no disponible', missing: true, lines: [], traits: [], actions: [], reactions: [] };
    return {
      name: item.name,
      source: entry?.origin === 'snapshot' ? 'Copia guardada en la ficha' : `Homebrew · ${entry?.packName ?? ''}`,
      size: item.size, creatureType: item.creatureType, alignment: item.alignment,
      ac: item.ac, hpMax: item.hp, hitDice: item.hitDice, speed: item.speed, abilities: item.abilities, challenge: item.challenge,
      lines: [
        ...(item.saves ? [{ label: 'Salvaciones', text: item.saves }] : []),
        ...(item.skills ? [{ label: 'Habilidades', text: item.skills }] : []),
        ...(item.senses ? [{ label: 'Sentidos', text: item.senses }] : []),
        ...(item.languages ? [{ label: 'Idiomas', text: item.languages }] : []),
      ],
      description: item.description,
      traits: item.traits, actions: item.actions, reactions: item.reactions,
      resistances: item.resistances, immunities: item.immunities, vulnerabilities: item.vulnerabilities, conditionImmunities: item.conditionImmunities,
    };
  }
  const x = companion.custom ?? {};
  const line = (label, text) => (text ? [{ label, text }] : []);
  return {
    name: companion.name,
    source: 'Bloque propio',
    size: x.size, creatureType: x.type, alignment: x.alignment,
    ac: x.ac ?? null, acNote: x.acNote, hpMax: x.hpMax ?? null, hitDice: x.hitDice, speed: x.speed,
    abilities: x.abilities ?? undefined, challenge: x.challenge,
    lines: [
      ...line('Salvaciones', x.saves), ...line('Habilidades', x.skills),
      ...line('Resistencias', x.resistances), ...line('Inmunidades', x.immunities), ...line('Vulnerabilidades', x.vulnerabilities),
      ...line('Inmune a', x.conditionImmunities), ...line('Sentidos', x.senses), ...line('Idiomas', x.languages),
    ],
    description: x.text,
    multiattack: x.multiattack || '',
    traits: x.traits ?? [], actions: x.actions ?? [], bonusActions: x.bonusActions ?? [], reactions: x.reactions ?? [], legendary: x.legendary ?? [],
  };
}

// ── Sombras del Shadow Knight ────────────────────────────────────────────

/**
 * Calidad de una sombra según el desafío (CR) de la criatura de origen
 * (Shadow Knight · Calidad de las Sombras): PG que conserva, cuántas
 * habilidades, acciones y reacciones mantiene y su nivel máximo de conjuro.
 * `elevar`: sombras de esa Calidad que hay que sacrificar para subirla
 * (Elevación de la Calidad); `mejora`: el aumento de característica que gana
 * al llegar a ella y su tope.
 */
export const CALIDADES_SOMBRA = Object.freeze([
  { id: 'blanca', nombre: 'Blanca', desde: 0, hasta: 7, pct: 50, habilidades: 1, acciones: 1, reacciones: 0, conjuro: '1 y 2', elevar: 4, mejora: 0, tope: 20 },
  { id: 'amarilla', nombre: 'Amarilla', desde: 8, hasta: 15, pct: 55, habilidades: 1, acciones: 1, reacciones: 1, conjuro: '3', elevar: 6, mejora: 1, tope: 20 },
  { id: 'naranja', nombre: 'Naranja', desde: 16, hasta: 22, pct: 60, habilidades: 2, acciones: 1, reacciones: 1, conjuro: '4', elevar: 8, mejora: 2, tope: 20 },
  { id: 'roja', nombre: 'Roja', desde: 23, hasta: 30, pct: 65, habilidades: 2, acciones: 2, reacciones: 1, conjuro: '4', elevar: 0, mejora: 4, tope: 23 },
]);
export const CRS = Object.freeze(['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))]);
const crNum = (cr) => (String(cr).includes('/') ? 0 : Number(cr) || 0);
const indiceCr = (cr) => Math.max(0, CALIDADES_SOMBRA.findIndex((q) => crNum(cr) >= q.desde && crNum(cr) <= q.hasta));

/**
 * Calidad de una sombra: la de su desafío o, si se elevó, la alcanzada
 * (`nivel`, índice en CALIDADES_SOMBRA). Acepta un CR o el objeto `sombra`.
 */
export function calidadSombra(sombraOCr) {
  const sb = sombraOCr && typeof sombraOCr === 'object' ? sombraOCr : { cr: sombraOCr };
  return CALIDADES_SOMBRA[Math.min(CALIDADES_SOMBRA.length - 1, Math.max(indiceCr(sb.cr), sb.nivel ?? 0))];
}
export const indiceCalidad = (q) => CALIDADES_SOMBRA.findIndex((x) => x.id === q.id);

/** PG de la sombra: el porcentaje de su Calidad sobre los PG de la criatura original (redondeo hacia abajo, mínimo 1). */
export const pgSombra = (hpOriginal, sombraOCr) => (hpOriginal ? Math.max(1, Math.floor((hpOriginal * calidadSombra(sombraOCr).pct) / 100)) : null);

/**
 * Límite de sombras del Shadow Knight según su tabla de progresión
 * («Sombras activas» / «Sombras reservadas» del último nivel alcanzado que
 * las cambia). Activa = presente; reservada = guardada en tu sombra.
 * → { activas, reservadas, usadasActivas, usadasReservadas, sobranActivas, sobranReservadas } o null
 */
export function limitesSombras(c) {
  const nivel = classLevels(c).shadow ?? 0;
  const cls = nivel ? getClass('shadow') : null;
  if (!cls) return null;
  let fila = null;
  for (let n = 1; n <= nivel; n++) {
    const cubo = cls.niveles?.[n]?.infoCubo;
    const ia = cubo?.columnas?.indexOf('Sombras activas') ?? -1;
    const ir = cubo?.columnas?.indexOf('Sombras reservadas') ?? -1;
    if (ia >= 0 && ir >= 0) fila = { activas: Number(cubo.filas[0][ia]) || 0, reservadas: Number(cubo.filas[0][ir]) || 0 };
  }
  if (!fila) return null;
  const sombras = (c.companions ?? []).filter((x) => x.bond === 'sombra');
  const usadasActivas = sombras.filter((x) => x.present).length;
  const usadasReservadas = sombras.length - usadasActivas;
  return {
    ...fila, usadasActivas, usadasReservadas,
    sobranActivas: Math.max(0, usadasActivas - fila.activas),
    sobranReservadas: Math.max(0, usadasReservadas - fila.reservadas),
  };
}

/** Los tres grupos que limita la Calidad y de qué listas del bloque salen. */
export const GRUPOS_SOMBRA = Object.freeze([
  { id: 'habilidades', nombre: 'Habilidades', singular: 'habilidad', listas: ['traits', 'bonusActions'] },
  { id: 'acciones', nombre: 'Acciones', singular: 'acción', listas: ['actions'] },
  { id: 'reacciones', nombre: 'Reacciones', singular: 'reacción', listas: ['reactions'] },
]);
/** ¿Es la entrada «Multiataque»? (no es una acción propia: combina ataques). */
export const esMultiataque = (e) => /^\s*multi-?ataque\b/i.test(e?.name ?? '');
/** Texto del multiataque de un bloque: el campo propio o una acción llamada así. */
export const multiataqueDe = (b) => b.multiattack || (b.actions ?? []).find(esMultiataque)?.text || '';

/** Clave estable de una capacidad: «lista|nombre» (o «lista|#i» si no tiene nombre). */
const claveCap = (lista, e, i) => `${lista}|${String(e.name ?? '').trim() || `#${i}`}`.slice(0, 160);

/**
 * Todo lo que tiene la criatura original, por grupo, y lo que conserva la
 * sombra. → { q, grupos: [{ id, nombre, max, todas: [{ clave, lista, name, text }], elegidas: Set }], pendiente }
 * `pendiente`: hay más de lo que su Calidad permite y aún no se eligió.
 */
export function capacidadesSombra(companion, owner, base = null) {
  const b = base ?? creatureBlockBase(companion, owner);
  const sb = companion.sombra ?? {};
  const q = calidadSombra(sb);
  let pendiente = false;
  const grupos = GRUPOS_SOMBRA.map((g) => {
    // El multiataque no ocupa un espacio de acción: se decide aparte.
    const todas = g.listas.flatMap((lista) => (b[lista] ?? []).map((e, i) => ({ clave: claveCap(lista, e, i), lista, name: e.name, text: e.text, e })))
      .filter((x) => !esMultiataque(x.e)).map(({ e, ...x }) => x);
    const max = q[g.id];
    let elegidas;
    if (todas.length <= max) elegidas = new Set(todas.map((x) => x.clave));
    else {
      const validas = (sb.elegidas?.[g.id] ?? []).filter((k) => todas.some((x) => x.clave === k)).slice(0, max);
      elegidas = new Set(validas);
      if (validas.length < max) pendiente = true;
    }
    return { ...g, max, todas, elegidas };
  });
  return { q, grupos, pendiente, multiataque: multiataqueDe(b), conservaMultiataque: sb.multiataque === true };
}

/** Ajusta un bloque al ser una sombra (PG, Calidad, mejoras y lo que conserva). */
export function aplicarSombra(block, companion, owner) {
  if (companion.bond !== 'sombra' || !companion.sombra) return block;
  const sb = companion.sombra;
  const { q, grupos, pendiente, multiataque, conservaMultiataque } = capacidadesSombra(companion, owner, block);
  const base = sb.hpOriginal ?? block.hpMax;
  const hp = pgSombra(base, sb);
  const elevada = indiceCalidad(q) > indiceCr(sb.cr);
  // Mejoras de Calidad: nunca por encima de 20 (23 la de la Calidad Roja).
  let abilities = block.abilities;
  if (abilities && sb.mejoras?.length) {
    abilities = { ...abilities };
    for (const m of sb.mejoras) {
      const tope = m.n >= 4 ? 23 : 20;
      abilities[m.a] = Math.max(abilities[m.a], Math.min(tope, abilities[m.a] + m.n));
    }
  }
  const conserva = (lista) => (block[lista] ?? []).filter((e, i) => !esMultiataque(e) && grupos.some((g) => g.elegidas.has(claveCap(lista, e, i))));
  const cuenta = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  return {
    ...block,
    abilities,
    hpMax: hp ?? block.hpMax,
    hpNote: base ? `${q.pct} % de los ${base} PG de la criatura original` : block.hpNote,
    calidad: q,
    elevada,
    pendiente,
    lines: [
      { label: 'Sombra', text: `Calidad ${q.nombre} (${elevada ? 'elevada; ' : ''}desafío ${sb.cr}) · conserva ${cuenta(q.habilidades, 'habilidad', 'habilidades')}, ${cuenta(q.acciones, 'acción', 'acciones')} y ${q.reacciones ? cuenta(q.reacciones, 'reacción', 'reacciones') : 'ninguna reacción'} · conjuros hasta nivel ${q.conjuro}` },
      ...(sb.mejoras?.length ? [{ label: 'Mejoras de Calidad', text: sb.mejoras.map((m) => `+${m.n} ${NOMBRE_ATRIBUTO[m.a] ?? m.a}`).join(', ') }] : []),
      ...(multiataque && !pendiente && !conservaMultiataque ? [{ label: 'Multiataque', text: 'La criatura original lo tenía; la sombra no lo conserva.' }] : []),
      ...(q.id === 'roja' ? [{ label: 'Ataques', text: 'Sus ataques se consideran mágicos.' }] : []),
      ...(pendiente ? [{ label: 'Pendiente', text: 'Tiene más capacidades de las que permite su Calidad: elige cuáles conserva.' }] : []),
      { label: 'Pierde', text: 'Resistencias, inmunidades, debilidades, regeneración, acciones legendarias y de guarida de la criatura original.' },
      ...block.lines.filter((l) => !['Resistencias', 'Inmunidades', 'Vulnerabilidades'].includes(l.label)),
    ],
    // Mientras no se elija, se ve todo (marcado como pendiente) para poder elegir.
    traits: pendiente ? block.traits : conserva('traits'),
    bonusActions: pendiente ? block.bonusActions : conserva('bonusActions'),
    actions: pendiente ? block.actions : conserva('actions'),
    multiattack: (pendiente || conservaMultiataque) && multiataque ? multiataque : '',
    reactions: pendiente ? block.reactions : conserva('reactions'),
    resistances: [], immunities: [], vulnerabilities: [], legendary: [],
  };
}

const NOMBRE_ATRIBUTO = { fuerza: 'Fuerza', destreza: 'Destreza', constitucion: 'Constitución', inteligencia: 'Inteligencia', sabiduria: 'Sabiduría', carisma: 'Carisma' };

/** Guarda qué capacidades conserva una sombra. → { character, errors } */
export function elegirCapacidadesSombra(c, id, elegidas, multiataque = undefined) {
  const comp = (c.companions ?? []).find((x) => x.id === id);
  if (!comp || comp.bond !== 'sombra') return { character: c, errors: ['Esa sombra ya no existe.'] };
  const { grupos } = capacidadesSombra(comp, c);
  for (const g of grupos) {
    const n = (elegidas[g.id] ?? []).filter((k) => g.todas.some((x) => x.clave === k)).length;
    if (n !== Math.min(g.max, g.todas.length)) return { character: c, errors: [`Elige ${Math.min(g.max, g.todas.length)} en «${g.nombre}».`] };
  }
  const sombra = { ...comp.sombra, elegidas };
  if (multiataque !== undefined) sombra.multiataque = multiataque === true;
  return updateCompanion(c, id, { sombra });
}

/**
 * Sombras que se pueden sacrificar para elevar `id`: las demás sombras de su
 * misma Calidad. → { q, siguiente, necesarias, candidatas: [comp], otras: [comp] }
 */
export function opcionesElevacion(c, id) {
  const comp = (c.companions ?? []).find((x) => x.id === id);
  if (!comp?.sombra) return null;
  const q = calidadSombra(comp.sombra);
  const siguiente = CALIDADES_SOMBRA[indiceCalidad(q) + 1] ?? null;
  const sombras = (c.companions ?? []).filter((x) => x.bond === 'sombra' && x.sombra && x.id !== id);
  return {
    q, siguiente, necesarias: q.elevar,
    candidatas: sombras.filter((x) => calidadSombra(x.sombra).id === q.id),
    otras: sombras.filter((x) => calidadSombra(x.sombra).id !== q.id),
  };
}

/**
 * Elevación de la Calidad: sacrifica `sacrificios` (ids) y sube una Calidad a
 * `id`, con su mejora de característica (`atributo`). Los PG actuales suben
 * lo mismo que su máximo. → { character, errors }
 */
export function elevarSombra(c, id, sacrificios, atributo) {
  const op = opcionesElevacion(c, id);
  if (!op) return { character: c, errors: ['Esa sombra ya no existe.'] };
  if (!op.siguiente) return { character: c, errors: ['La Calidad Roja es la más alta.'] };
  const ids = [...new Set(sacrificios)];
  if (ids.length !== op.necesarias || !ids.every((x) => op.candidatas.some((s) => s.id === x))) {
    return { character: c, errors: [`Elige ${op.necesarias} sombras ${op.q.nombre.toLowerCase()}s para sacrificar.`] };
  }
  if (op.siguiente.mejora && !Object.hasOwn(NOMBRE_ATRIBUTO, atributo)) return { character: c, errors: ['Elige la característica que mejora.'] };
  const comp = c.companions.find((x) => x.id === id);
  const antes = creatureBlock(comp, c).hpMax;
  const sombra = {
    ...comp.sombra,
    nivel: indiceCalidad(op.siguiente),
    mejoras: [...(comp.sombra.mejoras ?? []), ...(op.siguiente.mejora ? [{ a: atributo, n: op.siguiente.mejora }] : [])],
  };
  const despues = creatureBlock({ ...comp, sombra }, c).hpMax;
  const currentHp = comp.currentHp == null || antes == null || despues == null ? comp.currentHp : Math.min(despues, comp.currentHp + (despues - antes));
  const sin = { ...c, companions: c.companions.filter((x) => !ids.includes(x.id)) };
  return updateCompanion(sin, id, { sombra, currentHp });
}

/**
 * Capacidad de Manifestación: cuántas invocaciones están fuera y cuántas se
 * permiten (bono `invocaciones`). Sólo cuentan los vínculos de tipo
 * «invocación» presentes cuya criatura ocupa capacidad.
 */
export function summonUsage(c, capacity) {
  const out = (c.companions ?? []).filter((x) => x.bond === 'invocacion' && x.present && creatureBlock(x, c).capacity !== false);
  return { used: out.length, capacity, over: capacity > 0 && out.length > capacity };
}

/** ¿Se puede manifestar (marcar presente) esta criatura sin pasar la capacidad? */
export function canManifest(c, id, capacity) {
  const comp = (c.companions ?? []).find((x) => x.id === id);
  if (!comp || comp.present || comp.bond !== 'invocacion' || !(capacity > 0)) return true;
  if (creatureBlock(comp, c).capacity === false) return true;
  return summonUsage(c, capacity).used < capacity;
}

/** PG actuales (si no se han tocado, los máximos). */
export function companionHp(companion, block) {
  return companion.currentHp ?? block.hpMax ?? null;
}

// ── Cambios (devuelven un personaje NUEVO) ───────────────────────────────

export function addCompanion(c, raw) {
  // Sin nombre propio, la criatura de catálogo se llama como su bloque (no «Criatura»).
  const named = !raw?.name?.trim() && raw?.creatureRef ? { ...raw, name: creatureBlock({ creatureRef: raw.creatureRef, name: '' }, c).name ?? '' } : raw;
  const comp = normalizeCompanion({ ...createCompanion(), ...named });
  if (!comp) return { character: c, errors: ['Indica al menos un nombre o elige una criatura.'] };
  if ((c.companions ?? []).length >= 30) return { character: c, errors: ['Máximo 30 criaturas por personaje.'] };
  const next = structuredClone(c);
  next.companions = [...(next.companions ?? []), comp];
  return { character: next, errors: [] };
}

export function updateCompanion(c, id, patch) {
  const i = (c.companions ?? []).findIndex((x) => x.id === id);
  if (i < 0) return { character: c, errors: ['La criatura ya no existe.'] };
  const comp = normalizeCompanion({ ...c.companions[i], ...patch, id });
  if (!comp) return { character: c, errors: ['Datos no válidos.'] };
  const next = structuredClone(c);
  next.companions[i] = comp;
  return { character: next, errors: [] };
}

export function removeCompanion(c, id) {
  const next = structuredClone(c);
  next.companions = (next.companions ?? []).filter((x) => x.id !== id);
  return next;
}

/** Aplica daño (positivo) o curación (negativo) respetando 0 y el máximo. */
export function damageCompanion(c, id, amount, block) {
  const comp = (c.companions ?? []).find((x) => x.id === id);
  if (!comp) return c;
  const max = block?.hpMax ?? null;
  let hp = companionHp(comp, block ?? {}) ?? 0;
  let temp = comp.tempHp;
  if (amount > 0) {
    const absorbed = Math.min(temp, amount);
    temp -= absorbed;
    hp -= amount - absorbed;
  } else {
    hp -= amount;
  }
  hp = Math.max(0, max ? Math.min(max, hp) : hp);
  return updateCompanion(c, id, { currentHp: hp, tempHp: temp }).character;
}
