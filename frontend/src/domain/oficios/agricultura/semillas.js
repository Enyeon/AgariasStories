/**
 * Semillas del inventario: cualquier objeto cuyo nombre diga «semilla»,
 * «simiente», «bulbo», «esqueje» o «espora» se puede plantar en el huerto.
 *
 * El jugador rellena una ficha con lo que le diga el DM (qué planta da, de
 * qué tipo es, si se riega, en qué medio crece y su nivel I–VI). El nivel fija
 * la CD, los días, las medidas, el peso y el precio: la media de esa tierra.
 *
 * El cultivo resultante tiene un id que lo describe por sí solo, para que la
 * bolsa, la venta y el inventario funcionen aunque no se haya cargado la ficha:
 *     propio-<nivel><tipo>-<slug>      p. ej. propio-4y-flor-lunar
 * (el nombre bonito, con tildes, se recuerda en un registro en memoria).
 */
import A from '../../../data/oficios/agricultura.json';
import { oficioHomebrew } from '../core/herramienta.js';

export const MEDIOS = Object.freeze({
  tierra: { nombre: 'Tierra', icono: '🟫', texto: 'Cuidado normal: hay que regarla y puede salirle maleza.' },
  agua: { nombre: 'Agua', icono: '🌊', texto: 'Crece en agua: nunca hay que regarla.' },
  aire: { nombre: 'Aire', icono: '🌬️', texto: 'Crece colgada o flotando: no le sale maleza.' },
  otro: { nombre: 'Otro', icono: '✨', texto: 'Otro medio (roca, sombra…): se cuida como en tierra.' },
});

/** Tipo de cosecha ↔ letra del id. */
const TIPOS = Object.freeze({ h: 'hortaliza', c: 'cereal', f: 'fruta', y: 'hierba', r: 'rareza', u: 'unico' });
const LETRA = Object.freeze(Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [v, k])));
export const TIPOS_SEMILLA = Object.freeze(Object.values(TIPOS));

const ID = /^propio-([1-6])([hcfyru])-([a-z0-9-]{1,28})$/;
const PALABRAS = /\b(semillas?|simientes?|bulbos?|esquejes?|esporas?)\b/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const media = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const redondear = (x, paso) => Math.max(paso, Math.round(x / paso) * paso);

/** «Semilla de flor lunar» → «semilla de flor lunar» (la clave de la ficha). */
export const claveSemilla = (nombre) => sinTildes(nombre).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
export const slugDe = (t) => sinTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '');
export const esSemilla = (nombre) => PALABRAS.test(claveSemilla(nombre));
/** Semilla por su nombre o porque el DM la dio como semilla (Homebrew con oficio «semilla»). */
export const esSemillaItem = (character, it) => esSemilla(it?.name) || oficioHomebrew(character, it) === 'semilla';
export const esPropio = (id) => typeof id === 'string' && ID.test(id);

/** Tipo de cosecha más habitual de una tierra (por defecto en la ficha). */
export function tipoDeTierra(n) {
  const t = A.tierras[n - 1];
  const cuenta = {};
  for (const id of t?.lista ?? []) cuenta[A.cultivos[id].categoria] = (cuenta[A.cultivos[id].categoria] ?? 0) + 1;
  return Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'hortaliza';
}

/** Valores medios de una tierra (lo que define a una semilla de ese nivel). */
export function mediaDeTierra(n) {
  const t = A.tierras[n - 1];
  if (!t) return null;
  const cs = t.lista.map((id) => A.cultivos[id]);
  return {
    tierra: t.id,
    cd: t.cd,
    dias: Math.round(media(cs.map((c) => c.dias))),
    rendimiento: Math.max(1, Math.round(media(cs.map((c) => c.rendimiento)))),
    precio: Math.round(media(cs.map((c) => c.precio)) * 100) / 100,
    semillaCp: redondear(media(cs.map((c) => c.semillaCp)), 5),
    pesoLb: Math.round(media(cs.map((c) => c.pesoLb)) * 10) / 10,
  };
}

/** Id del cultivo de una ficha. */
export const idPropio = (ficha) => `propio-${ficha.nivel}${LETRA[ficha.tipo] ?? 'h'}-${slugDe(ficha.nombre) || 'planta'}`;

// Nombre bonito de cada cultivo propio visto en esta sesión (id → nombre).
const NOMBRES = new Map();
const cache = new Map();

