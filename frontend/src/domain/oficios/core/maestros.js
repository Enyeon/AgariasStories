/**
 * Maestros de oficio (AgSt 1.59).
 *
 * En el mundo de Lord 100, las profesiones de especialización (Herrería,
 * Carpintería, Alfarería, Sastrería, Cacería, Domesticación) se aprenden con
 * un Maestro del Gremio. Hay excepciones:
 *   - acceso innato por raza (enanos → forja, elfos → caza, dracónidos del
 *     Vacío → domesticación) o por clase (artífice, cazador, explorador);
 *   - el oficio de origen del PJ (ya tiene competencia con sus herramientas);
 *   - quien ya tenía experiencia en ese oficio antes de que existieran los
 *     Maestros (no se le quita lo que tenía).
 *
 * Lo aprendido se guarda en el mundo del mercado (world.maestros), porque el
 * DM tiene que poder concederlo sin tocar la ficha del jugador:
 *   world.maestros = {
 *     aprendidos:  { [charId]: { [profesion]: { maestro, nombre, dia } } },
 *     permisos:    { [charId]: { [maestroId]: dia } },      ← permiso del DM
 *     solicitudes: [{ id, charId, charName, maestroId, profesion, condicion, texto, dia, estado }]
 *   }
 *
 * Los maestros generados son deterministas (dependen sólo del piso).
 *
 * 2.22: en cada piso viven los maestros de los oficios cuyos materiales hay en
 * el piso (según los biomas de sus zonas, data/oficios/maestros.json → porPiso):
 * uno o dos por oficio, cada uno con una especialidad distinta. Los de oficios
 * que no necesitan maestro (minería, pesca…) son sólo lore: cuentan secretos,
 * no dan acceso. Los maestros de antes (l100-<piso>-0/1/alq) se siguen
 * encontrando por su id, para las solicitudes que quedaron pendientes.
 */
import data from '../../../data/oficios/maestros.json';
import estate from '../../../data/shop/estate.json';
import tower from '../../../data/shop/lord100.json';
import { RANGOS } from './maestria.js';
import alquimia from '../../../data/oficios/alquimia.json';
import { zonesOf, floorEconomy } from '../../../content/lord100.js';

export const PROFESIONES = data.profesiones;
export const CONDICIONES = data.condiciones;
const PROF = new Map(PROFESIONES.map((p) => [p.id, p]));
export const profesionDe = (id) => PROF.get(id) ?? null;
/** ¿Este oficio necesita Maestro? */
export const esProfesion = (oficio) => PROF.has(oficio);

const RANGO = new Map(RANGOS.map((r, i) => [r.id, { ...r, indice: i }]));
export const rangoMaestro = (id) => RANGO.get(id) ?? RANGO.get('novato');
const MINIMO = rangoMaestro(data.rangoMinimo).indice;
/** Un Novato o un Aprendiz no puede enseñar nada. */
export const puedeEnsenar = (rangoId) => rangoMaestro(rangoId).indice >= MINIMO;

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
const pick = (list, key) => list[hash(key) % list.length];
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ── Acceso ─────────────────────────────────────────────── */

/** Acceso innato de un personaje a una profesión → { texto } o null. */
export function accesoInnato(character, profesion) {
  const raza = norm(character?.race?.key);
  const clases = new Set((character?.levels ?? []).map((l) => l?.classKey).filter(Boolean));
  for (const r of data.innatos) {
    if (!r.oficios.includes(profesion)) continue;
    if (r.tipo === 'raza' && new RegExp(norm(r.patron)).test(raza) && !(r.excluir && new RegExp(norm(r.excluir)).test(raza))) return { texto: r.texto, fuente: character.race.key };
    if (r.tipo === 'clase' && clases.has(r.clase)) return { texto: r.texto, fuente: r.clase };
  }
  return null;
}

