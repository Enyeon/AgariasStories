/**
 * Celdas de energía (AgSt 2.23): básica, mediana, grande, gigante y nuclear.
 *
 * `item.celda = { nivel, gastadas }`. Las cargas de una línea del inventario
 * son las de todas sus celdas apiladas menos las gastadas (así una celda nueva
 * que se apila llega llena). Las armas futuristas gastan cargas al disparar
 * (data/celdas.json → disparo). Las «Celdas de energía» de antes (sin `celda`)
 * siguen valiendo un disparo cada una, como siempre.
 *
 * Se recargan pagando o con la Energía del Taller del Ingeniero; la nuclear no.
 */
import C from '../data/celdas.json';
import { energyMax, energyNow, changeEnergy } from './workshop.js';
import { payCoins, formatCp, coinsInCp } from './money.js';
import { createItem } from './schema.js';

export const CELDAS = C;
export const NIVELES = Object.freeze(C.niveles);
const NIVEL = new Map(C.niveles.map((n) => [n.id, n]));
export const nivelDe = (id) => NIVEL.get(id) ?? null;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const refDe = (nivel) => `celda-${nivel}`;

/** ¿Es una celda de energía (de las de 2.23)? */
export const esCelda = (it) => isObj(it?.celda) ? Boolean(nivelDe(it.celda.nivel)) : /^celda-[a-z]+$/.test(it?.ref ?? '') && Boolean(nivelDe(it.ref.slice(6)));
const nivelDeItem = (it) => nivelDe(isObj(it?.celda) ? it.celda.nivel : String(it?.ref ?? '').slice(6));
const cuantas = (it) => Math.max(1, Math.trunc(Number(it?.quantity)) || 1);

/** Para guardar: { nivel, gastadas }. Recién comprada, llena. */
export function normalizarCelda(raw, it) {
  const n = nivelDeItem({ ...it, celda: raw });
  if (!n) return null;
  const max = n.cargas * cuantas(it);
  const g = isObj(raw) ? Math.trunc(Number(raw.gastadas)) || 0 : 0;
  return { nivel: n.id, gastadas: Math.max(0, Math.min(max, g)) };
}

/** Estado de una celda → { nivel, max, cargas, pct } */
export function cargaDe(it) {
  const n = nivelDeItem(it);
  if (!n) return null;
  const max = n.cargas * cuantas(it);
  const cargas = max - (normalizarCelda(it.celda, it)?.gastadas ?? 0);
  return { nivel: n, max, cargas, pct: max ? Math.round((cargas / max) * 100) : 0 };
}

/** Para cuánto alcanza: [{ id, icono, nombre, cuantos, lleno }] */
export function alcanzaPara(cargas, max = cargas) {
  return C.consumos.map((x) => ({ ...x, cuantos: Math.floor(cargas / x.cargas), lleno: Math.floor(max / x.cargas) }));
}

/** Cargas que gasta un arma por disparo. */
export function cargasPorDisparo(w) {
  if (Number.isInteger(C.disparo[w?.ref])) return C.disparo[w.ref];
  // 2.24: las de la Forja lo llevan en sus propiedades («2 cargas por disparo»).
  const p = /(\d+)\s*cargas?\s+por\s+disparo/i.exec(String(w?.props ?? ''));
  if (p) return Math.max(1, Number(p[1]));
  const nombre = String(w?.name ?? '').toLowerCase();
  return C.disparoPorNombre.find((x) => nombre.includes(x.patron))?.cargas ?? 1;
}

/** Celdas del PJ → [{ index, it, ...cargaDe }] */
export const celdasDe = (character) => (character?.equipment?.items ?? [])
  .map((it, index) => ({ index, it }))
  .filter(({ it }) => esCelda(it) && (Number(it.quantity) || 0) > 0)
  .map(({ index, it }) => ({ index, it, ...cargaDe(it) }));

/** Cargas de todas las celdas del PJ. */
export const cargasTotales = (character) => celdasDe(character).reduce((s, c) => s + c.cargas, 0);

