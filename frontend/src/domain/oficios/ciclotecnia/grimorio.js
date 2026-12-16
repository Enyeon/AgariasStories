/**
 * Ciclotecnia (AgSt 2.07): grimorios y círculos trazados.
 *
 * Un grimorio es un objeto del inventario con `grimorio: { n, paginas }`:
 *   n        su número (Grimorio I, II…), único en el PJ
 *   paginas  hasta 30: { id, tipo: 'exito'|'fracaso', nombre, nota, dia, hoja, res, gasto }
 *            res = { tipo, regla, culpable, texto }  (sólo lo que el PJ llegó a saber)
 *            efecto (2.49): lo que el DM dijo que hace, si el diseño no era conocido
 * Comprado en la Tienda llega sin número: se le pone al abrir la Ciclotecnia.
 * 2.22: `cotidiano: true` = el Grimorio de lo cotidiano (regalo al entrar, regalos.js).
 *
 * Un círculo que funcionó queda en su soporte: un objeto con
 * `circulo: { firma, nombre, efecto, oculto }`. El diseño no viaja con él.
 */
import { CICLO, normalizarHoja, firmaDe } from './hoja.js';
import { conocidoDe } from './descripcion.js';
import { createItem } from '../../schema.js';

const SOPORTES = CICLO.soportes.map((x) => x.id);

const G = CICLO.grimorio;
export const PAGINAS = G.paginas;
const TIPOS = ['exito', 'fracaso'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, min, max, fb = min) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const RUTA = (r) => (Array.isArray(r) && r.length <= 40 && r.every((x) => (typeof x === 'string' && /^(centro|linea|dentro|piso|enlace|diagrama|hoja)$/.test(x)) || (Number.isInteger(x) && x >= 0 && x < 300)) ? r : null);

export function normalizarRes(r) {
  if (!isObj(r)) return { tipo: '', regla: '', culpable: null, texto: '' };
  return { tipo: str(r.tipo, 20), regla: str(r.regla, 8), culpable: RUTA(r.culpable), texto: str(r.texto, 300) };
}

export function normalizarPagina(p) {
  if (!isObj(p) || !TIPOS.includes(p.tipo)) return null;
  return {
    id: str(p.id, 40) || `p${Math.random().toString(36).slice(2, 10)}`,
    tipo: p.tipo,
    nombre: str(p.nombre, 80),
    nota: str(p.nota, 400),
    dia: int(p.dia, 0, 100_000, 0),
    hoja: normalizarHoja(p.hoja),
    res: normalizarRes(p.res),
    gasto: str(p.gasto, 200),
    ...(typeof p.de === 'string' && p.de ? { de: str(p.de, 80) } : {}),
    // 2.49: el efecto que escribió el DM para un diseño que nadie conocía.
    ...(typeof p.efecto === 'string' && p.efecto.trim() ? { efecto: str(p.efecto, 600) } : {}),
  };
}

/** Datos de grimorio de un objeto (para la validación de la ficha). */
export function normalizarGrimorio(g) {
  if (!isObj(g)) return { n: 0, paginas: [] };
  return { n: int(g.n, 0, 999, 0), paginas: (Array.isArray(g.paginas) ? g.paginas : []).map(normalizarPagina).filter(Boolean).slice(0, PAGINAS), ...(g.cotidiano === true ? { cotidiano: true } : {}) };
}

export function normalizarCirculo(c) {
  if (!isObj(c) || !/^cc-[a-z0-9]{1,16}$/.test(c.firma ?? '')) return null;
  const out = { firma: c.firma, nombre: str(c.nombre, 80), efecto: str(c.efecto, 300), ...(c.oculto === false ? { oculto: false } : {}) };
  // 2.13: soporte y usos (los objetos de antes no los tienen: cuentan como hoja de papel).
  if (SOPORTES.includes(c.soporte)) out.soporte = c.soporte;
  const n = (v, max) => Math.max(0, Math.min(max, Math.trunc(Number(v)) || 0));
  if (c.usos !== undefined) out.usos = n(c.usos, 99);
  if (c.porDia !== undefined) out.porDia = Math.max(1, n(c.porDia, 99));
  if (c.dia !== undefined) out.dia = n(c.dia, 100_000);
  if (c.unidades !== undefined) out.unidades = Math.max(1, n(c.unidades, 99));
  if (typeof c.lugar === 'string' && c.lugar.trim()) out.lugar = str(c.lugar, 80);
  return out;
}

