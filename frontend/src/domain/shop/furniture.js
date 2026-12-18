/**
 * Muebles y decoración: se compran (Tienda) o se hacen (Carpintería), van al
 * inventario de la ficha y se COLOCAN en un espacio compatible:
 *
 *   - la habitación alquilada (huecos según la habitación: domain/shop/lodging.js);
 *   - tu Casa: un terreno tuyo con Vivienda, Casa familiar o Mansión (AgSt 2.58,
 *     fase 3 de la Construcción). Huecos según el tamaño del terreno, lo que sume
 *     cada edificio y sus niveles (construccion.json › hogar).
 *
 * Colocar un mueble lo saca del inventario; recogerlo lo devuelve. Al dejar la
 * habitación o vender el terreno, sus muebles vuelven solos. Un mueble
 * FUNCIONAL tiene un uso; uno DECORATIVO sólo adorna.
 *
 * En la Casa, los muebles DE GUARDAR (cofre, baúl, armario, estantería; de la
 * Tienda o de la Carpintería) son inventarios de la Casa, cada uno aparte, con
 * sus casillas de objetos y de armas. Para recogerlos, primero se vacían. El
 * banco de trabajo y el escritorio colocados en la Casa dan su +1 (la ficha
 * anota cuáles: oficios.muebles con `casa`).
 *
 *   world.lodging[charId].furniture           = [itemId]
 *   world.estate.properties[plotId].furniture = [itemId | pieza]
 *     pieza = { uid, itemId, contents? }                       (de la Tienda, con patrón)
 *           | { uid, patron, calidad, item, contents? }        (de la Carpintería)
 */

import { cloneWorld } from './state.js';
import { grantItem, takeItem, ownedUnits } from './inventory.js';
import { stayOf } from './lodging.js';
import { esArma, bolsaDimDe } from '../inventory.js';
import { CONS } from '../oficios/construccion/datos.js';
import { CARP, patron as patronCarp } from '../oficios/carpinteria/datos.js';
import { casillasMueble, patronMueble } from '../oficios/carpinteria/muebles.js';
import { nivelDe, efectoTerreno } from '../oficios/construccion/mejoras.js';

export const HOME_SLOTS = Object.freeze({ pequeño: 6, mediano: 10, grande: 16 });
const HOGAR = CONS.hogar;
/** Edificios de los Terrenos donde se colocan muebles. */
export const HOGARES = Object.freeze([...HOGAR.edificios]);
/** Objetos que caben en una pila de un mueble de guardar. */
const MAX_PILA = 9999;

export const isFurniture = (item) => Boolean(item?.category === 'hogar' && item.furniture);

// ─────────────────────────── piezas ───────────────────────────

const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const guardaDe = (pat, cal) => {
    const c = pat ? casillasMueble(pat, cal) : { objetos: 0, armas: 0 };
    return c.objetos ? c : null;
};
const textoGuarda = (g) => CARP.muebles.tipos.almacen.casa.replace('{objetos}', g.objetos).replace('{armas}', g.armas ? ` y ${g.armas} arma${g.armas === 1 ? '' : 's'}` : '');

