/**
 * Alquimista · fase E2 (AgSt 1.85): cómo se aprenden recetas además de
 * experimentando.
 *
 *   - Recetarios de la Tienda (fuera de la Torre): se estudian 2 h y enseñan
 *     las recetas del libro que estén a tu alcance; el libro no se gasta.
 *   - Copias de una receta inventada: su inventor la copia en una hoja de
 *     papel o pergamino y se la da a otro PJ, que la estudia igual.
 *   - Recetas inventadas: el jugador propone nombre, familia, esencias y
 *     efecto; el DM fija rango, CD, horas y valor (domain/shop/alquimia-dm.js).
 *   - El DM concede una receta desde sus herramientas de campaña.
 *   - Maestros alquimistas de la Torre (domain/shop/maestros.js).
 *
 * Alcance: se aprende hasta un rango por encima del tuyo (prepararla pide su
 * rango), igual que los saberes de la Forja.
 */
import { ALQUIMIA as CFG, ESENCIAS, recetaDe, recetarioDe, catalogoRecetas, inventadasDe, ID_INVENTADA } from './datos.js';
import { claveMezcla } from './acciones.js';
import { createItem } from '../../schema.js';
import { RANGOS } from '../core/maestria.js';

const E = CFG.ensenanza;
const I = CFG.inventadas;
const COPIA = /^alq-receta:([a-z0-9-]{1,40})$/;

/** ¿Puede aprender esta receta? (hasta un rango por encima del suyo) */
export const alcanzaReceta = (pj, receta) => pj.rango.indice >= receta.rango - 1;

/** Precio de que un maestro te enseñe una receta (pc), por su rango y el piso. PROPUESTA */
export const precioReceta = (receta, piso = 0) => Math.round((E.precioCp[receta?.rango ?? 0] ?? 0) * (1 + piso / 100));

/**
 * Libros con recetas en el inventario: recetarios de la Tienda y copias de
 * recetas inventadas. → [{ index, item, id, nombre, icono, recetas: [receta], copia }]
 */
export function librosDe(character, mundo = null) {
  const out = [];
  (character?.equipment?.items ?? []).forEach((item, index) => {
    if (!item || item.quantity <= 0) return;
    const libro = recetarioDe(item.ref);
    if (libro) {
      out.push({ index, item, id: libro.id, nombre: libro.nombre, icono: libro.icono, recetas: libro.recetas.map((id) => recetaDe(id)).filter(Boolean), copia: false });
      return;
    }
    const m = COPIA.exec(item.ref ?? '');
    if (m) {
      const r = recetaDe(m[1], mundo);
      out.push({ index, item, id: item.ref, nombre: item.name, icono: '📜', recetas: r ? [r] : [], copia: true, falta: !r });
    }
  });
  return out;
}

/**
 * Estudia un libro. → { aprende: [receta], grandes: [receta], horas, xp } o { error }
 * `conocidas` = ids que ya sabe.
 */
export function estudiar({ pj, libro, conocidas = [] }) {
  if (!libro?.recetas?.length) return { error: libro?.falta ? 'Esa receta ya no existe en esta campaña (el DM la retiró o es de otra mesa).' : 'Ese libro no trae recetas.' };
  const sabe = new Set(conocidas);
  const nuevas = libro.recetas.filter((r) => !sabe.has(r.id));
  if (!nuevas.length) return { error: 'Ya sabes todo lo que trae.' };
  const aprende = nuevas.filter((r) => alcanzaReceta(pj, r));
  const grandes = nuevas.filter((r) => !alcanzaReceta(pj, r));
  if (!aprende.length) return { error: `Todavía te queda grande: ${grandes.map((r) => `${r.nombre} (${RANGOS[r.rango]?.nombre ?? ''})`).join(', ')}.` };
  return { aprende, grandes, horas: E.estudiar.horas, xp: E.estudiar.xp };
}

