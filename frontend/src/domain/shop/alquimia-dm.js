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
export const alquimiaMundo = (world) => ({ inventadas: world?.alquimia?.inventadas ?? [], recetas: world?.alquimia?.recetas ?? {}, biomancia: biomanciaDe(world) });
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

/* ── Biomancia (AgSt 1.87, fase E3) ─────────────────────────────────────
 *
 * world.alquimia.biomancia = { activa: bool, proyectos: [...] }
 *   proyecto { id, charId, charName, dia, nombre, partes, vitales, resumen, estado, nota?, ... }
 *   estados:
 *     propuesta   → el DM aprueba (aprobada) o no (rechazada) antes de gastar nada
 *     aprobada    → el jugador la empieza: gasta las piezas y tira → gestando
 *     gestando    { resultado, listo } → al llegar el día, el jugador la ve nacer:
 *        fallida     no nace nada (fin)
 *        revision    nació bien: el DM la revisa → lista (con ref Homebrew) o muerta
 *        abominacion nació hostil: el DM la guarda como Homebrew «Enemigo» (enemigo) o la descarta
 *     lista       → el jugador la recibe como vínculo → vinculada
 */
const MAX_PROYECTOS = 80;
const ID_PROYECTO = /^bio-[a-z0-9]{4,24}$/;

export const ESTADOS_PROYECTO = Object.freeze({
  propuesta: { icono: '⏳', nombre: 'Esperando al DM' },
  aprobada: { icono: '✅', nombre: 'Aprobado: puedes empezar' },
  rechazada: { icono: '✕', nombre: 'Rechazado' },
  gestando: { icono: '🧬', nombre: 'Gestando' },
  fallida: { icono: '💨', nombre: 'No nació' },
  revision: { icono: '👁️', nombre: 'Nació: el DM la revisa' },
  abominacion: { icono: '💀', nombre: 'Abominación' },
  lista: { icono: '🐣', nombre: 'Lista para recibir' },
  muerta: { icono: '🪦', nombre: 'No sobrevivió' },
  vinculada: { icono: '🤝', nombre: 'Vinculada' },
  enemigo: { icono: '👹', nombre: 'Enemigo del DM' },
  descartada: { icono: '🗑️', nombre: 'Descartada' },
});

function ensureBio(w) {
  const A = ensure(w);
  A.biomancia ??= {};
  A.biomancia.activa = A.biomancia.activa === true;
  A.biomancia.proyectos = Array.isArray(A.biomancia.proyectos) ? A.biomancia.proyectos : [];
  return A.biomancia;
}
export const biomanciaDe = (world) => ({ activa: world?.alquimia?.biomancia?.activa === true, proyectos: world?.alquimia?.biomancia?.proyectos ?? [] });
export const biomanciaPendientes = (world) => biomanciaDe(world).proyectos.filter((p) => ['propuesta', 'revision', 'abominacion'].includes(p.estado));

const proyecto = (w, id) => ensureBio(w).proyectos.find((p) => p.id === id) ?? null;

/** El DM activa o desactiva la Biomancia en la campaña. */
export function activarBiomancia(world, { activa, isDm }) {
  if (!isDm) return { error: 'Sólo el DM activa la Biomancia.' };
  const w = cloneWorld(world);
  ensureBio(w).activa = Boolean(activa);
  return { world: w, message: activa ? '🧬 Biomancia activada: los alquimistas Expertos ya pueden crear vida (siempre contigo).' : 'Biomancia desactivada.' };
}

/** El jugador manda un proyecto (sin gastar nada todavía). */
export function proponerProyecto(world, { id, charId, charName, dia, nombre, partes, vitales, resumen }) {
  if (!biomanciaDe(world).activa) return { error: 'La Biomancia no está activada en esta campaña.' };
  if (!charId) return { error: 'Elige un personaje.' };
  if (!ID_PROYECTO.test(String(id ?? ''))) return { error: 'Proyecto no válido.' };
  if (biomanciaDe(world).proyectos.some((p) => p.id === id)) return { world, message: 'Ya estaba en la bandeja del DM.' };
  if (biomanciaDe(world).proyectos.filter((p) => p.charId === charId && ['propuesta', 'aprobada', 'gestando'].includes(p.estado)).length >= 3) return { error: 'Tienes 3 proyectos en marcha: termina alguno antes.' };
  const w = cloneWorld(world);
  const B = ensureBio(w);
  B.proyectos.push({
    id, charId: String(charId).slice(0, 80), charName: String(charName ?? '').slice(0, 80), dia: Math.trunc(Number(dia) || w.day || 0),
    nombre: String(nombre ?? '').trim().slice(0, 60) || 'Criatura sin nombre',
    partes: Object.fromEntries(Object.entries(partes ?? {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v.slice(0, 60)])),
    vitales: (Array.isArray(vitales) ? vitales : []).filter((v) => typeof v === 'string').slice(0, 3).map((v) => v.slice(0, 60)),
    resumen: resumen && typeof resumen === 'object' ? JSON.parse(JSON.stringify(resumen)) : null,
    estado: 'propuesta',
  });
  while (B.proyectos.length > MAX_PROYECTOS) {
    const i = B.proyectos.findIndex((p) => ['rechazada', 'fallida', 'muerta', 'vinculada', 'enemigo', 'descartada'].includes(p.estado));
    if (i < 0) break;
    B.proyectos.splice(i, 1);
  }
  return { world: w, message: `🧬 «${nombre}» va a la bandeja del DM.` };
}

