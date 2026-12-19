/**
 * Recompensas de los Oficios: el ÚNICO sitio donde una actividad toca la ficha.
 *
 * Todos los oficios devuelven lo mismo (lotes, maestría, daño, horas, gastos…)
 * y aquí se aplica igual para todos:
 *   - los lotes van a la bolsa del oficio sin preguntar (core/bolsas.js);
 *     lo que no cabe se lo queda el comprador a mitad de precio;
 *   - el daño baja los PG de la ficha; los gastos salen de sus monedas;
 *   - la maestría sube; el historial y el registro de la campaña lo anotan.
 *
 * `def` es la definición del oficio (stackOf, valorCp, nombreDe, bolsas…).
 */
import { esPersonajeDm, NO_VENDE } from './dm.js';
import { desgastar } from './herramienta.js';
import { guardar, usadas, sacar, agrupar, cabe } from './bolsas.js';
import { rangoDe, maestriaDe } from './maestria.js';
import { oficiosVacios, jornadaDe, HISTORIAL_MAX } from './estado.js';
import { multiplicador } from './compradores.js';
import { receiveCoins, pay } from '../../money.js';
import { createItem } from '../../schema.js';

const clone = (v) => structuredClone(v);
const MAX_TEXT = 480;
const cut = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);
const idHist = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const ICONOS = { mineria: '⛏️', pesca: '🎣', agricultura: '🌾', lenador: '🪓', cantera: '🪨', alfareria: '🏺', recolector: '🍄', investigador: '🔎', alquimia: '⚗️', caza: '🏹', forja: '🔨', ciclotecnia: '⭕', ganadero: '🐄', cocinero: '🍲', sastreria: '🧵', carpinteria: '🪚', construccion: '🏗️', domesticacion: '🐾', artesania: '🧀' };

/** La bolsa que tiene el PJ: la mejor de las del oficio que lleve en el inventario. */
export function bolsaDe(character, def) {
  // 2.57: la bolsa de un Personaje DM no se llena nunca (siempre queda una casilla libre).
  if (esPersonajeDm(character) && def.bolsas[0]?.casillas > 0) return { ...def.bolsas[0], casillas: Infinity, infinita: true };
  const items = character?.equipment?.items ?? [];
  let best = def.bolsas[0];
  for (const b of def.bolsas) {
    if (!b.tienda) continue;
    const tiene = items.some((it) => (Number(it.quantity) || 0) > 0 && (it.ref === b.tienda || String(it.name ?? '').trim().toLowerCase() === b.nombre.toLowerCase()));
    if (tiene && b.casillas > best.casillas) best = b;
  }
  return best;
}

/**
 * 2.57: la definición con la que se ven las casillas. En un Personaje DM cada
 * material ocupa UNA casilla (no se parte en pilas): su cantidad es infinita.
 */
export const defVista = (character, def) => (esPersonajeDm(character) ? { ...def, stackOf: () => Infinity } : def);
/** Casillas que se muestran: las de la bolsa o, si es infinita, las usadas + 1. */
export const casillasVista = (bolsa, usadasN) => (Number.isFinite(bolsa.casillas) ? bolsa.casillas : usadasN + 1);

export function contenidoDe(character, oficio) {
  return character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
}

/** Valor de unos lotes en pc (precio de la tabla). */
export const valorLotes = (lotes, def) => lotes.reduce((t, l) => t + def.valorCp(l.recurso, l.calidad) * l.n, 0);

/** Calidad media en estrellas (1–5) según el multiplicador medio. */
export function estrellasDe(lotes, def) {
  const n = lotes.reduce((t, l) => t + l.n, 0);
  if (!n) return 0;
  const m = lotes.reduce((t, l) => t + def.calidad(l.calidad).mult * l.n, 0) / n;
  return m < 0.6 ? 1 : m < 1.1 ? 2 : m < 1.4 ? 3 : m < 2 ? 4 : 5;
}

const textoLotes = (lotes, def) => lotes.map((l) => `${l.n}× ${def.nombreDe(l.recurso)} ${def.calidad(l.calidad).nombre}`).join(', ');

function asegurar(c) {
  c.oficios = { ...oficiosVacios(), ...(c.oficios ?? {}) };
  for (const k of ['bolsas', 'maestria', 'comprador', 'estado']) c.oficios[k] = { ...(c.oficios[k] ?? {}) };
  c.oficios.historial = [...(c.oficios.historial ?? [])];
  return c;
}

