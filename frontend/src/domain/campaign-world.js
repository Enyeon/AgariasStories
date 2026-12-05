// Mundo narrativo de la campaña: lugares, PNJ, facciones, misiones, pistas y
// notas, con lo que cada jugador ha descubierto (ver
// supabase/migrations/20261119000000_mundo_sesiones.sql).
//
// Distinto del «Mundo de la Tienda» (regiones/facciones económicas del
// Homebrew): esto es lo que el DM cuenta y los jugadores van descubriendo.

export const WORLD_KINDS = Object.freeze({
  mision: { label: 'Misión', plural: 'Misiones', icon: '📜' },
  lugar: { label: 'Lugar', plural: 'Lugares', icon: '🗺️' },
  pnj: { label: 'PNJ', plural: 'PNJ', icon: '🧑' },
  // AgSt 1.91: «faccion» es ahora cualquier organización (facción, gremio, orden, culto…).
  faccion: { label: 'Organización', plural: 'Organizaciones', icon: '🏛️' },
  pista: { label: 'Pista', plural: 'Pistas', icon: '🔎' },
  nota: { label: 'Nota', plural: 'Notas', icon: '📝' },
});

export const QUEST_STATUS = Object.freeze({
  activa: { label: 'Activa', badge: 'badge--accent' },
  'en-pausa': { label: 'En pausa', badge: '' },
  completada: { label: 'Completada', badge: 'badge--success' },
  fallida: { label: 'Fallida', badge: 'badge--danger' },
});

export const ATTITUDES = Object.freeze({
  desconocido: { label: 'Actitud desconocida', icon: '❔' },
  amistoso: { label: 'Amistoso', icon: '🙂' },
  neutral: { label: 'Neutral', icon: '😐' },
  hostil: { label: 'Hostil', icon: '😠' },
});

export const REVEAL = Object.freeze({
  oculto: { label: 'Oculto: sólo el DM', short: 'Oculto', icon: '🙈' },
  todos: { label: 'Descubierto por toda la campaña', short: 'Descubierto', icon: '👁' },
  algunos: { label: 'Descubierto por algunos', short: 'Algunos', icon: '👤' },
  autor: { label: 'Privada: sólo tú (ni el DM)', short: 'Privada', icon: '🔒' },
});

/** Tipos de organización (AgSt 1.91). */
export const ORG_TIPOS = Object.freeze({
  faccion: { label: 'Facción', icon: '🏳️' },
  gremio: { label: 'Gremio', icon: '⚒️' },
  alianza: { label: 'Alianza', icon: '🛡️' },
  orden: { label: 'Orden', icon: '⚔️' },
  culto: { label: 'Culto', icon: '🕯️' },
  casa: { label: 'Casa noble', icon: '👑' },
  compania: { label: 'Compañía', icon: '💼' },
  sociedad: { label: 'Sociedad secreta', icon: '🎭' },
  gobierno: { label: 'Gobierno o ciudad', icon: '🏰' },
  otra: { label: 'Otra', icon: '🏛️' },
});

/** Relación entre organizaciones. */
export const ORG_RELACIONES = Object.freeze({
  aliada: { label: 'Aliada', icon: '🤝' },
  neutral: { label: 'Neutral', icon: '😐' },
  rival: { label: 'Rival', icon: '⚡' },
  guerra: { label: 'En guerra', icon: '⚔️' },
});

/** Niveles de reputación de un PJ con una organización (−100 … +100). PROPUESTA */
export const REPUTACION = Object.freeze([
  { min: -100, label: 'Enemigo', icon: '💀' },
  { min: -60, label: 'Hostil', icon: '😠' },
  { min: -20, label: 'Neutral', icon: '😐' },
  { min: 21, label: 'Amistoso', icon: '🙂' },
  { min: 61, label: 'Honrado', icon: '🎖️' },
  { min: 91, label: 'Venerado', icon: '🌟' },
]);
export const nivelReputacion = (v) => [...REPUTACION].reverse().find((n) => (Number(v) || 0) >= n.min) ?? REPUTACION[2];

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const ID = /^[a-z0-9]{6,24}$/;

/** Datos públicos de una entrada, según su tipo. */
export function normalizeWorldData(kind, raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { summary: str(r.summary, 600), details: str(r.details, 8000) };
  const tags = Array.isArray(r.tags) ? [...new Set(r.tags.map((t) => str(t, 30)).filter(Boolean))].slice(0, 10) : [];
  if (tags.length) out.tags = tags;
  if (ID.test(r.placeId ?? '')) out.placeId = r.placeId;
  if (kind === 'pnj') {
    out.role = str(r.role, 80);
    out.attitude = ATTITUDES[r.attitude] ? r.attitude : 'desconocido';
    if (ID.test(r.factionId ?? '')) out.factionId = r.factionId;
  }
  if (kind === 'faccion') {
    const o = normalizeOrg(r.org);
    if (o) out.org = o;
  }
  if (kind === 'mision') {
    const q = r.quest && typeof r.quest === 'object' ? r.quest : {};
    out.quest = {
      status: QUEST_STATUS[q.status] ? q.status : 'activa',
      objectives: (Array.isArray(q.objectives) ? q.objectives : [])
        .map((o) => ({ text: str(o?.text, 200), done: o?.done === true })).filter((o) => o.text).slice(0, 30),
      reward: str(q.reward, 300),
    };
    if (ID.test(r.giverId ?? '')) out.giverId = r.giverId;
  }
  return out;
}

