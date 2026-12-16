/**
 * Intérprete de la Forja (AgSt 1.60): entiende lo que el jugador escribe
 * («quiero unas botas mecánicas que aumenten mi velocidad») con un
 * vocabulario local, sin conexión ni IA. Devuelve un borrador de diseño y
 * lo que no supo resolver, para que la pantalla lo pregunte.
 *
 * Reglas:
 *   - Formas: gana la frase más larga que aparece entera («espada larga»
 *     antes que «espada»). Si una palabra sólo coincide con el principio de
 *     varias formas («espada» → corta, larga…), son candidatas y se pregunta.
 *   - Componentes, efectos y materiales: por palabras clave (raíces como
 *     «mecanic» valen para «mecánico», «mecánicas»…).
 *   - Los efectos con parámetro (resistencia a…, daño de…, deja …) buscan el
 *     tipo de daño o el estado en el mismo texto; si no lo hay, se pregunta.
 */
import { norm, FORMAS_FORJA as FORMAS, COMPONENTES, EFECTOS, MATERIALES, DANOS, CONDICIONES, efectoAplica } from './datos.js';

const tokens = (t) => t.split(' ').filter(Boolean);

// ── Errores de tipeo (1.99) ────────────────────────────────────────────
/** Distancia de edición (Levenshtein) acotada: corta en cuanto supera `max`. */
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let fila = i;
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      fila = Math.min(fila, cur[j]);
    }
    if (fila > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
let VOCAB = null;
/** Palabras corrientes que nunca se «corrigen». */
const COMUNES = new Set(['hecha', 'hecho', 'hechas', 'hechos', 'quiero', 'quisiera', 'fabricar', 'forjar', 'hacer', 'hazme', 'crear', 'tengo', 'tener', 'tiene', 'mucho', 'mucha', 'grande', 'nueva', 'nuevo', 'buena', 'bueno', 'mejor', 'sobre', 'desde', 'hasta', 'entre', 'donde', 'cuando', 'porque', 'como', 'esta', 'este', 'esto', 'puede', 'poder', 'algo', 'otra', 'otro', 'pero', 'para', 'todo', 'toda', 'cada', 'mismo', 'misma', 'necesito', 'usando', 'usar']);
/** Palabras que entiende la Forja (formas, materiales, componentes, efectos). */
function vocabulario() {
  if (VOCAB) return VOCAB;
  const set = new Set();
  const add = (frase) => { for (const w of norm(frase).split(' ')) if (w.length >= 4 && !/\d/.test(w)) set.add(w); };
  for (const f of FORMAS) { add(f.nombre); f.sinonimos.forEach(add); }
  for (const m of MATERIALES) { add(m.nombre); m.claves.forEach(add); }
  for (const c of COMPONENTES) c.claves.forEach(add);
  for (const e of EFECTOS) e.claves.forEach(add);
  VOCAB = [...set];
  return VOCAB;
}
/** Corrige palabras mal escritas («espda» → «espada», «adamantiun» → «adamantium»). → { texto, cambios[] } */
export function corregir(t) {
  const vocab = vocabulario();
  const conocidas = new Set(vocab);
  const cambios = [];
  const out = tokens(t).map((w) => {
    if (w.length < 4 || COMUNES.has(w) || conocidas.has(w) || vocab.some((v) => w.startsWith(v) || v.startsWith(w))) return w;
    const max = w.length >= 7 ? 2 : 1;
    let mejor = null;
    let dist = max + 1;
    for (const v of vocab) {
      const dd = distancia(w, v, max);
      if (dd < dist) { dist = dd; mejor = v; }
    }
    if (mejor && dist <= max) { cambios.push([w, mejor]); return mejor; }
    return w;
  });
  return { texto: out.join(' '), cambios };
}

/** ¿Aparece la clave? Frases: enteras. Palabras sueltas: como raíz de alguna palabra. */
function contiene(texto, clave) {
  if (!clave) return false;
  if (clave.includes(' ') || clave.includes('+')) return ` ${texto} `.includes(` ${clave} `) || (clave.includes('+') && texto.includes(clave));
  return tokens(texto).some((w) => w.startsWith(clave));
}

/** Dónde aparece la palabra de una forma (con su plural), o −1. */
function posForma(texto, sin) {
  const t = ` ${texto} `;
  const variantes = sin.includes(' ') ? [sin] : [sin, `${sin}s`, `${sin}es`, ...(sin.endsWith('s') ? [sin.slice(0, -1)] : [])];
  let pos = -1;
  for (const v of variantes) {
    const i = t.indexOf(` ${v} `);
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  return pos;
}

function buscarParametro(texto, mapa) {
  for (const [id, claves] of Object.entries(mapa)) if (claves.some((c) => contiene(texto, norm(c)))) return id;
  return null;
}

/** Formas candidatas, de la más segura a la menos. → [{ forma, score, exacta }] */
export function formasCandidatas(texto) {
  const t = norm(texto);
  const out = [];
  for (const f of FORMAS) {
    let mejor = null;
    for (const s of f.sinonimos) {
      const pos = posForma(t, s);
      // Entera: gana la que aparece antes y, en el mismo sitio, la más larga.
      if (pos >= 0) { const c = { pos, len: s.length, exacta: true }; if (!mejor || !mejor.exacta || c.pos < mejor.pos || (c.pos === mejor.pos && c.len > mejor.len)) mejor = c; continue; }
      // «espada» → «espada corta», «espada larga»…: candidata, sin certeza.
      const primera = s.split(' ')[0];
      if (s.includes(' ') && primera.length >= 4) {
        const p = posForma(t, primera);
        if (p >= 0 && !mejor) mejor = { pos: p, len: primera.length, exacta: false };
      }
    }
    if (mejor) out.push({ forma: f, ...mejor });
  }
  return out.sort((a, b) => Number(b.exacta) - Number(a.exacta) || a.pos - b.pos || b.len - a.len || a.forma.nombre.localeCompare(b.forma.nombre));
}

/**
 * Interpreta el texto. → {
 *   forma (id o null), candidatas [ids], componentes [ids], efectos [{ id, x }],
 *   materiales [ids], mecanico, especial, entendido [textos para mostrar]
 * }
 */
export function interpretar(texto) {
  const corregido = corregir(norm(texto));
  const t = corregido.texto;
  const cand = formasCandidatas(t);
  const mejor = cand[0];
  const empatadas = cand.filter((c) => c.exacta === mejor?.exacta && c.pos === mejor?.pos && c.len === mejor?.len);
  const forma = mejor?.exacta && empatadas.length === 1 ? mejor.forma : null;
  const categoria = forma?.categoria ?? null;

  // 2.24: los emisores y demás piezas de energía, sólo en armas de energía.
  let componentes = COMPONENTES.filter((c) => c.claves.some((k) => contiene(t, k)) && (!c.soloEnergia || forma?.energia)).map((c) => c.id);
  // Precisión manda sobre sencillo si aparecen los dos.
  if (componentes.includes('mecanismo-precision')) componentes = componentes.filter((id) => id !== 'mecanismo-simple');

  const efectos = [];
  for (const e of EFECTOS) {
    if (!e.claves.some((k) => contiene(t, k))) continue;
    if (categoria && !efectoAplica(e, categoria)) continue;
    const x = e.parametro === 'dano' ? buscarParametro(t, DANOS) : e.parametro === 'condicion' ? buscarParametro(t, CONDICIONES) : null;
    efectos.push(e.parametro ? { id: e.id, x } : { id: e.id });
  }
  // «+2» pisa a «+1» si aparecen ambos por la palabra «mágica».
  const arma = efectos.filter((e) => /^arma-\d$/.test(e.id)).sort((a, b) => b.id.localeCompare(a.id));
  for (const e of arma.slice(1)) efectos.splice(efectos.indexOf(e), 1);

  const materiales = MATERIALES.filter((m) => m.claves.some((k) => contiene(t, k))).map((m) => m.id);

  // 1.99: «fundir», «molde», «vaciado» → fundir con molde (si la forma no es un molde).
  const fundir = Boolean(forma && forma.categoria !== 'molde' && /(^| )(fundi|fundid|molde|vaciad|colad)/.test(t));

  const entendido = [];
  for (const [a, b] of corregido.cambios) entendido.push(`«${a}» → «${b}»`);
  if (forma) entendido.push(`Forma: ${forma.nombre}`);
  else if (cand.length) entendido.push(`Podría ser: ${cand.slice(0, 5).map((c) => c.forma.nombre).join(', ')}`);
  for (const id of componentes) entendido.push(COMPONENTES.find((c) => c.id === id).nombre);
  for (const e of efectos) {
    const def = EFECTOS.find((x) => x.id === e.id);
    entendido.push(def.nombre.replace('{x}', e.x ?? '…'));
  }
  for (const id of materiales) entendido.push(`Material: ${MATERIALES.find((m) => m.id === id).nombre}`);
  if (fundir) entendido.push('Fundición con molde');

  return {
    forma: forma?.id ?? null,
    candidatas: cand.slice(0, 8).map((c) => c.forma.id),
    componentes,
    efectos,
    materiales,
    mecanico: componentes.some((id) => COMPONENTES.find((c) => c.id === id)?.mecanico),
    especial: efectos.length > 0,
    fundir,
    entendido,
  };
}