/** El DM aprueba o rechaza un proyecto antes de empezar. */
export function resolverProyecto(world, { id, aprobar, nota = '', isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide.' };
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.estado !== 'propuesta') return { error: 'Ese proyecto ya no espera tu decisión.' };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  p.estado = aprobar ? 'aprobada' : 'rechazada';
  p.nota = String(nota ?? '').trim().slice(0, 300);
  return { world: w, message: aprobar ? `✅ «${p.nombre}» aprobado.` : `«${p.nombre}» rechazado.` };
}

/** El jugador lo empieza (ya gastó las piezas en su ficha y tiró los dados). */
export function comenzarProyecto(world, { id, charId, resultado, listo }) {
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.charId !== charId) return { error: 'Ese proyecto no es tuyo.' };
  if (p0.estado !== 'aprobada') return { error: 'El DM todavía no lo aprobó (o ya empezó).' };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  p.estado = 'gestando';
  p.resultado = JSON.parse(JSON.stringify(resultado));
  p.listo = Math.trunc(Number(listo) || w.day);
  return { world: w, message: `🧬 «${p.nombre}» empieza a gestarse: nace el día ${p.listo}.` };
}

/** Llega el día: el jugador ve qué nació. */
export function nacerProyecto(world, { id, charId, dia }) {
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.charId !== charId) return { error: 'Ese proyecto no es tuyo.' };
  if (p0.estado !== 'gestando') return { error: 'No está gestándose.' };
  if (Math.trunc(Number(dia) || 0) < p0.listo) return { error: `Todavía no: nace el día ${p0.listo}.` };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  const r = p.resultado?.resultado;
  p.estado = r === 'nacida' ? 'revision' : r === 'abominacion' ? 'abominacion' : 'fallida';
  p.nacio = w.day;
  return { world: w, message: { revision: `🐣 ¡«${p.nombre}» nace! El DM la revisa antes de que sea tu vínculo.`, abominacion: `💀 Lo que nace no es «${p.nombre}»: es una abominación hostil. El DM decide qué pasa.`, fallida: `💨 «${p.nombre}» no llega a nacer.` }[p.estado] };
}

/** El DM revisa a la criatura nacida: con `ref` (Homebrew guardado) queda lista; si no, muere. */
export function revisarProyecto(world, { id, aprobar, ref = null, nota = '', isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide.' };
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.estado !== 'revision') return { error: 'Esa criatura no espera tu revisión.' };
  if (aprobar && !/^[\w:.-]{1,120}$/.test(String(ref ?? ''))) return { error: 'Falta la criatura Homebrew.' };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  p.estado = aprobar ? 'lista' : 'muerta';
  if (aprobar) p.ref = ref;
  p.nota = String(nota ?? '').trim().slice(0, 300);
  return { world: w, message: aprobar ? `🐣 «${p.nombre}» lista: ${p.charName || 'su creador'} ya puede recibirla.` : `🪦 «${p.nombre}» no sobrevive.` };
}

/** El DM guarda la abominación como enemigo (con `ref`) o la descarta. */
export function decidirAbominacion(world, { id, guardar, ref = null, isDm }) {
  if (!isDm) return { error: 'Sólo el DM decide.' };
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.estado !== 'abominacion') return { error: 'Esa abominación ya no espera tu decisión.' };
  if (guardar && !/^[\w:.-]{1,120}$/.test(String(ref ?? ''))) return { error: 'Falta la criatura Homebrew.' };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  p.estado = guardar ? 'enemigo' : 'descartada';
  if (guardar) p.ref = ref;
  return { world: w, message: guardar ? `👹 «${p.resultado?.bloque?.nombre ?? p.nombre}» guardada en tu Homebrew como enemigo.` : 'Abominación descartada.' };
}

/** El jugador recibe a su criatura (el vínculo lo añade la pantalla a su ficha). */
export function recibirProyecto(world, { id, charId }) {
  const p0 = biomanciaDe(world).proyectos.find((p) => p.id === id);
  if (!p0 || p0.charId !== charId) return { error: 'Ese proyecto no es tuyo.' };
  if (p0.estado !== 'lista') return { error: 'Todavía no está lista.' };
  const w = cloneWorld(world);
  const p = proyecto(w, id);
  p.estado = 'vinculada';
  return { world: w, message: `🤝 «${p.nombre}» ya es tu vínculo.` };
}
