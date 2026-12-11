/**
 * Lord 100 — la Torre.
 *
 * Genera, a partir de los datos compactos de `data/shop/lord100.json`, el mundo
 * de la Tienda de la Torre con los MISMOS tipos que usa el DM en Homebrew
 * (regiones y comerciantes), así que el resto del sistema (viajar, pisos,
 * economía, inventarios, campañas) no necesita nada aparte.
 *
 *   Piso N      → región `hb-l100-pN` (floor N, gran región = tramo de 5 pisos)
 *   Zona        → lugar de esa región (un bioma)
 *   Economía    → abundante / normal / escaso = unión de los biomas del piso
 *                 + criaturas del tramo; «estricta»: lo que no produce, no está
 *   Negocios    → por zona, según el bioma (no todos en todos los pisos)
 *   Especiales  → con requisito (misión, jefe…) y materiales exclusivos
 *   Gremio      → uno en cada piso (misiones, licencias y servicios; ver guildProfile)
 *
 * Zonas (AgSt 1.59): las tres de cada piso del Atlas del rediseño
 * (data/lord100/atlas.json), cada una con su bioma (que decide negocios y
 * economía) y las criaturas del piso. Los nombres de los tramos, también del Atlas.
 *
 * Todo es determinista (mismos datos → mismos ids y nombres), así que el
 * estado guardado del mercado no se rompe al recargar.
 */

import { validateContent } from './schema.js';
import tower from '../data/shop/lord100.json';
import estate from '../data/shop/estate.json';
import terrenos from '../data/alianzas/terrenos.json';
import professions from '../data/shop/professions.json';
import atlas from '../data/lord100/atlas.json';

export const LORD100 = 'lord100';
const PACK = 'lord100';
const PROF = new Map(professions.professions.map((p) => [p.id, p]));
const PORTRAITS = ['🧔', '👩', '🧓', '👨‍🦰', '👩‍🦳', '🧑‍🦱', '👱', '🧕', '👨‍🦲', '👵'];

/** Hash pequeño y estable para elegir nombres y rasgos sin azar. */
function hash(text) {
    let h = 2166136261;
    for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
}
const pick = (list, key) => list[hash(key) % list.length];
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24); // igual que los lugares Homebrew
const uniq = (list) => [...new Set(list)];

/** Tramo (gran región) de un piso, con el nombre del Atlas. */
export function realmOf(floor) {
    const realm = tower.realms.find((r) => floor >= r.from && floor <= r.to);
    if (!realm) return null;
    const t = atlas.tramos.find((x) => floor >= x.desde && floor <= x.hasta);
    return t ? { ...realm, name: t.nombre, concept: t.texto } : realm;
}

/** Ficha del Atlas de un piso (o null). */
export const floorSheet = (floor) => atlas.pisos[floor - 1] ?? null;

/** Zonas de un piso: las tres del Atlas, con su bioma y las criaturas del piso. */
export function zonesOf(floor) {
    const sheet = floorSheet(floor);
    if (!sheet || !realmOf(floor)) return [];
    const creatures = sheet.criaturas.map((c) => c.nombre);
    return sheet.zonas.map((z) => {
        const biome = tower.biomes[z.bioma] ?? tower.biomes.pradera;
        return { ...biome, biome: z.bioma, name: z.name ?? z.nombre, description: z.texto, creatures, id: slug(z.nombre) };
    });
}

/** Economía de un piso: un recurso abundante en alguna zona es abundante en el piso. */
export function floorEconomy(floor) {
    const realm = realmOf(floor);
    const zones = zonesOf(floor);
    const abundant = uniq(zones.flatMap((z) => z.abundant));
    const common = uniq([...zones.flatMap((z) => z.common), ...(realm?.monsters ?? []).map((m) => `#${m}`)]).filter((k) => !abundant.includes(k));
    const scarce = uniq(zones.flatMap((z) => z.scarce)).filter((k) => !abundant.includes(k) && !common.includes(k));
    return { abundant, common, scarce };
}