/** Índice de una hoja de papel o pergamino en el inventario (para copiar), o -1. */
export function hojaDe(character) {
  const items = character?.equipment?.items ?? [];
  return items.findIndex((it) => it?.quantity > 0 && (E.copiar.papel.includes(it.ref) || /^(hoja de papel|pergamino \(hoja\))/i.test(it.name ?? '')));
}

/** La copia de una receta inventada, para dársela a otro PJ. */
export function copiaDeReceta(receta, autor = '') {
  return createItem({
    name: `Receta copiada: ${receta.nombre}`.slice(0, 80),
    quantity: 1,
    notes: `${receta.esencias.map((e) => ESENCIAS[e]?.nombre ?? e).join(' + ')}. ${receta.efecto} Copiada por ${autor || 'su inventor'}. Un alquimista puede estudiarla en su Recetario.`.slice(0, 1000),
    ref: `alq-receta:${receta.id}`,
    weight: 0,
  });
}

/** Valores que propone la app para una inventada (el DM los cambia). PROPUESTA */
export function sugerencia(rango, nEsencias = 2) {
  const r = Math.max(0, Math.min(6, Math.trunc(Number(rango) || 0)));
  const s = I.sugerida;
  return { rango: r, cd: s.cdBase + s.cdPorRango * r + Math.max(0, nEsencias - 2), horas: s.horasPorRango[r], valorCp: s.valorPorRango[r] };
}

const limpio = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Comprueba una propuesta de receta inventada.
 * → { nombre, familia, esencias, efecto, nota } o { error }
 */
export function validarInventada({ nombre, familia, esencias, efecto, nota = '' }, { mundo = null, charId = null } = {}) {
  const n = limpio(nombre, I.nombreMax);
  const ef = limpio(efecto, I.efectoMax);
  const es = (Array.isArray(esencias) ? esencias : []).filter((e) => ESENCIAS[e]);
  if (n.length < 3) return { error: 'Ponle un nombre (3 letras o más).' };
  if (ef.length < 10) return { error: 'Describe el efecto (qué hace al beberla o usarla).' };
  if (!CFG.familias[familia]) return { error: 'Elige una familia.' };
  if (es.length < I.esencias[0] || es.length > I.esencias[1]) return { error: `Una receta lleva de ${I.esencias[0]} a ${I.esencias[1]} frascos.` };
  const clave = claveMezcla(es);
  const choca = catalogoRecetas(mundo).find((r) => claveMezcla(r.esencias) === clave);
  if (choca) return { error: `Esa mezcla ya es una receta («${choca.nombre}»). Prueba otra combinación.` };
  const lista = inventadasDe(mundo);
  if (lista.some((x) => x.estado === 'pendiente' && claveMezcla(x.esencias ?? []) === clave)) return { error: 'Alguien ya propuso esa misma mezcla: espera a que el DM decida.' };
  if (charId && lista.filter((x) => x.charId === charId && x.estado === 'pendiente').length >= I.pendientesMax) return { error: `Tienes ${I.pendientesMax} recetas esperando al DM: espera a que decida alguna.` };
  return { nombre: n, familia, esencias: es, efecto: ef, nota: limpio(nota, 300) };
}

/** Herramienta del DM en la campaña: concede una receta (oficial) a un PJ. */
export function concederReceta(character, recetaId, motivo = '') {
  const r = recetaDe(recetaId);
  if (!r) return { error: 'Elige una receta.' };
  const c = structuredClone(character);
  c.oficios ??= {};
  c.oficios.estado ??= {};
  const e = c.oficios.estado.alquimia ?? {};
  const recetas = Array.isArray(e.recetas) ? e.recetas : [];
  c.oficios.estado.alquimia = { ...e, recetas: [...new Set([...recetas, r.id])].slice(-80) };
  const m = limpio(motivo, 120);
  return { character: c, events: [{ kind: 'nota', text: `El DM le enseña la receta de alquimia «${r.nombre}»${m ? ` (${m})` : ''}.`, visibility: 'publico', data: { receta: r.id } }] };
}

export { ID_INVENTADA };