/** ¿Este objeto es un grimorio de Ciclotecnia? */
export const esGrimorio = (it) => Boolean(it?.grimorio) || it?.ref === G.ref;

const ROMANOS = [['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
export function romano(n) {
  let x = n;
  let out = '';
  for (const [s, v] of ROMANOS) while (x >= v) { out += s; x -= v; }
  return out || '0';
}
export const nombreGrimorio = (n, cotidiano = false) => (cotidiano ? 'Grimorio de lo cotidiano' : `Grimorio ${romano(n)}`);

/** Grimorios del PJ → [{ index, n, paginas, item }] ordenados por número. */
export function grimoriosDe(character) {
  return (character?.equipment?.items ?? [])
    .map((it, index) => ({ it, index }))
    .filter(({ it }) => esGrimorio(it) && (Number(it.quantity) || 0) > 0)
    .map(({ it, index }) => ({ index, n: it.grimorio?.n ?? 0, paginas: it.grimorio?.paginas ?? [], item: it, cotidiano: it.grimorio?.cotidiano === true, nombre: nombreGrimorio(it.grimorio?.n ?? 0, it.grimorio?.cotidiano === true) }))
    .sort((a, b) => a.n - b.n);
}
export const grimorioN = (character, n) => grimoriosDe(character).find((g) => g.n === n) ?? null;
/** El nombre del grimorio `n` de este PJ (el de lo cotidiano tiene el suyo). */
export const tituloGrimorio = (character, n) => grimorioN(character, n)?.nombre ?? nombreGrimorio(n);
export const libres = (g) => PAGINAS - (g?.paginas.length ?? 0);

/**
 * Al abrir la Ciclotecnia: si el PJ no tiene grimorio, recibe el Grimorio I;
 * los comprados sin número reciben el suyo (y si venían varios juntos, se
 * separan, uno por objeto). Modifica `c`. → true si cambió algo
 */
export function asegurarGrimorios(c) {
  const items = c.equipment.items;
  let cambio = false;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const it = items[i];
    if (!esGrimorio(it)) continue;
    const q = Math.trunc(Number(it.quantity) || 0);
    if (q > 1) {
      it.quantity = 1;
      for (let k = 1; k < q; k += 1) items.splice(i + 1, 0, createItem({ name: it.name, quantity: 1, ...(it.ref ? { ref: it.ref } : {}), grimorio: { n: 0, paginas: [] } }));
      cambio = true;
    }
  }
  let max = Math.max(0, ...items.filter(esGrimorio).map((it) => it.grimorio?.n ?? 0));
  for (const it of items) {
    if (!esGrimorio(it) || (it.grimorio?.n ?? 0) > 0) continue;
    max += 1;
    it.grimorio = { n: max, paginas: it.grimorio?.paginas ?? [] };
    it.name = nombreGrimorio(max);
    cambio = true;
  }
  if (!items.some(esGrimorio)) {
    items.push(createItem({ name: nombreGrimorio(1), quantity: 1, ref: G.ref, grimorio: { n: 1, paginas: [] } }));
    cambio = true;
  }
  return cambio;
}

/** Anota una página en el grimorio `n`. Modifica `c`. → { pagina } o { error } */
export function anotar(c, n, pagina) {
  const g = grimorioN(c, n);
  if (!g) return { error: 'Ese grimorio ya no está en tu inventario.' };
  if (libres(g) <= 0) return { error: `El ${g.nombre} está lleno: compra otro o mueve páginas.` };
  const p = normalizarPagina(pagina);
  if (!p) return { error: 'Página inválida.' };
  c.equipment.items[g.index].grimorio = { ...c.equipment.items[g.index].grimorio, n, paginas: [...g.paginas, p] };
  return { pagina: p };
}

/**
 * Mueve (libera espacio) o copia una página a otro grimorio. Copiar cuesta
 * tinta arcana (la quita `pagarTinta`). Modifica `c`. → { ok } o { error }
 */
export function pasarPagina(c, { de, a, id, copiar = false }) {
  const o = grimorioN(c, de);
  const d = grimorioN(c, a);
  if (!o || !d || de === a) return { error: 'Elige otro grimorio.' };
  const p = o.paginas.find((x) => x.id === id);
  if (!p) return { error: 'Esa página ya no está.' };
  if (libres(d) <= 0) return { error: `El ${d.nombre} está lleno.` };
  const nueva = copiar ? { ...p, id: `p${Math.random().toString(36).slice(2, 10)}` } : p;
  c.equipment.items[d.index].grimorio = { ...c.equipment.items[d.index].grimorio, n: a, paginas: [...d.paginas, nueva] };
  if (!copiar) c.equipment.items[o.index].grimorio = { ...c.equipment.items[o.index].grimorio, n: de, paginas: o.paginas.filter((x) => x.id !== id) };
  return { ok: true };
}

/** Arranca una página del grimorio `n` (se borra para siempre). Modifica `c`. → { ok } o { error } */
export function quitarPagina(c, n, id) {
  const g = grimorioN(c, n);
  if (!g) return { error: 'Ese grimorio ya no está en tu inventario.' };
  if (!g.paginas.some((p) => p.id === id)) return { error: 'Esa página ya no está.' };
  c.equipment.items[g.index].grimorio = { ...c.equipment.items[g.index].grimorio, n, paginas: g.paginas.filter((p) => p.id !== id) };
  return { ok: true };
}

/**
 * Páginas repetidas en TODOS los grimorios (2.15): mismo diseño (misma firma) y
 * misma sección. Se queda la primera (por número de grimorio y de página).
 * → [{ n, id, nombre }]
 */
export function repetidas(c) {
  const vistas = new Set();
  const out = [];
  for (const g of [...grimoriosDe(c)].sort((a, b) => a.n - b.n)) {
    for (const p of g.paginas) {
      const clave = `${p.tipo}|${firmaDe(p.hoja)}`;
      if (vistas.has(clave)) out.push({ n: g.n, id: p.id, nombre: p.nombre });
      else vistas.add(clave);
    }
  }
  return out;
}
/** Arranca todas las repetidas. Modifica `c`. → cuántas */
export function quitarRepetidas(c) {
  const rep = repetidas(c);
  for (const { n, id } of rep) quitarPagina(c, n, id);
  return rep.length;
}

/** Cambia el nombre o la nota de una página. Modifica `c`. */
export function editarPagina(c, n, id, { nombre, nota, efecto }) {
  const g = grimorioN(c, n);
  if (!g) return false;
  c.equipment.items[g.index].grimorio = {
    ...c.equipment.items[g.index].grimorio,
    n,
    paginas: g.paginas.map((p) => (p.id === id ? { ...p, ...(nombre !== undefined ? { nombre: str(nombre, 80) } : {}), ...(nota !== undefined ? { nota: str(nota, 400) } : {}), ...(efecto !== undefined ? { efecto: str(String(efecto).trim(), 600) } : {}) } : p)).map((p) => {
      if (p.efecto !== '') return p;
      const sin = { ...p };
      delete sin.efecto;
      return sin;
    }),
  };
  return true;
}

// ── El DM escribe el efecto (2.49) ──────────────────────────────────────

/**
 * Páginas de Éxitos de un diseño que nadie conoce: a ésas el DM les puede
 * escribir qué hacen. → [{ n, grimorio, id, nombre, efecto }]
 */
export function paginasSinEfecto(character) {
  return grimoriosDe(character).flatMap((g) => g.paginas
    .filter((p) => p.tipo === 'exito' && p.res?.tipo === 'exito' && !conocidoDe(normalizarHoja(p.hoja)))
    .map((p) => ({ n: g.n, grimorio: g.nombre, id: p.id, nombre: p.nombre || 'Círculo sin nombre', efecto: p.efecto ?? '' })));
}

/** Herramienta del DM: el efecto de una página (vacío = lo borra). → { character, events } o { error } */
export function dmEfectoPagina(character, { n, id, efecto }) {
  const p = paginasSinEfecto(character).find((x) => x.n === Number(n) && x.id === id);
  if (!p) return { error: 'Esa página ya no está, o su diseño ya tiene un efecto conocido.' };
  const texto = String(efecto ?? '').trim();
  if (texto === p.efecto) return { error: 'No cambió nada.' };
  const c = structuredClone(character);
  editarPagina(c, p.n, id, { efecto: texto });
  return { character: c, events: [{ kind: 'oficio', text: texto ? `🌀 El DM revela qué hace «${p.nombre}» (${p.grimorio}).` : `🌀 El DM borra el efecto de «${p.nombre}».`, visibility: 'privado' }] };
}