/** Lo que es un mueble colocado: { name, size, kind, effect, patron, calidad, guarda, contents, carpinteria, itemId, uid } */
export function piezaDe(ctx, entry) {
    if (typeof entry === 'string' || entry?.itemId) {
        const itemId = typeof entry === 'string' ? entry : entry.itemId;
        const item = ctx.item(itemId);
        const pat = item?.furniture?.patron ?? null;
        const guarda = guardaDe(pat, 'comun');
        const tipo = patronMueble(pat) ? CARP.muebles.tipos[patronCarp(pat).mueble] : null;
        return {
            itemId, uid: entry?.uid ?? null, name: item?.name ?? itemId, size: item?.furniture?.size ?? 1,
            kind: item?.furniture?.kind ?? 'decorativo', patron: pat, calidad: 'comun', guarda, carpinteria: false,
            effect: guarda ? `${item?.furniture?.effect ?? ''} ${textoGuarda(guarda)}`.trim() : tipo?.bono ? tipo.casa : (item?.furniture?.effect ?? ''),
            contents: Array.isArray(entry?.contents) ? entry.contents : [],
        };
    }
    const p = patronMueble(entry?.patron);
    const calidad = entry?.calidad ?? 'comun';
    const guarda = guardaDe(entry?.patron, calidad);
    const tipo = p ? CARP.muebles.tipos[p.mueble] : null;
    return {
        itemId: null, uid: entry?.uid ?? null, name: entry?.item?.name ?? p?.nombre ?? 'Mueble', size: p?.huecos ?? 1,
        kind: 'funcional', patron: entry?.patron ?? null, calidad, guarda, carpinteria: true,
        effect: guarda ? textoGuarda(guarda) : (tipo?.casa ?? ''),
        contents: Array.isArray(entry?.contents) ? entry.contents : [],
    };
}

/** Casillas usadas de un mueble de guardar: { objetos, armas } */
export function casillasUsadas(contents) {
    const out = { objetos: 0, armas: 0 };
    for (const it of contents ?? []) out[esArma(it) ? 'armas' : 'objetos'] += 1;
    return out;
}

const usedOf = (ctx, list) => (list ?? []).reduce((n, e) => n + piezaDe(ctx, e).size, 0);
const hogaresDe = (prop) => (prop?.buildings ?? []).filter((id) => HOGARES.includes(id));

/** Huecos para muebles de la Casa de una propiedad. */
export function homeCapacity(ctx, prop, plot) {
    let n = HOME_SLOTS[plot?.size] ?? 8;
    (prop?.buildings ?? []).forEach((id, i) => {
        if (!HOGARES.includes(id)) return;
        n += HOGAR.porEdificio[id] ?? 0;
        const extra = nivelDe(prop.niveles?.[i]) - 1;
        if (extra > 0) n += (efectoTerreno(id)?.huecos ?? 0) * extra;
    });
    return n;
}

// ─────────────────────────── espacios ───────────────────────────

/** Espacios donde este personaje puede colocar muebles. */
export function spacesOf(world, ctx, charId) {
    const out = [];
    const stay = stayOf(world, charId);
    if (stay) {
        const room = ctx.lodging?.rooms?.find((r) => r.id === stay.room);
        out.push({
            id: 'lodging', kind: 'lodging', icon: room?.icon ?? '🛏️',
            label: `Habitación ${stay.label.toLowerCase()} · ${ctx.shop(stay.shopId)?.name ?? 'posada'}`,
            capacity: room?.slots ?? 0, used: usedOf(ctx, stay.furniture), items: stay.furniture,
            pieces: stay.furniture.map((e, pos) => ({ ...piezaDe(ctx, e), pos })),
            note: room?.slots ? 'Al dejar la habitación, tus muebles vuelven al inventario.' : 'Esta habitación no tiene sitio para muebles propios.',
        });
    }
    for (const [plotId, prop] of Object.entries(world.estate?.properties ?? {})) {
        if (prop.owner !== charId) continue;
        const casas = hogaresDe(prop);
        const list = prop.furniture ?? [];
        // Sin edificio de vivienda (en ruinas o derribado) sólo se pueden recoger los muebles.
        if (!casas.length && !list.length) continue;
        const plot = ctx.estate?.plots?.get(plotId) ?? ctx.estate?.rentals?.get(plotId);
        const nombres = [...new Set(casas)].map((id) => ctx.estate?.buildings?.get(id)?.label ?? id);
        out.push({
            id: `prop:${plotId}`, kind: 'property', plotId,
            icon: casas.includes('mansion') ? '🏰' : casas.includes('casa') ? '🏡' : '🏠',
            label: plot?.name ?? 'Tu casa', buildings: nombres,
            capacity: casas.length ? homeCapacity(ctx, prop, plot) : 0, used: usedOf(ctx, list),
            items: list.map((e) => (typeof e === 'string' ? e : e.itemId)).filter(Boolean),
            pieces: list.map((e, pos) => ({ ...piezaDe(ctx, e), pos })),
            note: casas.length ? `${nombres.join(' + ')}: los muebles se quedan aunque te vayas de viaje.` : 'Ya no hay casa en este terreno: recoge tus muebles.',
        });
    }
    return out;
}