/**
 * Aplica una actividad terminada. → { character, resumen, events }
 * r = { oficio, def, modo, titulo, lugar, lotes, xp, dano, gastoCp, horas, dia,
 *       agotado, herramienta: { index, muescas }, estado, comprador, hpMax, practica,
 *       horasInicio, rangoExtra (oficio de origen), luzGastada (índice del objeto de luz) }
 */
export function aplicarRecompensa(character, r) {
  const def = r.def;
  const lotes = agrupar(r.lotes);
  const valorCp = valorLotes(lotes, def);
  const estrellas = estrellasDe(lotes, def);
  const bolsa = bolsaDe(character, def);
  if (r.practica) {
    return {
      character,
      events: [],
      resumen: { practica: true, lotes, guardado: [], sobrante: [], valorCp, estrellas, xp: null, dano: 0, bolsa: { ...bolsa, usadas: usadas(contenidoDe(character, r.oficio), defVista(character, def)) } },
    };
  }
  const c = asegurar(clone(character));
  const o = c.oficios;
  if (r.inspUsada) gastarInspiracion(c);

  // Bolsa (sin preguntar) y sobrante al comprador a mitad de precio.
  const g = guardar(contenidoDe(c, r.oficio), lotes, def, bolsa.casillas);
  o.bolsas[r.oficio] = { contenido: g.contenido };
  const ventaSobranteCp = Math.round(valorLotes(g.sobrante, def) / 2);
  if (ventaSobranteCp > 0) c.equipment.coins = receiveCoins(c.equipment.coins, ventaSobranteCp);

  // Cobros directos (recompensas de la caza de recompensas).
  if (r.ganaCp > 0) c.equipment.coins = receiveCoins(c.equipment.coins, Math.round(r.ganaCp));

  // Gastos (entibos, desagüe, insumos…).
  if (r.gastoCp > 0) {
    const p = pay(c.equipment.coins, r.gastoCp);
    if (p.ok) c.equipment.coins = { ...c.equipment.coins, ...p.coins };
  }

  // PG.
  const hpMax = r.hpMax ?? 0;
  const hpAntes = c.combat.currentHp ?? hpMax;
  if (r.dano > 0) c.combat.currentHp = Math.max(0, hpAntes - r.dano);

  // Herramienta: muescas.
  if (r.herramienta && r.herramienta.index >= 0 && r.herramienta.muescas > 0) {
    desgastar(c.equipment.items, r.herramienta.index, r.herramienta.muescas);
  }

  // Maestría.
  const m = maestriaDe(c, r.oficio);
  const antes = rangoDe(m.xp, r.rangoExtra);
  const despues = rangoDe(m.xp + (r.xp ?? 0), r.rangoExtra);
  o.maestria[r.oficio] = { xp: despues.xp, especialidades: m.especialidades };

  // La luz que se gastó (antorcha, vela…): una unidad menos.
  if (!r.practica && Number.isInteger(r.luzGastada) && c.equipment.items[r.luzGastada]) {
    const it = c.equipment.items[r.luzGastada];
    const q = (Number(it.quantity) || 0) - 1;
    if (q > 0) it.quantity = q;
    else c.equipment.items.splice(r.luzGastada, 1);
  }

  // Jornada del día. `horasInicio`: a qué hora empezó (la franja de la Tienda
  // puede ir por delante de lo trabajado).
  const j = jornadaDe(c, r.dia ?? 0);
  const desde = Math.max(j.horas, r.horasInicio ?? 0);
  o.jornada = { dia: r.dia ?? 0, horas: Math.min(24, desde + (r.horas ?? 0)), agotado: j.agotado || r.agotado === true };

  if (r.estado !== undefined) o.estado[r.oficio] = r.estado;

  // Historial.
  o.historial = [{
    id: idHist(), fecha: new Date().toISOString(), dia: r.dia ?? 0, oficio: r.oficio, modo: r.modo,
    titulo: r.titulo ?? '', lugar: r.lugar ?? '',
    lotes: lotes.map((l) => ({ ...l, nombre: def.nombreDe(l.recurso) })),
    valorCp, xp: r.xp ?? 0, dano: r.dano ?? 0, estrellas,
    notas: [ventaSobranteCp ? 'Lo que no cabía se vendió a mitad de precio.' : '', r.ganaCp > 0 ? `Cobras ${Math.round(r.ganaCp / 100)} PO.` : '', r.notas ?? ''].filter(Boolean).join(' '),
  }, ...o.historial].slice(0, HISTORIAL_MAX);

  const icono = ICONOS[r.oficio] ?? '⚒️';
  const partes = [`${icono} ${r.titulo}${r.lugar ? ` (${r.lugar})` : ''}:`, lotes.length ? textoLotes(lotes, def) : 'sin botín'];
  if (r.xp) partes.push(`· +${r.xp} de maestría`);
  if (r.dano) partes.push(`· −${r.dano} PG`);
  const events = [{ kind: 'oficio', text: cut(partes.join(' ')), visibility: 'privado', data: { oficio: r.oficio, modo: r.modo, valorCp } }];

  return {
    character: c,
    events,
    resumen: {
      practica: false, lotes, guardado: g.guardado, sobrante: g.sobrante, ventaSobranteCp, valorCp, estrellas,
      xp: { ganada: r.xp ?? 0, antes, despues, subio: despues.indice > antes.indice },
      dano: r.dano ?? 0, hpAntes, hpDespues: c.combat.currentHp ?? hpMax, hpMax,
      bolsa: { ...bolsa, usadas: usadas(g.contenido, defVista(c, def)) },
    },
  };
}

