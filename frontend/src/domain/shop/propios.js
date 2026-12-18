/**
 * Productos propios del personaje (AgSt 1.65): lo que sacó de sus Oficios
 * (minerales, troncos, piedra, cosechas, pesca, caza, cerámica) y lo que
 * forjó. Se pueden poner a la venta en sus negocios y, como son creaciones
 * suyas, NO cuesta reponerlos (no hay mayorista que los venda).
 *
 * También da los materiales de construcción de las obras: los mismos
 * recursos de las bolsas de los Oficios (o del inventario, si los pasó).
 *
 *   Material de oficio en el inventario: ref «oficio-<oficio>-<recurso>-<calidad>»
 *   Obra de la Forja en el inventario:   ref «forja-…» (o item.forja)
 */

import { DEF as MINERIA } from '../oficios/mineria/datos.js';
import { DEF as PESCA } from '../oficios/pesca/datos.js';
import { DEF as AGRICULTURA } from '../oficios/agricultura/datos.js';
import { DEF as CAZA } from '../oficios/caza/datos.js';
import { crearDef } from '../oficios/faena/datos.js';
import { keyOf, sacar } from '../oficios/core/bolsas.js';
import { refMaterial, nombreMaterial } from '../oficios/core/recompensas.js';
import { createItem } from '../schema.js';
import LENADOR from '../../data/oficios/lenador.json';
import CANTERA from '../../data/oficios/cantera.json';
import ALFARERIA from '../../data/oficios/alfareria.json';
import RECOLECTOR from '../../data/oficios/recolector.json';
import { DEF_INVESTIGADOR } from '../oficios/investigador/datos.js';
import { DEF_ALQUIMIA } from '../oficios/alquimia/datos.js';
import { DEF as GANADERO } from '../oficios/ganadero/datos.js';
import { DEF as COCINERO } from '../oficios/cocinero/datos.js';
import { DEF as SASTRERIA } from '../oficios/sastreria/datos.js';
import { DEF as CARPINTERIA } from '../oficios/carpinteria/datos.js';
import { DEF as CONSTRUCCION, CONS, preparadoDe } from '../oficios/construccion/datos.js';

/** Definiciones de los oficios con recursos (valor, nombre, peso, calidades). */
export const OFICIO_DEFS = Object.freeze({
    mineria: MINERIA, pesca: PESCA, agricultura: AGRICULTURA, caza: CAZA,
    lenador: crearDef(LENADOR), cantera: crearDef(CANTERA), alfareria: crearDef(ALFARERIA), recolector: crearDef(RECOLECTOR), investigador: DEF_INVESTIGADOR, alquimia: DEF_ALQUIMIA, ganadero: GANADERO, cocinero: COCINERO, sastreria: SASTRERIA, carpinteria: CARPINTERIA, construccion: CONSTRUCCION,
});
export const CALIDADES = ['pobre', 'comun', 'fina', 'excepcional'];
/** Puntos de calidad de un material (para la calidad de una obra). */
export const PUNTOS_CALIDAD = { pobre: -1, comun: 0, fina: 1, excepcional: 2 };
const NOMBRE_CAL = { pobre: 'pobre', comun: 'común', fina: 'fina', excepcional: 'excepcional' };

/** «oficio-cantera-piedra-lunar-fina» → { oficio, recurso, calidad } (o null). */
export function parseRef(ref) {
    const m = /^oficio-([a-z]+)-(.+)-(pobre|comun|fina|excepcional)$/.exec(String(ref ?? ''));
    if (!m || !OFICIO_DEFS[m[1]]) return null;
    return { oficio: m[1], recurso: m[2], calidad: m[3] };
}

export const esObraForja = (item) => Boolean(item?.forja) || String(item?.ref ?? '').startsWith('forja-');

/** Valor de referencia de una unidad de un producto propio (en pc). */
export function valorPropio(item) {
    const r = parseRef(item?.ref);
    if (r) return Math.max(1, Math.round(OFICIO_DEFS[r.oficio].valorCp(r.recurso, r.calidad)));
    if (esObraForja(item)) return Math.max(1, Math.round(item.forja?.sugeridoCp ?? item.valueCp ?? 1));
    return 0;
}

/** Nombre de un material de oficio («Granito (Común)»). */
export const nombreDe = (oficio, recurso, calidad = 'comun') => {
    const def = OFICIO_DEFS[oficio];
    return def ? nombreMaterial(def, recurso, calidad) : recurso;
};
export const nombreRecurso = (oficio, recurso) => OFICIO_DEFS[oficio]?.nombreDe(recurso) ?? recurso;
export const valorComun = (oficio, recurso) => Math.max(1, Math.round(OFICIO_DEFS[oficio]?.valorCp(recurso, 'comun') ?? 1));

/**
 * Productos propios que el personaje puede llevar a un negocio:
 * materiales de oficio del inventario, obras de la Forja y lo que queda en
 * las bolsas de los Oficios. → [{ key, source, label, units, valueCp, ... }]
 */