/**
 * ¿Puede el PJ trabajar en este oficio? → { ok, motivo, texto }
 *   motivo: 'libre' | 'fuera' (no es Lord 100) | 'innato' | 'origen' | 'previo' | 'aprendido' | 'falta'
 * `maestros` = world.maestros; `origen` = origenDe(...) del oficio; `xp` = experiencia previa.
 */
export function acceso({ character, charId, oficio, torre, maestros, origen = null, xp = 0 }) {
  if (!esProfesion(oficio)) return { ok: true, motivo: 'libre' };
  if (!torre) return { ok: true, motivo: 'fuera' };
  const inn = accesoInnato(character, oficio);
  if (inn) return { ok: true, motivo: 'innato', texto: inn.texto };
  if (origen) return { ok: true, motivo: 'origen', texto: `Ya dominas ${origen.fuente}.` };
  const ap = maestros?.aprendidos?.[charId]?.[oficio];
  if (ap) return { ok: true, motivo: 'aprendido', texto: `Te enseñó ${ap.nombre}.` };
  if (xp > 0) return { ok: true, motivo: 'previo', texto: 'Ya practicabas este oficio antes de llegar a la Torre.' };
  return { ok: false, motivo: 'falta', texto: 'Necesitas un Maestro. Búscalo en el Gremio de la Tienda (pestaña «Maestros»).' };
}

/* ── Maestros de cada piso ──────────────────────────────── */

/** Precio de la enseñanza (en pc): por rango, y un poco más en pisos altos. PROPUESTA */
export const precioEnsenanza = (rangoId, piso) => Math.round((data.precios[rangoId] ?? 0) * (1 + (piso ?? 0) / 100));

/** Rango de un maestro generado: los pisos altos tienen maestros mejores; Leyenda, nunca. */
function rangoGenerado(piso, key) {
  const techo = piso <= 35 ? 4 : 5; // hasta Maestro; Gran Maestro desde el piso 36
  const suelo = piso <= 10 ? 0 : piso <= 35 ? 1 : 2;
  const span = techo - suelo + 1;
  // Sesgo hacia abajo (el menor de dos dados), con un empujón de vez en cuando.
  const base = Math.min(hash(`${key}|a`) % span, hash(`${key}|b`) % span) + (hash(`${key}|c`) % 4 === 0 ? 1 : 0);
  // 2.06: un maestro siempre puede enseñar (como mínimo el rango que pide enseñar).
  // Sólo sube a los que quedaban por debajo; los demás conservan su rango.
  return RANGOS[Math.max(MINIMO, Math.min(techo, suelo + base))].id;
}

function generado(piso, i) {
  const key = `maestro|${piso}|${i}`;
  const prof = PROFESIONES[(hash(key) + i * 3) % PROFESIONES.length];
  const rango = rangoGenerado(piso, key);
  const realm = tower.realms.find((r) => piso >= r.from && piso <= r.to);
  const c = hash(`${key}|cond`) % 4;
  const condicion = c < 2 ? 'pago' : c === 2 ? 'favor' : 'obra';
  return {
    id: `l100-${piso}-${i}`,
    nombre: `${pick(estate.names, key)} ${pick(estate.surnames, `${key}|s`)}`,
    profesion: prof.id,
    rango,
    piso,
    condicion,
    raza: realm ? pick(realm.races, `${key}|r`) : null,
    retrato: pick(['🧔', '👩', '🧓', '👨‍🦰', '👩‍🦳', '🧑‍🦱', '👱', '🧕', '👨‍🦲', '👵'], key),
    titulo: prof.nombre,
    favor: condicion === 'favor' ? pick(data.favores[prof.id], `${key}|fav`) : null,
    obra: condicion === 'obra' ? data.obras[prof.id] : null,
    texto: '',
  };
}

/*
 * Maestro alquimista (AgSt 1.85): uno por piso, APARTE de los dos generados
 * (así no cambia la profesión de ningún maestro que ya existía). No da acceso
 * al oficio (el Alquimista es libre): enseña recetas.
 */