/** Notas secretas del DM (y, en una organización, sus miembros ocultos). */
export function normalizeSecret(raw = {}) {
  const out = { text: str(raw?.text, 8000) };
  const ocultos = miembros(raw?.miembros);
  if (ocultos.length) out.miembros = ocultos;
  return out;
}

const PC_ID = /^[\w-]{1,80}$/;
function miembros(list) {
  return (Array.isArray(list) ? list : []).filter((m) => m && typeof m === 'object').slice(0, 60).map((m) => {
    const tipo = m.tipo === 'pnj' ? 'pnj' : m.tipo === 'pj' ? 'pj' : 'otro';
    const ref = tipo === 'pnj' ? (ID.test(m.ref ?? '') ? m.ref : '') : tipo === 'pj' ? (PC_ID.test(m.ref ?? '') ? m.ref : '') : '';
    const nombre = str(m.nombre, 80);
    if (!ref && !nombre) return null;
    return { tipo: ref || tipo === 'otro' ? tipo : 'otro', ...(ref ? { ref } : {}), nombre, rango: str(m.rango, 40), ...(str(m.nota, 120) ? { nota: str(m.nota, 120) } : {}) };
  }).filter(Boolean);
}

/**
 * Datos de una organización (AgSt 1.91): tipo, emblema, lema, líder (PNJ),
 * rangos (de menor a mayor), miembros públicos, reputación de cada PJ
 * (−100 … +100) y relaciones con otras organizaciones. La sede es `placeId`.
 */
export function normalizeOrg(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tipo = ORG_TIPOS[raw.tipo] ? raw.tipo : 'faccion';
  const reputacion = {};
  for (const [k, v] of Object.entries(raw.reputacion && typeof raw.reputacion === 'object' ? raw.reputacion : {}).slice(0, 60)) {
    const n = Math.trunc(Number(v));
    if (PC_ID.test(k) && Number.isFinite(n) && n !== 0) reputacion[k] = Math.max(-100, Math.min(100, n));
  }
  const relaciones = (Array.isArray(raw.relaciones) ? raw.relaciones : [])
    .filter((x) => x && ID.test(x.orgId ?? '') && ORG_RELACIONES[x.estado]).slice(0, 30).map((x) => ({ orgId: x.orgId, estado: x.estado }));
  return {
    tipo,
    emblema: str(raw.emblema, 8),
    lema: str(raw.lema, 160),
    ...(ID.test(raw.liderId ?? '') ? { liderId: raw.liderId } : {}),
    rangos: [...new Set((Array.isArray(raw.rangos) ? raw.rangos : []).map((x) => str(x, 40)).filter(Boolean))].slice(0, 15),
    miembros: miembros(raw.miembros),
    reputacion,
    relaciones,
  };
}

/** Icono de una organización: su emblema o el de su tipo. */
export const iconoOrg = (e) => e?.data?.org?.emblema || ORG_TIPOS[e?.data?.org?.tipo]?.icon || WORLD_KINDS.faccion.icon;

/** Relaciones de una organización, también las que declaran las demás hacia ella. */
export function relacionesDe(entry, entries) {
  const out = new Map();
  for (const r of entry?.data?.org?.relaciones ?? []) out.set(r.orgId, r.estado);
  for (const e of entries ?? []) {
    if (e.kind !== 'faccion' || e.entryId === entry.entryId) continue;
    const r = e.data?.org?.relaciones?.find((x) => x.orgId === entry.entryId);
    if (r && !out.has(e.entryId)) out.set(e.entryId, r.estado);
  }
  return [...out].map(([orgId, estado]) => ({ orgId, estado }));
}

/** Objetivos cumplidos / total de una misión. */
export function questProgress(entry) {
  const list = entry?.data?.quest?.objectives ?? [];
  return { done: list.filter((o) => o.done).length, total: list.length };
}

/** Orden de lectura: misiones activas primero, luego por tipo y nombre. */
export function sortWorld(entries) {
  const kindOrder = Object.keys(WORLD_KINDS);
  const questRank = (e) => (e.kind !== 'mision' ? 0 : ({ activa: 0, 'en-pausa': 1, completada: 2, fallida: 3 })[e.data?.quest?.status] ?? 0);
  return [...entries].sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind)
    || questRank(a) - questRank(b) || a.title.localeCompare(b.title, 'es'));
}

/** Busca por título, resumen, detalles y etiquetas (sin acentos). */
export function matchesQuery(entry, query) {
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const q = fold(query).trim();
  if (!q) return true;
  const hay = fold([entry.title, entry.data?.summary, entry.data?.details, ...(entry.data?.tags ?? []), entry.data?.role, entry.data?.org?.lema, ORG_TIPOS[entry.data?.org?.tipo]?.label].join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}

/** Entradas relacionadas: lo que está en un lugar, miembros de una facción, misiones de un PNJ. */
export function relatedTo(entry, entries) {
  return entries.filter((e) => e.entryId !== entry.entryId && (
    e.data?.placeId === entry.entryId || e.data?.factionId === entry.entryId || e.data?.giverId === entry.entryId
    || entry.data?.placeId === e.entryId || entry.data?.factionId === e.entryId || entry.data?.giverId === e.entryId
    || entry.data?.org?.liderId === e.entryId || e.data?.org?.liderId === entry.entryId
    || (entry.data?.org?.miembros ?? []).some((m) => m.tipo === 'pnj' && m.ref === e.entryId)));
}
