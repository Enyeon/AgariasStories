/**
 * AgSt 2.44 · Lo que hace un círculo conocido.
 *
 * Un diseño con efecto (los canon y el catálogo de diseños ocultos) dice qué
 * hace en cuanto se reconoce, aunque la página o el círculo se hayan guardado
 * antes de que ese diseño existiera o con un texto genérico: el efecto se
 * resuelve por el diseño (página) o por su firma (círculo en un soporte).
 * Se resuelve al mostrar: no cambia los datos guardados (las páginas guardan
 * hasta 300 caracteres, y un efecto largo quedaría cortado).
 */
import { CICLO, canonDe, canonica, circuloDe, enlacesCanonicos, firmaDe, hojasCanon, normalizarHoja } from './hoja.js';

// Los textos que se guardaban cuando nadie sabía qué hacía el círculo.
const GENERICOS = [
  /^Funciona: la estructura es estable\. Nadie sabe todavía qué hace: el DM dirá su efecto\.\s*/,
  /^Funciona: [^\n]{1,80}?\. Su efecto aún es un misterio: el DM dirá qué hace\.\s*/,
];

/** Diseño canon (o del catálogo) con efecto que coincide con la hoja, o null. */
export function conocidoDe(hoja) {
  if (!hoja?.base) return null;
  const t = canonDe(hoja);
  return t?.efecto ? t : null;
}

let porFirma = null;
/** Diseño con efecto que deja un círculo de esa firma, o null. */
export function conocidoPorFirma(firma) {
  if (!firma) return null;
  porFirma ??= new Map(CICLO.canon.filter((t) => t.efecto).flatMap((t) => hojasCanon(t).filter((h) => h.base).map((h) => [firmaDe(h), t])).reverse());
  return porFirma.get(firma) ?? null;
}

/** «Funciona: …» con el nombre y el efecto del diseño (conserva lo demás: turbinas, tornados…). */
export function textoConEfecto(texto, t) {
  const actual = String(texto ?? '');
  if (!t?.efecto || actual.includes(t.efecto)) return actual;
  const cab = `Funciona: ${t.nombre}. ${t.efecto}`;
  for (const re of GENERICOS) {
    if (re.test(actual)) {
      const resto = actual.replace(re, '').trim();
      return resto ? `${cab} ${resto}` : cab;
    }
  }
  // Ya lo nombraba, pero el efecto quedó cortado al guardarse.
  if (actual.startsWith(`Funciona: ${t.nombre}. `)) return cab;
  return actual ? `${cab} ${actual.replace(/^Funciona:\s*/, '')}`.trim() : cab;
}

/** 2.49: lo que dice un diseño al que todavía le faltan sus diagramados. */
export const FALTA_DIAGRAMAR = 'Faltan diagramar ciertos círculos para que su efecto se estabilicen.';
const llano = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
let porNombre = null;
/** Diseño a medio camino (`faltaDiagramar`) por su hoja o por el nombre de la página (`nombres`). */
function pendienteDe(p) {
  const t = p.hoja?.base ? canonDe(p.hoja) : null;
  if (t?.faltaDiagramar) return t;
  porNombre ??= new Map(CICLO.canon.filter((x) => x.faltaDiagramar).flatMap((x) => (x.nombres ?? []).map((n) => [llano(n), x])));
  return p.nombre ? porNombre.get(llano(p.nombre)) ?? null : null;
}

/**
 * Una página con lo que hace su círculo, si se sabe (se resuelve al mostrar):
 * - de Éxitos con un diseño conocido o con el efecto que escribió el DM (2.49,
 *   `p.efecto`): `nombre` (si no tenía) y `res.texto` resueltos;
 * - de un diseño al que le faltan diagramados (2.49): `pendiente` con el aviso.
 * → la página con eso, o la misma página.
 */
