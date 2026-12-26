/**
 * Terrenos, construcciones y negocios propios.
 *
 *   world.estate.properties[id] = {            id = terreno (comprado) o local (alquilado)
 *     owner, boughtDay, paid,
 *     rental?: true, rentCp?, rentOwed?        local alquilado (AgSt 1.65): se paga cada día
 *     buildings: [buildingId],                 construcciones terminadas (algunas, repetibles)
 *     qualities: [calidad],                    calidad de cada una (mismo orden)
 *     works: { buildingId, start, ends, quality, mejora?, nivel? } | null,   mejora = índice del edificio que sube a `nivel` (2.57)
 *     niveles: [nivel],                        nivel de cada construcción (1–3; falta = 1) (2.57)
 *     posiciones: [{ x, y } | null],           dónde está cada construcción en la cuadrícula (2.74; null = sin colocar)
 *     vehiculos: [{ uid, nombre, icono, tamano, clase, x?, y?, en? }]   vehículos de la ficha aparcados (x, y) o guardados en la construcción `en` (2.74)
 *     granero: { cultivo: uds },               lo que cosechan sus granjas
 *     business: { name, popularity, stock: { clave: { qty, price, own?, item?, refCp? } }, periodo, pendiente, log } | null
 *   }
 *   world.estate.bolsas[charId]                la bolsa única de sus negocios (domain/shop/bolsa.js)
 *   world.estate.ajustes = { tasaPct }         lo que decide el DM
 *
 * Terrenos: tienen parcelas (según su tamaño) y un PELIGRO 0–3 alrededor:
 * abarata el terreno, alarga las obras y baja su calidad (empalizada y torre
 * de vigía lo reducen). Las obras piden dinero, días y materiales de los
 * Oficios (lo que falte se compra más caro). Un negocio sólo se abre con un
 * local propio construido o con un local alquilado.
 *
 * Todo lo que es dato (construcciones, terrenos, locales, roles) está en
 * data/shop/estate.json; en Lord 100, los terrenos los generan los agentes
 * de tierras de la Torre (content/lord100.js).
 */

import { cloneWorld } from './state.js';
import { regionOfLocation } from './presence.js';
import { productPopularity, bumpProduct, bumpRenown, renown, demandMult } from './popularity.js';
import { createRng } from './rng.js';
import { pay, coinsInCp, formatCp, receiveCoins } from '../money.js';
import { takeItem, grantItem, ownedUnits } from './inventory.js';
import { forjaDe } from '../oficios/forja/estado.js';
import { plotState, stateMult, haggleOf, haggleRoll, ESPECIALES } from './land.js';
import { planObra, gastarObra, sacarPropio, devolverPropio, itemMaterial, nombreRecurso, OFICIO_DEFS, lineaArgamasa } from './propios.js';
import { aplicarTrabajo } from '../oficios/construccion/obras.js';
import { CONS } from '../oficios/construccion/datos.js';
import { returnHome } from './furniture.js';
import { ladoDe, rejillaDe, validarSitio, primerSitio, puedeGuardar, nombreTamano } from '../territorio/cuadricula.js';
import { maestriaDe, rangoDe, RANGOS } from '../oficios/core/maestria.js';
import { trabajarObrasDelDia, manosGranja } from './trabajadores.js';
import { peligroPorEventos } from './eventos-peligro.js';

/** 2.74: ¿tiene este rango (índice de RANGOS) en Construcción? El personaje del DM, siempre. */
function construccionRango(character, indice) {
    if (character?.settings?.personajeDm === true && !character?.campaign?.id) return true;
    return rangoDe(maestriaDe(character, 'construccion').xp).indice >= indice;
}
import { nivelDe, efectoTerreno, motivoRango, costeMejora, diasMejora, MEJ } from '../oficios/construccion/mejoras.js';
import {
    ensureBolsa, bolsaDe, ingresar, cobrar, cobrarHasta, apuntar, archivarPeriodo, periodoDe,
    informe as informeBolsa, previewRetiro as previewBolsa, cerrarPeriodo, entregar, tasaPct,
} from './bolsa.js';

const LOG_LIMIT = 20;
const SELL_BACK = 0.8; // al vender un terreno se recupera el 80 % de su valor

/** Calidad de una construcción (PROPUESTA). */
export const QUALITY = Object.freeze({
    precaria: { label: 'Precaria', icon: '🪫', value: 0.75, upkeep: 1.5, pop: 0.5, prod: 0.8 },
    comun: { label: 'Común', icon: '▫️', value: 1, upkeep: 1, pop: 1, prod: 1 },
    buena: { label: 'Buena', icon: '🔹', value: 1.15, upkeep: 0.9, pop: 1.2, prod: 1.1 },
    excelente: { label: 'Excelente', icon: '💎', value: 1.3, upkeep: 0.8, pop: 1.5, prod: 1.25 },
});
export const PELIGRO = Object.freeze(['Tranquilo', 'Algún peligro', 'Peligroso', 'Muy peligroso']);
const Q = (q) => QUALITY[q] ?? QUALITY.comun;

export const estateOf = (world) => world.estate?.properties ?? {};
export const propertyOf = (world, plotId) => world.estate?.properties?.[plotId] ?? null;
/** Terreno o local en alquiler. */
export const plotDef = (ctx, plotId) => ctx.estate?.plots?.get(plotId) ?? ctx.estate?.rentals?.get(plotId) ?? null;
const building = (ctx, id) => ctx.estate?.buildings?.get(id) ?? null;
const negocioCfg = (ctx) => ({ mayorista: 0.6, recargoMateriales: 1.5, rentaMaxDias: 7, graneroMax: 300, ...(ctx.estate?.negocio ?? {}) });
const costMult = (plot) => Number(plot?.costMult) || 1;

function ensureEstate(world) {
    world.estate ??= { properties: {} };
    world.estate.properties ??= {};
    return world.estate.properties;
}

function payFrom(character, amount) {
    if (!character) return { error: 'Elige un personaje.' };
    const res = pay(character.equipment.coins, amount);
    if (!res.ok) return { error: `No te alcanza: necesitas ${formatCp(amount)} (tienes ${formatCp(coinsInCp(character.equipment.coins))}).` };
    const next = structuredClone(character);
    next.equipment.coins = res.coins;
    return { character: next };
}

/** Efectos sumados de lo construido (con su calidad). */
export function effectsOf(ctx, prop, plot = null) {
    const out = { business: false, workshop: false, forge: false, guild: false, slots: 0, popularity: 0, upkeep: 0, renown: 0, defense: 0, farmBonus: 0, farms: [], inn: null, corral: 0 };
    if (prop?.rental) {
        out.business = true;
        out.slots += plot?.slots ?? 3;
    }
    (prop?.buildings ?? []).forEach((id, i) => {
        const e = building(ctx, id)?.effects ?? {};
        const q = Q(prop.qualities?.[i]);
        // 2.57: lo que suma cada nivel por encima del 1.
        const extra = nivelDe(prop.niveles?.[i]) - 1;
        const mej = extra > 0 ? efectoTerreno(id) : null;
        if (mej) {
            out.slots += (mej.slots ?? 0) * extra;
            out.defense += (mej.defense ?? 0) * extra;
            out.corral += (mej.lugares ?? 0) * extra;
        }
        out.business ||= Boolean(e.business);
        out.workshop ||= Boolean(e.workshop);
        out.forge ||= Boolean(e.forge);
        out.guild ||= Boolean(e.guild);
        out.slots += e.slots ?? 0;
        out.popularity += (e.popularity ?? 0) * q.pop;
        out.upkeep += Math.round((e.upkeep ?? 0) * q.upkeep);
        out.renown += e.renown ?? 0;
        out.defense += e.defense ?? 0;
        out.farmBonus += e.farmBonus ?? 0;
        if (e.farm) out.farms.push({ ...e.farm, perDay: e.farm.perDay + (mej?.perDay ?? 0) * extra, factor: q.prod });
        if (e.inn) out.inn = { rooms: (out.inn?.rooms ?? 0) + (e.inn.rooms + (mej?.rooms ?? 0) * extra) * q.prod, nightCp: e.inn.nightCp };
    });
    return out;
}

