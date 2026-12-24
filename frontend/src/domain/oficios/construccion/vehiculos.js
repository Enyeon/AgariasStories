/**
 * Carretas y barcos (AgSt 2.60, fase 4 de la Construcción).
 *
 * Un vehículo se encarga como una obra de varios días: pide piezas de la
 * Carpintería (ruedas, ejes, cuadernas, mástiles; del Banco de carpintero o de
 * la ficha), madera y hierro (de las bolsas de los Oficios; lo que falte se
 * compra con recargo) y un rango en Construcción. Se acelera trabajando en ella
 * desde 🏗️ Obras, como las de los Terrenos (mismos límites, y cada 3 éxitos
 * sube la calidad).
 *
 * Terminado, el vehículo es un INVENTARIO del PJ con casillas de objetos y de
 * armas (más con más calidad), que llena y vacía desde su ficha. En una
 * campaña se puede entregar (vacío) al grupo o a la Alianza: el servidor lo
 * convierte en un inventario compartido (migración 20261222000000) y lo
 * devuelve vacío a la ficha de quien lo recupere. Los barcos dan un bono a la
 * picada en las zonas de la Pesca que se pescan en barca.
 *
 * Se guarda en el estado del oficio (character.oficios.estado.construccion):
 *   vehiculos [{ uid, tipo, nombre, calidad, obra?: { start, ends, quality, dias0?, ayuda? }, contents: [] }]
 *
 * Las casillas las calcula también el servidor (agarias.vehicle_slots): si se
 * cambian aquí, hay que cambiarlas allí.
 */
import { aplicarTrabajo } from './obras.js';
import { leer as leerCarp, patron as patronCarp, calidadObra } from '../carpinteria/datos.js';
import { planObra, gastarObra } from '../../shop/propios.js';
import { maestriaDe, rangoDe, RANGOS } from '../core/maestria.js';
import { sacarDeFicha, aFicha, meter, quitar, casillasUsadas } from '../../contenedor.js';
import { pay, coinsInCp, formatCp } from '../../money.js';

import { VEH, tipoVehiculo } from './vehiculos-estado.js';

export { VEH, tipoVehiculo };
export { normalizarVehiculos } from './vehiculos-estado.js';
const esDm = (c) => c?.settings?.personajeDm === true && !c?.campaign?.id;
const ORDEN_PIEZA = { comun: ['comun', 'tosca', 'buena', 'excelente', 'maestra'], mejor: ['maestra', 'excelente', 'buena', 'comun', 'tosca'] };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const nombrePieza = (id, n) => {
  const p = patronCarp(id);
  const nombre = (p?.nombre ?? id).toLowerCase();
  return n === 1 ? nombre : `${nombre.replace(/^(\S+)/, (w) => (/[aeiouáéíóú]$/.test(w) ? `${w}s` : `${w}es`))}`;
};

// ─────────────────────────── estado ───────────────────────────

/** El vehículo al día: si la obra ya terminó, queda listo con la calidad que alcanzó. */
export function alDia(v, dia) {
  if (!v?.obra || dia < v.obra.ends) return v;
  const { obra, ...rest } = v;
  return { ...rest, calidad: obra.quality ?? v.calidad };
}
export const vehiculosDe = (est, dia) => (est?.vehiculos ?? []).map((v) => alDia(v, dia));
export const enObra = (v) => Boolean(v?.obra);

/** Casillas de un vehículo con su calidad: { objetos, armas }. Acepta el id del tipo o el vehículo (2.73: los Homebrew no cambian con la calidad). */
export function casillasVehiculo(tipoId, calidad = 'comun') {
  const t = tipoVehiculo(tipoId);
  if (!t) return { objetos: 0, armas: 0 };
  const m = t.homebrew ? 1 : VEH.calidad[calidad] ?? 1;
  return { objetos: Math.round(t.objetos * m), armas: Math.round(t.armas * m) };
}

