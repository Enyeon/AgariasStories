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
import { guardar, usadas, sacar, agrupar } from './bolsas.js';
import { rangoDe, maestriaDe } from './maestria.js';
import { oficiosVacios, jornadaDe, HISTORIAL_MAX } from './estado.js';
import { multiplicador } from './compradores.js';
import { receiveCoins, pay } from '../../money.js';
import { createItem } from '../../schema.js';

const clone = (v) => structuredClone(v);
const MAX_TEXT = 480;
const cut = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);
const idHist = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const ICONOS = { mineria: '⛏️' };

/** La bolsa que tiene el PJ: la mejor de las del oficio que lleve en el inventario. */
export function bolsaDe(character, def) {
  const items = character?.equipment?.items ?? [];
  let best = def.bolsas[0];
  for (const b of def.bolsas) {
    if (!b.tienda) continue;
    const tiene = items.some((it) => (Number(it.quantity) || 0) > 0 && (it.ref === b.tienda || String(it.name ?? '').trim().toLowerCase() === b.nombre.toLowerCase()));
    if (tiene && b.casillas > best.casillas) best = b;
  }
  return best;
}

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
 *       agotado, herramienta: { index, muescas }, estado, comprador, hpMax, practica }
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
      resumen: { practica: true, lotes, guardado: [], sobrante: [], valorCp, estrellas, xp: null, dano: 0, bolsa: { ...bolsa, usadas: usadas(contenidoDe(character, r.oficio), def) } },
    };
  }
  const c = asegurar(clone(character));
  const o = c.oficios;

  // Bolsa (sin preguntar) y sobrante al comprador a mitad de precio.
  const g = guardar(contenidoDe(c, r.oficio), lotes, def, bolsa.casillas);
  o.bolsas[r.oficio] = { contenido: g.contenido };
  const ventaSobranteCp = Math.round(valorLotes(g.sobrante, def) / 2);
  if (ventaSobranteCp > 0) c.equipment.coins = receiveCoins(c.equipment.coins, ventaSobranteCp);

  // Gastos (entibos, desagüe…).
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
    const it = c.equipment.items[r.herramienta.index];
    if (it) it.wear = Math.min(3, (Number(it.wear) || 0) + r.herramienta.muescas);
  }

  // Maestría.
  const m = maestriaDe(c, r.oficio);
  const antes = rangoDe(m.xp);
  const despues = rangoDe(m.xp + (r.xp ?? 0));
  o.maestria[r.oficio] = { xp: despues.xp, especialidades: m.especialidades };

  // Jornada del día.
  const j = jornadaDe(c, r.dia ?? 0);
  o.jornada = { dia: r.dia ?? 0, horas: Math.min(24, j.horas + (r.horas ?? 0)), agotado: j.agotado || r.agotado === true };

  if (r.estado !== undefined) o.estado[r.oficio] = r.estado;

  // Historial.
  o.historial = [{
    id: idHist(), fecha: new Date().toISOString(), dia: r.dia ?? 0, oficio: r.oficio, modo: r.modo,
    titulo: r.titulo ?? '', lugar: r.lugar ?? '',
    lotes: lotes.map((l) => ({ ...l, nombre: def.nombreDe(l.recurso) })),
    valorCp, xp: r.xp ?? 0, dano: r.dano ?? 0, estrellas,
    notas: [ventaSobranteCp ? 'Lo que no cabía se vendió a mitad de precio.' : '', r.notas ?? ''].filter(Boolean).join(' '),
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
      bolsa: { ...bolsa, usadas: usadas(g.contenido, def) },
    },
  };
}

// ── Gestión de la bolsa ───────────────────────────────────────────────────

/**
 * Vende lotes de la bolsa al comprador del día. → { character, totalCp, events } o { error }
 */
export function venderLotes(character, { oficio, def, ventas, comprador, regateo = 0 }) {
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
  const nombre = `${def.nombreDe(recurso)} (${def.calidad(calidad).nombre})`;
  const ref = `oficio-${oficio}-${recurso}-${calidad}`;
  const it = c.equipment.items.find((x) => x.ref === ref);
  if (it) it.quantity = Math.min(99_999, (Number(it.quantity) || 0) + s.sacado);
  else {
    c.equipment.items.push(createItem({
      name: nombre, quantity: s.sacado, ref, weight: def.pesoLb,
      notes: `${def.unidad?.singular ?? 'Unidad'} de ${def.nombreDe(recurso).toLowerCase()} · calidad ${def.calidad(calidad).nombre} · ${Math.round(def.valorCp(recurso, calidad)) / 100} PO por ${def.unidad?.singular ?? 'unidad'}.`,
    }));
  }
  return { character: c, n: s.sacado, nombre };
}

/** Tira cargas de la bolsa. */
export function tirarDeBolsa(character, { oficio, recurso, calidad, n }) {
  const c = asegurar(clone(character));
  const s = sacar(contenidoDe(c, oficio), recurso, calidad, n);
  c.oficios.bolsas[oficio] = { contenido: s.contenido };
  return { character: c, n: s.sacado };
}

/** Elige una especialidad (si el rango lo permite). */
export function elegirEspecialidad(character, oficio, id) {
  const c = asegurar(clone(character));
  const m = maestriaDe(c, oficio);
  if (m.especialidades.includes(id) || rangoDe(m.xp).especialidades <= m.especialidades.length) return { error: 'Ahora no puedes elegir otra especialidad.' };
  c.oficios.maestria[oficio] = { xp: m.xp, especialidades: [...m.especialidades, id] };
  return { character: c };
}

/** Guarda el estado propio del oficio (p. ej. la veta en curso). */
export function guardarEstado(character, oficio, estado, { dia, horas } = {}) {
  const c = asegurar(clone(character));
  c.oficios.estado[oficio] = estado;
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