/** Peligro que queda tras las defensas construidas. */
/** Peligro del terreno: el suyo + el de los eventos activos (2.78) − la defensa de lo construido. */
export const effectiveDanger = (ctx, plot, prop, world = null) => Math.max(0, (plot?.peligro ?? 0) + (world ? peligroPorEventos(world, ctx, regionOfLocation(ctx, plot?.location)) : 0) - effectsOf(ctx, prop, plot).defense);

/** Parcelas ocupadas (lo construido y la obra en curso). */
export function usedParcelas(ctx, prop) {
    // Lo que está en ruinas también ocupa su sitio (y la obra de repararlo no suma otra vez).
    const ids = [...(prop?.buildings ?? []), ...(prop?.ruinas ?? []).map((r) => r.buildingId), ...(prop?.works && prop.works.repair === undefined && prop.works.mejora === undefined ? [prop.works.buildingId] : [])];
    return ids.reduce((t, id) => t + (building(ctx, id)?.parcelas ?? 1), 0);
}

// ─────────────────────────── cuadrícula (2.74) ───────────────────────────

/** Lado de la cuadrícula de un terreno. */
export const ladoTerreno = (plot) => rejillaDe(plot?.size);

/** ¿Ocupa casillas? (las construcciones sin tamaño son anexos: rodean o cruzan el terreno). */
export const ocupaCasillas = (b) => ladoDe(b?.tamano) > 0;

/**
 * Lo que está colocado en la cuadrícula: construcciones, la obra en marcha,
 * ruinas y vehículos aparcados fuera. → [{ id, tipo, x, y, lado, nombre, icono, index? }]
 * Los vehículos guardados dentro de un edificio no cuentan.
 */
export function elementosTerreno(ctx, prop) {
    const out = [];
    (prop?.buildings ?? []).forEach((id, i) => {
        const b = building(ctx, id);
        const pos = prop.posiciones?.[i];
        if (pos && ocupaCasillas(b)) out.push({ id: `b${i}`, tipo: 'edificio', index: i, x: pos.x, y: pos.y, lado: ladoDe(b.tamano), nombre: b.label, icono: b.icon });
    });
    (prop?.ruinas ?? []).forEach((r, i) => {
        const b = building(ctx, r.buildingId);
        if (r.pos && ocupaCasillas(b)) out.push({ id: `r${i}`, tipo: 'ruina', index: i, x: r.pos.x, y: r.pos.y, lado: ladoDe(b.tamano), nombre: `${r.label ?? b.label} (en ruinas)`, icono: '🏚️' });
    });
    const w = prop?.works;
    if (w?.pos && w.mejora === undefined && w.repair === undefined) {
        const b = building(ctx, w.buildingId);
        if (ocupaCasillas(b)) out.push({ id: 'obra', tipo: 'obra', x: w.pos.x, y: w.pos.y, lado: ladoDe(b.tamano), nombre: `la obra de ${b.label}`, icono: '🏗️' });
    }
    for (const v of prop?.vehiculos ?? []) {
        if (Number.isInteger(v.x) && Number.isInteger(v.y)) out.push({ id: `v:${v.uid}`, tipo: 'vehiculo', uid: v.uid, x: v.x, y: v.y, lado: ladoDe(v.tamano), nombre: v.nombre, icono: v.icono });
    }
    return out;
}

/** Construcciones con tamaño que todavía no tienen sitio en la cuadrícula. → [{ index, building }] */
export function sinColocar(ctx, prop) {
    return (prop?.buildings ?? []).map((id, index) => ({ index, building: building(ctx, id) }))
        .filter(({ index, building: b }) => ocupaCasillas(b) && !prop.posiciones?.[index]);
}

/** Vehículos guardados dentro de la construcción `index`. */
export const vehiculosEn = (prop, index) => (prop?.vehiculos ?? []).filter((v) => v.en === index);

/** Posiciones alineadas con `buildings` (rellena con null). */
const posicionesDe = (prop) => Array.from({ length: (prop?.buildings ?? []).length }, (_, k) => {
    const p = prop?.posiciones?.[k];
    return p && Number.isInteger(p.x) && Number.isInteger(p.y) ? { x: p.x, y: p.y } : null;
});

/** Comprueba un sitio para algo de `lado` en este terreno. → { ok, motivo } */
export function validarEnTerreno(ctx, plot, prop, { x, y, lado, ignorar = null }) {
    return validarSitio({ x, y, lado }, elementosTerreno(ctx, prop), ladoTerreno(plot), { ignorar });
}

/** Colocar o mover una construcción terminada. */
export function placeBuilding(world, ctx, { charId, plotId, index, x, y }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, requireHere: false });
    if (own.error) return own;
    const i = Math.trunc(Number(index));
    const b = building(ctx, own.prop.buildings?.[i]);
    if (!b) return { error: 'Esa construcción no existe.' };
    if (!ocupaCasillas(b)) return { error: `${b.label} rodea el terreno: no se coloca en la cuadrícula.` };
    const pos = { x: Math.trunc(Number(x)), y: Math.trunc(Number(y)) };
    const v = validarEnTerreno(ctx, own.plot, own.prop, { ...pos, lado: ladoDe(b.tamano), ignorar: `b${i}` });
    if (!v.ok) return { error: v.motivo };
    const w = cloneWorld(world);
    const prop = w.estate.properties[plotId];
    prop.posiciones = posicionesDe(prop);
    const antes = prop.posiciones[i];
    prop.posiciones[i] = pos;
    return { world: w, result: { text: `${b.icon} ${b.label} ${antes ? 'cambia de sitio' : 'queda colocada'} (${pos.x + 1}, ${pos.y + 1}).` } };
}

/** Retirar una construcción de la cuadrícula (sigue construida, sin colocar; lo que guardaba sale con ella). */
export function unplaceBuilding(world, ctx, { charId, plotId, index }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, requireHere: false });
    if (own.error) return own;
    const i = Math.trunc(Number(index));
    const b = building(ctx, own.prop.buildings?.[i]);
    if (!b || !own.prop.posiciones?.[i]) return { error: 'Esa construcción no está colocada.' };
    const w = cloneWorld(world);
    const prop = w.estate.properties[plotId];
    prop.posiciones = posicionesDe(prop);
    prop.posiciones[i] = null;
    const fuera = vehiculosEn(prop, i).length;
    prop.vehiculos = (prop.vehiculos ?? []).filter((v) => v.en !== i);
    return { world: w, result: { text: `${b.icon} ${b.label} queda sin colocar${fuera ? `; ${fuera === 1 ? 'el vehículo que guardaba vuelve' : `los ${fuera} vehículos que guardaba vuelven`} a tu lista` : ''}.` } };
}

/** Datos mínimos de un vehículo de la ficha (los da el servicio). */
function vehiculoLimpio(v) {
    const tamano = ['pequena', 'mediana', 'grande', 'enorme', 'gigante'].includes(v?.tamano) ? v.tamano : null;
    const uid = typeof v?.uid === 'string' ? v.uid.slice(0, 40) : '';
    if (!uid || !tamano) return null;
    return { uid, nombre: String(v.nombre ?? 'Vehículo').slice(0, 60), icono: typeof v.icono === 'string' ? v.icono.slice(0, 8) : '🛞', tamano, clase: ['tierra', 'agua', 'aire'].includes(v.clase) ? v.clase : 'tierra' };
}

/**
 * Aparcar un vehículo de la ficha en el terreno (x, y) o guardarlo dentro de
 * una construcción (`en`). Si ya estaba en otro sitio (incluso en otro terreno
 * tuyo), se mueve.
 */