// ── Gestión de la bolsa ───────────────────────────────────────────────────

/**
 * Vende lotes de la bolsa al comprador del día. → { character, totalCp, events } o { error }
 */
export function venderLotes(character, { oficio, def, ventas, comprador, regateo = 0 }) {
  if (esPersonajeDm(character)) return { error: NO_VENDE };
  const c = asegurar(clone(character));
  let contenido = contenidoDe(c, oficio);
  let totalCp = 0;
  const vendido = [];
  for (const v of agrupar(ventas)) {
    const s = sacar(contenido, v.recurso, v.calidad, v.n);
    if (!s.sacado) continue;
    contenido = s.contenido;
    const mult = multiplicador(comprador, { categoria: def.categoriaDe(v.recurso), calidad: v.calidad }, regateo);
    totalCp += Math.round(def.valorCp(v.recurso, v.calidad) * s.sacado * mult);
    vendido.push({ ...v, n: s.sacado });
  }
  if (!vendido.length) return { error: 'No hay nada que vender.' };
  c.oficios.bolsas[oficio] = { contenido };
  c.equipment.coins = receiveCoins(c.equipment.coins, totalCp);
  c.oficios.historial = [{
    id: idHist(), fecha: new Date().toISOString(), dia: c.oficios.comprador?.[oficio]?.dia ?? 0, oficio, modo: 'venta',
    titulo: `Venta a ${comprador.nombre}`, lugar: '', lotes: vendido.map((l) => ({ ...l, nombre: def.nombreDe(l.recurso) })),
    valorCp: totalCp, xp: 0, dano: 0, estrellas: 0, notas: '',
  }, ...c.oficios.historial].slice(0, HISTORIAL_MAX);
  return {
    character: c, totalCp, vendido,
    events: [{ kind: 'venta', text: cut(`${ICONOS[oficio] ?? '⚒️'} Vende a ${comprador.nombre}: ${textoLotes(vendido, def)}.`), visibility: 'privado', data: { oficio, valorCp: totalCp } }],
  };
}

/** Pasa cargas de la bolsa al inventario del PJ (con su peso). */
export function pasarAlInventario(character, { oficio, def, recurso, calidad, n }) {
  const c = asegurar(clone(character));
  const s = sacar(contenidoDe(c, oficio), recurso, calidad, n);
  if (!s.sacado) return { error: 'No hay nada que pasar.' };
  c.oficios.bolsas[oficio] = { contenido: s.contenido };
  const nombre = nombreMaterial(def, recurso, calidad);
  const ref = refMaterial(oficio, recurso, calidad);
  const it = c.equipment.items.find((x) => x.ref === ref);
  if (it) it.quantity = Math.min(99_999, (Number(it.quantity) || 0) + s.sacado);
  else {
    c.equipment.items.push(createItem({
      name: nombre, quantity: s.sacado, ref, weight: pesoDe(def, recurso),
      notes: `${cap(def.unidad?.singular ?? 'unidad')} de ${def.nombreDe(recurso).toLowerCase()} · calidad ${def.calidad(calidad).nombre} · ${Math.round(def.valorCp(recurso, calidad)) / 100} PO por ${def.unidad?.singular ?? 'unidad'}. Se puede devolver a la bolsa de su oficio.`,
      // 2.37: un oficio puede dar más datos del objeto (las prendas de la Sastrería: notas, categoría, CA).
      ...(def.itemDe?.(recurso, calidad) ?? {}),
    }));
  }
  return { character: c, n: s.sacado, nombre, pesoLb: Math.round(pesoDe(def, recurso) * s.sacado * 10) / 10 };
}