export function propiosDe(character) {
    const out = [];
    (character?.equipment?.items ?? []).forEach((item, index) => {
        const units = Math.max(0, Math.trunc(Number(item.quantity) || 0));
        if (!units) return;
        if (parseRef(item.ref) || esObraForja(item)) out.push({ key: `inv:${index}`, source: 'inventario', index, label: item.name, units, valueCp: valorPropio(item), ref: item.ref ?? null });
    });
    for (const [oficio, bolsa] of Object.entries(character?.oficios?.bolsas ?? {})) {
        const def = OFICIO_DEFS[oficio];
        if (!def) continue;
        for (const [k, n] of Object.entries(bolsa?.contenido ?? {})) {
            const units = Math.max(0, Math.trunc(Number(n) || 0));
            if (!units) continue;
            const [recurso, calidad] = k.split('|');
            if (!def.recursos?.[recurso] && !def.nombreDe(recurso)) continue;
            out.push({ key: `bolsa:${oficio}:${k}`, source: 'bolsa', oficio, recurso, calidad, label: `${nombreMaterial(def, recurso, calidad)} · bolsa`, units, valueCp: Math.max(1, Math.round(def.valorCp(recurso, calidad))), ref: refMaterial(oficio, recurso, calidad) });
        }
    }
    return out;
}

/** Ficha de objeto (copia) de un material de oficio, para el inventario o el stock. */
export function itemMaterial(oficio, recurso, calidad, quantity = 1) {
    const def = OFICIO_DEFS[oficio];
    return createItem({
        name: nombreMaterial(def, recurso, calidad), quantity, ref: refMaterial(oficio, recurso, calidad),
        weight: def.pesoDe?.(recurso) ?? def.pesoLb,
        notes: `${def.nombreDe(recurso)} · calidad ${NOMBRE_CAL[calidad] ?? calidad}. Se puede devolver a la bolsa de su oficio.`,
    });
}

/**
 * Saca un producto propio de la ficha (muta `c`). → { item (copia de 1 ud.), n, valueCp, stockKey } o { error }
 * El stockKey agrupa lo mismo en una sola fila del negocio.
 */
export function sacarPropio(c, key, qty) {
    const want = Math.max(1, Math.trunc(Number(qty) || 1));
    if (key.startsWith('inv:')) {
        const index = Number(key.slice(4));
        const it = c.equipment.items[index];
        if (!it || !(parseRef(it.ref) || esObraForja(it))) return { error: 'Eso ya no está en tu inventario.' };
        const have = Math.trunc(Number(it.quantity) || 0);
        if (have < want) return { error: `Sólo tienes ${have}.` };
        const valueCp = valorPropio(it);
        const copy = { ...structuredClone(it), quantity: 1 };
        if (have - want > 0) it.quantity = have - want;
        else c.equipment.items.splice(index, 1);
        return { item: copy, n: want, valueCp, stockKey: `own:${it.ref || `obra-${(it.name ?? '').slice(0, 40)}`}` };
    }
    if (key.startsWith('bolsa:')) {
        const [, oficio, k] = key.split(':');
        const [recurso, calidad] = String(k ?? '').split('|');
        const def = OFICIO_DEFS[oficio];
        const b = c.oficios?.bolsas?.[oficio];
        if (!def || !b?.contenido) return { error: 'Esa bolsa está vacía.' };
        if ((Number(b.contenido[keyOf(recurso, calidad)]) || 0) < want) return { error: 'No tienes tanto en la bolsa.' };
        const s = sacar(b.contenido, recurso, calidad, want);
        b.contenido = s.contenido;
        return { item: itemMaterial(oficio, recurso, calidad, 1), n: s.sacado, valueCp: Math.max(1, Math.round(def.valorCp(recurso, calidad))), stockKey: `own:${refMaterial(oficio, recurso, calidad)}` };
    }
    return { error: 'Producto desconocido.' };
}

/** Devuelve a la ficha n unidades de un producto propio (muta `c`). */
export function devolverPropio(c, item, n) {
    const qty = Math.max(0, Math.trunc(Number(n) || 0));
    if (!qty) return;
    c.equipment.items ??= [];
    const same = item.ref ? c.equipment.items.find((x) => x.ref === item.ref && x.name === item.name) : null;
    if (same) same.quantity = Math.min(99_999, (Number(same.quantity) || 0) + qty);
    else c.equipment.items.push({ ...structuredClone(item), quantity: qty });
}

// ── Materiales de construcción ───────────────────────────────────────────