/** Muebles de la Tienda del inventario, con cuántos hay y dónde están colocados los demás. */
export function furnitureOf(world, ctx, charId, character) {
    const placed = new Map();
    for (const sp of spacesOf(world, ctx, charId)) for (const id of sp.items) {
        const list = placed.get(id) ?? [];
        list.push(sp.label);
        placed.set(id, list);
    }
    const propios = character ? sinCarpinteria(character).character : null;
    const stored = (ctx.catalog?.list ?? []).filter(isFurniture).map((item) => ({ item, stored: propios ? ownedUnits(propios, item) : 0, placedIn: placed.get(item.id) ?? [] }));
    return stored.filter((x) => x.stored > 0 || x.placedIn.length);
}

/** Muebles de la Carpintería que lleva la ficha: [{ index, item, pieza }] */
export function carpentryOf(ctx, character) {
    return (character?.equipment?.items ?? []).map((item, index) => ({ item, index }))
        .filter(({ item }) => (Number(item?.quantity) || 0) > 0 && patronMueble(item?.carpinteria?.patron))
        .map((x) => ({ ...x, pieza: piezaDe(ctx, { patron: x.item.carpinteria.patron, calidad: x.item.carpinteria.calidad, item: x.item }) }));
}

/**
 * La ficha sin los muebles de la Carpintería: un «Banco de trabajo» hecho en la
 * Carpintería no es el de la Tienda (tiene su calidad), aunque se llame igual.
 */
function sinCarpinteria(character) {
    const items = character?.equipment?.items ?? [];
    const carp = items.filter((it) => patronMueble(it?.carpinteria?.patron));
    if (!carp.length) return { character, carp };
    return { character: { ...character, equipment: { ...character.equipment, items: items.filter((it) => !carp.includes(it)) } }, carp };
}

function editSpace(world, ctx, charId, spaceId, fn) {
    const w = cloneWorld(world);
    if (spaceId === 'lodging') {
        const s = w.lodging?.[charId];
        if (!s) return { error: 'No tienes habitación alquilada.' };
        const r = fn(s.furniture ?? [], null);
        if (r?.error) return r;
        s.furniture = r;
        return { world: w };
    }
    const plotId = String(spaceId).replace(/^prop:/, '');
    const prop = w.estate?.properties?.[plotId];
    if (!prop || prop.owner !== charId) return { error: 'Esa propiedad no es tuya.' };
    const r = fn(prop.furniture ?? [], plotId);
    if (r?.error) return r;
    prop.furniture = r;
    return { world: w };
}

// ─────────────────────────── la ficha ───────────────────────────