const regionRef = (floor) => `hb:${PACK}:region:l100-p${floor}`;
export const floorRegionId = (floor) => `hb-l100-p${floor}`;
export const zoneLocationId = (floor, zoneName) => `${floorRegionId(floor)}-${slug(zoneName)}`;

function regionEntry(floor) {
    const realm = realmOf(floor);
    const zones = zonesOf(floor);
    const eco = floorEconomy(floor);
    const { item } = validateContent('region', {
        name: `Piso ${floor}`,
        icon: '🏰',
        description: `${floorSheet(floor).nombre}. ${floorSheet(floor).concepto ?? ''}`.slice(0, 300),
        type: floorSheet(floor).nombre,
        group: `${realm.name} (pisos ${realm.from}–${realm.to})`,
        floor,
        strict: true,
        danger: realm.danger,
        resources: eco.abundant,
        common: eco.common,
        scarce: eco.scarce,
        locations: zones.map((z) => ({ name: z.name, icon: z.icon, description: z.description })),
    });
    return { ref: regionRef(floor), item };
}

/**
 * 2.23/2.24: los comerciantes tecnológicos (pisos de laboratorio, forja de
 * gólems, faro, observatorio) venden celdas de energía; las más grandes, más arriba.
 */
const CELDAS_DESDE = { basica: 1, mediana: 1, grande: 51, gigante: 61, nuclear: 81 };
const celdasDelPiso = (floor) => Object.entries(CELDAS_DESDE).filter(([, d]) => floor >= d).map(([id]) => ({ floor, item: `celda-${id}`, qty: id === 'nuclear' ? 1 : id === 'gigante' ? 1 : 3 }));

function merchant(floor, zone, profId, n, extra = {}) {
    const prof = PROF.get(profId);
    if (!prof) return null;
    const realm = realmOf(floor);
    const key = `${floor}|${zone.id}|${profId}|${n}`;
    const name = extra.keeper ?? `${pick(estate.names, key)} ${pick(estate.surnames, `${key}|s`)}`;
    const t = (k) => hash(`${key}|${k}`) % 11;
    const shopLabel = extra.shopName ?? `${prof.label} · ${zone.name}`;
    const { item, errors } = validateContent('mercader', {
        name,
        title: extra.title ?? prof.label,
        description: extra.description ?? `${prof.description} Piso ${floor}, ${zone.name}.`,
        portrait: extra.portrait ?? pick(PORTRAITS, key),
        race: extra.race ?? pick(realm.races, `${key}|r`),
        profession: profId,
        location: zoneLocationId(floor, zone.name),
        floor,
        requirement: extra.requirement ?? '',
        special: Boolean(extra.special),
        shopName: shopLabel,
        shopIcon: prof.icon,
        qualities: qualitiesFor(floor, profId),
        traits: { greed: t('g'), patience: t('p'), pride: t('o'), warmth: t('w'), shrewdness: t('s') },
        floorItems: [...(extra.items ?? []).map((id) => ({ floor, item: id, qty: 1 })), ...(profId === 'tecnologico' ? celdasDelPiso(floor) : [])],
    });
    if (!item) throw new Error(`Lord 100: comerciante inválido (${key}): ${errors.join(' ')}`);
    return { ref: `hb:${PACK}:mercader:l100-${floor}-${zone.id}-${profId}-${n}`, item };
}

/** Oficios que fabrican: en pisos avanzados ofrecen mejor calidad. */
const CRAFTED = new Set(['herrero', 'armero', 'flechero', 'lutier', 'carpintero', 'sastre', 'curtidor', 'joyero', 'mueblero']);

/**
 * Calidades que ofrece un comerciante según su piso: los pisos más avanzados
 * tienen artesanos mejores (fina desde el 40, obra maestra desde el 75).
 */
function qualitiesFor(floor, profId) {
    const base = PROF.get(profId)?.qualities ?? [];
    if (!CRAFTED.has(profId)) return base;
    const q = new Set(base);
    if (floor >= 40) q.add('fina');
    if (floor >= 75) q.add('obra');
    if (floor >= 40) q.delete('tosca');
    return [...q];
}