export const PROF_ALQUIMIA = Object.freeze({ id: 'alquimia', nombre: 'Alquimia', icono: '⚗️', maestro: 'Maestro alquimista' });

function alquimista(piso) {
  const key = `maestro|${piso}|alq`;
  const base = RANGOS.findIndex((r) => r.id === rangoGenerado(piso, key));
  const rango = RANGOS[Math.max(alquimia.ensenanza.rangoMinimoMaestro, base)].id;
  const realm = tower.realms.find((r) => piso >= r.from && piso <= r.to);
  const c = hash(`${key}|cond`) % 4;
  const condicion = c < 2 ? 'pago' : c === 2 ? 'favor' : 'obra';
  return {
    id: `l100-${piso}-alq`,
    nombre: `${pick(estate.names, key)} ${pick(estate.surnames, `${key}|s`)}`,
    profesion: 'alquimia',
    rango,
    piso,
    condicion,
    raza: realm ? pick(realm.races, `${key}|r`) : null,
    retrato: pick(['🧙', '🧝', '🧑‍🔬', '👩‍🔬', '👨‍🔬', '🧓'], key),
    titulo: PROF_ALQUIMIA.maestro,
    favor: condicion === 'favor' ? pick(alquimia.ensenanza.favores, `${key}|fav`) : null,
    obra: condicion === 'obra' ? alquimia.ensenanza.obra : null,
    texto: 'Enseña recetas de alquimia (el oficio no necesita maestro).',
    recetas: true,
  };
}

/* ── 2.22: maestros según lo que hay en el piso ─────────── */

