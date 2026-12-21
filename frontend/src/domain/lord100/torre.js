/**
 * Lord 100 · Explotación y Confianza por piso (AgSt 1.59), según las partes
 * IV y V de «Lord 100 — Auditoría y rediseño integral de los pisos».
 *
 * Estado en el mundo del mercado (world.lord100):
 *   pisos[n] = { pp, dia, techo, colapsos, perdidos[], confianza, dominante? }
 *   log      = últimos cambios (para el DM)
 *
 *   IE (Índice de Explotación, 0–5) = PP ÷ Capacidad (redondeo abajo, máx. 5).
 *   Regeneración natural por temporada (IE 0–2 completa, IE 3 la mitad, 4–5 nada).
 *   Confianza (−100 a +100): tiende 5 puntos por temporada hacia 0 (salvo los
 *   pisos de memoria larga) y la mitad de cada cambio se contagia al tramo.
 *
 * Todo se calcula «al día» sin simulación: el estado guarda el día de su
 * último ajuste y lo que pasó desde entonces se aplica al leerlo.
 */
import atlas from '../../data/lord100/atlas.json';
import { eventoDePiso } from './eventos.js';

/** Días de una temporada en la Torre. PROPUESTA (el documento no lo fija). */
export const TEMPORADA_DIAS = 30;

/** Escalas: capacidad (PP por nivel de IE) y regeneración natural por temporada. */
const ESCALAS = [
  { hasta: 20, nombre: 'Local', capacidad: 10, regen: 5 },
  { hasta: 35, nombre: 'Regional', capacidad: 20, regen: 8 },
  { hasta: 65, nombre: 'Macro', capacidad: 40, regen: 12 },
  { hasta: 80, nombre: 'Sobrenatural y planar', capacidad: 60, regen: 15 },
  { hasta: 99, nombre: 'Cósmico', capacidad: 100, regen: 20 },
];
export const escalaDe = (piso) => ESCALAS.find((e) => piso <= e.hasta) ?? ESCALAS.at(-1);

/** La escala del IE (producción y precios locales). */
export const IE = Object.freeze([
  { ie: 0, nombre: 'Próspero', produccion: 1.2, precio: -0.1, icono: '🌿', texto: 'Eventos positivos; el recurso único en su mejor momento.' },
  { ie: 1, nombre: 'Uso normal', produccion: 1, precio: 0, icono: '🟢', texto: 'Estado por defecto de un piso habitado.' },
  { ie: 2, nombre: 'Presión', produccion: 0.75, precio: 0.1, icono: '🟡', texto: 'Los recursos escasos se vuelven rarísimos; la fauna común se desplaza.' },
  { ie: 3, nombre: 'Agotamiento', produccion: 0.5, precio: 0.25, icono: '🟠', texto: 'El recurso único desaparece por ahora; el dominante se vuelve agresivo o migra.' },
  { ie: 4, nombre: 'Devastado', produccion: 0.25, precio: 0.5, icono: '🔴', texto: 'La población emigra y cierran oficios; la regeneración natural se detiene.' },
  { ie: 5, nombre: 'Colapso', produccion: 0.05, precio: null, icono: '⚫', texto: 'Comercio cerrado. Tirada de pérdida permanente; baja el Techo de recuperación.' },
]);

/** Niveles de confianza. */
export const CONFIANZA = Object.freeze([
  { id: 'hostil', desde: -100, nombre: 'Hostil', precio: null, icono: '⛔', texto: 'Sin comercio: denuncias, guardias, sabotaje, expulsión.' },
  { id: 'baja', desde: -59, nombre: 'Baja', precio: 0.25, icono: '😒', texto: 'Rumores negativos; los PNJ no colaboran; contratar exige Persuasión CD 15.' },
  { id: 'neutral', desde: -19, nombre: 'Neutral', precio: 0, icono: '😐', texto: 'Comercio estándar.' },
  { id: 'alta', desde: 20, nombre: 'Alta', precio: -0.1, icono: '🙂', texto: 'Rumores útiles, trabajadores dispuestos, nuevas misiones.' },
  { id: 'aliado', desde: 60, nombre: 'Aliado', precio: -0.2, icono: '🤝', texto: 'Zonas privadas, información secreta, PNJ que luchan por el grupo.' },
]);
export const nivelConfianza = (v) => [...CONFIANZA].reverse().find((n) => v >= n.desde) ?? CONFIANZA[2];