/**
 * Negocios de un piso. La zona nueva trae sus dos negocios típicos y uno
 * variable de su tipo (extras); las que ya existían en el tramo tienen uno
 * (rotando, para que cada piso sea distinto). ESENCIALES en todos los pisos:
 * comercio general, posada y Gremio. Cada tramo tiene una tienda de productos
 * regionales. Los especiales del tramo piden un requisito.
 */
function floorMerchants(floor) {
    const realm = realmOf(floor);
    const zones = zonesOf(floor);
    const out = [];
    const used = new Set();
    const add = (zone, profId, extra) => {
        const k = `${zone.id}|${profId}`;
        // Un solo comerciante general por piso; el resto, uno por zona y oficio.
        if (used.has(k) || (profId === 'general' && used.has('general'))) return;
        used.add(k);
        used.add(`prof:${profId}`);
        if (profId === 'general') used.add('general');
        const m = merchant(floor, zone, profId, 0, extra);
        if (m) out.push(m);
    };
    const newest = zones.at(-1);
    for (const p of newest.businesses.slice(0, 2)) add(newest, p);
    zones.slice(0, -1).forEach((z, i) => add(z, z.businesses[(floor + i) % z.businesses.length]));
    // 2.24: si el piso tiene un bioma tecnológico, siempre hay un comerciante tecnológico (vende las celdas).
    const tecno = zones.find((z) => z.businesses?.includes('tecnologico'));
    if (tecno) add(tecno, 'tecnologico');
    // Esenciales en TODOS los pisos: comercio general, posada (y el Gremio, aparte).
    add(zones[0], 'general');
    if (floor === realm.from || floor === realm.to || !used.has('prof:tabernero')) add(zones[0], 'tabernero', { shopName: `Posada · ${zones[0].name}` });
    // Variables: la zona nueva aporta un negocio propio de su tipo (puerto → cambista,
    // capilla → templo…), rotando entre sus opciones. Nunca uno sin sentido para la zona.
    if (newest.extras?.length) add(newest, newest.extras[floor % newest.extras.length]);
    // Productos regionales: uno por tramo, en su segundo piso.
    if (floor === Math.min(realm.to, realm.from + 1)) add(zones[0], 'regional', { shopName: `Productos de ${realm.name}` });
    for (const s of realm.specials ?? []) {
        if (realm.from + s.offset !== floor) continue;
        const zone = zones.at(-1);
        out.push(merchant(floor, zone, s.profession, 1, { shopName: s.name, title: s.name, requirement: s.requirement, special: true, items: s.items, description: `${s.name}: negocio especial del piso ${floor}. ${PROF.get(s.profession)?.description ?? ''}` }));
    }
    const oficios = oficiosMerchant(floor, zones);
    if (oficios) out.push(oficios);
    out.push(...fixedMerchants(floor, zones));
    out.push(...alienMerchants(floor, zones));
    return out.filter(Boolean);
}

/**
 * Oficios que se trabajan en un piso (según los biomas de sus zonas) y las
 * herramientas que se venden para ellos (AgSt 1.52). → { oficios, items }
 */
export function floorOficios(floor) {
    const cfg = tower.oficios ?? {};
    const oficios = uniq(zonesOf(floor).flatMap((z) => cfg.biomas?.[z.biome] ?? []));
    const items = uniq(oficios.flatMap((o) => (cfg.herramientas?.[o] ?? []).filter((t) => floor >= t.desde).flatMap((t) => t.items)));
    return { oficios: oficios.filter((o) => cfg.herramientas?.[o]), items };
}

/** Pisos cuya tienda de oficios vende un objeto (p. ej. 'herr-alquimista'). AgSt 1.86 */
const VENDE = new Map();
export function pisosQueVenden(itemId) {
    if (!VENDE.has(itemId)) {
        const out = [];
        for (let p = 1; p <= 99; p++) if (floorOficios(p).items.includes(itemId)) out.push(p);
        VENDE.set(itemId, out);
    }
    return VENDE.get(itemId);
}
/**
 * El piso más cercano que vende un objeto, mirando primero los que ya
 * alcanzaste (iguales o por debajo de `piso`). → número o null
 */