/** Gasta `n` cargas de las celdas (muta `character`), de la más vacía a la más llena. → true si alcanzó */
export function gastarCargas(character, n) {
  const lista = celdasDe(character).filter((c) => c.cargas > 0).sort((a, b) => a.cargas - b.cargas);
  if (lista.reduce((s, c) => s + c.cargas, 0) < n) return false;
  let falta = n;
  for (const c of lista) {
    const usa = Math.min(c.cargas, falta);
    const it = character.equipment.items[c.index];
    it.celda = { nivel: c.nivel.id, gastadas: (c.max - c.cargas) + usa };
    falta -= usa;
    if (!falta) break;
  }
  return true;
}

/** Una celda nueva (llena) para el inventario. */
export function crearCelda(nivelId, cantidad = 1) {
  const n = nivelDe(nivelId);
  if (!n) return null;
  return createItem({ name: n.nombre, quantity: Math.max(1, Math.trunc(cantidad) || 1), ref: refDe(n.id), tipo: 'Celdas de energía', cat: 'municion', icon: '🔋', weight: n.peso, celda: { nivel: n.id, gastadas: 0 }, notes: `${n.texto} ${n.cargas} cargas.` });
}

/** Cómo se puede recargar → [{ id, nombre, detalle, ok, motivo, cargas }] */
export function opcionesRecarga(character, index, { intMod = 0 } = {}) {
  const it = character?.equipment?.items?.[index];
  const c = it ? cargaDe(it) : null;
  if (!c) return [];
  if (c.nivel.noRecarga) return [{ id: 'no', nombre: 'No se recarga', ok: false, motivo: 'Una celda nuclear no se recarga: dura años.', cargas: 0 }];
  const falta = c.max - c.cargas;
  if (!falta) return [{ id: 'llena', nombre: 'Ya está llena', ok: false, motivo: 'Está al 100 %.', cargas: 0 }];
  const precio = falta * C.recarga.pcPorCarga;
  const tiene = coinsInCp(character.equipment.coins);
  const out = [{ id: 'pagar', nombre: `Pagar la recarga (${formatCp(precio)})`, detalle: `${C.recarga.pcPorCarga} pc por carga`, ok: tiene >= precio, motivo: tiene >= precio ? '' : `Cuesta ${formatCp(precio)} y tienes ${formatCp(tiene)}.`, cargas: falta, precio }];
  if (energyMax(character, intMod) > 0) {
    const ahora = energyNow(character, intMod);
    const puntos = Math.min(ahora, Math.ceil(falta / C.recarga.cargasPorEnergia));
    out.push({ id: 'taller', nombre: `Energía del Taller (${puntos} punto${puntos === 1 ? '' : 's'})`, detalle: `${C.recarga.cargasPorEnergia} cargas por punto · tienes ${ahora}`, ok: puntos > 0, motivo: puntos > 0 ? '' : 'No te queda Energía.', cargas: Math.min(falta, puntos * C.recarga.cargasPorEnergia), puntos });
  }
  return out;
}

/** Recarga la celda `index`. → { character, texto } o { error } */
export function recargarCelda(character, index, opcionId, { intMod = 0 } = {}) {
  const op = opcionesRecarga(character, index, { intMod }).find((o) => o.id === opcionId);
  if (!op) return { error: 'Elige cómo recargarla.' };
  if (!op.ok) return { error: op.motivo };
  let c = structuredClone(character);
  if (op.id === 'pagar') {
    const pago = payCoins(c.equipment.coins, op.precio);
    if (!pago) return { error: op.motivo || 'No te alcanza.' };
    c.equipment.coins = pago;
  } else {
    c = changeEnergy(c, { delta: op.puntos, intMod });
  }
  const it = c.equipment.items[index];
  const actual = cargaDe(it);
  it.celda = { nivel: actual.nivel.id, gastadas: Math.max(0, (actual.max - actual.cargas) - op.cargas) };
  return { character: c, texto: `🔋 ${it.name}: +${op.cargas} cargas (${op.id === 'pagar' ? formatCp(op.precio) : `${op.puntos} de Energía`}).` };
}