/** Unidades de un recurso por calidad: bolsa del oficio + inventario. */
export function existencias(character, oficio, recurso) {
    const out = { pobre: 0, comun: 0, fina: 0, excepcional: 0 };
    const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
    for (const cal of CALIDADES) {
        out[cal] += Math.trunc(Number(contenido[keyOf(recurso, cal)]) || 0);
        const ref = refMaterial(oficio, recurso, cal);
        for (const it of character?.equipment?.items ?? []) if (it.ref === ref) out[cal] += Math.trunc(Number(it.quantity) || 0);
    }
    return out;
}

const ORDEN = { comun: ['comun', 'pobre', 'fina', 'excepcional'], mejor: ['excepcional', 'fina', 'comun', 'pobre'] };
const CUENTA = CONS.preparar.cuenta;
const EXTRA = CONS.preparar.puntosExtra;

/**
 * 2.55: con suficiente argamasa en el Acopio, la obra dura menos. → línea del
 * plan para gastarla (o null si no hay bastante).
 */
export function lineaArgamasa(character, orden = 'comun') {
    const n = CONS.argamasaObra.n;
    const stock = existencias(character, 'construccion', 'argamasa');
    if (CALIDADES.reduce((t, cal) => t + stock[cal], 0) < n) return null;
    let falta = n;
    const usos = [];
    for (const cal of ORDEN[orden] ?? ORDEN.comun) {
        const k = Math.min(falta, stock[cal]);
        if (k) { usos.push({ calidad: cal, n: k }); falta -= k; }
    }
    return { oficio: 'construccion', recurso: 'argamasa', nombre: 'Argamasa', n, usos, faltan: 0, compraCp: 0, argamasa: true };
}

/**
 * Plan de materiales de una obra. orden 'comun' (gasta primero lo común) o
 * 'mejor' (lo mejor que tengas: obra de más calidad).
 * → { lineas: [{ oficio, recurso, nombre, n, usos: [{ calidad, n }], faltan, compraCp }], compraCp, puntos }
 */
export function planObra(character, materials = [], { orden = 'comun', recargo = 1.5, costMult = 1 } = {}) {
    let compraCp = 0;
    let puntos = 0;
    let total = 0;
    const lineas = materials.map((m) => {
        const stock = existencias(character, m.oficio, m.recurso);
        let falta = m.n;
        const usos = [];
        // 2.55: lo preparado en la Construcción va primero. Cada sillar o viga
        // cubre 3 unidades de su piedra o madera y suma +1 de calidad.
        const prep = preparadoDe(m.oficio, m.recurso);
        if (prep) {
            const sp = existencias(character, 'construccion', prep);
            for (const cal of ORDEN[orden] ?? ORDEN.comun) {
                if (!falta) break;
                const n = Math.min(sp[cal], Math.ceil(falta / CUENTA));
                if (!n) continue;
                const cubre = Math.min(falta, n * CUENTA);
                usos.push({ calidad: cal, n, oficio: 'construccion', recurso: prep, cubre, nombre: CONSTRUCCION.nombreDe(prep) });
                falta -= cubre;
                puntos += (PUNTOS_CALIDAD[cal] + EXTRA) * cubre;
                total += cubre;
            }
        }
        for (const cal of ORDEN[orden] ?? ORDEN.comun) {
            if (!falta) break;
            const n = Math.min(falta, stock[cal]);
            if (n) { usos.push({ calidad: cal, n }); falta -= n; puntos += PUNTOS_CALIDAD[cal] * n; total += n; }
        }
        const cp = falta ? Math.round(valorComun(m.oficio, m.recurso) * recargo * costMult * falta) : 0;
        if (falta) total += falta; // lo comprado es común: 0 puntos
        compraCp += cp;
        return { oficio: m.oficio, recurso: m.recurso, nombre: nombreRecurso(m.oficio, m.recurso), n: m.n, usos, faltan: falta, compraCp: cp };
    });
    return { lineas, compraCp, puntos: total ? puntos / total : 0 };
}

/** Gasta lo que dice el plan (muta `c`): primero de la bolsa, luego del inventario. */
export function gastarObra(c, plan) {
    for (const l of plan.lineas) {
        for (const u of l.usos) {
            let falta = u.n;
            // Un uso puede ser de lo preparado (sillares, vigas, argamasa): su propio oficio y recurso.
            const oficio = u.oficio ?? l.oficio;
            const recurso = u.recurso ?? l.recurso;
            const b = c.oficios?.bolsas?.[oficio];
            if (b?.contenido) {
                const s = sacar(b.contenido, recurso, u.calidad, falta);
                b.contenido = s.contenido;
                falta -= s.sacado;
            }
            const ref = refMaterial(oficio, recurso, u.calidad);
            for (let i = c.equipment.items.length - 1; i >= 0 && falta > 0; i -= 1) {
                const it = c.equipment.items[i];
                if (it.ref !== ref) continue;
                const q = Math.trunc(Number(it.quantity) || 0);
                const quita = Math.min(q, falta);
                falta -= quita;
                if (q - quita > 0) it.quantity = q - quita;
                else c.equipment.items.splice(i, 1);
            }
        }
    }
}