export function pisoMasCercano(itemId, piso = 1) {
    const lista = pisosQueVenden(itemId);
    const abajo = lista.filter((p) => p <= piso);
    if (abajo.length) return abajo.at(-1);
    return lista[0] ?? null;
}

/** Tienda de oficios del piso: sólo si en sus zonas se trabaja algún oficio con herramientas. */
function oficiosMerchant(floor, zones) {
    const { oficios, items } = floorOficios(floor);
    if (!items.length) return null;
    const NOMBRES = { mineria: 'minería', pesca: 'pesca', agricultura: 'agricultura', lenador: 'leña', caza: 'caza', cantera: 'cantera', recolector: 'recolección', investigador: 'investigación', alquimia: 'alquimia' };
    const m = merchant(floor, zones[0], 'oficios', 0, {
        shopName: `Suministros de oficios · Piso ${floor}`,
        description: `Herramientas para lo que se trabaja en este piso: ${oficios.map((o) => NOMBRES[o] ?? o).join(', ')}. Piso ${floor}.`,
    });
    if (!m) return null;
    // Las herramientas del piso, con existencias de tienda (no de novedad).
    m.item.floorItems = items.map((id) => ({ floor, item: id, qty: 2 }));
    return m;
}

/**
 * Comerciantes fijos (AgSt 1.59): personajes con nombre que viven en un piso
 * y una zona concretos y no se mueven de allí (p. ej. Elsa Pato, piso 3).
 */
function fixedMerchants(floor, zones) {
    return (tower.fijos?.comerciantes ?? [])
        .filter((f) => f.floor === floor)
        .map((f) => {
            const zone = zones[Math.min(zones.length - 1, f.zone ?? 0)];
            const m = merchant(floor, zone, f.profession, 'fijo', {
                keeper: f.keeper, race: f.race, portrait: f.portrait, shopName: f.shopName, title: f.title, description: f.description,
            });
            return m ? { ...m, ref: `hb:${PACK}:mercader:l100-${floor}-${slug(f.keeper)}` } : null;
        })
        .filter(Boolean);
}

/** Jefe del Gremio de un piso, si tiene uno con nombre (y deja el día a día al encargado). */
export const guildHead = (floor) => tower.fijos?.jefesGremio?.[String(floor)] ?? null;

/** Piso a partir del cual aparecen comerciantes aliens (nunca antes). */
export const ALIEN_MIN_FLOOR = tower.aliens?.minFloor ?? 50;

/**
 * Comerciantes aliens (AgSt 1.32): especies recién descubiertas que sólo
 * comercian en los pisos altos de la Torre. Venden su equipo exclusivo
 * (por id) además de lo propio de su oficio.
 */
function alienMerchants(floor, zones) {
    return (tower.aliens?.merchants ?? [])
        .filter((a) => a.floor === floor)
        .map((a) => {
            if (a.floor < ALIEN_MIN_FLOOR) throw new Error(`Lord 100: comerciante alien «${a.name}» por debajo del piso ${ALIEN_MIN_FLOOR}.`);
            return merchant(floor, zones.at(-1), a.profession, 2, {
                keeper: a.keeper, race: a.race, portrait: a.portrait, shopName: a.name, title: a.name, items: a.items,
                description: `${a.description} Piso ${floor}.`,
            });
        });
}

// ── Terrenos por piso (AgSt 1.70) ────────────────────────────────────────
// Cada piso tiene terrenos según la tabla del Manual de Gremios (pisos 1–30) o
// su mismo patrón (31–99); el DM abre o cierra pisos y da por cumplidas sus
// condiciones (world.estate.pisos). Cada piso tiene su vendedor con historia y
// un local en alquiler en la zona más poblada. Sustituye a los «agentes de
// tierras uno de cada cuatro pisos» de la 1.65: los terrenos que ya se
// compraron con aquellos ids se conservan (legacyFloorEstate).

