/**
 * Casillas tipo Minecraft (AgSt 1.67): cada pila ocupa una casilla; cuánto
 * apila depende de la categoría del objeto. Hay casillas de objetos y de armas.
 *
 * Son LAS MISMAS reglas que aplica el servidor (agarias.slot_rule en
 * supabase/migrations/20261202000000_alianzas.sql): aquí sirven para avisar
 * antes de mover («Usarás 3 casillas de 148») y para la interfaz. Quien decide
 * si cabe es siempre el servidor.
 */

import DATA from '../../data/alianzas/alianzas.json';
import { categoriaDe } from '../inventory.js';

export const PILA = Object.freeze(DATA.pila);
export const CONTENEDORES = Object.freeze(DATA.contenedores);
export const PERSONAL = Object.freeze(DATA.personal);

/** Casilla ('objeto' | 'arma') y tamaño de pila de un objeto. */
export function reglaDe(item, cat = categoriaDe(item)) {
    const base = PILA[cat] ?? PILA.otro;
    // Lo gastado, lo forjado y lo que se sintoniza no se apila.
    const unico = Number(item?.wear) > 0 || Boolean(item?.forja) || Boolean(item?.requiresAttunement);
    return { cat: PILA[cat] ? cat : 'otro', casilla: base.casilla, apila: unico ? 1 : base.apila };
}

/** Casillas que ocupan `qty` unidades de una pila. */
export const casillasDe = (qty, apila) => Math.ceil(Math.max(0, qty) / Math.max(1, apila));

/** Identidad de una pila: el objeto sin cantidad ni estado de uso (como agarias.stack_key). */
export function claveDe(item) {
    const rest = { ...(item ?? {}) };
    delete rest.quantity;
    delete rest.equipped;
    delete rest.attuned;
    return JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
}

/** Capacidad de un tipo de inventario (la Sede crece con el nivel de la Alianza). */
export function capacidadDe(kind, nivel = 1) {
    const c = CONTENEDORES[kind] ?? CONTENEDORES.otro;
    const n = c.porNivel ? Math.max(1, Math.min(10, Math.trunc(nivel) || 1)) : 1;
    return { objetos: c.objetos * n, armas: c.armas * n, acepta: c.acepta ?? null };
}

/** Casillas usadas por una lista de pilas [{ qty, slot|casilla, perSlot|apila }]. */
export function ocupacion(pilas = []) {
    const out = { objeto: 0, arma: 0 };
    for (const p of pilas) out[(p.slot ?? p.casilla) === 'arma' ? 'arma' : 'objeto'] += casillasDe(p.qty, p.perSlot ?? p.apila);
    return out;
}

/**
 * ¿Cabe? Simula agregar `lineas` [{ item, qty, cat? }] a un inventario que ya
 * tiene `pilas`: lo nuevo se suma a la pila igual que ya exista.
 * → { cabe, usadas: {objeto, arma}, libres, nuevas: {objeto, arma}, rechazadas: [nombre] }
 */
export function simular(inv, pilas, lineas) {
    const capacidad = { objeto: inv.slotsItems ?? inv.objetos ?? 0, arma: inv.slotsWeapons ?? inv.armas ?? 0 };
    const acepta = inv.accepts ?? inv.acepta ?? null;
    const porClave = new Map((pilas ?? []).map((p) => [p.key ?? claveDe(p.item), { ...p, qty: p.qty, slot: p.slot ?? p.casilla, perSlot: p.perSlot ?? p.apila }]));
    const antes = ocupacion([...porClave.values()]);
    const rechazadas = [];
    for (const l of lineas ?? []) {
        const r = reglaDe(l.item, l.cat ?? categoriaDe(l.item));
        if (acepta && !acepta.includes(r.cat)) { rechazadas.push(l.item?.name ?? '?'); continue; }
        const k = claveDe(l.item);
        const prev = porClave.get(k);
        porClave.set(k, prev ? { ...prev, qty: prev.qty + l.qty } : { qty: l.qty, slot: r.casilla, perSlot: r.apila });
    }
    const usadas = ocupacion([...porClave.values()]);
    return {
        cabe: usadas.objeto <= capacidad.objeto && usadas.arma <= capacidad.arma && !rechazadas.length,
        usadas,
        nuevas: { objeto: usadas.objeto - antes.objeto, arma: usadas.arma - antes.arma },
        libres: { objeto: capacidad.objeto - usadas.objeto, arma: capacidad.arma - usadas.arma },
        capacidad,
        rechazadas,
    };
}

/** Texto para el aviso previo: «Usarás 3 casillas de objetos (quedan 140 de 148) y 1 de armas». */
export function textoSimulacion(s) {
    const parts = [];
    if (s.nuevas.objeto) parts.push(`${s.nuevas.objeto} casilla${s.nuevas.objeto === 1 ? '' : 's'} de objetos (quedan ${Math.max(0, s.libres.objeto)} de ${s.capacidad.objeto})`);
    if (s.nuevas.arma) parts.push(`${s.nuevas.arma} de armas (quedan ${Math.max(0, s.libres.arma)} de ${s.capacidad.arma})`);
    if (!parts.length) return 'Se apila en lo que ya hay: no usa casillas nuevas.';
    return `Usarás ${parts.join(' y ')}.`;
}

// ── Inventario personal por casillas (opción de campaña) ──────────────────

/**
 * Casillas personales según la mochila y la Fuerza.
 * → { objetos, armas, penalizacionDes, aviso }
 */
export function capacidadPersonal({ mochila = null, modFue = 0 } = {}) {
    const base = PERSONAL.base;
    const m = mochila ? PERSONAL.mochilas[mochila] : null;
    if (!m) return { objetos: base.objetos, armas: base.armas, penalizacionDes: 0, aviso: null };
    const falta = modFue < m.fue;
    return {
        // Con mochila, el arma de la espalda pasa a la mochila: quedan las 2 de los costados.
        objetos: base.objetos + m.objetos,
        armas: base.armas - 1 + m.armas,
        penalizacionDes: falta ? m.penalizacionDes : 0,
        aviso: falta ? `${m.label}: necesitas Fuerza +${m.fue} (tienes ${modFue >= 0 ? '+' : ''}${modFue}); ${m.penalizacionDes} a Destreza.` : null,
    };
}

/** Penalización de una montura según lo lleno que vaya su equipaje (0…1). */
export function penalizacionMontura(tipo, llenado) {
    const t = PERSONAL.monturas[tipo];
    if (!t) return { velocidad: 0, maniobra: 0, desventajaManiobra: false };
    const out = { velocidad: 0, maniobra: 0, desventajaManiobra: false };
    for (const p of t.penalizaciones) {
        if (llenado <= p.desde) continue;
        out.velocidad += p.velocidad ?? 0;
        out.maniobra += p.maniobra ?? 0;
        out.desventajaManiobra ||= Boolean(p.desventajaManiobra);
    }
    out.velocidad = Math.round(out.velocidad * 100) / 100;
    return out;
}
