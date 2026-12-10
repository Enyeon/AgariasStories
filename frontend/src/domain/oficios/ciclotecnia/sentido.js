/**
 * Ciclotecnia (AgSt 2.20): hacia dónde va cada función, y lo que forman
 * dos funciones que giran en sentidos opuestos.
 *
 *   · Acelerar va siempre hacia la derecha (ᚦ), salvo que lleve una Posición.
 *   · Una Posición dice hacia dónde va el efecto de su contenedor.
 *   · ᛅ Invertir da vuelta esa dirección: derecha ↔ izquierda, arriba ↔ abajo,
 *     adelante ↔ atrás, hacia adentro ↔ hacia afuera. Invierte a su objetivo
 *     (estando dentro de un círculo, a ese círculo).
 *   · Turbina: en un mismo círculo, un Acelerar Externo (sobre su línea) y otro
 *     Interno (en su centro o dentro) que van en sentidos opuestos.
 *   · Tornado: una turbina con Maximizar en ese círculo; su magnitud es la
 *     cantidad de Maximizar.
 */
import { CICLO, esPosicion } from './hoja.js';

const OPUESTO = new Map(CICLO.opuestos.flatMap(([a, b]) => [[a, b], [b, a]]));
export const DERECHA = '右';
export const opuestoDe = (dir) => OPUESTO.get(dir) ?? dir;

/** Hijos directos de un nodo (o del base). */
const hijosDe = (n) => [n?.centro, ...(n?.linea ?? []), ...(n?.dentro ?? []), ...(n?.piso ?? [])].filter(Boolean);

/**
 * Sentido de cada círculo con dirección. → Map(id → { dir, base, invertido })
 * `objetivoDe(x)` (del evaluador) dice a quién invierte cada Invertir.
 * `activo(id)` filtra los Invertir que no llegaron a activarse.
 */
export function sentidos(todos, { objetivoDe, activo = () => true }) {
  const inversiones = new Map();
  for (const x of todos) {
    if (x.nodo.c !== 'invertir' || !activo(x.nodo.id)) continue;
    const obj = objetivoDe(x);
    inversiones.set(obj, (inversiones.get(obj) ?? 0) + 1);
  }
  const out = new Map();
  for (const x of todos) {
    const pos = hijosDe(x.nodo).find((h) => esPosicion(h.c));
    const base = pos?.dir ?? (x.nodo.c === 'acelerar' ? DERECHA : null);
    if (!base) continue;
    // Dos Invertir se anulan entre sí (R27): sólo cuenta si son impares.
    const invertido = (inversiones.get(x.nodo.id) ?? 0) % 2 === 1;
    out.set(x.nodo.id, { dir: invertido ? opuestoDe(base) : base, base, invertido });
  }
  return out;
}

/**
 * Turbinas y tornados. → [{ tipo: 'turbina'|'tornado', ruta (del círculo; [] = base), magnitud, externo, interno }]
 */
export function fenomenos(hoja, todos, sent, activo) {
  const out = [];
  const contenedores = [{ ruta: [], nodo: hoja, id: 'base' }, ...todos.map((x) => ({ ruta: x.ruta, nodo: x.nodo, id: x.nodo.id }))];
  for (const k of contenedores) {
    const hijos = todos.filter((x) => (k.id === 'base' ? x.prof === 1 : x.padre === k.nodo));
    const acel = hijos.filter((x) => x.nodo.c === 'acelerar' && activo(x.nodo.id) && sent.has(x.nodo.id));
    const ext = acel.filter((x) => x.lugar === 'linea' || x.lugar === 'piso');
    const int = acel.filter((x) => x.lugar === 'dentro' || x.lugar === 'centro');
    const par = ext.flatMap((e) => int.map((i) => [e, i])).find(([e, i]) => sent.get(e.nodo.id).dir === opuestoDe(sent.get(i.nodo.id).dir) && sent.get(e.nodo.id).dir !== sent.get(i.nodo.id).dir);
    if (!par) continue;
    // Maximizar en ese círculo, o dentro de alguno de los dos Acelerar.
    const max = todos.filter((x) => x.nodo.c === 'maximizar' && activo(x.nodo.id) && (hijos.includes(x) || par.some((p) => x.padre === p.nodo))).length;
    out.push({ tipo: max ? 'tornado' : 'turbina', ruta: k.ruta, magnitud: max, externo: par[0].nodo.id, interno: par[1].nodo.id });
  }
  return out;
}

/** «Se forma una turbina en EX-02» / «Se forma un tornado de magnitud 2». */
export function textoFenomeno(f, donde = 'el base') {
  return f.tipo === 'tornado'
    ? `🌪️ Se forma un tornado de magnitud ${f.magnitud} en ${donde}: dos Acelerar giran en sentidos opuestos y el Maximizar los lleva al extremo.`
    : `🌀 Se forma una turbina en ${donde}: dos Acelerar, uno por fuera y otro por dentro, giran en sentidos opuestos.`;
}
