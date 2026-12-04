/**
 * Alquimista · lo que decide el DM (AgSt 1.85). Vive en el mundo del mercado
 * (world.alquimia) para que el DM decida sin tocar la ficha del jugador:
 *
 *   inventadas [{ id, charId, charName, nombre, familia, esencias, efecto, nota, dia,
 *                 estado: 'pendiente'|'aprobada'|'rechazada',
 *                 rango, cd, horas, valorCp, respuesta, resuelta }]
 *   recetas    { [charId]: { [recetaId]: { via: 'maestro', maestro, nombre, dia } } }
 *              ← recetas que enseñó un maestro de la Torre con permiso del DM
 *
 * Una inventada aprobada sólo la sabe su inventor; los demás pueden
 * descubrirla experimentando con la misma mezcla o estudiando una copia.
 */
import { cloneWorld } from './state.js';
import { ALQUIMIA as CFG, ID_INVENTADA, recetaDe } from '../oficios/alquimia/datos.js';
import { validarInventada, sugerencia } from '../oficios/alquimia/ensenanza.js';

const I = CFG.inventadas;

export const ESTADOS_RECETA = Object.freeze({
  pendiente: { icono: '⏳', nombre: 'Esperando al DM' },
  aprobada: { icono: '✅', nombre: 'Aprobada' },
  rechazada: { icono: '✕', nombre: 'Rechazada' },
});

function ensure(w) {
  w.alquimia ??= {};
  w.alquimia.inventadas = Array.isArray(w.alquimia.inventadas) ? w.alquimia.inventadas : [];
  w.alquimia.recetas = w.alquimia.recetas && typeof w.alquimia.recetas === 'object' && !Array.isArray(w.alquimia.recetas) ? w.alquimia.recetas : {};
  return w.alquimia;
}

/** Lo que necesita la pantalla del Alquimista. */
export const alquimiaMundo = (world) => ({ inventadas: world?.alquimia?.inventadas ?? [], recetas: world?.alquimia?.recetas ?? {} });
export const inventadasPendientes = (world) => (world?.alquimia?.inventadas ?? []).filter((x) => x.estado === 'pendiente');

/** El jugador propone una receta. `id` lo genera el cliente (inv-…). */
export function proponerReceta(world, { id, charId, charName, dia, ...propuesta }) {
  if (!charId) return { error: 'Elige un personaje.' };
  if (!ID_INVENTADA.test(String(id ?? ''))) return { error: 'Receta no válida.' };
  const mundo = alquimiaMundo(world);
  if (mundo.inventadas.some((x) => x.id === id)) return { world, message: 'Ya estaba en la bandeja del DM.' };
  const v = validarInventada(propuesta, { mundo, charId });
  if (v.error) return v;
  const w = cloneWorld(world);
  const A = ensure(w);
  A.inventadas.push({
    id, charId: String(charId).slice(0, 80), charName: String(charName ?? '').slice(0, 80),
    ...v, dia: Math.max(0, Math.trunc(Number(dia) || w.day || 0)), estado: 'pendiente',
  });
  // Se recortan primero las rechazadas más antiguas (las aprobadas son recetas en uso).
  while (A.inventadas.length > I.total) {
    const i = A.inventadas.findIndex((x) => x.estado === 'rechazada');
    if (i < 0) break;
    A.inventadas.splice(i, 1);
  }
  return { world: w, message: `«${v.nombre}» va a la bandeja del DM.` };
}

const entero = (v, min, max, def) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
};

/**
 * El DM decide. Al aprobar fija rango (0–6), CD (5–30), horas (1–48), valor
 * de la dosis Común (pc) y, si quiere, corrige el efecto.
 */
export function resolverReceta(world, { id, aprobar, rango, cd, horas, valorCp, efecto, respuesta = '', isDm }) {
  if (!isDm) return { error: 'Sólo el DM aprueba recetas inventadas.' };
  const x0 = (world?.alquimia?.inventadas ?? []).find((x) => x.id === id);
  if (!x0) return { error: 'Esa receta ya no está.' };
  const w = cloneWorld(world);
  const x = ensure(w).inventadas.find((y) => y.id === id);
  if (aprobar === null) { // reabrir
    x.estado = 'pendiente';
    delete x.resuelta;
    return { world: w, message: `«${x.nombre}» vuelve a la bandeja.` };
  }
  x.respuesta = String(respuesta ?? '').trim().slice(0, 300);
  x.resuelta = w.day;
  if (!aprobar) {
    x.estado = 'rechazada';
    return { world: w, message: `«${x.nombre}» rechazada.` };
  }
  const s = sugerencia(rango, x.esencias.length);
  x.rango = entero(rango, 0, 6, s.rango);
  x.cd = entero(cd, 5, 30, s.cd);
  x.horas = entero(horas, 1, 48, s.horas);
  x.valorCp = entero(valorCp, 1, 10_000_000, s.valorCp);
  const ef = String(efecto ?? '').replace(/\s+/g, ' ').trim().slice(0, I.efectoMax);
  if (ef.length >= 10) x.efecto = ef;
  x.estado = 'aprobada';
  return { world: w, message: `✅ «${x.nombre}» aprobada: ${x.charName || 'su inventor'} ya puede prepararla.` };
}

/** Un maestro de la Torre enseña una receta con permiso del DM (lo llama resolverSolicitud). */
export function registrarRecetaMaestro(w, { charId, recetaId, maestro }) {
  if (!recetaDe(recetaId)) return;
  const A = ensure(w);
  A.recetas[charId] ??= {};
  A.recetas[charId][recetaId] = { via: 'maestro', maestro: maestro.id, nombre: maestro.nombre, dia: w.day };
}