const TOWN_WORDS = /aldea|pueblo|villa|fuerte|puerto|caravas|mercado|ciudad|plaza|burgo|campamento|oasis|barrio/i;
const TOWN_BIOMES = ['mercado-hierro', 'puerto', 'puerto-astral', 'fortaleza-piedra', 'ciudad-infernal', 'oasis', 'pradera', 'rio', 'costa', 'islas', 'fraguas', 'biblioteca'];

/** La zona más «de pueblo» del piso: por su nombre, por su bioma o, si no, la primera. */
export function townZone(floor) {
    const zones = zonesOf(floor);
    return zones.find((z) => TOWN_WORDS.test(z.name)) ?? TOWN_BIOMES.map((b) => zones.find((z) => z.biome === b)).find(Boolean) ?? zones[0] ?? null;
}

const SIZES = estate.sizes ?? { pequeño: 2, mediano: 4, grande: 8, enorme: 16 };
const PO = 100; // los precios del Manual están en po de D&D
const unit = (key) => (hash(key) % 1000) / 1000;

/** Datos de disponibilidad de un piso (tabla del Manual o su patrón). */
export function floorLand(floor) {
    const row = terrenos.pisos[String(floor)];
    if (row) return { ...row, floor, fuente: 'manual' };
    const realm = realmOf(floor);
    const pos = realm ? Math.min(4, floor - realm.from) : 0;
    const disp = terrenos.patron[(pos + hash(`${floor}|patron`)) % terrenos.patron.length];
    const danger = realm?.danger ?? 3;
    const seguridad = Math.max(1, Math.min(4, 5 - danger + (disp === 'limitado' ? 1 : 0)));
    const sizes = { si: ['mediano', 'grande'], limitado: ['pequeño'], mision: ['grande'], jefe: ['enorme'], no: ['mediano'] }[disp];
    return {
        floor, disp, cantidad: sizes.length, tamanos: sizes, seguridad, fuente: 'patron',
        tipo: { si: 'Compra directa', limitado: 'Caro y con condición', mision: 'Con misión', jefe: 'Custodiado', no: 'Sin asentamientos' }[disp],
        condicion: { si: 'Ninguna especial.', limitado: 'Requiere el permiso de quien controla la zona.', mision: 'Hay que cumplir una misión para poder comprarlo.', jefe: 'Lo custodia un enemigo poderoso: hay que derrotarlo antes.', no: 'Ninguna facción permite asentamientos aquí.' }[disp],
    };
}

/** Precio base del tramo de un piso (po de D&D). */
export function tramoBasePo(floor) {
    const t = terrenos.tramos.find(([from, to]) => floor >= from && floor <= to);
    if (t) return t[2];
    const last = terrenos.tramos.at(-1);
    const steps = Math.ceil((floor - last[1]) / 5);
    return Math.round(last[2] * terrenos.tramoFactor ** steps);
}

/** Vendedor del piso: arquetipo con nombre, personalidad, motivo, condiciones y un problema. */
export function floorSeller(floor, { especial = null } = {}) {
    const key = `${floor}|vendedor`;
    const pool = terrenos.vendedores;
    const arche = especial ? pool.find((v) => v.id === (['ruinas', 'castillo', 'torre'].includes(especial) ? 'ruinas' : ['capilla', 'altar', 'cripta'].includes(especial) ? 'orden' : especial === 'mina' ? 'minero' : 'heredero')) ?? pick(pool, key) : pick(pool, key);
    return {
        id: `${arche.id}-p${floor}`, arquetipo: arche.id, icon: arche.icon, title: arche.titulo,
        name: `${pick(estate.names, key)} ${pick(estate.surnames, `${key}|s`)}`, portrait: pick(PORTRAITS, key),
        personalidad: pick(arche.personalidades, `${key}|p`), motivo: pick(arche.motivos, `${key}|m`),
        condiciones: arche.condiciones, problema: pick(arche.problemas, `${key}|x`),
        negocia: arche.negocia, cd: arche.cd, reputacion: arche.reputacion ?? null,
    };
}

const LOT_NAMES = {
    pequeño: ['Solar', 'Parcela', 'Huerto'], mediano: ['Parcela', 'Terreno', 'Predio'],
    grande: ['Tierras', 'Finca', 'Hacienda'], enorme: ['Dominio', 'Gran finca', 'Feudo'],
};