/** Copia limpia de un objeto para guardarlo (sin cantidad ni marcas de llevarlo puesto). */
function limpio(it) {
    const { quantity, equipped, attuned, bag, ...rest } = it ?? {};
    void quantity; void equipped; void attuned; void bag;
    return rest;
}
/** JSON con las claves ordenadas: dos objetos iguales dan la misma clave. */
function estable(v) {
    if (Array.isArray(v)) return `[${v.map(estable).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${estable(v[k])}`).join(',')}}`;
    return JSON.stringify(v ?? null);
}
const claveDe = (it) => estable(limpio(it));

/** Saca `qty` del objeto `index` de la ficha. → { character, item } o { error } */
function sacarDeFicha(character, index, qty) {
    const it = character?.equipment?.items?.[index];
    const tiene = Number(it?.quantity) || 0;
    if (!it || tiene <= 0) return { error: 'Ese objeto ya no está en tu inventario.' };
    if (qty > tiene) return { error: `Sólo tienes ${tiene}.` };
    const next = structuredClone(character);
    if (qty === tiene) next.equipment.items.splice(index, 1);
    else next.equipment.items[index].quantity = tiene - qty;
    return { character: next, item: limpio(it) };
}

/** Devuelve un objeto a la ficha (se apila con uno igual si lo hay). */
function aFicha(character, item, qty) {
    const next = structuredClone(character);
    next.equipment.items ??= [];
    const k = claveDe(item);
    const igual = next.equipment.items.find((e) => claveDe(e) === k);
    if (igual) igual.quantity = (Number(igual.quantity) || 0) + qty;
    else next.equipment.items.push({ ...structuredClone(item), quantity: qty });
    return next;
}

/** La ficha anota los muebles con patrón colocados en su Casa (para el +1 del banco y el escritorio). */
function anotar(character, { patron, calidad, plotId, uid: id }) {
    const next = structuredClone(character);
    next.oficios = { ...(next.oficios ?? {}) };
    next.oficios.muebles = [...(Array.isArray(next.oficios.muebles) ? next.oficios.muebles : []), { patron, calidad, casa: plotId, uid: id }];
    return next;
}
function desanotar(character, pred) {
    if (!Array.isArray(character?.oficios?.muebles)) return character;
    const next = structuredClone(character);
    next.oficios.muebles = next.oficios.muebles.filter((m) => !(m?.casa && pred(m)));
    return next;
}

// ─────────────────────────── colocar y recoger ───────────────────────────

function espacio(world, ctx, charId, spaceId) {
    return spacesOf(world, ctx, charId).find((s) => s.id === spaceId) ?? null;
}
function cabe(space, size) {
    if (space.kind === 'property' && space.capacity <= 0) return `${space.label} ya no tiene casa: no se pueden colocar muebles.`;
    if (space.kind === 'property' && space.pieces.length >= HOGAR.max) return `Tu Casa ya tiene ${HOGAR.max} muebles: recoge alguno antes.`;
    if (space.used + size > space.capacity) return `No cabe: ${space.label} tiene ${space.capacity} hueco(s) y ya usas ${space.used} (este mueble ocupa ${size}).`;
    return '';
}

/** Colocar un mueble de la Tienda (del inventario) en un espacio (si cabe). */
export function placeFurniture(world, ctx, { charId, character, itemId, spaceId }) {
    const item = ctx.item(itemId);
    if (!isFurniture(item)) return { error: 'Eso no es un mueble.' };
    if (!character) return { error: 'Elige un personaje.' };
    const space = espacio(world, ctx, charId, spaceId);
    if (!space) return { error: 'Ese espacio no está disponible.' };
    const no = cabe(space, item.furniture.size);
    if (no) return { error: no };
    const sin = sinCarpinteria(character);
    const taken = takeItem(sin.character, item, 1);
    if (taken.error) return { error: 'No tienes ese mueble en el inventario.' };
    let next = taken.character;
    if (sin.carp.length) next.equipment.items.push(...structuredClone(sin.carp));
    // En la Casa, un mueble con patrón (de guardar, banco, escritorio) es una pieza con su inventario.
    const pat = space.kind === 'property' && patronMueble(item.furniture.patron) ? item.furniture.patron : null;
    const entry = pat ? { uid: uid(), itemId, ...(guardaDe(pat, 'comun') ? { contents: [] } : {}) } : itemId;
    if (pat) next = anotar(next, { patron: pat, calidad: 'comun', plotId: space.plotId, uid: entry.uid });
    const res = editSpace(world, ctx, charId, spaceId, (list) => [...list, entry]);
    if (res.error) return res;
    return { world: res.world, character: next, message: `${item.name} colocado en ${space.label}.` };
}

/** Colocar en tu Casa un mueble de la Carpintería (el objeto `index` de la ficha). */
export function placeCarpentry(world, ctx, { charId, character, index, spaceId }) {
    if (!character) return { error: 'Elige un personaje.' };
    const it = character.equipment?.items?.[index];
    const pat = it?.carpinteria?.patron;
    if (!patronMueble(pat) || !((Number(it?.quantity) || 0) > 0)) return { error: 'Eso no es un mueble de la Carpintería.' };
    const space = espacio(world, ctx, charId, spaceId);
    if (!space || space.kind !== 'property') return { error: 'Los muebles de la Carpintería se colocan en tu Casa (Vivienda, Casa familiar o Mansión).' };
    const calidad = it.carpinteria.calidad ?? 'comun';
    const entry = { uid: uid(), patron: pat, calidad, item: null };
    const pieza = piezaDe(ctx, entry);
    const no = cabe(space, pieza.size);
    if (no) return { error: no };
    const sac = sacarDeFicha(character, index, 1);
    if (sac.error) return sac;
    entry.item = sac.item;
    if (pieza.guarda) entry.contents = [];
    const next = anotar(sac.character, { patron: pat, calidad, plotId: space.plotId, uid: entry.uid });
    const res = editSpace(world, ctx, charId, spaceId, (list) => [...list, entry]);
    if (res.error) return res;
    return { world: res.world, character: next, message: `${sac.item.name ?? 'Mueble'} colocado en ${space.label}.` };
}

/** Recoge el mueble `pos` de un espacio: vuelve a la ficha (si guarda cosas, tiene que estar vacío). */
export function removePiece(world, ctx, { charId, character, spaceId, pos }) {
    if (!character) return { error: 'Elige un personaje.' };
    let entry = null;
    const res = editSpace(world, ctx, charId, spaceId, (list) => {
        entry = list[pos];
        if (entry === undefined) return { error: 'Ese mueble no está ahí.' };
        if (entry?.contents?.length) return { error: 'Primero vacíalo: saca lo que guarda.' };
        return [...list.slice(0, pos), ...list.slice(pos + 1)];
    });
    if (res.error) return res;
    const pieza = piezaDe(ctx, entry);
    let next = character;
    if (pieza.itemId) {
        const item = ctx.item(pieza.itemId);
        if (item) next = grantItem(next, item, 1);
    } else if (entry.item) next = aFicha(next, entry.item, 1);
    if (entry?.uid) next = desanotar(next, (m) => m.uid === entry.uid);
    return { world: res.world, character: next, message: `${pieza.name} vuelve a tu inventario.` };
}

/** Recoger un mueble de la Tienda por su id (el primero vacío que haya en el espacio). */
export function removeFurniture(world, ctx, { charId, character, itemId, spaceId }) {
    const item = ctx.item(itemId);
    if (!item) return { error: 'Mueble desconocido.' };
    if (!character) return { error: 'Elige un personaje.' };
    const space = espacio(world, ctx, charId, spaceId);
    const piece = space?.pieces.find((p) => p.itemId === itemId && !p.contents.length) ?? space?.pieces.find((p) => p.itemId === itemId);
    if (!piece) return { error: 'Ese mueble no está ahí.' };
    return removePiece(world, ctx, { charId, character, spaceId, pos: piece.pos });
}

// ─────────────────────────── guardar y sacar ───────────────────────────

/** Edita el contenido del mueble de guardar `pos` de tu Casa. */
function editContents(world, ctx, charId, spaceId, pos, fn) {
    if (!String(spaceId).startsWith('prop:')) return { error: 'Sólo los muebles de tu Casa guardan cosas.' };
    let out = null;
    const res = editSpace(world, ctx, charId, spaceId, (list) => {
        const entry = list[pos];
        if (entry === undefined) return { error: 'Ese mueble no está ahí.' };
        const pieza = piezaDe(ctx, entry);
        if (!pieza.guarda) return { error: `${pieza.name} no guarda cosas.` };
        // Un mueble de la Tienda colocado antes de la 2.58 se convierte en pieza al usarlo.
        const pieza2 = typeof entry === 'string' ? { uid: uid(), itemId: entry, contents: [] } : { ...entry, contents: [...(entry.contents ?? [])] };
        out = fn(pieza2.contents, pieza);
        if (out?.error) return out;
        return list.map((e, i) => (i === pos ? pieza2 : e));
    });
    if (res.error) return res;
    return { world: res.world, ...out };
}

/** Guardar en un mueble de tu Casa `qty` del objeto `index` de la ficha. */
export function depositIn(world, ctx, { charId, character, spaceId, pos, index, qty = 1 }) {
    if (!character) return { error: 'Elige un personaje.' };
    const it = character.equipment?.items?.[index];
    const n = Math.max(1, Math.trunc(Number(qty)) || 1);
    if (!it || !((Number(it.quantity) || 0) > 0)) return { error: 'Ese objeto ya no está en tu inventario.' };
    if (bolsaDimDe(it) && (character.equipment.items ?? []).some((x) => x !== it && x?.bag === 'dim' && (Number(x.quantity) || 0) > 0)) return { error: 'Primero saca lo que llevas dentro de la bolsa dimensional.' };
    const sac = sacarDeFicha(character, index, n);
    if (sac.error) return sac;
    const res = editContents(world, ctx, charId, spaceId, pos, (contents, pieza) => {
        const k = claveDe(sac.item);
        const igual = contents.findIndex((s) => claveDe(s) === k);
        if (igual >= 0) {
            if ((Number(contents[igual].quantity) || 0) + n > MAX_PILA) return { error: `Caben ${MAX_PILA} por casilla.` };
            contents[igual] = { ...contents[igual], quantity: (Number(contents[igual].quantity) || 0) + n };
            return { pieza };
        }
        const usadas = casillasUsadas(contents);
        if (esArma(sac.item)) {
            if (!pieza.guarda.armas) return { error: `${pieza.name} no guarda armas.` };
            if (usadas.armas >= pieza.guarda.armas) return { error: `${pieza.name} no tiene casillas de armas libres (${pieza.guarda.armas}).` };
        } else if (usadas.objetos >= pieza.guarda.objetos) return { error: `${pieza.name} está lleno (${pieza.guarda.objetos} casillas).` };
        contents.push({ ...sac.item, quantity: n });
        return { pieza };
    });
    if (res.error) return res;
    return { world: res.world, character: sac.character, message: `Guardaste ${n > 1 ? `${n} × ` : ''}${sac.item.name ?? 'el objeto'} en ${res.pieza.name}.` };
}

/** Sacar a la ficha `qty` de la casilla `stack` de un mueble de tu Casa. */
export function withdrawFrom(world, ctx, { charId, character, spaceId, pos, stack, qty = 1 }) {
    if (!character) return { error: 'Elige un personaje.' };
    let item = null;
    let n = 0;
    const res = editContents(world, ctx, charId, spaceId, pos, (contents, pieza) => {
        const s = contents[stack];
        if (!s) return { error: 'Eso ya no está ahí.' };
        const hay = Number(s.quantity) || 0;
        n = Math.min(hay, Math.max(1, Math.trunc(Number(qty)) || 1));
        item = limpio(s);
        if (n >= hay) contents.splice(stack, 1);
        else contents[stack] = { ...s, quantity: hay - n };
        return { pieza };
    });
    if (res.error) return res;
    return { world: res.world, character: aFicha(character, item, n), message: `Sacaste ${n > 1 ? `${n} × ` : ''}${item.name ?? 'el objeto'} de ${res.pieza.name}.` };
}

/**
 * Al vender un terreno: los muebles y lo que guardan vuelven a la ficha, y la
 * ficha deja de anotar los de esa Casa. → character
 */
export function returnHome(ctx, character, prop, plotId) {
    let next = character;
    for (const entry of prop?.furniture ?? []) {
        const pieza = piezaDe(ctx, entry);
        if (pieza.itemId) {
            const item = ctx.item(pieza.itemId);
            if (item) next = grantItem(next, item, 1);
        } else if (entry?.item) next = aFicha(next, entry.item, 1);
        for (const s of pieza.contents) next = aFicha(next, limpio(s), Number(s.quantity) || 1);
    }
    return desanotar(next, (m) => m.casa === plotId);
}
