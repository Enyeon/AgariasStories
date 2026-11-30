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
import { norm, FORMAS, COMPONENTES, EFECTOS, MATERIALES, DANOS, CONDICIONES, efectoAplica } from './datos.js';

const tokens = (t) => t.split(' ').filter(Boolean);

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
  const t = norm(texto);
  const cand = formasCandidatas(t);
  const mejor = cand[0];
  const empatadas = cand.filter((c) => c.exacta === mejor?.exacta && c.pos === mejor?.pos && c.len === mejor?.len);
  const forma = mejor?.exacta && empatadas.length === 1 ? mejor.forma : null;
  const categoria = forma?.categoria ?? null;

  let componentes = COMPONENTES.filter((c) => c.claves.some((k) => contiene(t, k))).map((c) => c.id);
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

  const entendido = [];
  if (forma) entendido.push(`Forma: ${forma.nombre}`);
  else if (cand.length) entendido.push(`Podría ser: ${cand.slice(0, 5).map((c) => c.forma.nombre).join(', ')}`);
  for (const id of componentes) entendido.push(COMPONENTES.find((c) => c.id === id).nombre);
  for (const e of efectos) {
    const def = EFECTOS.find((x) => x.id === e.id);
    entendido.push(def.nombre.replace('{x}', e.x ?? '…'));
  }
  for (const id of materiales) entendido.push(`Material: ${MATERIALES.find((m) => m.id === id).nombre}`);

  return {
    forma: forma?.id ?? null,
    candidatas: cand.slice(0, 8).map((c) => c.forma.id),
    componentes,
    efectos,
    materiales,
    mecanico: componentes.some((id) => COMPONENTES.find((c) => c.id === id)?.mecanico),
    especial: efectos.length > 0,
    entendido,
  };
}