/** Terrenos, vendedor y local en alquiler de un piso. Siempre los genera: si se ven, lo decide el estado del mundo. */
export function floorEstate(floor) {
    if (!realmOf(floor)) return null;
    const zone = townZone(floor);
    if (!zone) return null;
    const land = floorLand(floor);
    const location = zoneLocationId(floor, zone.name);
    const zones = zonesOf(floor);
    // Un terreno especial (ruinas, castillo…) si el Manual lo dice, o con un 25 % en el resto.
    const extra = !land.especial && land.disp !== 'no' && unit(`${floor}|especial`) < 0.25 ? pick(terrenos.especialesExtra, `${floor}|esp`) : null;
    const especial = land.especial ?? extra;
    const seller = floorSeller(floor, { especial });
    const basePo = tramoBasePo(floor);
    const count = Math.max(1, land.cantidad ?? 1);
    const sizes = land.tamanos ?? Array(count).fill('mediano');
    const peligroTexto = floorSheet(floor)?.peligros ?? '';
    const plots = sizes.slice(0, count).map((size, i) => {
        const z = zones[(i + 1) % zones.length] ?? zone;
        const seg = Math.max(1, Math.min(5, (land.seguridad ?? 3) - (i >= 2 ? 1 : 0)));
        const segData = terrenos.seguridad[String(seg)];
        const estr = land.estrategico ?? (i === 0 && land.disp === 'si' && unit(`${floor}|${i}|e`) < 0.2 ? 'alto' : 'medio');
        const k = `${floor}|${i}|precio`;
        let po;
        if (land.precio) po = land.precio[0] + (land.precio[1] - land.precio[0]) * unit(k);
        else po = basePo * terrenos.tamano[size] * segData.mult * terrenos.estrategico[estr] * (0.85 + 0.3 * unit(k));
        const thisEsp = especial && i === 0 ? especial : null;
        const esp = thisEsp ? terrenos.especiales[thisEsp] : null;
        const parcelas = SIZES[size];
        return {
            id: `l100-p${floor}-t${i + 1}`, location, floor, size, parcelas, m2: parcelas * terrenos.m2PorParcela,
            name: `${esp ? esp.label : pick(LOT_NAMES[size], `${floor}|${i}|n`)} · ${z.name}`,
            peligro: segData.peligro, seguridad: seg, estrategico: estr, peligroTexto,
            price: Math.max(100, Math.round(po) * PO),
            costMult: Math.round((1 + (floor - 1) / 16) * 100) / 100,
            disp: land.disp, condicion: land.condicion, tipo: land.tipo,
            especial: thisEsp,
            description: `${size[0].toUpperCase()}${size.slice(1)} (${parcelas * terrenos.m2PorParcela} m²) en ${z.name}, piso ${floor}. ${land.tipo ?? ''}${esp ? `. Tiene ${esp.label.toLowerCase()}: se puede reparar (${esp.tarea.toLowerCase()}).` : '.'}`,
            agent: seller,
        };
    });
    const mult = 1 + (floor - 1) / 10;
    const rentals = [{
        id: `l100-p${floor}-local`, location, name: `Local en alquiler · ${zone.name}`, slots: 4, floor, agent: seller,
        rentCp: Math.round((120 * mult) / 10) * 10,
        description: `Un local con mostrador que ${seller.name} alquila por día. Sin obras: abres tu negocio y listo.`,
    }];
    return { agent: seller, location, plots, rentals, land };
}

/**
 * Terrenos de la 1.65 (agentes 1 de cada 4 pisos), con sus ids de entonces:
 * sólo se usan para que lo que ya se compró siga existiendo.
 */