/** Pisos con memoria larga: su confianza no vuelve sola hacia 0. */
const MEMORIA_LARGA = new Set([27, 52, 53, 86, 87, 88, 89, 90]);

const vacio = () => ({ pp: 10, dia: 1, techo: 100, colapsos: 0, perdidos: [], confianza: 0 });
const temporadas = (desde, hasta) => Math.max(0, Math.floor((hasta - 1) / TEMPORADA_DIAS) - Math.floor((desde - 1) / TEMPORADA_DIAS));
const ieDe = (pp, piso) => Math.max(0, Math.min(5, Math.floor(pp / escalaDe(piso).capacidad)));

/** Estado de un piso puesto al día (sin mutar). El PP inicial es 1 × capacidad: «Uso normal». */
function alDia(raw, piso, dia) {
  const e = { ...vacio(), pp: escalaDe(piso).capacidad, ...(raw ?? {}) };
  const n = temporadas(e.dia, dia);
  for (let i = 0; i < n; i += 1) {
    const ie = ieDe(e.pp, piso);
    const regen = ie <= 2 ? escalaDe(piso).regen : ie === 3 ? Math.floor(escalaDe(piso).regen / 2) : 0;
    e.pp = Math.max(0, e.pp - regen);
    if (!MEMORIA_LARGA.has(piso) && e.confianza) e.confianza = e.confianza > 0 ? Math.max(0, e.confianza - 5) : Math.min(0, e.confianza + 5);
  }
  e.dia = Math.max(e.dia, dia);
  return e;
}

/**
 * Estado de un piso para mostrar y calcular. Acepta el mundo del mercado o
 * { lord100, day } (lo que guardan los Oficios en su contexto).
 */
export function estadoPiso(world, piso) {
  const e = alDia(world?.lord100?.pisos?.[piso], piso, Math.max(1, Number(world?.day) || 1));
  const ie = IE[ieDe(e.pp, piso)];
  const conf = nivelConfianza(e.confianza);
  const escala = escalaDe(piso);
  // 2.68: un evento del DM (el Piso Muerto) puede cerrar el comercio y la producción.
  const ev = eventoDePiso(world?.lord100, piso);
  const produccion = Math.min(ie.produccion, e.techo / 100 * (ie.ie === 0 ? 1.2 : 1), ev?.produccion ?? Infinity);
  return {
    piso, ...e, ie: ie.ie, estado: ie, confianzaNivel: conf, escala, evento: ev,
    produccion: Math.max(0, Math.round(produccion * 100) / 100),
    precioPct: (ie.precio ?? 0) + (conf.precio ?? 0),
    comercioCerrado: ev?.comercio === false ? ev.comercioTexto : ie.precio === null ? 'El piso está en Colapso: el comercio está cerrado.' : conf.precio === null ? 'La confianza del piso es Hostil: nadie comercia con vosotros.' : null,
    siguiente: ie.ie < 5 ? (ie.ie + 1) * escala.capacidad - e.pp : 0,
  };
}

function asegurar(world, piso) {
  world.lord100 ??= { pisos: {}, log: [] };
  world.lord100.pisos ??= {};
  world.lord100.log ??= [];
  const e = alDia(world.lord100.pisos[piso], piso, Math.max(1, Number(world.day) || 1));
  world.lord100.pisos[piso] = e;
  return e;
}
const anotar = (world, piso, texto) => { world.lord100.log = [{ dia: world.day, piso, texto }, ...world.lord100.log].slice(0, 80); };

/** Pisos del mismo tramo (para el contagio de la confianza). */
const tramoDe = (piso) => atlas.tramos.find((t) => piso >= t.desde && piso <= t.hasta);

/**
 * Cambia la confianza de un piso (muta `world`). La mitad se contagia a los
 * demás pisos del tramo (en los tramos cósmicos, sólo si hay comunicación:
 * lo decide el DM con `contagio: false`).
 */
export function cambiarConfianza(world, piso, delta, motivo = '', { contagio = piso < 81 } = {}) {
  const d = Math.trunc(Number(delta) || 0);
  if (!d) return world;
  const e = asegurar(world, piso);
  e.confianza = Math.max(-100, Math.min(100, e.confianza + d));
  anotar(world, piso, `Confianza ${d > 0 ? '+' : ''}${d}${motivo ? ` (${motivo})` : ''}.`);
  const t = tramoDe(piso);
  const mitad = Math.trunc(d / 2);
  if (contagio && t && mitad) {
    for (let p = t.desde; p <= t.hasta; p += 1) {
      if (p === piso) continue;
      const o = asegurar(world, p);
      o.confianza = Math.max(-100, Math.min(100, o.confianza + mitad));
    }
  }
  return world;
}

