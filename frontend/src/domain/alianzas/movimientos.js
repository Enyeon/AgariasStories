/**
 * Mover cosas entre la ficha y un inventario compartido (AgSt 1.67).
 *
 * La app arma las «líneas» que entiende el servidor (inventory_transfer):
 *   depositar: { source:'item', index, name, qty, cat, unitCp }
 *              { source:'bolsa', oficio, key:'recurso|calidad', name, qty, unitCp }
 *   retirar:   { stackId, qty }
 * Todo se mueve en UNA llamada (selección múltiple) y el servidor lo hace en
 * una sola transacción. El valor por unidad sirve para las aprobaciones.
 */

import { esPersonajeDm } from '../oficios/core/dm.js';
import { categoriaDe } from '../inventory.js';
import { OFICIO_DEFS, nombreDe, valorPropio } from '../shop/propios.js';
import { reglaDe } from './casillas.js';

export const MAX_LINEAS = 50;

/**
 * Lo que el PJ puede depositar: objetos del inventario y recursos de sus
 * bolsas de Oficios. `precioDe(ref)` (opcional) da el precio de catálogo en pc.
 * → [{ key, source, label, units, cat, unitCp, grupo }]
 */
export function depositables(character, { precioDe = () => 0 } = {}) {
  if (esPersonajeDm(character)) return [];
    const out = [];
    (character?.equipment?.items ?? []).forEach((it, index) => {
        const units = Math.max(0, Math.trunc(Number(it.quantity) || 0));
        if (!units) return;
        const cat = categoriaDe(it);
        const unitCp = Math.max(0, Math.round(Number(it.valueCp) || valorPropio(it) || precioDe(it.ref) || 0));
        out.push({ key: `inv:${index}`, source: 'item', index, label: it.name || 'Objeto', units, cat, unitCp, casilla: reglaDe(it, cat).casilla, item: it });
    });
    for (const [oficio, bolsa] of Object.entries(character?.oficios?.bolsas ?? {})) {
        const def = OFICIO_DEFS[oficio];
        if (!def) continue;
        for (const [k, n] of Object.entries(bolsa?.contenido ?? {})) {
            const units = Math.max(0, Math.trunc(Number(n) || 0));
            if (!units) continue;
            const [recurso, calidad] = k.split('|');
            out.push({
                key: `bolsa:${oficio}:${k}`, source: 'bolsa', oficio, bolsaKey: k, label: nombreDe(oficio, recurso, calidad), units, cat: 'material',
                unitCp: Math.max(0, Math.round(def.valorCp(recurso, calidad) || 0)), casilla: 'objeto',
                item: { name: nombreDe(oficio, recurso, calidad), ref: `oficio-${oficio}-${recurso}-${calidad}`, cat: 'material' },
            });
        }
    }
    return out;
}

/** Filtros de un toque para la selección. */
export const FILTROS = Object.freeze({
    todo: { label: 'Todo', test: () => true },
    oficios: { label: 'De Oficios', test: (d) => d.source === 'bolsa' || String(d.item?.ref ?? '').startsWith('oficio-') },
    materiales: { label: 'Materiales', test: (d) => d.cat === 'material' },
    armas: { label: 'Armas', test: (d) => d.cat === 'arma' || d.cat === 'municion' },
    armaduras: { label: 'Armaduras', test: (d) => d.cat === 'armadura' },
    consumibles: { label: 'Consumibles', test: (d) => d.cat === 'consumible' },
});

/**
 * Líneas de depósito de una selección { key: qty | 'todo' } sobre depositables().
 * → { lineas, error? }
 */
export function lineasDeposito(lista, seleccion) {
    const byKey = new Map(lista.map((d) => [d.key, d]));
    const lineas = [];
    for (const [key, want] of Object.entries(seleccion ?? {})) {
        const d = byKey.get(key);
        if (!d) return { lineas: [], error: 'Algo de lo elegido ya no está en tu ficha.' };
        const qty = want === 'todo' ? d.units : Math.min(d.units, Math.max(0, Math.trunc(Number(want) || 0)));
        if (!qty) continue;
        lineas.push(d.source === 'bolsa'
            ? { source: 'bolsa', oficio: d.oficio, key: d.bolsaKey, name: d.label, qty, unitCp: d.unitCp }
            : { source: 'item', index: d.index, name: d.item.name, qty, cat: d.cat, unitCp: d.unitCp });
    }
    if (!lineas.length) return { lineas, error: 'Elige qué mover y cuántas unidades.' };
    if (lineas.length > MAX_LINEAS) return { lineas: [], error: `Como mucho ${MAX_LINEAS} cosas distintas por vez.` };
    return { lineas };
}

/** Lo que entraría en el inventario (para simular casillas). */
export const itemsDeSeleccion = (lista, lineas) => lineas.map((l) => {
    const d = lista.find((x) => (l.source === 'bolsa' ? x.source === 'bolsa' && x.oficio === l.oficio && x.bolsaKey === l.key : x.index === l.index));
    return { item: d?.item ?? { name: l.name }, qty: l.qty, cat: d?.cat ?? l.cat };
});

/** Líneas de retiro de una selección { stackId: qty | 'todo' } sobre las pilas del inventario. */
export function lineasRetiro(pilas, seleccion) {
    const byId = new Map((pilas ?? []).map((p) => [String(p.stackId), p]));
    const lineas = [];
    let valorCp = 0;
    for (const [id, want] of Object.entries(seleccion ?? {})) {
        const p = byId.get(String(id));
        if (!p) return { lineas: [], valorCp: 0, error: 'Algo de lo elegido ya no está en el inventario.' };
        const qty = want === 'todo' ? p.qty : Math.min(p.qty, Math.max(0, Math.trunc(Number(want) || 0)));
        if (!qty) continue;
        lineas.push({ stackId: p.stackId, qty });
        valorCp += (Number(p.unitCp) || 0) * qty;
    }
    if (!lineas.length) return { lineas, valorCp, error: 'Elige qué sacar y cuántas unidades.' };
    if (lineas.length > MAX_LINEAS) return { lineas: [], valorCp, error: `Como mucho ${MAX_LINEAS} cosas distintas por vez.` };
    return { lineas, valorCp };
}

/** Identificador de un movimiento (el servidor no lo repite si llega dos veces). */
export function nuevoRequestId(rand = null) {
    const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    // Aleatorio criptográfico cuando se puede (1.74): nadie debe poder adivinar el de otro.
    const bytes = !rand && globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(new Uint8Array(24)) : null;
    let s = 'mv-';
    for (let i = 0; i < 24; i++) s += abc[bytes ? bytes[i] % abc.length : Math.floor((rand ?? Math.random)() * abc.length)];
    return s;
}
