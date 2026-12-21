/**
 * Eventos de Lord 100 (AgSt 2.68). El DM activa un evento en un piso y,
 * mientras dura, cambia lo que se puede hacer allí: el comercio, los oficios
 * y los encuentros. Se guarda en world.lord100.eventos[piso] = { id, desde }.
 *
 * El primero es el «Piso Muerto»: no queda nada vivo salvo la Clorofula.
 */
import EV from '../../data/lord100/eventos.json';

export const EVENTOS = EV.eventos;
export const evento = (id) => (Object.hasOwn(EVENTOS, id ?? '') ? { id, ...EVENTOS[id] } : null);

/** El evento activo de un piso (con su día de inicio) o null. Acepta world.lord100. */
export function eventoDePiso(lord100, piso) {
  const e = lord100?.eventos?.[piso];
  const def = evento(e?.id);
  return def ? { ...def, desde: e.desde ?? null } : null;
}

/** Por qué un oficio no puede trabajar en ese piso por su evento (o ''). */
export function bloqueoPorEvento(lord100, piso, oficio) {
  if (!piso) return '';
  const ev = eventoDePiso(lord100, piso);
  if (!ev || !ev.bloqueo) return '';
  return (ev.oficiosPermitidos ?? []).includes(oficio) ? '' : ev.bloqueo;
}

/**
 * Activa (id) o quita (null) el evento de un piso (muta `world`).
 * → { ok } o { error }
 */
export function ponerEvento(world, piso, id) {
  const n = Math.trunc(Number(piso));
  if (!(n >= 1 && n <= 99)) return { error: 'Piso no válido.' };
  if (id && !evento(id)) return { error: 'Ese evento no existe.' };
  world.lord100 ??= { pisos: {}, log: [] };
  world.lord100.eventos ??= {};
  world.lord100.log ??= [];
  const antes = eventoDePiso(world.lord100, n);
  if (id) world.lord100.eventos[n] = { id, desde: Math.max(1, Number(world.day) || 1) };
  else delete world.lord100.eventos[n];
  const texto = id ? `Evento: ${evento(id).icono} ${evento(id).nombre}.` : antes ? `Termina el evento ${antes.nombre}.` : '';
  if (texto) world.lord100.log = [{ dia: world.day, piso: n, texto }, ...world.lord100.log].slice(0, 80);
  return { ok: true };
}