export function paginaConEfecto(p) {
  if (!p) return p;
  const pend = pendienteDe(p);
  const q = pend ? { ...p, nombre: p.nombre || pend.nombre, pendiente: FALTA_DIAGRAMAR } : p;
  if (p.tipo !== 'exito' || p.res?.tipo !== 'exito') return q;
  const t = conocidoDe(p.hoja) ?? (p.efecto ? { nombre: q.nombre || 'Círculo sin nombre', efecto: p.efecto } : null);
  if (!t) return q;
  const texto = textoConEfecto(p.res.texto, t);
  const nombre = q.nombre || t.nombre;
  if (texto === p.res.texto && nombre === q.nombre) return q;
  return { ...q, nombre, res: { ...p.res, texto } };
}

/** El efecto de un círculo en su soporte: el suyo o, si no tiene, el de su diseño. */
export const efectoDeCirculo = (circ) => circ?.efecto || conocidoPorFirma(circ?.firma)?.efecto || '';

// ── Pistas (2.44) ───────────────────────────────────────────────────────

let porForma = null;
/** Forma sin carreteras → [{ t, enlaces }] de los diseños que tienen carreteras. */
function formas() {
  if (porForma) return porForma;
  porForma = new Map();
  for (const t of CICLO.canon) {
    for (const raw of hojasCanon(t)) {
      if (!raw?.base || raw.diagrama?.length) continue;
      const h = normalizarHoja(raw);
      if (!h.enlaces.length) continue;
      const k = canonica({ ...h, enlaces: [] });
      if (!porForma.has(k)) porForma.set(k, []);
      porForma.get(k).push({ t, enlaces: enlacesCanonicos(h) });
    }
  }
  return porForma;
}

/**
 * ¿Le falta poco a esta hoja para ser un diseño? Sólo cuando tiene todos sus
 * círculos en su lugar y únicamente le faltan carreteras (las que tiene son
 * todas del diseño). → { faltan, tipos: [{ tipo, k, nombre, n }], diseno } o null.
 * `conoce(t)`: si el PJ ya conoce ese diseño (entonces la pista lo nombra).
 */
export function pistaDe(hoja, { conoce = () => false } = {}) {
  if (!hoja?.base || hoja.diagrama?.length || canonDe(hoja)) return null;
  const h = normalizarHoja(hoja);
  const cands = formas().get(canonica({ ...h, enlaces: [] }));
  if (!cands) return null;
  const tiene = enlacesCanonicos(h);
  let mejor = null;
  for (const c of cands) {
    const resto = [...c.enlaces];
    const todas = tiene.every((e) => { const i = resto.indexOf(e); if (i < 0) return false; resto.splice(i, 1); return true; });
    if (!todas || !resto.length) continue;
    if (!mejor || resto.length < mejor.resto.length) mejor = { t: c.t, resto };
  }
  if (!mejor) return null;
  const cuenta = new Map();
  for (const e of mejor.resto) { const tipo = e.split(':')[0]; cuenta.set(tipo, (cuenta.get(tipo) ?? 0) + 1); }
  return {
    faltan: mejor.resto.length,
    tipos: [...cuenta].map(([tipo, n]) => ({ tipo, k: circuloDe(tipo)?.k ?? '', nombre: circuloDe(tipo)?.nombre ?? tipo, n })),
    diseno: conoce(mejor.t) ? mejor.t.nombre : null,
  };
}

/** «✨ Este trazo te suena…» */
export function textoPista(p) {
  if (!p) return '';
  const cuales = p.tipos.map((x) => `${x.n > 1 ? `${x.n} ` : ''}${x.k} ${x.nombre}`).join(' y ');
  const falta = p.faltan === 1 ? 'una carretera' : `${p.faltan} carreteras`;
  return `✨ Este trazo te suena${p.diseno ? `: es casi «${p.diseno}»` : ''}. Todos sus círculos están en su lugar… pero le falta ${falta} (${cuales}). ¿Entre cuáles?`;
}