// ─────────────────────────── encargar ───────────────────────────

/** Piezas de un patrón de la Carpintería: del Banco (bolsa) y de la ficha. → [{ fuente, key|index, calidad, n }] */
export function piezasDe(character, patronId) {
  const out = [];
  for (const [k, n] of Object.entries(character?.oficios?.bolsas?.carpinteria?.contenido ?? {})) {
    const [id, cal] = k.split('|');
    const l = leerCarp(id);
    if (l?.tipo === 'obra' && l.patron.id === patronId && n > 0) out.push({ fuente: 'bolsa', key: k, calidad: calidadObra(cal) ? cal : 'comun', n: Math.trunc(n) });
  }
  (character?.equipment?.items ?? []).forEach((it, index) => {
    if (it?.carpinteria?.patron === patronId && (Number(it.quantity) || 0) > 0) out.push({ fuente: 'ficha', index, calidad: calidadObra(it.carpinteria.calidad) ? it.carpinteria.calidad : 'comun', n: Math.trunc(Number(it.quantity)) });
  });
  return out;
}

/** Calidad de partida: piezas (60 %) y materiales (40 %). */
function calidadInicial(puntosPiezas, puntosMat) {
  const q = puntosPiezas * 0.6 + puntosMat * 0.4;
  return q < -0.5 ? 'precaria' : q < 0.5 ? 'comun' : q < 1.5 ? 'buena' : 'excelente';
}

/** ¿Tiene rango para encargarlo? → '' o el motivo */
export function motivoRangoVehiculo(character, t) {
  if (esDm(character) || !t.maestria) return '';
  const r = rangoDe(maestriaDe(character, 'construccion').xp);
  return r.indice >= t.maestria ? '' : `Para hacer «${t.nombre}» necesitas ser ${RANGOS[t.maestria].nombre} en Construcción (eres ${r.nombre}).`;
}

/**
 * Lo que pide un vehículo y lo que tienes.
 * → { tipo, piezas: [{ patron, nombre, n, usos, faltan }], plan, compraCp, calidad, dias, error }
 */
export function presupuesto(character, tipoId, { orden = 'comun' } = {}) {
  const t = tipoVehiculo(tipoId);
  if (!t) return { error: 'Ese vehículo no existe.' };
  let pts = 0;
  let total = 0;
  const piezas = t.piezas.map((req) => {
    const fuentes = piezasDe(character, req.patron);
    const usos = [];
    let falta = req.n;
    for (const cal of ORDEN_PIEZA[orden] ?? ORDEN_PIEZA.comun) {
      for (const f of fuentes.filter((x) => x.calidad === cal)) {
        if (!falta) break;
        const k = Math.min(falta, f.n);
        usos.push({ ...f, n: k });
        falta -= k;
        pts += (VEH.puntosPieza[cal] ?? 0) * k;
        total += k;
      }
    }
    return { patron: req.patron, nombre: patronCarp(req.patron)?.nombre ?? req.patron, icono: patronCarp(req.patron)?.icono ?? '🪵', n: req.n, usos, faltan: falta };
  });
  const plan = planObra(character, t.materiales, { orden, recargo: VEH.recargo });
  const calidad = calidadInicial(total ? pts / total : 0, plan.puntos);
  const est = character?.oficios?.estado?.construccion ?? {};
  const lista = est.vehiculos ?? [];
  const faltan = piezas.filter((p) => p.faltan);
  let error = motivoRangoVehiculo(character, t);
  if (!error && lista.length >= VEH.max) error = `Ya tienes ${VEH.max} vehículos: entrega o desarma alguno antes.`;
  else if (!error && lista.some(enObra)) error = 'Ya tienes un vehículo en obra: termínalo antes de empezar otro.';
  else if (!error && faltan.length) error = `Te faltan piezas de la Carpintería: ${faltan.map((p) => plural(p.faltan, p.nombre.toLowerCase(), nombrePieza(p.patron, 2))).join(', ')}.`;
  else if (!error && plan.compraCp > coinsInCp(character?.equipment?.coins ?? {})) error = `No te alcanza para comprar lo que falta (${formatCp(plan.compraCp)}).`;
  return { tipo: t, piezas, plan, compraCp: plan.compraCp, calidad, dias: t.dias, error: error || null };
}

