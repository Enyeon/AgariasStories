// Biblioteca de Agarias (AgSt 2.70): libros narrativos de cada campaña.
//
// Las claves salen de las membresías del dispositivo, como el resto de las
// campañas; los permisos (escritores, borradores, notas, enlace público) los
// decide el servidor. Aquí: llamadas, mensajes de error propios de los libros,
// caché de ilustraciones y lo que es de cada lector en este dispositivo
// (progreso, marcadores y preferencias de lectura).

import { campaignApi as defaultApi, ApiError } from './api.js';

const MESSAGES = {
  forbidden: 'No puedes hacer eso en este libro (sólo el DM o los escritores que invite).',
  not_found: 'Ese libro o capítulo ya no existe, o todavía no está publicado.',
  conflict: 'Alguien guardó esta sección mientras la editabas. Copia tu texto, recarga y vuelve a aplicarlo.',
  not_empty: 'El capítulo todavía tiene secciones: muévelas a otro capítulo o bórralas antes.',
  payload_too_large: 'Se alcanzó un límite del libro (10 libros por campaña, 200 capítulos, 300 secciones, 80 ilustraciones o 200 KB por sección).',
  invalid: 'Hay datos que no son válidos (revisa títulos e ilustraciones).',
  server_not_ready: 'El servidor todavía no tiene la Biblioteca: hay que aplicar en Supabase la migración 20261224000000_biblioteca.sql.',
};

/** Error con el texto pensado para la Biblioteca. */
export function libroError(err) {
  if (!(err instanceof ApiError)) return err;
  const msg = MESSAGES[err.code] ?? err.userMessage;
  return Object.assign(new ApiError(err.code, msg, err.status), { userMessage: msg, rpc: err.rpc });
}
const wrap = (p) => p.catch((err) => { throw libroError(err); });

// ── Lo de cada lector (en este dispositivo) ─────────────────────────────

const LS = 'agarias-dnd:';
const K_PROGRESO = `${LS}libros-progreso`;
const K_MARCADORES = `${LS}libros-marcadores`;
const K_LECTOR = `${LS}lector`;

function leer(key, fb) {
  try { const v = JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null'); return v ?? fb; } catch { return fb; }
}
function guardar(key, v) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(v)); } catch { /* sin espacio o modo privado: no pasa nada */ }
}

/** Clave de un libro para el progreso: «campaña/libro» o «pub/enlace». */
export const claveLibro = ({ campaignId, bookId, publicId }) => (publicId ? `pub/${publicId}` : `${campaignId}/${bookId}`);

export const PREFS_LECTOR = {
  tamano: { min: 14, max: 26, def: 18 },
  temas: { noche: 'Noche', pergamino: 'Pergamino', sepia: 'Sepia' },
  letras: { serif: 'Libro (serif)', sans: 'Sencilla' },
  anchos: { estrecho: 'Estrecho', normal: 'Normal', ancho: 'Ancho' },
};

export const lector = {
  prefs() {
    const p = leer(K_LECTOR, {});
    const n = Number(p.tamano);
    return {
      tamano: Number.isFinite(n) ? Math.min(PREFS_LECTOR.tamano.max, Math.max(PREFS_LECTOR.tamano.min, Math.round(n))) : PREFS_LECTOR.tamano.def,
      tema: Object.hasOwn(PREFS_LECTOR.temas, p.tema) ? p.tema : 'noche',
      letra: Object.hasOwn(PREFS_LECTOR.letras, p.letra) ? p.letra : 'serif',
      ancho: Object.hasOwn(PREFS_LECTOR.anchos, p.ancho) ? p.ancho : 'normal',
    };
  },
  guardarPrefs(p) { guardar(K_LECTOR, { ...lector.prefs(), ...p }); },
  progreso: (clave) => leer(K_PROGRESO, {})[clave] ?? null,
  guardarProgreso(clave, { sectionId, offset = 0, pct = null }) {
    const all = leer(K_PROGRESO, {});
    all[clave] = { sectionId, offset: Math.max(0, Math.min(1, Number(offset) || 0)), ...(pct != null ? { pct } : {}), at: new Date().toISOString() };
    // No crece sin límite: se quedan los 60 libros leídos más recientes.
    const keys = Object.keys(all).sort((a, b) => String(all[b].at).localeCompare(String(all[a].at)));
    for (const k of keys.slice(60)) delete all[k];
    guardar(K_PROGRESO, all);
  },
  marcadores: (clave) => leer(K_MARCADORES, {})[clave] ?? [],
  guardarMarcadores(clave, list) {
    const all = leer(K_MARCADORES, {});
    all[clave] = list.slice(0, 50);
    if (!all[clave].length) delete all[clave];
    guardar(K_MARCADORES, all);
  },
};