// ── Inventario ⇄ bolsa ────────────────────────────────────────────────────

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pesoDe = (def, recurso) => def.pesoDe?.(recurso) ?? def.pesoLb;
/** Referencia de un material de oficio en el inventario: oficio-<oficio>-<recurso>-<calidad>. */
export const refMaterial = (oficio, recurso, calidad) => `oficio-${oficio}-${recurso}-${calidad}`;
// Un oficio puede dar su propio nombre de material (los platos del Cocinero no llevan calidad).
export const nombreMaterial = (def, recurso, calidad) => def.nombreMaterial?.(recurso, calidad) ?? `${def.nombreDe(recurso)} (${def.calidad(calidad).nombre})`;

/**
 * Materiales del oficio que hay en el inventario del PJ (por su referencia o,
 * si se renombró la referencia, por su nombre «Plata (Común)»).
 * → [{ index, item, recurso, calidad, n }]
 */
export function materialesEnInventario(character, oficio, def) {
  const prefijo = `oficio-${oficio}-`;
  const porNombre = new Map();
  for (const recurso of Object.keys(def.recursos ?? {})) {
    for (const calidad of Object.keys(def.calidades ?? {})) porNombre.set(nombreMaterial(def, recurso, calidad).toLowerCase(), { recurso, calidad });
  }
  const out = [];
  (character?.equipment?.items ?? []).forEach((item, index) => {
    const n = Math.trunc(Number(item.quantity) || 0);
    if (n < 1) return;
    let found = null;
    if (typeof item.ref === 'string' && item.ref.startsWith(prefijo)) {
      const resto = item.ref.slice(prefijo.length);
      const i = resto.lastIndexOf('-');
      const recurso = resto.slice(0, i);
      const calidad = resto.slice(i + 1);
      if (i > 0 && def.recurso(recurso) && def.calidades?.[calidad]) found = { recurso, calidad };
    }
    found ??= porNombre.get(String(item.name ?? '').trim().toLowerCase()) ?? null;
    if (found) out.push({ index, item, ...found, n });
  });
  return out;
}

/**
 * Devuelve materiales del inventario a la bolsa del oficio (lo que quepa).
 * → { character, n, nombre, noCabe } o { error }
 */
export function pasarABolsa(character, { oficio, def, index, n }) {
  const c = asegurar(clone(character));
  const mat = materialesEnInventario(c, oficio, def).find((m) => m.index === index);
  if (!mat) return { error: 'Ese objeto ya no está en el inventario.' };
  const bolsa = bolsaDe(c, def);
  const contenido = contenidoDe(c, oficio);
  const libre = cabe(contenido, def, bolsa.casillas, mat.recurso, mat.calidad);
  const quiere = Math.max(1, Math.min(mat.n, Math.trunc(Number(n) || mat.n)));
  const mueve = Math.min(quiere, libre);
  if (!mueve) return { error: `No cabe en la ${bolsa.nombre.toLowerCase()}: haz sitio primero.` };
  const g = guardar(contenido, [{ recurso: mat.recurso, calidad: mat.calidad, n: mueve }], def, bolsa.casillas);
  c.oficios.bolsas[oficio] = { contenido: g.contenido };
  const it = c.equipment.items[index];
  const queda = mat.n - mueve;
  if (queda > 0) it.quantity = queda;
  else c.equipment.items.splice(index, 1);
  return { character: c, n: mueve, nombre: nombreMaterial(def, mat.recurso, mat.calidad), noCabe: quiere - mueve };
}

/**
 * 2.56: mete lo comprado en la bolsa de un oficio (sin horas ni XP). Si no
 * cabe todo, no mete nada. → { character, n } o { error }
 */