/** Recuerda los nombres de las fichas (se llama al cargar el estado). */
export function registrarSemillas(fichas) {
  for (const f of Object.values(isObj(fichas) ? fichas : {})) {
    if (!isObj(f) || !f.nombre) continue;
    const id = idPropio(f);
    if (NOMBRES.get(id) !== f.nombre) { NOMBRES.set(id, f.nombre); cache.delete(id); }
  }
}

/** Color estable a partir del nombre (para la gema y la planta). */
function colores(slug) {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return { color: `hsl(${h} 55% 45%)`, brillo: `hsl(${h} 75% 72%)` };
}

/** El cultivo de un id propio (o null). Misma forma que los de agricultura.json. */
export function cultivoPropio(id) {
  if (cache.has(id)) return cache.get(id);
  const m = ID.exec(id ?? '');
  if (!m) return null;
  const n = Number(m[1]);
  const base = mediaDeTierra(n);
  const slug = m[3];
  const auto = slug.replace(/-/g, ' ');
  const c = Object.freeze({
    nombre: NOMBRES.get(id) ?? auto.charAt(0).toUpperCase() + auto.slice(1),
    tierra: base.tierra, dias: base.dias, semillaCp: base.semillaCp, rendimiento: base.rendimiento,
    precio: base.precio, categoria: TIPOS[m[2]], pesoLb: base.pesoLb, propio: true, ...colores(slug),
  });
  cache.set(id, c);
  return c;
}

/** Normaliza una ficha (de un archivo, de otro dispositivo…) → ficha o null. */
export function normFicha(f) {
  if (!isObj(f)) return null;
  const nombre = typeof f.nombre === 'string' ? f.nombre.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  const nivel = Math.trunc(Number(f.nivel));
  if (!nombre || !slugDe(nombre) || !(nivel >= 1 && nivel <= A.tierras.length)) return null;
  return {
    nombre,
    tipo: TIPOS_SEMILLA.includes(f.tipo) ? f.tipo : tipoDeTierra(nivel),
    riego: f.riego !== false,
    medio: Object.hasOwn(MEDIOS, f.medio) ? f.medio : 'tierra',
    nivel,
  };
}

/** Las fichas guardadas, normalizadas (clave → ficha). Como mucho 60. */
export function normFichas(raw) {
  const out = {};
  for (const [k, v] of Object.entries(isObj(raw) ? raw : {}).slice(0, 60)) {
    const clave = claveSemilla(k);
    const f = normFicha(v);
    if (clave && f) out[clave] = f;
  }
  return out;
}

/** ¿Hay que regar esta parcela? (las de agua o las que «no se riegan», no) */
export const necesitaRiego = (p) => p?.medio !== 'agua' && p?.riego !== false;
/** ¿Le puede salir maleza? (a las de aire, no) */
export const tieneMaleza = (p) => p?.medio !== 'aire';

/**
 * Semillas que hay en el inventario del PJ, agrupadas por nombre.
 * → [{ clave, nombre, n, index, ficha|null }]
 */
export function semillasEnInventario(character, fichas = {}) {
  const porClave = new Map();
  (character?.equipment?.items ?? []).forEach((item, index) => {
    const n = Math.trunc(Number(item?.quantity) || 0);
    if (n < 1 || !esSemillaItem(character, item)) return;
    if (typeof item.ref === 'string' && item.ref.startsWith('oficio-')) return; // material de oficio
    const clave = claveSemilla(item.name);
    const prev = porClave.get(clave);
    if (prev) prev.n += n;
    else porClave.set(clave, { clave, nombre: String(item.name).trim(), n, index, ficha: fichas[clave] ?? null });
  });
  return [...porClave.values()];
}

/** Quita 1 semilla del inventario (del primer objeto con ese nombre). Muta `character`. */
export function gastarSemilla(character, clave) {
  const items = character?.equipment?.items ?? [];
  const i = items.findIndex((it) => Math.trunc(Number(it?.quantity) || 0) >= 1 && esSemillaItem(character, it) && claveSemilla(it.name) === clave);
  if (i < 0) return false;
  const q = Math.trunc(Number(items[i].quantity)) - 1;
  if (q > 0) items[i].quantity = q;
  else items.splice(i, 1);
  return true;
}