/** Empieza la obra de un vehículo: gasta piezas, materiales y dinero. → { character, vehiculo, texto } o { error } */
export function encargar(character, tipoId, { orden = 'comun', dia, uid }) {
  const q = presupuesto(character, tipoId, { orden });
  if (q.error) return { error: q.error };
  let c = structuredClone(character);
  c.oficios ??= {};
  // Las piezas: primero lo de la ficha con índice mayor (para no mover los demás índices).
  const deFicha = q.piezas.flatMap((p) => p.usos.filter((u) => u.fuente === 'ficha')).sort((a, b) => b.index - a.index);
  for (const u of deFicha) {
    const s = sacarDeFicha(c, u.index, u.n);
    if (s.error) return s;
    c = s.character;
  }
  for (const u of q.piezas.flatMap((p) => p.usos.filter((x) => x.fuente === 'bolsa'))) {
    const cont = c.oficios.bolsas.carpinteria.contenido;
    cont[u.key] = (cont[u.key] ?? 0) - u.n;
    if (cont[u.key] <= 0) delete cont[u.key];
  }
  gastarObra(c, q.plan);
  if (q.compraCp) {
    const p = pay(c.equipment.coins, q.compraCp);
    if (!p.ok) return { error: 'No te alcanza el dinero.' };
    c.equipment.coins = p.coins;
  }
  const t = q.tipo;
  const vehiculo = { uid, tipo: t.id, nombre: t.nombre, calidad: q.calidad, obra: { start: dia, ends: dia + q.dias, quality: q.calidad }, contents: [] };
  c.oficios.estado ??= {};
  const est = c.oficios.estado.construccion ?? {};
  c.oficios.estado.construccion = { ...est, vehiculos: [...(est.vehiculos ?? []), vehiculo] };
  return { character: c, vehiculo, texto: `${t.icono} Empiezas ${t.nombre.toLowerCase()}: estará el día ${dia + q.dias}${q.compraCp ? ` (compraste lo que faltaba por ${formatCp(q.compraCp)})` : ''}.` };
}

// ─────────────────────────── la obra ───────────────────────────

/** Las obras de vehículos, en el formato de la lista de 🏗️ Obras. */
export function obrasVehiculos(est, dia) {
  return vehiculosDe(est, dia).filter(enObra).map((v) => {
    const t = tipoVehiculo(v);
    return { tipo: 'vehiculo', uid: v.uid, edificio: v.nombre, icono: t.icono, terreno: t.clase === 'agua' ? 'Tu astillero' : 'Tu taller de carros', lugar: '', works: v.obra };
  });
}

/** Aplica una jornada a la obra de un vehículo. → { estado, subio, quality } o { error } */
export function trabajarVehiculo(est, uid, { quitar: q = 0, exito = false, dia, pjId }) {
  const lista = est?.vehiculos ?? [];
  const i = lista.findIndex((v) => v.uid === uid);
  if (i < 0 || !lista[i].obra) return { error: 'Ese vehículo ya no está en obra.' };
  const r = aplicarTrabajo(lista[i].obra, { quitar: q, exito, dia, pjId });
  const vehiculos = lista.map((v, k) => (k === i ? { ...v, obra: r.works } : v));
  return { estado: { ...est, vehiculos }, subio: r.subio, quality: r.works.quality };
}

// ─────────────────────────── el inventario ───────────────────────────