export function meterEnBolsa(character, { oficio, def, recurso, calidad = 'comun', n }) {
  const c = asegurar(clone(character));
  const bolsa = bolsaDe(c, def);
  const contenido = contenidoDe(c, oficio);
  const cant = Math.max(1, Math.trunc(Number(n) || 1));
  if (cabe(contenido, def, bolsa.casillas, recurso, calidad) < cant) return { error: `No cabe en tu ${bolsa.nombre.toLowerCase()}: haz sitio primero.` };
  const g = guardar(contenido, [{ recurso, calidad, n: cant }], def, bolsa.casillas);
  c.oficios.bolsas[oficio] = { contenido: g.contenido };
  return { character: c, n: cant, bolsa: bolsa.nombre };
}

/** Tira cargas de la bolsa. */
export function tirarDeBolsa(character, { oficio, recurso, calidad, n }) {
  const c = asegurar(clone(character));
  const s = sacar(contenidoDe(c, oficio), recurso, calidad, n);
  c.oficios.bolsas[oficio] = { contenido: s.contenido };
  return { character: c, n: s.sacado };
}

/** Elige una especialidad (si el rango lo permite). */
export function elegirEspecialidad(character, oficio, id, extra = 0) {
  const c = asegurar(clone(character));
  const m = maestriaDe(c, oficio);
  if (m.especialidades.includes(id) || rangoDe(m.xp, extra).especialidades <= m.especialidades.length) return { error: 'Ahora no puedes elegir otra especialidad.' };
  c.oficios.maestria[oficio] = { xp: m.xp, especialidades: [...m.especialidades, id] };
  return { character: c };
}

/** Gasta la Inspiración del PJ en un oficio (y la deja sin preparar). Muta `c`. */
function gastarInspiracion(c) {
  c.combat = { ...c.combat, inspiration: false };
  if (c.oficios) c.oficios.inspiracion = false;
}

/** Prepara (o no) la Inspiración del PJ para la próxima tirada que falle en un oficio. */
export function prepararInspiracion(character, on) {
  const c = asegurar(clone(character));
  c.oficios.inspiracion = Boolean(on) && c.combat?.inspiration === true;
  return c;
}

/**
 * Guarda el estado propio del oficio (p. ej. la veta en curso). Si en la
 * escena se gastó la Inspiración (`inspUsada`), se quita de la ficha.
 */
export function guardarEstado(character, oficio, estado, { dia, horas } = {}) {
  const c = asegurar(clone(character));
  let est = estado;
  if (est?.inspUsada || est?.escena?.inspUsada) {
    gastarInspiracion(c);
    est = { ...est };
    delete est.inspUsada;
    if (est.escena) { est.escena = { ...est.escena }; delete est.escena.inspUsada; }
  }
  c.oficios.estado[oficio] = est;
  if (dia !== undefined) c.oficios.jornada = { ...jornadaDe(c, dia), ...(horas !== undefined ? { horas } : {}) };
  return c;
}

/** Repara un pico roto (1/4 de su precio). */
export function repararHerramienta(character, index, precioPo) {
  const c = clone(character);
  const it = c.equipment.items[index];
  if (!it) return { error: 'Esa herramienta ya no está.' };
  const coste = Math.round(precioPo * 100 / 4);
  const p = pay(c.equipment.coins, coste);
  if (!p.ok) return { error: 'No te alcanza para repararla.' };
  c.equipment.coins = { ...c.equipment.coins, ...p.coins };
  delete it.wear;
  return { character: c, coste };
}

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * ¿El personaje puede lanzar el truco «Reparar» (AgSt 1.78)? Cuenta si lo
 * conoce o lo tiene siempre preparado (rasgo, dote, subclase…).
 */
export function conoceReparar(character, sheet = null) {
  const nombres = [
    ...(character?.spells?.known ?? []),
    ...(character?.spells?.prepared ?? []),
    ...(sheet?.spellcasting?.alwaysPrepared ?? []).map((x) => x?.name),
  ];
  return nombres.some((n) => norm(n) === 'reparar' || norm(n) === 'mending');
}

/**
 * Repara con el truco «Reparar» (AgSt 1.78): gratis, tarda 1 minuto y quita
 * TODAS las muescas de la herramienta (rota o sólo desgastada).
 */
export function repararConConjuro(character, index, sheet = null) {
  if (!conoceReparar(character, sheet)) return { error: 'Necesitas conocer el truco «Reparar».' };
  const c = clone(character);
  const it = c.equipment?.items?.[index];
  if (!it) return { error: 'Esa herramienta ya no está.' };
  if (!(Number(it.wear) > 0)) return { error: 'Esa herramienta no tiene muescas.' };
  delete it.wear;
  return { character: c };
}