export function legacyFloorEstate(floor) {
    if ((floor - 1) % 4 !== 0 || !realmOf(floor)) return [];
    const zone = townZone(floor);
    if (!zone) return [];
    const location = zoneLocationId(floor, zone.name);
    const danger = realmOf(floor).danger ?? 1;
    const base = danger <= 1 ? 0 : danger <= 3 ? 1 : 2;
    const mult = 1 + (floor - 1) / 10;
    return [['pequeño', 0], ['mediano', 0], ['grande', 1], ['enorme', 2]].map(([size, extra]) => {
        const peligro = Math.min(3, base + extra);
        const parcelas = SIZES[size];
        return {
            id: `l100-p${floor}-${slug(size)}`, location, floor, size, parcelas, m2: parcelas * terrenos.m2PorParcela, peligro, legacy: true,
            name: `Terreno ${size} · Piso ${floor}`, price: Math.round((30000 * parcelas * mult * (1 - 0.15 * peligro)) / 100) * 100,
            costMult: Math.round((1 + (floor - 1) / 16) * 100) / 100, description: `Terreno comprado al antiguo agente de tierras del piso ${floor}.`,
        };
    });
}

let cache = null;
/** Todo el contenido de la Torre como entradas Homebrew { ref, item }. */
export function lord100Content() {
    if (cache) return cache;
    const region = [];
    const mercader = [];
    const land = { plots: [], rentals: [] };
    for (const realm of tower.realms) {
        for (let f = realm.from; f <= realm.to; f++) {
            region.push(regionEntry(f));
            const fe = floorEstate(f);
            if (fe) { land.plots.push(...fe.plots); land.rentals.push(...fe.rentals); }
            land.plots.push(...legacyFloorEstate(f));
            mercader.push(...floorMerchants(f));
            mercader.push(guildMerchant(f));
        }
    }
    cache = { region, mercader, estate: land, start: zoneLocationId(1, zonesOf(1)[0].name) };
    return cache;
}

export const lord100Realms = () => tower.realms;

// ── Gremio de aventureros ─────────────────────────────────────────────────

/** Pisos con Gran Sede del Gremio (inicio de la Torre y cada decena). */
const GRAND_SEATS = new Set([1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 99]);
const materialLabel = (key) => (key.startsWith('#') ? key.slice(1).replace(/-/g, ' ') : null);

/**
 * Perfil del Gremio de un piso: todos los pisos tienen uno, pero su tamaño,
 * rangos habituales, criaturas, materiales y normas dependen del piso.
 *   prestigio 3 (Gran Sede): piso 1 y cada decena · 2 (Sede): inicio y fin de
 *   cada tramo · 1 (Puesto): el resto.
 *   rango habitual: sube un escalón cada 11 pisos (F en 1–11 … SSS en 89–99).
 */
export function guildProfile(floor) {
    const realm = realmOf(floor);
    if (!realm) return null;
    const zones = zonesOf(floor);
    const prestige = GRAND_SEATS.has(floor) ? 3 : floor === realm.from || floor === realm.to ? 2 : 1;
    const base = Math.min(8, Math.floor((floor - 1) / 11));
    const reach = prestige > 1 ? 1 : 0; // las sedes reciben encargos un escalón más difíciles
    return {
        floor,
        realm: realm.name,
        danger: realm.danger,
        prestige,
        rankMin: Math.max(0, base - 1),
        rankMax: Math.min(8, base + 1 + reach),
        zones: zones.map((z) => z.name),
        creatures: uniq([...zones.flatMap((z) => z.creatures)]),
        materials: uniq(zones.flatMap((z) => [...z.abundant, ...z.common]).map(materialLabel).filter(Boolean)),
        races: realm.races,
        location: zoneLocationId(floor, zones[0].name),
        head: guildHead(floor),
    };
}

/** Comerciante «Gremio» del piso: el establecimiento oficial (está en la primera zona). */
function guildMerchant(floor) {
    const p = guildProfile(floor);
    const zone = zonesOf(floor)[0];
    const label = ['Puesto del Gremio', 'Sede del Gremio', 'Gran Sede del Gremio'][p.prestige - 1];
    return merchant(floor, zone, 'gremio', 0, {
        shopName: `${label} · Piso ${floor}`,
        title: 'Encargado del Gremio',
        description: `${label} de ${p.realm}: tablón de misiones, licencias de aventurero y contratación de servicios en el piso ${floor}.`,
    });
}