function editar(est, uid, dia, fn) {
  const lista = vehiculosDe(est, dia);
  const i = lista.findIndex((v) => v.uid === uid);
  if (i < 0) return { error: 'Ese vehículo ya no es tuyo.' };
  const v = lista[i];
  if (enObra(v)) return { error: `${v.nombre} todavía está en obra.` };
  const contents = [...v.contents];
  const r = fn(contents, v);
  if (r?.error) return r;
  return { ...r, estado: { ...est, vehiculos: lista.map((x, k) => (k === i ? { ...v, contents } : x)) }, vehiculo: v };
}

/** Guardar en un vehículo `qty` del objeto `index` de la ficha. → { character, estado, texto } o { error } */
export function guardarEnVehiculo(character, est, { uid, index, qty = 1, dia }) {
  const n = Math.max(1, Math.trunc(Number(qty)) || 1);
  const sac = sacarDeFicha(character, index, n);
  if (sac.error) return sac;
  const r = editar(est, uid, dia, (contents, v) => {
    const no = meter(contents, sac.item, n, casillasVehiculo(v, v.calidad), v.nombre);
    return no ? { error: no } : {};
  });
  if (r.error) return r;
  return { character: sac.character, estado: r.estado, texto: `Guardaste ${n > 1 ? `${n} × ` : ''}${sac.item.name ?? 'el objeto'} en ${r.vehiculo.nombre}.` };
}

/** Sacar a la ficha `qty` de la casilla `stack` de un vehículo. → { character, estado, texto } o { error } */
export function sacarDeVehiculo(character, est, { uid, stack, qty = 1, dia }) {
  let s = null;
  const r = editar(est, uid, dia, (contents) => {
    s = quitar(contents, stack, qty);
    return s.error ? s : {};
  });
  if (r.error) return r;
  return { character: aFicha(character, s.item, s.n), estado: r.estado, texto: `Sacaste ${s.n > 1 ? `${s.n} × ` : ''}${s.item.name ?? 'el objeto'} de ${r.vehiculo.nombre}.` };
}

/** Cambiar el nombre de un vehículo. */
export function renombrarVehiculo(est, { uid, nombre }) {
  const limpio = String(nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!limpio) return { error: 'Escribe un nombre.' };
  const lista = est?.vehiculos ?? [];
  if (!lista.some((v) => v.uid === uid)) return { error: 'Ese vehículo ya no es tuyo.' };
  return { estado: { ...est, vehiculos: lista.map((v) => (v.uid === uid ? { ...v, nombre: limpio } : v)) }, texto: `Ahora se llama «${limpio}».` };
}

/** Desarmar un vehículo vacío: se pierde (las piezas no se recuperan). */
export function desarmarVehiculo(est, { uid, dia }) {
  const v = vehiculosDe(est, dia).find((x) => x.uid === uid);
  if (!v) return { error: 'Ese vehículo ya no es tuyo.' };
  if (v.contents.length) return { error: 'Primero vacíalo.' };
  if (enObra(v)) return { error: 'Está en obra: se pierde lo gastado. Termínalo antes.' };
  return { estado: { ...est, vehiculos: (est.vehiculos ?? []).filter((x) => x.uid !== uid) }, texto: v.tipo === 'hb' ? `Dejas ${v.nombre}.` : `Desarmas ${v.nombre}.` };
}

export { casillasUsadas };

// ─────────────────────────── la Pesca ───────────────────────────

/** El mejor barco terminado del PJ (bono a la picada en las zonas con barca). → { bono, nombre } o null */
export function barcoDe(character, dia = Infinity) {
  let mejor = null;
  for (const v of character?.oficios?.estado?.construccion?.vehiculos ?? []) {
    const t = tipoVehiculo(v);
    if (!t?.pesca || (v.obra && !(dia >= v.obra.ends))) continue;
    if (!mejor || t.pesca > mejor.bono) mejor = { bono: t.pesca, nombre: v.nombre || t.nombre };
  }
  return mejor;
}