export function placeVehicle(world, ctx, { charId, plotId, vehiculo, x = null, y = null, en = null }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, requireHere: false });
    if (own.error) return own;
    const v = vehiculoLimpio(vehiculo);
    if (!v) return { error: 'Ese vehículo no existe.' };
    const prop = own.prop;
    let destino;
    if (en !== null && en !== undefined && en !== '') {
        const i = Math.trunc(Number(en));
        const b = building(ctx, prop.buildings?.[i]);
        if (!b) return { error: 'Esa construcción no existe.' };
        if (!prop.posiciones?.[i]) return { error: `Coloca antes ${b.label} en el terreno.` };
        const dentro = vehiculosEn(prop, i).filter((o) => o.uid !== v.uid);
        const g = puedeGuardar(b, v, dentro);
        if (!g.ok) return { error: g.motivo };
        destino = { en: i, texto: `queda guardado en ${b.icon} ${b.label}` };
    } else {
        if (v.clase === 'agua' && !own.plot.rio) return { error: 'Un barco sólo puede quedar fuera en un terreno con río (o guárdalo en una atarazana).' };
        const pos = { x: Math.trunc(Number(x)), y: Math.trunc(Number(y)) };
        const ok = validarEnTerreno(ctx, own.plot, prop, { ...pos, lado: ladoDe(v.tamano), ignorar: `v:${v.uid}` });
        if (!ok.ok) return { error: ok.motivo };
        destino = { ...pos, texto: `queda aparcado en (${pos.x + 1}, ${pos.y + 1})` };
    }
    const w = cloneWorld(world);
    // Un vehículo está en un solo sitio: se quita de donde estuviera (de este dueño).
    for (const p of Object.values(w.estate.properties)) {
        if (p.owner === charId && Array.isArray(p.vehiculos)) p.vehiculos = p.vehiculos.filter((o) => o.uid !== v.uid);
    }
    const target = w.estate.properties[plotId];
    const { texto, ...donde } = destino;
    target.vehiculos = [...(target.vehiculos ?? []), { ...v, ...donde }];
    return { world: w, result: { text: `${v.icono} ${v.nombre} ${texto}.` } };
}

/** Sacar un vehículo del terreno (vuelve a estar sólo en la ficha). */
export function removeVehicle(world, ctx, { charId, plotId, uid }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, requireHere: false });
    if (own.error) return own;
    const v = (own.prop.vehiculos ?? []).find((o) => o.uid === uid);
    if (!v) return { error: 'Ese vehículo no está en este terreno.' };
    const w = cloneWorld(world);
    w.estate.properties[plotId].vehiculos = w.estate.properties[plotId].vehiculos.filter((o) => o.uid !== uid);
    return { world: w, result: { text: `${v.icono} ${v.nombre} sale del terreno.` } };
}

/** Valor de mercado: terreno + construcciones (según su calidad) + fama del negocio. Un local alquilado no vale nada. */
export function propertyValue(ctx, plotId, prop) {
    const plot = plotDef(ctx, plotId);
    if (!plot || plot.rental) return 0;
    let value = plot.price;
    (prop?.buildings ?? []).forEach((id, i) => {
        const b = building(ctx, id);
        if (b) value += b.cost * costMult(plot) * (b.effects?.valueMult ?? 0.8) * Q(prop.qualities?.[i]).value;
    });
    if (prop?.business) value += Math.min(50000, (prop.business.popularity ?? 0) * 400);
    return Math.round(value);
}

/** Terrenos y locales de un lugar con su estado (libre, tuyo, de otro). */
export function plotsAt(world, ctx, locationId, charId, { dm = false } = {}) {
    const list = [...(ctx.estate?.plots?.values() ?? []), ...(ctx.estate?.rentals?.values() ?? [])];
    return list
        .filter((p) => p.location === locationId)
        .map((plot) => {
            const prop = propertyOf(world, plot.id);
            const st = plotState(world, ctx, plot, { charId, dm });
            const free = !prop?.owner && st.estado !== 'ocupado';
            return { plot, prop, mine: prop?.owner === (charId ?? '_'), free, value: free ? askingPrice(world, ctx, plot, charId) : propertyValue(ctx, plot.id, prop), rental: Boolean(plot.rental), ...st };
        })
        .filter((x) => x.visible);
}

/** Lo que pide el vendedor a este personaje: valor × estado del terreno × regateo. */
export function askingPrice(world, ctx, plot, charId) {
    const st = plotState(world, ctx, plot, { charId });
    const h = haggleOf(world, plot.id, charId);
    return Math.round(propertyValue(ctx, plot.id, propertyOf(world, plot.id)) * stateMult(st.estado) * (1 - (h?.pct ?? 0)));
}

/** Regatear el precio de un terreno con su vendedor (una tirada por día). */
export function haggleLand(world, ctx, { charId, plotId, bonus = 0, here }) {
    const plot = plotDef(ctx, plotId);
    if (!plot || plot.rental) return { error: 'Ese terreno no existe.' };
    if (here !== undefined && here !== null && here !== plot.location) return { error: 'Para regatear hay que estar allí.' };
    const st = plotState(world, ctx, plot, { charId });
    if (!st.comprable) return { error: st.motivo ?? 'Ese terreno no está a la venta.' };
    const prev = haggleOf(world, plotId, charId);
    if (prev?.day === world.day) return { error: 'Ya regateaste hoy por este terreno. Vuelve mañana.' };
    const r = haggleRoll(world, plot, charId, bonus);
    const w = cloneWorld(world);
    w.estate.regateos ??= {};
    // Lo conseguido no empeora un buen trato anterior salvo que se ofenda.
    const pct = r.pct < 0 ? r.pct : Math.max(r.pct, prev?.pct ?? 0);
    w.estate.regateos[`${plotId}|${charId ?? '_'}`] = { day: w.day, pct };
    return { world: w, result: { text: `🎲 ${r.d20} + ${r.total - r.d20} = ${r.total} contra CD ${r.cd}. ${r.text}`, ...r } };
}

/** DM: abre o cierra un piso, o da por cumplida su condición. */
export function setFloorLand(world, { floor, abierto = undefined, cumplida = undefined }) {
    const w = cloneWorld(world);
    w.estate ??= { properties: {} };
    w.estate.pisos ??= {};
    const cur = { ...(w.estate.pisos[floor] ?? {}) };
    if (abierto !== undefined) { if (abierto === null) delete cur.abierto; else cur.abierto = Boolean(abierto); }
    if (cumplida !== undefined) cur.cumplida = Boolean(cumplida);
    w.estate.pisos[floor] = cur;
    return { world: w };
}

/** DM: cambia el estado de un terreno (o lo devuelve al de por defecto con null). */
export function setPlotLandState(world, { plotId, estado }) {
    const w = cloneWorld(world);
    w.estate ??= { properties: {} };
    w.estate.terrenos ??= {};
    if (!estado) delete w.estate.terrenos[plotId];
    else w.estate.terrenos[plotId] = { estado };
    return { world: w };
}

/** Propiedades (y locales alquilados) del personaje, en cualquier lugar. */
export function propertiesOf(world, ctx, charId) {
    return Object.entries(estateOf(world))
        .filter(([, p]) => p.owner === (charId ?? '_'))
        .map(([plotId, prop]) => {
            const plot = plotDef(ctx, plotId);
            return plot ? { plot, prop, value: propertyValue(ctx, plotId, prop), effects: effectsOf(ctx, prop, plot), used: usedParcelas(ctx, prop), danger: effectiveDanger(ctx, plot, prop, world) } : null;
        })
        .filter(Boolean);
}

function mustOwnHere(world, ctx, { charId, plotId, here, requireHere = true }) {
    const plot = plotDef(ctx, plotId);
    if (!plot) return { error: 'Ese terreno no existe.' };
    const prop = propertyOf(world, plotId);
    if (prop?.owner !== (charId ?? '_')) return { error: 'Esa propiedad no es tuya.' };
    if (requireHere && here !== undefined && here !== null && here !== plot.location) return { error: `Tienes que estar en ${ctx.location(plot.location)?.name ?? 'el lugar'} para hacer eso.` };
    return { plot, prop };
}

// ─────────────────────────── comprar, alquilar y vender ───────────────────────────

export function buyPlot(world, ctx, { charId, plotId, character, here }) {
    const plot = plotDef(ctx, plotId);
    if (!plot) return { error: 'Ese terreno no existe.' };
    if (plot.rental) return { error: 'Ese local no se vende: se alquila.' };
    if (here !== undefined && here !== null && here !== plot.location) return { error: 'Para comprar un terreno hay que verlo en persona.' };
    if (propertyOf(world, plotId)?.owner) return { error: 'Ese terreno ya tiene dueño.' };
    const st = plotState(world, ctx, plot, { charId });
    if (!st.comprable) return { error: st.ocupadoPor ? `Ya es de: ${st.ocupadoPor}.` : st.motivo ?? 'Ese terreno no está a la venta.' };
    const price = askingPrice(world, ctx, plot, charId);
    const paid = payFrom(character, price);
    if (paid.error) return paid;
    const w = cloneWorld(world);
    const props = ensureEstate(w);
    const prev = props[plotId] ?? {};
    const esp = plot.especial && !prev.buildings?.length ? ESPECIALES[plot.especial] : null;
    props[plotId] = {
        ...prev, owner: charId ?? '_', boughtDay: w.day, paid: price, buildings: prev.buildings ?? [], qualities: prev.qualities ?? [], works: null, business: null, granero: {},
        // Estructura que ya estaba (ruinas, castillo abandonado…): se repara en vez de construirse de cero.
        ruinas: prev.ruinas ?? (esp && building(ctx, esp.edificio) ? [{ especial: plot.especial, buildingId: esp.edificio, label: esp.label }] : []),
    };
    if (w.estate.regateos) delete w.estate.regateos[`${plotId}|${charId ?? '_'}`];
    ensureBolsa(w, charId);
    bumpRenown(w, charId, regionOfLocation(ctx, plot.location), 3);
    return { world: w, character: paid.character, result: { text: `Ahora eres dueño de «${plot.name}» (${formatCp(price)}).` } };
}