// ── Servidor ─────────────────────────────────────────────────────────────

export function createLibros({ api = defaultApi, homebrew }) {
  const keyOf = (id) => {
    const key = homebrew.membership(id)?.key;
    if (!key) throw libroError(new ApiError('forbidden', MESSAGES.forbidden));
    return key;
  };
  const dmKey = (id) => {
    const m = homebrew.membership(id);
    if (m?.role !== 'dm') throw libroError(new ApiError('forbidden', MESSAGES.forbidden));
    return m.key;
  };
  const imagenes = new Map();

  const metodos = {
    isDm: (id) => homebrew.membership(id)?.role === 'dm',
    campanas: () => homebrew.memberships(),

    list: (id) => wrap(api.booksList(id, keyOf(id))),
    get: (id, bookId) => wrap(api.bookGet(id, keyOf(id), bookId)),
    save: (id, book) => wrap(api.bookSave(id, dmKey(id), book)),
    remove: (id, bookId) => wrap(api.bookDelete(id, dmKey(id), bookId)),

    saveChapter: (id, bookId, ch) => wrap(api.bookChapterSave(id, keyOf(id), bookId, ch)),
    deleteChapter: (id, bookId, chapterId) => wrap(api.bookChapterDelete(id, keyOf(id), bookId, chapterId)),
    savePart: (id, bookId, p) => wrap(api.bookPartSave(id, keyOf(id), bookId, p)),
    deletePart: (id, bookId, partId) => wrap(api.bookPartDelete(id, keyOf(id), bookId, partId)),
    fromSessions: (id, bookId) => wrap(api.bookFromSessions(id, keyOf(id), bookId)),
    reorder: (id, bookId, kind, ids) => wrap(api.bookReorder(id, keyOf(id), bookId, kind, ids)),

    section: (id, bookId, sectionId) => wrap(api.bookSectionGet(id, keyOf(id), bookId, sectionId)),
    saveSection: (id, bookId, s) => wrap(api.bookSectionSave(id, keyOf(id), bookId, s)),
    deleteSection: (id, bookId, sectionId) => wrap(api.bookSectionDelete(id, keyOf(id), bookId, sectionId)),
    revisions: (id, bookId, sectionId) => wrap(api.bookRevisions(id, keyOf(id), bookId, sectionId)),
    revision: (id, bookId, sectionId, rev) => wrap(api.bookRevision(id, keyOf(id), bookId, sectionId, rev)),

    putImage: (id, bookId, img) => wrap(api.bookImagePut(id, keyOf(id), bookId, img)),
    images: (id, bookId) => wrap(api.bookImages(id, keyOf(id), bookId)),
    deleteImage: (id, bookId, imageId) => { imagenes.delete(`${id}/${bookId}/${imageId}`); return wrap(api.bookImageDelete(id, keyOf(id), bookId, imageId)); },

    publicGet: (publicId) => wrap(api.bookPublicGet(publicId)),
    publicSection: (publicId, sectionId) => wrap(api.bookPublicSection(publicId, sectionId)),

    /** Ilustración (con caché en memoria): { data, credit, width, height } o null. */
    image(ref, imageId) {
      const k = `${claveLibro(ref)}/${imageId}`;
      if (!imagenes.has(k)) {
        const p = (ref.publicId ? api.bookPublicImage(ref.publicId, imageId) : api.bookImageGet(ref.campaignId, keyOf(ref.campaignId), ref.bookId, imageId))
          .catch(() => { imagenes.delete(k); return null; });
        imagenes.set(k, p);
      }
      return imagenes.get(k);
    },
  };
  // Si falta la clave, el método devuelve una promesa rechazada (no lanza en el acto).
  const SYNC = new Set(['isDm', 'campanas']);
  return Object.fromEntries(Object.entries(metodos).map(([k, fn]) => [k, SYNC.has(k) ? fn : (...a) => {
    try { return fn(...a); } catch (err) { return Promise.reject(err); }
  }]));
}