const POR_PISO = Object.entries(data.porPiso).filter(([k]) => !k.startsWith('$'));
const ACENTOS = { carbon: 'carbón', estano: 'estaño', arana: 'araña', volcanico: 'volcánico', draconico: 'dracónico', mitral: 'mitral' };
const etiqueta = (t) => { const x = t.replace(/^#/, '').replace(/^oficio:/, ''); return (ACENTOS[x] ?? x).replace(/-/g, ' '); };

/** Lo que hay en un piso: etiquetas de su economía y oficios de sus zonas. */
export function materialesDePiso(piso) {
  const e = floorEconomy(piso);
  const tags = new Set([...e.abundant, ...e.common, ...e.scarce]);
  const oficios = new Set(zonesOf(piso).flatMap((z) => tower.oficios?.biomas?.[z.biome] ?? []));
  return { tags, oficios };
}

/** Oficios con maestros en un piso → [{ id, cfg, materiales: [texto] }] */
export function oficiosDePiso(piso) {
  const { tags, oficios } = materialesDePiso(piso);
  const hay = (o) => (o.startsWith('oficio:') ? oficios.has(o.slice(7)) : tags.has(o));
  return POR_PISO.filter(([, cfg]) => cfg.requiere.every((g) => g.some(hay))).map(([id, cfg]) => ({
    id, cfg, materiales: [...new Set(cfg.requiere.flatMap((g) => g.filter(hay)).filter((o) => !o.startsWith('oficio:')).map(etiqueta))],
  }));
}

const profDe = (id, cfg) => (id === 'alquimia' ? PROF_ALQUIMIA : profesionDe(id) ?? { id, nombre: cfg.nombre, icono: cfg.icono, maestro: cfg.titulo });

function delOficio(piso, { id, cfg, materiales }, k) {
  const key = `maestro|${piso}|${id}|${k}`;
  const prof = profDe(id, cfg);
  const realm = tower.realms.find((r) => piso >= r.from && piso <= r.to);
  const esAlq = id === 'alquimia';
  const base = RANGOS.findIndex((r) => r.id === rangoGenerado(piso, key));
  const rango = esAlq ? RANGOS[Math.max(alquimia.ensenanza.rangoMinimoMaestro, base)].id : RANGOS[base].id;
  const c = hash(`${key}|cond`) % 4;
  const condicion = cfg.lore ? null : c < 2 ? 'pago' : c === 2 ? 'favor' : 'obra';
  const esp = cfg.especialidades[(hash(`${piso}|${id}`) + k) % cfg.especialidades.length];
  const favores = esAlq ? alquimia.ensenanza.favores : data.favores[id];
  return {
    id: `l100-${piso}-${id}-${k}`,
    nombre: `${pick(estate.names, key)} ${pick(estate.surnames, `${key}|s`)}`,
    profesion: id,
    rango,
    piso,
    condicion,
    raza: realm ? pick(realm.races, `${key}|r`) : null,
    retrato: pick(esAlq ? ['🧙', '🧝', '🧑‍🔬', '👩‍🔬', '👨‍🔬', '🧓'] : ['🧔', '👩', '🧓', '👨‍🦰', '👩‍🦳', '🧑‍🦱', '👱', '🧕', '👨‍🦲', '👵'], key),
    titulo: prof.maestro,
    favor: condicion === 'favor' && favores ? pick(favores, `${key}|fav`) : null,
    obra: condicion === 'obra' ? (esAlq ? alquimia.ensenanza.obra : data.obras[id] ?? null) : null,
    especialidad: esp,
    materiales,
    texto: `Enseña sobre todo ${esp}.${cfg.lore ? ' Este oficio no necesita maestro: te cuenta sus secretos.' : esAlq ? ' Enseña recetas de alquimia (el oficio no necesita maestro).' : ''}`,
    ...(esAlq ? { recetas: true } : {}),
    ...(cfg.lore ? { lore: true, prof } : {}),
  };
}

/** Los maestros que viven en un piso (sin los fijos). */
function delPiso(piso) {
  return oficiosDePiso(piso).flatMap((o) => {
    const n = Math.max(1, Math.min(o.cfg.cuantos ?? 1, 1 + (hash(`${piso}|${o.id}|n`) % (o.cfg.cuantos ?? 1))));
    return Array.from({ length: n }, (_, k) => delOficio(piso, o, k));
  });
}

const FIJOS = data.fijos.map((f) => ({ ...f, titulo: profesionDe(f.profesion)?.maestro ?? '', fijo: true }));

const completar = (p) => (m) => ({
  ...m,
  rangoInfo: rangoMaestro(m.rango),
  prof: m.prof ?? (m.profesion === 'alquimia' ? PROF_ALQUIMIA : profesionDe(m.profesion)),
  ensena: puedeEnsenar(m.rango),
  precio: m.condicion === 'pago' && m.profesion !== 'alquimia' ? precioEnsenanza(m.rango, p) : 0,
});

/** Maestros de un piso: los fijos (Belmor y Elsa Pato están siempre en el 3) y los que viven ahí según sus materiales (2.22). */
export function maestrosDePiso(piso) {
  const p = Math.trunc(Number(piso) || 0);
  if (p < 1 || p > 99) return [];
  const fijos = FIJOS.filter((f) => f.piso === p);
  return [...fijos, ...delPiso(p)].filter((m) => puedeEnsenar(m.rango)).map(completar(p));
}

/** Los maestros de antes de 2.22 (sólo para encontrar los de solicitudes viejas). */
function deAntes(p) {
  return [generado(p, 0), generado(p, 1), alquimista(p)].filter((m) => puedeEnsenar(m.rango)).map(completar(p));
}

/** Un maestro por su id (fijo, del piso o de antes de 2.22). */
export function maestroPorId(id) {
  const fijo = FIJOS.find((f) => f.id === id);
  if (fijo) return maestrosDePiso(fijo.piso).find((m) => m.id === id) ?? null;
  const nuevo = /^l100-(\d+)-[a-z]+-\d+$/.exec(String(id ?? ''));
  if (nuevo) return maestrosDePiso(Number(nuevo[1])).find((x) => x.id === id) ?? null;
  const viejo = /^l100-(\d+)-(\d+|alq)$/.exec(String(id ?? ''));
  return viejo ? deAntes(Number(viejo[1])).find((x) => x.id === id) ?? null : null;
}