/** Alquilar un local: se paga el primer día al firmar; el resto, cada día desde la bolsa. */
export function rentLocal(world, ctx, { charId, plotId, character, here }) {
    const plot = plotDef(ctx, plotId);
    if (!plot?.rental) return { error: 'Ese local no existe.' };
    if (here !== undefined && here !== null && here !== plot.location) return { error: 'Para alquilar un local hay que verlo en persona.' };
    if (propertyOf(world, plotId)?.owner) return { error: 'Ese local ya está alquilado.' };
    const paid = payFrom(character, plot.rentCp);
    if (paid.error) return paid;
    const w = cloneWorld(world);
    const props = ensureEstate(w);
    props[plotId] = { owner: charId ?? '_', rental: true, rentCp: plot.rentCp, rentOwed: 0, boughtDay: w.day, paidUntil: w.day, buildings: [], qualities: [], works: null, business: null };
    ensureBolsa(w, charId);
    return { world: w, character: paid.character, result: { text: `Alquilas «${plot.name}» por ${formatCp(plot.rentCp)} al día. Ya puedes abrir tu negocio.` } };
}

/** Devuelve la mercancía del negocio a la ficha (muta `next`). */
function returnStock(ctx, next, biz) {
    let c = next;
    for (const [key, s] of Object.entries(biz?.stock ?? {})) {
        if (!(s.qty > 0)) continue;
        if (s.own) devolverPropio(c, s.item, s.qty);
        else {
            const item = ctx.item(key);
            if (item) c = grantItem(c, item, s.qty);
        }
    }
    return c;
}