/**
 * Suma (o resta) Puntos de Presión a un piso (muta `world`). Si el IE sube
 * de nivel, la confianza baja 10 por nivel. → { antes, despues, colapso }
 */
export function aplicarPresion(world, piso, pp, motivo = '') {
  const e = asegurar(world, piso);
  const antes = ieDe(e.pp, piso);
  e.pp = Math.max(0, e.pp + Math.trunc(Number(pp) || 0));
  const despues = ieDe(e.pp, piso);
  anotar(world, piso, `${pp > 0 ? '+' : ''}${pp} PP${motivo ? ` (${motivo})` : ''}: IE ${antes} → ${despues}.`);
  if (despues > antes) cambiarConfianza(world, piso, -10 * (despues - antes), 'el IE sube');
  return { antes, despues, colapso: despues === 5 && antes < 5 };
}

/** Hito de recuperación completado: el IE baja 1 y la confianza sube 10 (muta `world`). */
export function hitoRecuperacion(world, piso) {
  const e = asegurar(world, piso);
  const ie = ieDe(e.pp, piso);
  if (ie === 0) return { error: 'El piso ya está Próspero.' };
  e.pp = ie * escalaDe(piso).capacidad - 1;
  anotar(world, piso, `Hito de recuperación: IE ${ie} → ${ie - 1}.`);
  cambiarConfianza(world, piso, 10, 'hito de recuperación');
  return { ok: true, ie: ie - 1 };
}

/**
 * Tirada de pérdida permanente al llegar a Colapso (muta `world`): 1d6 por el
 * recurso frágil (el único del piso) y otro por el dominante; con 1–3 (1–4 si
 * ya colapsó antes) desaparecen. El Techo baja 10 (mínimo 20 %).
 * `d6` = función que tira un d6 (para poder usar dados con semilla).
 */
export function tiradaColapso(world, piso, d6) {
  const e = asegurar(world, piso);
  const ficha = atlas.pisos[piso - 1];
  const limite = e.colapsos >= 1 ? 4 : 3;
  const tiradas = [];
  for (const [que, nombre] of [['recurso', ficha?.recursos?.unico?.nombre], ['dominante', ficha?.criaturas?.find((c) => c.dominante)?.nombre]]) {
    if (!nombre || e.perdidos.includes(nombre)) continue;
    const t = d6();
    const perdido = t <= limite;
    if (perdido) e.perdidos.push(nombre);
    tiradas.push({ que, nombre, tirada: t, perdido });
  }
  e.colapsos += 1;
  e.techo = Math.max(20, e.techo - 10);
  anotar(world, piso, `Colapso: ${tiradas.map((t) => `${t.nombre} ${t.tirada}${t.perdido ? ' (perdido)' : ''}`).join(', ') || 'nada que perder'}; techo ${e.techo} %.`);
  return { tiradas, techo: e.techo };
}

/** Marca al dominante del piso como abatido (la presión +5 sólo cuenta una vez). → true si es la primera vez. */
export function dominanteAbatido(world, piso) {
  const e = asegurar(world, piso);
  if (e.dominante) return false;
  e.dominante = world.day;
  return true;
}

/** ¿Se perdió para siempre algo del piso (recurso único o dominante)? */
export const perdido = (world, piso, nombre) => Boolean(world?.lord100?.pisos?.[piso]?.perdidos?.includes(nombre));

/**
 * Troncos especiales del Leñador (AgSt 1.78): el DM abre (true) o cierra
 * (false) un tronco en un piso, o vuelve a lo que da el piso (null).
 * Se guarda en world.lord100.troncos[piso][troncoId].
 */
export function decidirTronco(world, piso, troncoId, valor) {
  const n = Math.trunc(Number(piso));
  if (!(n >= 1 && n <= 99)) return { error: 'Piso no válido.' };
  if (!/^[a-z0-9-]{1,40}$/.test(String(troncoId ?? ''))) return { error: 'Tronco no válido.' };
  world.lord100 ??= { pisos: {}, log: [] };
  world.lord100.troncos ??= {};
  const del = { ...(world.lord100.troncos[n] ?? {}) };
  if (valor === true || valor === false) del[troncoId] = valor;
  else delete del[troncoId];
  if (Object.keys(del).length) world.lord100.troncos[n] = del;
  else delete world.lord100.troncos[n];
  return { ok: true };
}