/** Dejar el local alquilado: hay que estar al día con la renta y recoger la mercancía. */
export function leaveRental(world, ctx, { charId, plotId, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (!own.prop.rental) return { error: 'Eso no es un local alquilado.' };
    if (Object.values(world.staff ?? {}).some((s) => s.status === 'active' && s.assignment === plotId)) return { error: 'Primero reasigna o despide a los empleados que trabajan aquí.' };
    const w = cloneWorld(world);
    const owed = own.prop.rentOwed ?? 0;
    if (owed > 0 && !cobrar(w, charId, owed)) return { error: `Debes ${formatCp(owed)} de renta y la bolsa no alcanza.` };
    const next = returnStock(ctx, structuredClone(character), own.prop.business);
    archivarPeriodo(w, charId, own.prop.business);
    delete w.estate.properties[plotId];
    return { world: w, character: next, result: { text: `Dejas «${own.plot.name}».${owed ? ` Se pagaron ${formatCp(owed)} de renta atrasada.` : ''}` } };
}

/** Vender: recuperas el 80 % del valor. Antes hay que despedir o reasignar a quien trabaje ahí. */
export function sellPlot(world, ctx, { charId, plotId, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (own.prop.rental) return leaveRental(world, ctx, { charId, plotId, character, here });
    if (Object.values(world.staff ?? {}).some((s) => s.status === 'active' && s.assignment === plotId)) return { error: 'Primero reasigna o despide a los empleados que trabajan aquí.' };
    if (own.prop.works) return { error: 'Hay una obra en marcha: espera a que termine.' };
    const amount = Math.round(propertyValue(ctx, plotId, own.prop) * SELL_BACK);
    let next = structuredClone(character);
    next.equipment.coins = receiveCoins(next.equipment.coins, amount);
    // La mercancía que quedaba en el negocio y lo del granero vuelven a tu inventario.
    next = returnStock(ctx, next, own.prop.business);
    for (const [crop, n] of Object.entries(own.prop.granero ?? {})) if (n > 0) next.equipment.items.push(itemMaterial('agricultura', crop, 'comun', n));
    // Y también los muebles que tenías colocados y lo que guardaban (domain/shop/furniture.js).
    next = returnHome(ctx, next, own.prop, plotId);
    const w = cloneWorld(world);
    const props = ensureEstate(w);
    archivarPeriodo(w, charId, own.prop.business);
    // Lo construido se queda en el terreno (el próximo comprador lo paga en el precio).
    props[plotId] = { owner: null, buildings: own.prop.buildings, qualities: own.prop.qualities ?? [], posiciones: own.prop.posiciones ?? [], ruinas: own.prop.ruinas ?? [], works: null, business: null };
    return { world: w, character: next, result: { text: `Vendes «${own.plot.name}» por ${formatCp(amount)}.` } };
}

// ─────────────────────────── obras ───────────────────────────

/** Calidad de una obra: materiales (−1…2), constructor (0…1) y peligro que queda (0…3). PROPUESTA. */
export function qualityOf({ puntos = 0, builderSkill = 0, danger = 0 }) {
    const q = puntos * 0.5 + builderSkill - danger * 0.4;
    return q < -0.6 ? 'precaria' : q < 0.3 ? 'comun' : q < 0.9 ? 'buena' : 'excelente';
}

const buildersOf = (world, plotId) => Object.values(world.staff ?? {}).filter((s) => s.status === 'active' && s.role === 'constructor' && s.assignment === plotId);

/**
 * Presupuesto de una obra (sin hacer nada). orden: 'comun' | 'mejor' (qué materiales gastar primero).
 * → { building, cost, plan, total, days, quality, free, error? }
 */
export function quoteWorks(world, ctx, { charId, plotId, buildingId, character, orden = 'comun', repair = null, pos = null }) {
    const plot = plotDef(ctx, plotId);
    const prop = propertyOf(world, plotId);
    if (repair !== null && repair !== undefined) return quoteRepair(world, ctx, { charId, plot, prop, index: Number(repair), character, orden });
    const b = building(ctx, buildingId);
    if (!plot || !b) return { error: 'Esa construcción no existe.' };
    if (plot.rental) return { error: 'En un local alquilado no se puede construir.' };
    if (prop?.owner !== (charId ?? '_')) return { error: 'Esa propiedad no es tuya.' };
    const cfg = negocioCfg(ctx);
    const built = prop.buildings ?? [];
    const count = built.filter((x) => x === buildingId).length;
    const free = plot.parcelas - usedParcelas(ctx, prop);
    let error = null;
    if (prop.works) error = 'Ya hay una obra en marcha.';
    else if (count >= (b.max ?? 1)) error = b.max > 1 ? `Ya tienes ${count} (máximo ${b.max} por terreno).` : 'Ya está construido.';
    // 2.60: el puente sólo se construye en un terreno con río.
    else if (b.needsPlot && !plot[b.needsPlot]) error = b.needsPlot === 'rio' ? 'Este terreno no tiene río que cruzar.' : 'Este terreno no sirve para eso.';
    else if ((b.requires ?? []).some((r) => !built.includes(r))) error = `Antes necesitas: ${(b.requires ?? []).filter((r) => !built.includes(r)).map((r) => building(ctx, r)?.label ?? r).join(', ')}.`;
    // 2.74: con tamaño, lo que manda es la cuadrícula; sin tamaño (Homebrew viejo), las parcelas.
    else if (!ocupaCasillas(b) && (b.parcelas ?? 1) > free) error = `No cabe: ocupa ${b.parcelas} parcela${b.parcelas === 1 ? '' : 's'} y te queda${free === 1 ? '' : 'n'} ${Math.max(0, free)} de ${plot.parcelas}.`;
    else if (b.maestria && !construccionRango(character, b.maestria)) error = `Una construcción ${nombreTamano(b.tamano).toLowerCase()} así pide ser ${RANGOS[b.maestria].nombre} en Construcción, o ser el DM.`;
    let sitio = null;
    if (!error && ocupaCasillas(b)) {
        const lado = ladoDe(b.tamano);
        if (pos && Number.isInteger(Number(pos.x)) && Number.isInteger(Number(pos.y))) {
            const p = { x: Math.trunc(Number(pos.x)), y: Math.trunc(Number(pos.y)) };
            const v = validarEnTerreno(ctx, plot, prop, { ...p, lado });
            if (v.ok) sitio = p;
            else error = v.motivo;
        } else {
            sitio = primerSitio(lado, elementosTerreno(ctx, prop), ladoTerreno(plot));
            if (!sitio) error = `No queda sitio para algo ${nombreTamano(b.tamano).toLowerCase()} (${lado}×${lado}) con una casilla libre alrededor. Retira o mueve algo en la cuadrícula.`;
        }
    }
    const plan = planObra(character, b.materials ?? [], { orden, recargo: cfg.recargoMateriales, costMult: costMult(plot) });
    const cost = Math.round(b.cost * costMult(plot));
    const builders = buildersOf(world, plotId);
    const skill = builders.reduce((acc, s) => Math.max(acc, s.skill), 0);
    // El peligro alarga la obra; un constructor hábil la mejora (calidad) y trabaja en ella cada día.
    const speed = 0; // 2.76: los constructores ya no acortan la obra al empezar: trabajan en ella cada día
    const danger = effectiveDanger(ctx, plot, prop, world);
    const argamasa = conArgamasa(plan, character, orden);
    const days = Math.max(1, Math.round(b.days * (1 + 0.25 * danger) * (1 - speed) * (argamasa ? 1 - CONS.argamasaObra.reduce : 1)));
    const quality = qualityOf({ puntos: plan.puntos, builderSkill: skill, danger });
    return { building: b, cost, plan, total: cost + plan.compraCp, days, quality, danger, free, builders: builders.length, argamasa, pos: sitio, error };
}

/** 2.55: si hay 10 baldes de argamasa en el Acopio de obra, se gastan y la obra dura menos (muta `plan`). */
function conArgamasa(plan, character, orden) {
    const linea = lineaArgamasa(character, orden);
    if (linea) plan.lineas.push(linea);
    return Boolean(linea);
}

/**
 * 2.55 · Oficio de Construcción: una jornada de trabajo del dueño en su obra
 * (la tirada ya se hizo en el oficio). Los límites se comprueban otra vez aquí
 * (domain/oficios/construccion/obras.js). → { world, result } o { error }
 */
export function workOnWorks(world, ctx, { charId, plotId, quitar = 0, exito = false }) {
    const prop = propertyOf(world, plotId);
    if (!prop || prop.owner !== (charId ?? '_')) return { error: 'Esa obra no es tuya.' };
    if (!prop.works) return { error: 'Ya no hay obra en marcha ahí.' };
    const w = cloneWorld(world);
    const r = aplicarTrabajo(w.estate.properties[plotId].works, { quitar, exito, dia: w.day, pjId: charId });
    w.estate.properties[plotId].works = r.works;
    const label = building(ctx, r.works.buildingId)?.label ?? 'la obra';
    return {
        world: w,
        result: {
            quitados: r.quitados, subio: r.subio, ends: r.works.ends, quality: r.works.quality,
            text: `${label}: ${r.quitados ? `termina el día ${r.works.ends}` : 'sigue igual de días'}${r.subio ? `; sube a calidad ${Q(r.works.quality).label.toLowerCase()}` : ''}.`,
        },
    };
}

/**
 * 2.57 · Presupuesto de mejorar (subir de nivel) la construcción `index` de
 * un terreno propio. → { building, cost, total, days, nivel, plan, error? }
 */
export function quoteUpgrade(world, ctx, { charId, plotId, index, character }) {
    const plot = plotDef(ctx, plotId);
    const prop = propertyOf(world, plotId);
    const i = Math.trunc(Number(index));
    const id = prop?.buildings?.[i];
    const b = id ? building(ctx, id) : null;
    if (!plot || !b) return { error: 'Esa construcción no existe.' };
    if (prop.owner !== (charId ?? '_')) return { error: 'Esa propiedad no es tuya.' };
    const mej = efectoTerreno(id);
    const actual = nivelDe(prop.niveles?.[i]);
    const nivel = actual + 1;
    let error = null;
    if (!mej) error = `${b.label} no se puede mejorar.`;
    else if (actual >= MEJ.max) error = `Ya está en el nivel ${MEJ.max}.`;
    else if (prop.works) error = 'Ya hay una obra en marcha.';
    else error = motivoRango(character, nivel, { dm: character?.settings?.personajeDm === true && !character?.campaign?.id }) || null;
    const builders = buildersOf(world, plotId);
    const danger = effectiveDanger(ctx, plot, prop, world);
    const cost = costeMejora(Math.round(b.cost * costMult(plot)), Math.min(nivel, MEJ.max));
    const days = Math.max(1, Math.round(diasMejora(b.days) * (1 + 0.25 * danger))); // 2.76: los constructores trabajan cada día
    return {
        building: { ...b, label: `Mejorar: ${b.label} a nivel ${nivel}`, description: mej ? `Cada nivel: ${mej.texto}.` : b.description },
        cost, total: cost, days, nivel, actual, plan: { lineas: [], compraCp: 0, puntos: 0 }, quality: prop.qualities?.[i] ?? 'comun', danger, builders: builders.length, error,
    };
}

export function startUpgrade(world, ctx, { charId, plotId, index, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    const q = quoteUpgrade(world, ctx, { charId, plotId, index, character });
    if (q.error) return { error: q.error };
    const paid = payFrom(character, q.total);
    if (paid.error) return paid;
    const w = cloneWorld(world);
    const i = Math.trunc(Number(index));
    w.estate.properties[plotId].works = { buildingId: own.prop.buildings[i], start: w.day, ends: w.day + q.days, quality: q.quality, mejora: i, nivel: q.nivel };
    return { world: w, character: paid.character, result: { text: `Empieza la mejora: ${q.building.label.replace(/^Mejorar: /, '')}. Terminará en ${q.days} día${q.days === 1 ? '' : 's'}.` } };
}

/** Presupuesto de reparar una estructura que ya estaba en el terreno. */
function quoteRepair(world, ctx, { charId, plot, prop, index, character, orden }) {
    const ruin = prop?.ruinas?.[index];
    if (!plot || !ruin) return { error: 'No hay nada que reparar ahí.' };
    if (prop.owner !== (charId ?? '_')) return { error: 'Esa propiedad no es tuya.' };
    const b = building(ctx, ruin.buildingId);
    const esp = ESPECIALES[ruin.especial] ?? { reparar: 0.5, dias: 0.6, materiales: 0.5, tarea: '' };
    if (!b) return { error: 'Esa construcción no existe.' };
    const cfg = negocioCfg(ctx);
    const materials = (b.materials ?? []).map((m) => ({ ...m, n: Math.max(1, Math.ceil(m.n * esp.materiales)) }));
    const plan = planObra(character, materials, { orden, recargo: cfg.recargoMateriales, costMult: costMult(plot) });
    const builders = buildersOf(world, plot.id);
    const skill = builders.reduce((acc, x) => Math.max(acc, x.skill), 0);
    const danger = effectiveDanger(ctx, plot, prop, world);
    const cost = Math.round(b.cost * costMult(plot) * esp.reparar);
    const argamasa = conArgamasa(plan, character, orden);
    const days = Math.max(1, Math.round(b.days * esp.dias * (1 + 0.25 * danger) * (1 - (builders.length ? 0.3 + skill * 0.2 : 0)) * (argamasa ? 1 - CONS.argamasaObra.reduce : 1)));
    return {
        building: { ...b, label: `Reparar: ${ruin.label} → ${b.label}`, description: `${esp.tarea}. Queda como ${b.icon ?? ''} ${b.label}.` },
        cost, plan, total: cost + plan.compraCp, days, quality: qualityOf({ puntos: plan.puntos, builderSkill: skill, danger }), danger, free: plot.parcelas - usedParcelas(ctx, prop),
        builders: builders.length, repair: index, error: prop.works ? 'Ya hay una obra en marcha.' : null,
    };
}

export function startWorks(world, ctx, { charId, plotId, buildingId, character, here, orden = 'comun', repair = null, pos = null }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (repair === null && !building(ctx, buildingId)) return { error: 'Esa construcción no existe.' };
    const q = quoteWorks(world, ctx, { charId, plotId, buildingId, character, orden, repair, pos });
    if (q.error) return { error: q.error };
    const paid = payFrom(character, q.total);
    if (paid.error) return paid;
    const next = paid.character;
    next.oficios = next.oficios ? structuredClone(next.oficios) : next.oficios;
    gastarObra(next, q.plan);
    const w = cloneWorld(world);
    const target = q.repair !== undefined ? own.prop.ruinas[q.repair].buildingId : buildingId;
    w.estate.properties[plotId].works = { buildingId: target, start: w.day, ends: w.day + q.days, quality: q.quality, ...(q.repair !== undefined ? { repair: q.repair } : {}), ...(q.pos ? { pos: q.pos } : {}) };
    const compra = q.plan.compraCp ? ` (${formatCp(q.plan.compraCp)} en materiales que te faltaban)` : '';
    return { world: w, character: next, result: { text: `Empieza la obra: ${q.building.label}. Terminará en ${q.days} día${q.days === 1 ? '' : 's'}; calidad prevista: ${Q(q.quality).label.toLowerCase()}${compra}.` } };
}

// ─────────────────────────── negocio ───────────────────────────

export function openBusiness(world, ctx, { charId, plotId, name, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (!effectsOf(ctx, own.prop, own.plot).business) return { error: 'Necesitas construir un local comercial (o una posada), o alquilar un local.' };
    if (own.prop.business) return { error: 'Ya tienes un negocio aquí.' };
    const clean = String(name ?? '').trim().slice(0, 60) || `Negocio de ${own.plot.name}`;
    const w = cloneWorld(world);
    w.estate.properties[plotId].business = { name: clean, popularity: 5, stock: {}, pendiente: {}, periodo: { desde: w.day, ventas: 0, costo: 0, salarios: 0, renta: 0, mantenimiento: 0 }, log: [] };
    ensureBolsa(w, charId);
    return { world: w, result: { text: `Abre sus puertas «${clean}». Sus ganancias van a tu bolsa de negocios.` } };
}

/** Precio de referencia de un producto del catálogo en la región (base + su fama). */
export function referencePrice(world, ctx, itemId, regionId) {
    const item = ctx.item(itemId);
    if (!item) return 0;
    const pop = productPopularity(world, itemId, regionId);
    return Math.round(item.price * (1 + Math.max(0, pop - 10) / 300));
}

/** Lo que cuesta reponer una unidad del catálogo (precio de mayorista). */
export const restockCost = (ctx, itemId) => Math.round((ctx.item(itemId)?.price ?? 0) * negocioCfg(ctx).mayorista);

function slotCheck(ctx, own, key) {
    const slots = effectsOf(ctx, own.prop, own.plot).slots;
    const stock = own.prop.business.stock;
    if (!stock[key] && Object.keys(stock).length >= slots) return { error: `No caben más productos distintos (${slots}). Construye un almacén o retira alguno.` };
    return null;
}

/** Llevar productos del catálogo del inventario al negocio. */
export function depositStock(world, ctx, { charId, plotId, itemId, qty = 1, price = null, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (!own.prop.business) return { error: 'Primero abre el negocio.' };
    const item = ctx.item(itemId);
    const n = Math.max(1, Math.trunc(Number(qty) || 1));
    if (!item || ownedUnits(character, item) < n) return { error: 'No tienes eso en el inventario.' };
    const full = slotCheck(ctx, own, itemId);
    if (full) return full;
    const taken = takeItem(character, item, n);
    if (taken.error) return taken;
    const w = cloneWorld(world);
    const s = (w.estate.properties[plotId].business.stock[itemId] ??= { qty: 0, price: null });
    s.qty += n;
    if (price !== null && price !== undefined && price !== '') s.price = Math.max(1, Math.round(Number(price)));
    s.price ??= referencePrice(world, ctx, itemId, regionOfLocation(ctx, own.plot.location));
    return { world: w, character: taken.character, result: { text: `Dejas ${n} × ${item.name} a la venta.` } };
}

/**
 * Llevar productos PROPIOS (de los Oficios o de la Forja) al negocio.
 * key: la de propiosDe() («inv:3», «bolsa:mineria:hierro|fina»).
 */
export function depositOwn(world, ctx, { charId, plotId, key, qty = 1, price = null, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (!own.prop.business) return { error: 'Primero abre el negocio.' };
    const next = structuredClone(character);
    const got = sacarPropio(next, String(key ?? ''), qty);
    if (got.error) return got;
    const full = slotCheck(ctx, own, got.stockKey);
    if (full) return full;
    const w = cloneWorld(world);
    const s = (w.estate.properties[plotId].business.stock[got.stockKey] ??= { qty: 0, price: null, own: true, item: got.item, refCp: got.valueCp });
    s.qty += got.n;
    if (price !== null && price !== undefined && price !== '') s.price = Math.max(1, Math.round(Number(price)));
    s.price ??= got.valueCp;
    return { world: w, character: next, result: { text: `Dejas ${got.n} × ${got.item.name} a la venta. Es tuyo: no cuesta reponerlo.` } };
}

/** Nombre de una fila del stock. */
export const stockName = (ctx, key, s) => (s?.own ? s.item?.name : ctx.item(key)?.name) ?? key;

export function setStockPrice(world, ctx, { charId, plotId, itemId, price }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, requireHere: false });
    if (own.error) return own;
    if (!own.prop.business?.stock?.[itemId]) return { error: 'Ese producto no está a la venta.' };
    const w = cloneWorld(world);
    w.estate.properties[plotId].business.stock[itemId].price = Math.max(1, Math.round(Number(price) || 1));
    return { world: w };
}

/** Recoger mercancía (o quitar de la lista un producto agotado). */
export function withdrawStock(world, ctx, { charId, plotId, itemId, qty = null, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    const s = own.prop.business?.stock?.[itemId];
    if (!s) return { error: 'Ese producto no está a la venta.' };
    const item = s.own ? s.item : ctx.item(itemId);
    if (!item) return { error: 'Ese producto no está a la venta.' };
    const w = cloneWorld(world);
    const biz = w.estate.properties[plotId].business;
    if (!(s.qty > 0)) {
        delete biz.stock[itemId];
        if (biz.pendiente) delete biz.pendiente[itemId];
        return { world: w, character, result: { text: `Quitas ${item.name} de la lista.` } };
    }
    const n = Math.min(s.qty, Math.max(1, Math.trunc(Number(qty ?? s.qty))));
    biz.stock[itemId].qty -= n;
    if (biz.stock[itemId].qty <= 0) {
        delete biz.stock[itemId];
        if (biz.pendiente) delete biz.pendiente[itemId];
    }
    let next;
    if (s.own) {
        next = structuredClone(character);
        devolverPropio(next, s.item, n);
    } else next = grantItem(character, item, n);
    return { world: w, character: next, result: { text: `Recoges ${n} × ${item.name}.` } };
}

/** Promoción pagada: sube la fama del negocio y de lo que vende en la región. */
export function promote(world, ctx, { charId, plotId, amount, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    if (!own.prop.business) return { error: 'Primero abre el negocio.' };
    const cost = Math.max(100, Math.round(Number(amount) || 0));
    const paid = payFrom(character, cost);
    if (paid.error) return paid;
    const w = cloneWorld(world);
    const biz = w.estate.properties[plotId].business;
    const region = regionOfLocation(ctx, own.plot.location);
    const gain = Math.min(15, Math.sqrt(cost / 100) * 2);
    biz.popularity = Math.min(100, (biz.popularity ?? 0) + gain);
    for (const itemId of Object.keys(biz.stock)) bumpProduct(w, itemId, region, gain / 2);
    biz.log = [{ day: w.day, text: `Promoción (${formatCp(cost)}): +${gain.toFixed(1)} de popularidad` }, ...(biz.log ?? [])].slice(0, LOG_LIMIT);
    return { world: w, character: paid.character, result: { text: `Pregoneros, carteles y muestras gratis: el negocio gana ${gain.toFixed(1)} de popularidad.` } };
}

// ─────────────────────────── granero y forja ───────────────────────────

/** Recoger la cosecha: a tu inventario o, si hay negocio, directamente a la venta. */
export function collectProduce(world, ctx, { charId, plotId, toStock = false, character, here }) {
    const own = mustOwnHere(world, ctx, { charId, plotId, here });
    if (own.error) return own;
    const crops = Object.entries(own.prop.granero ?? {}).filter(([, n]) => n > 0);
    if (!crops.length) return { error: 'El granero está vacío.' };
    const w = cloneWorld(world);
    const prop = w.estate.properties[plotId];
    const total = crops.reduce((t, [, n]) => t + n, 0);
    if (toStock) {
        if (!prop.business) return { error: 'Aquí no hay negocio abierto.' };
        const slots = effectsOf(ctx, prop, own.plot).slots;
        for (const [crop, n] of crops) {
            const item = itemMaterial('agricultura', crop, 'comun', 1);
            const key = `own:${item.ref}`;
            if (!prop.business.stock[key] && Object.keys(prop.business.stock).length >= slots) return { error: `No caben más productos distintos (${slots}).` };
            const refCp = Math.max(1, Math.round(OFICIO_DEFS.agricultura.valorCp(crop, 'comun')));
            const s = (prop.business.stock[key] ??= { qty: 0, price: refCp, own: true, item, refCp });
            s.qty += n;
        }
        prop.granero = {};
        return { world: w, character, result: { text: `Llevas ${total} uds. de la cosecha a «${prop.business.name}».` } };
    }
    const next = structuredClone(character);
    for (const [crop, n] of crops) devolverPropio(next, itemMaterial('agricultura', crop, 'comun', 1), n);
    prop.granero = {};
    return { world: w, character: next, result: { text: `Recoges la cosecha: ${crops.map(([c, n]) => `${n} × ${nombreRecurso('agricultura', c)}`).join(', ')}.` } };
}

/** ¿Tiene el personaje una forja construida en alguna propiedad? */
export const hasForge = (world, ctx, charId) => propertiesOf(world, ctx, charId).some((p) => p.effects.forge);

/** Usar la forja construida como «tu forja» del oficio de la Forja (gratis: ya la pagaste al construirla). */
export function installForge(world, ctx, { charId, character }) {
    if (!character) return { error: 'Elige un personaje.' };
    if (!hasForge(world, ctx, charId)) return { error: 'Primero construye una 🔥 Forja en uno de tus terrenos.' };
    const c = structuredClone(character);
    c.oficios ??= {};
    c.oficios.estado = { ...(c.oficios.estado ?? {}) };
    const f = forjaDe(c);
    if (f.taller.montado) return { error: 'Ya tienes tu forja montada.' };
    f.taller.montado = true;
    c.oficios.estado.forja = f;
    return { world, character: c, result: { text: 'Tu forja queda lista: en Oficios → Forja ya puedes trabajar en ella.' } };
}

// ─────────────────────────── bolsa: informe y retiro ───────────────────────────

const negociosDe = (world, ctx, charId) => Object.entries(estateOf(world))
    .filter(([id, p]) => p.owner === (charId ?? '_') && p.business && plotDef(ctx, id))
    .map(([plotId, p]) => ({ plotId, name: p.business.name, biz: p.business }));

/** ¿Tiene una sede de gremio? (la tasa se reduce a la mitad) */
const tieneSede = (world, ctx, charId) => propertiesOf(world, ctx, charId).some((p) => p.effects.guild);

/** Informe de ganancias del periodo actual (bruta, operativa, neta) por negocio y en total. */
export function businessReport(world, ctx, charId) {
    return informeBolsa(world, ctx, charId, negociosDe(world, ctx, charId), { mitad: tieneSede(world, ctx, charId) });
}

/** Lo que falta reponer (sólo lo del catálogo) → { cp, lineas: [{ plotId, itemId, name, n, cp }] } */
export function pendingRestock(world, ctx, charId) {
    const lineas = [];
    for (const { plotId, biz } of negociosDe(world, ctx, charId)) {
        for (const [itemId, n] of Object.entries(biz.pendiente ?? {})) {
            if (!(n > 0) || !ctx.item(itemId)) continue;
            lineas.push({ plotId, itemId, name: ctx.item(itemId).name, n, cp: restockCost(ctx, itemId) * n });
        }
    }
    return { cp: lineas.reduce((t, l) => t + l.cp, 0), lineas };
}

/** Vista previa de sacar dinero: qué se paga antes y cuánto queda. */
export function withdrawPreview(world, ctx, { charId, reponer = true }) {
    const inf = businessReport(world, ctx, charId);
    const salarios = Object.values(world.staff ?? {}).filter((s) => s.owner === (charId ?? '_') && s.status === 'active' && s.owed > 0);
    const renta = Object.entries(estateOf(world)).filter(([, p]) => p.owner === (charId ?? '_') && p.rental && p.rentOwed > 0).map(([plotId, p]) => ({ plotId, owed: p.rentOwed, name: plotDef(ctx, plotId)?.name ?? plotId }));
    const restock = pendingRestock(world, ctx, charId);
    return { ...previewBolsa(world, ctx, charId, { salarios, renta, reposicion: restock.cp, reponer, informe: inf }), informe: inf, restock, reponer };
}

/**
 * Sacar dinero de la bolsa: paga lo pendiente (salarios, renta, deudas, tasa
 * del Gremio y, si `reponer`, lo vendido del catálogo), cierra el periodo y
 * entrega `amount` (o todo lo que quede) a la ficha.
 */
export function withdrawCash(world, ctx, { charId, amount = null, reponer = true, character }) {
    if (!character) return { error: 'Elige un personaje.' };
    const pv = withdrawPreview(world, ctx, { charId, reponer });
    if (pv.falta > 0) {
        const sin = reponer && pv.restock.cp ? ' Prueba sin reponer lo vendido.' : '';
        return { error: `La bolsa (${formatCp(pv.cash)}) no alcanza para pagar lo pendiente (${formatCp(pv.totalPagos)}).${sin}` };
    }
    const want = amount === null || amount === undefined || amount === '' ? pv.disponible : Math.round(Number(amount));
    if (!(want >= 0) || want > pv.disponible) return { error: `Puedes sacar hasta ${formatCp(pv.disponible)}.` };
    if (want === 0 && !pv.totalPagos) return { error: 'No hay nada que sacar ni que pagar.' };
    const w = cloneWorld(world);
    const b = ensureBolsa(w, charId);
    b.cash -= pv.totalPagos;
    for (const s of Object.values(w.staff ?? {})) {
        if (s.owner !== (charId ?? '_') || s.status !== 'active' || !(s.owed > 0)) continue;
        s.owed = 0;
        s.satisfaction = Math.min(100, (s.satisfaction ?? 50) + 5);
    }
    for (const p of Object.values(w.estate.properties)) if (p.owner === (charId ?? '_') && p.rental) p.rentOwed = 0;
    b.deuda.mantenimiento = 0;
    const negocios = negociosDe(w, ctx, charId);
    if (reponer) {
        for (const { biz } of negocios) {
            for (const [itemId, n] of Object.entries(biz.pendiente ?? {})) {
                if (!(n > 0)) continue;
                const s = (biz.stock[itemId] ??= { qty: 0, price: ctx.item(itemId)?.price ?? 1 });
                s.qty += n;
            }
            biz.pendiente = {};
        }
    }
    cerrarPeriodo(w, charId, negocios, pv.informe, want);
    b.cash -= want;
    const pagado = pv.pagos.filter((p) => p.cp > 0);
    return {
        world: w, character: want > 0 ? entregar(character, want) : character, pagos: pagado,
        result: { text: `${want > 0 ? `Sacas ${formatCp(want)} de la bolsa.` : 'Cuentas liquidadas.'}${pagado.length ? ` Antes se pagó: ${pagado.map((p) => `${p.label.toLowerCase()} (${formatCp(p.cp)})`).join(', ')}.` : ''}` },
    };
}

/** El DM fija la tasa del Gremio (%). */
export function setGuildTax(world, { pct }) {
    const n = Math.round(Number(pct));
    if (!(n >= 0 && n <= 50)) return { error: 'La tasa va de 0 a 50 %.' };
    const w = cloneWorld(world);
    w.estate ??= { properties: {} };
    w.estate.ajustes = { ...(w.estate.ajustes ?? {}), tasaPct: n };
    return { world: w, result: { text: `Tasa del Gremio: ${n} %.` } };
}
export { tasaPct, bolsaDe };

// ─────────────────────────── el día a día ───────────────────────────

/**
 * Simulación diaria de las propiedades (la llama advanceDays): terminan
 * obras, cosechan las granjas, se cobran renta y mantenimiento de la bolsa,
 * se venden productos y se llenan las habitaciones de las posadas (si hay
 * vendedor) y crecen o se desgastan las famas.
 */
export function simulateEstate(world, ctx, report) {
    const cfg = negocioCfg(ctx);
    for (const [plotId, prop] of Object.entries(world.estate?.properties ?? {})) {
        if (!prop.owner) continue;
        const plot = plotDef(ctx, plotId);
        if (!plot) continue;
        const owner = prop.owner;
        const region = regionOfLocation(ctx, plot.location);
        const rng = createRng(world.seed, 'estate', plotId, world.day);
        // Obras
        if (prop.works && prop.works.ends <= world.day && prop.works.mejora !== undefined) {
            // 2.57: termina una mejora: el edificio sube de nivel (no se añade otro).
            const i = prop.works.mejora;
            prop.niveles = Array.from({ length: (prop.buildings ?? []).length }, (_, k) => nivelDe(prop.niveles?.[k]));
            if (i >= 0 && i < prop.niveles.length) prop.niveles[i] = nivelDe(prop.works.nivel);
            report.push({ type: 'works-done', charId: owner, plotId, buildingId: prop.works.buildingId, quality: prop.qualities?.[i] ?? 'comun', nivel: prop.works.nivel });
            prop.works = null;
        }
        if (prop.works && prop.works.ends <= world.day) {
            const posiciones = posicionesDe(prop);
            // 2.74: lo nuevo queda donde se levantó la obra; lo reparado, donde estaban sus ruinas.
            const sitio = prop.works.repair !== undefined ? prop.ruinas?.[prop.works.repair]?.pos ?? null : prop.works.pos ?? null;
            if (prop.works.repair !== undefined) prop.ruinas = (prop.ruinas ?? []).filter((_, i) => i !== prop.works.repair);
            prop.buildings = [...(prop.buildings ?? []), prop.works.buildingId];
            prop.posiciones = [...posiciones, sitio ? { x: sitio.x, y: sitio.y } : null];
            prop.qualities = [...(prop.qualities ?? []), prop.works.quality ?? 'comun'];
            while (prop.qualities.length < prop.buildings.length) prop.qualities.unshift('comun');
            report.push({ type: 'works-done', charId: owner, plotId, buildingId: prop.works.buildingId, quality: prop.works.quality ?? 'comun' });
            prop.works = null;
        }
        // 2.76: los constructores contratados trabajan solos en la obra (o mejora) en marcha.
        if (prop.works) {
            const obreros = Object.values(world.staff ?? {}).filter((s) => s.status === 'active' && s.role === 'constructor' && s.assignment === plotId);
            const hechos = trabajarObrasDelDia(prop, obreros, { dia: world.day, rng: createRng(world.seed, 'obreros', plotId, world.day) });
            const quitados = hechos.reduce((t, x) => t + x.quitados, 0);
            const subio = hechos.some((x) => x.subio);
            if (quitados || subio) report.push({ type: 'works-helped', charId: owner, plotId, buildingId: prop.works.buildingId, quitados, ends: prop.works.ends, subio });
        }
        const fx = effectsOf(ctx, prop, plot);
        const biz = prop.business;
        // Renta del local alquilado
        if (prop.rental) {
            const rent = prop.rentCp ?? plot.rentCp ?? 0;
            apuntar(world, owner, biz, 'renta', rent);
            const paid = cobrarHasta(world, owner, rent + (prop.rentOwed ?? 0));
            prop.rentOwed = Math.max(0, (prop.rentOwed ?? 0) + rent - paid);
        }
        // Mantenimiento
        if (fx.upkeep > 0) {
            apuntar(world, owner, biz, 'mantenimiento', fx.upkeep);
            const paid = cobrarHasta(world, owner, fx.upkeep);
            if (paid < fx.upkeep) ensureBolsa(world, owner).deuda.mantenimiento += fx.upkeep - paid;
        }
        // Fama de la mansión o la sede
        if (fx.renown > 0) bumpRenown(world, owner, region, fx.renown);
        // Granjas
        if (fx.farms.length) {
            const farmers = Object.values(world.staff ?? {}).filter((s) => s.status === 'active' && s.role === 'granjero' && s.assignment === plotId);
            // 2.76: la jornada (8 o 12 h) cuenta; el que se cansa trabaja 4 h al día siguiente.
            const hands = manosGranja(farmers, world.day, createRng(world.seed, 'granjeros', plotId, world.day));
            const danger = Math.max(0, (plot.peligro ?? 0) + peligroPorEventos(world, ctx, region) - fx.defense);
            prop.granero ??= {};
            let stored = Object.values(prop.granero).reduce((t, n) => t + n, 0);
            fx.farms.forEach((f, i) => {
                const crops = f.crops ?? ['trigo'];
                const crop = crops[(world.day + i) % crops.length];
                const n = Math.max(0, Math.round(f.perDay * f.factor * hands * (1 + fx.farmBonus) * (1 - 0.2 * danger) * rng.range(0.7, 1.3)));
                const fits = Math.max(0, Math.min(n, cfg.graneroMax - stored));
                if (fits > 0) { prop.granero[crop] = (prop.granero[crop] ?? 0) + fits; stored += fits; }
            });
        }
        if (!biz) continue;
        periodoDe(biz, world.day);
        biz.pendiente ??= {};
        biz.popularity = Math.max(0, Math.min(100, (biz.popularity ?? 0) * 0.995 + fx.popularity));
        // El casero cierra el local si la renta lleva una semana sin pagarse.
        const closed = prop.rental && (prop.rentOwed ?? 0) >= (prop.rentCp ?? 0) * cfg.rentaMaxDias;
        const sellers = closed ? [] : Object.values(world.staff ?? {}).filter((s) => s.status === 'active' && s.role === 'vendedor' && s.assignment === plotId && !(s.sickUntil >= world.day));
        let revenue = 0;
        if (sellers.length) {
            const skill = Math.max(...sellers.map((s) => s.skill));
            const fame = renown(world, owner, region);
            for (const [key, s] of Object.entries(biz.stock)) {
                if (!(s.qty > 0)) continue;
                const catalog = s.own ? null : ctx.item(key);
                if (!s.own && !catalog) continue;
                const ref = Math.max(1, s.own ? s.refCp ?? s.price : referencePrice(world, ctx, key, region));
                const elasticity = Math.pow(ref / Math.max(1, s.price), 1.8); // caro → se vende menos
                const expected = 0.35 * demandMult(productPopularity(world, key, region)) * demandMult(biz.popularity) * (0.6 + skill * 0.8) * (1 + fame / 200) * elasticity * Math.min(3, Math.sqrt(s.qty));
                const sold = Math.min(s.qty, rng.poisson(expected));
                if (sold > 0) {
                    s.qty -= sold;
                    revenue += sold * s.price;
                    bumpProduct(world, key, region, sold * 0.8);
                    if (!s.own) {
                        // Lo del catálogo cuesta reponerlo (se paga al liquidar).
                        apuntar(world, owner, biz, 'costo', sold * restockCost(ctx, key));
                        biz.pendiente[key] = (biz.pendiente[key] ?? 0) + sold;
                    }
                }
            }
            // Posada: habitaciones ocupadas según la fama del negocio.
            if (fx.inn) {
                const occupancy = Math.min(0.95, (0.15 + biz.popularity / 120) * (1 + fame / 200));
                const nights = rng.poisson(fx.inn.rooms * occupancy);
                revenue += Math.round(nights * fx.inn.nightCp * costMult(plot));
            }
            if (revenue > 0) {
                biz.popularity = Math.min(100, biz.popularity + Math.min(2, revenue / 5000));
                bumpRenown(world, owner, region, Math.min(1, revenue / 10000));
                biz.log = [{ day: world.day, text: `Ventas: ${formatCp(revenue)}` }, ...(biz.log ?? [])].slice(0, LOG_LIMIT);
            }
        }
        if (revenue > 0) {
            ingresar(world, owner, revenue);
            apuntar(world, owner, biz, 'ventas', revenue);
        }
        biz.lastRevenue = revenue;
        biz.closed = Boolean(closed);
    }
}

/** ¿Está el dueño en el lugar de la propiedad? (para la interfaz) */
export function isAt(ctx, plotId, here) {
    return plotDef(ctx, plotId)?.location === here;
}

/** Nombre de un material de construcción. */
export const materialName = (m) => nombreRecurso(m.oficio, m.recurso);
