// Inventario avanzado: equipar, sintonizar, usar consumibles y carga.
//
// Campos opcionales de cada objeto (equipment.items[i]); sólo se guardan si
// están puestos (ver domain/validation.js):
//   equipped: true    lo lleva puesto / en la mano
//   attuned: true     sintonizado (máximo 3 a la vez, regla de D&D 5e)
//   consumable: true  se gasta al usarlo (pociones, raciones, munición…)
//   weight: n         peso por unidad, en libras
//
// Todo es puro: devuelve personajes nuevos.

import { abilityScores } from './rules.js';
import { coinsInCp } from './money.js';
import { createTrait } from './schema.js';

export const ATTUNE_LIMIT = 3;
/** 50 monedas pesan 1 libra (PHB). */
const COINS_PER_LB = 50;

const clone = (c) => structuredClone(c);

export function attunedCount(character) {
  return (character.equipment.items ?? []).filter((i) => i.attuned).length;
}

/** Equipar / sintonizar / marcar como consumible. Devuelve { character } o { error }. */
export function toggleItemFlag(character, index, flag) {
  if (!['equipped', 'attuned', 'consumable'].includes(flag)) return { error: 'Opción desconocida.' };
  const item = character.equipment.items[index];
  if (!item) return { error: 'Ese objeto ya no está en el inventario.' };
  if (flag === 'attuned' && !item.attuned && attunedCount(character) >= ATTUNE_LIMIT) {
    return { error: `Ya tienes ${ATTUNE_LIMIT} objetos sintonizados. Quita la sintonía de uno antes.` };
  }
  const c = clone(character);
  const it = c.equipment.items[index];
  if (it[flag]) delete it[flag];
  else it[flag] = true;
  return { character: c };
}

/**
 * Qué hacer al usar un objeto según su definición Homebrew (o null):
 *   'permanente' → sus efectos pasan a Rasgos;
 *   'preguntar'  → objeto anterior al campo «Al usarlo» con efectos: se pregunta;
 *   'gastar'     → sólo se gasta.
 */
export function homebrewUseMode(definition) {
  if (!definition) return 'gastar';
  if (definition.consumable === 'permanente') return 'permanente';
  if (definition.consumable === 'temporal') return 'temporal';
  if (!definition.consumable && (definition.effects ?? []).length) return 'preguntar';
  return 'gastar';
}

/**
 * Usa una unidad: resta 1 y, si era la última, quita la línea.
 * Con `permanent` (la definición del objeto Homebrew), sus efectos quedan para
 * siempre como un rasgo de origen «Objeto», editable en Rasgos.
 * Devuelve { character, event, left, trait? } (el evento es para el registro de la campaña).
 */
export function useItem(character, index, { permanent = null, temporal = null, consumible = null, hpMax = null, rng = Math.random } = {}) {
  const item = character.equipment.items[index];
  if (!item) return { error: 'Ese objeto ya no está en el inventario.' };
  if ((Number(item.quantity) || 0) < 1) return { error: `No te quedan unidades de ${item.name || 'ese objeto'}.` };
  const c = clone(character);
  const it = c.equipment.items[index];
  // 2.35: con varios usos por unidad, se gasta un uso; la unidad, al gastar el último.
  const dosis = Math.max(1, Math.trunc(Number(consumible?.doses) || 1));
  const quedabanUsos = dosis > 1 ? Math.min(dosis, Math.max(1, Math.trunc(Number(it.dosis) || dosis))) : 1;
  if (quedabanUsos > 1) it.dosis = quedabanUsos - 1;
  else {
    delete it.dosis;
    it.quantity = (Number(it.quantity) || 1) - 1;
  }
  if (it.quantity <= 0) c.equipment.items.splice(index, 1);
  const name = item.name.trim() || 'un objeto';
  // Curación y PG temporales del consumible.
  const cura = consumible?.heal ? rollDice(consumible.heal, rng) : 0;
  const pgTemp = consumible?.tempHp ? rollDice(consumible.tempHp, rng) : 0;
  if (cura || pgTemp) {
    const max = Number(hpMax) || Infinity;
    const cur = Number(c.combat?.currentHp ?? max);
    c.combat = {
      ...c.combat,
      ...(cura ? { currentHp: Math.min(max, (Number.isFinite(cur) ? cur : 0) + cura) } : {}),
      ...(pgTemp ? { tempHp: Math.max(Number(c.combat?.tempHp) || 0, pgTemp) } : {}),
    };
  }
  let trait = null;
  let stacked = false;
  if (temporal) {
    // Efecto temporal: un rasgo nuevo cada vez, que se quita con «Terminar efecto».
    trait = createTrait({
      name: `${String(temporal.name || name).slice(0, 100)} (temporal)`,
      description: String(temporal.description ?? ''),
      origin: 'objeto',
      originDetail: `Efecto temporal de ${name}${temporal.duration ? `: dura ${temporal.duration}` : ''}.`,
      effects: structuredClone(temporal.effects ?? []),
      active: true,
      temporal: true,
      ...(temporal.duration ? { duration: String(temporal.duration).slice(0, 60) } : {}),
    });
    c.traits = [...(c.traits ?? []), trait];
  } else if (permanent) {
    const traits = [...(c.traits ?? [])];
    const at = consumedTraitIndex(c, item);
    if (at >= 0) {
      // Ya consumió otro igual: el mismo rasgo, con los bonos sumados.
      const prev = traits[at];
      const consumed = (prev.consumed ?? 1) + 1;
      trait = {
        ...prev,
        consumedFrom: consumedKey(item),
        consumed,
        effects: stackEffects(prev.effects ?? [], permanent.effects ?? []),
        originDetail: isAutoDetail(prev.originDetail, name) ? consumedDetail(name, consumed) : prev.originDetail,
      };
      traits[at] = trait;
      stacked = true;
    } else {
      trait = createTrait({
        name: String(permanent.name || name).slice(0, 120),
        description: String(permanent.description ?? ''),
        origin: 'objeto',
        originDetail: consumedDetail(name, 1),
        effects: structuredClone(permanent.effects ?? []),
        active: true,
        consumedFrom: consumedKey(item),
        consumed: 1,
      });
      traits.push(trait);
    }
    c.traits = traits;
  }
  const extra = [cura ? `recupera ${cura} PG` : '', pgTemp ? `${pgTemp} PG temporales` : ''].filter(Boolean).join(' y ');
  const texto = temporal ? `Usa ${name}: efecto temporal${temporal.duration ? ` (${temporal.duration})` : ''}`
    : trait ? `Usa ${name}: sus efectos quedan para siempre${stacked ? ` (×${trait.consumed})` : ''}` : `Usa ${name}`;
  return {
    character: c,
    left: Math.max(0, it.quantity),
    usos: quedabanUsos > 1 ? quedabanUsos - 1 : 0,
    trait,
    stacked,
    cura,
    pgTemp,
    event: { kind: 'uso', text: `${texto}${extra ? `: ${extra}` : ''}.`, visibility: 'privado', data: { name, qty: 1, ...(cura ? { cura } : {}), ...(pgTemp ? { pgTemp } : {}) } },
  };
}

/** Tira «2d4+2» (o un número fijo). */
export function rollDice(expr, rng = Math.random) {
  const m = /^\s*(?:(\d{1,2})d(\d{1,3})(?:\s*([+-])\s*(\d{1,3}))?|(\d{1,3}))\s*$/i.exec(String(expr ?? ''));
  if (!m) return 0;
  if (m[5]) return Number(m[5]);
  let t = 0;
  for (let i = 0; i < Number(m[1]); i += 1) t += 1 + Math.floor(rng() * Number(m[2]));
  const mod = m[4] ? Number(m[4]) * (m[3] === '-' ? -1 : 1) : 0;
  return Math.max(0, t + mod);
}

// ── Consumibles permanentes acumulados (AgSt 1.42) ─────────────────────────

/** Qué objeto originó el rasgo: su referencia (Tienda u Homebrew) o, si no tiene, su nombre. */
export function consumedKey(item) {
  return String(item?.ref || `nombre:${String(item?.name ?? '').trim().toLowerCase()}`).slice(0, 120);
}

const consumedDetail = (name, n) => `Consumió ${name}${n > 1 ? ` (×${n})` : ''}.`;
/** ¿La nota es la automática («Consumió X.» o «Consumió X (×n).»)? Si el jugador la cambió, se respeta. */
function isAutoDetail(detail, name) {
  if (!detail) return true;
  const base = `Consumió ${name}`;
  if (detail === `${base}.`) return true;
  return detail.startsWith(`${base} `) && /^\(×\d+\)\.$/.test(detail.slice(base.length + 1));
}

/**
 * Rasgo creado al consumir antes este mismo objeto (o -1). Los de la 1.41 no
 * guardaban `consumedFrom`: se reconocen por su origen «Objeto» y su nota «Consumió …».
 */
export function consumedTraitIndex(character, item) {
  const traits = character.traits ?? [];
  const key = consumedKey(item);
  const byKey = traits.findIndex((t) => t.consumedFrom === key);
  if (byKey >= 0) return byKey;
  const name = String(item?.name ?? '').trim();
  return traits.findIndex((t) => !t.consumedFrom && t.origin === 'objeto' && Boolean(t.originDetail) && isAutoDetail(t.originDetail, name));
}

/**
 * Suma los efectos de otra unidad: los bonos fijos y las pericias se suman
 * (dentro de los límites de cada efecto); el resto (resistencias,
 * competencias…) no se repite.
 */
export function stackEffects(current, incoming) {
  const out = structuredClone(current);
  const sameBono = (a, b) => a.type === 'bono' && b.type === 'bono' && a.target === b.target && Number.isFinite(a.value) && Number.isFinite(b.value)
    && !a.desdeTabla && !a.desdeNivel && !a.desdeAtributo && !b.desdeTabla && !b.desdeNivel && !b.desdeAtributo;
  const samePericia = (a, b) => a.type === 'pericia' && b.type === 'pericia' && !a.habilidad && !b.habilidad;
  for (const e of incoming) {
    const bono = out.find((x) => sameBono(x, e));
    if (bono) { bono.value = Math.max(-30, Math.min(30, bono.value + e.value)); continue; }
    const pericia = out.find((x) => samePericia(x, e));
    if (pericia) { pericia.amount = Math.min(6, pericia.amount + e.amount); continue; }
    if (!out.some((x) => JSON.stringify(x) === JSON.stringify(e))) out.push(structuredClone(e));
  }
  return out;
}

/** Peso total, capacidad de carga (FUE × 15) y contadores. */
export function inventoryTotals(character) {
  const items = character.equipment.items ?? [];
  let itemsWeight = 0;
  let unknown = 0;
  const dim = dimensionalDe(character);
  for (const it of items) {
    // Lo guardado en una bolsa dimensional no pesa (sólo la bolsa).
    if (dim && it.bag === 'dim' && !bolsaDimDe(it)) continue;
    if (it.weight) itemsWeight += it.weight * (Number(it.quantity) || 0);
    else if (it.name?.trim()) unknown++;
  }
  const coins = ['cp', 'sp', 'gp', 'pp'].reduce((n, k) => n + (Number(character.equipment.coins?.[k]) || 0), 0);
  const coinsWeight = coins / COINS_PER_LB;
  let strength = 10;
  try { strength = abilityScores(character).fuerza.total; } catch { /* ficha incompleta */ }
  const weight = Math.round((itemsWeight + coinsWeight) * 10) / 10;
  const capacity = strength * 15;
  return {
    weight,
    coinsWeight: Math.round(coinsWeight * 10) / 10,
    capacity,
    load: weight > capacity ? 'excedida' : weight > capacity * (2 / 3) ? 'pesada' : 'normal',
    unknown,
    equipped: items.filter((i) => i.equipped).length,
    attuned: attunedCount(character),
    wealthCp: coinsInCp(character.equipment.coins),
  };
}

/**
 * Casillas del inventario (sistema de mochilas de Agarias):
 *   - sin mochila, el PJ lleva 10 objetos (4 hasta la 2.49) y 3 armas encima;
 *   - la mejor mochila del inventario suma sus casillas:
 *     pequeña +18 objetos / +2 armas · mediana («Mochila») +27 / +3 · grande +36 / +4.
 * Cada línea del inventario ocupa una casilla (las armas, una de arma). La
 * mochila no ocupa casilla. Es una guía: nada se bloquea ni se mueve.
 */
export const MOCHILAS = Object.freeze([
  { id: 'grande', nombre: 'Mochila grande', patron: /mochila\s+grande/i, objetos: 36, armas: 4 },
  { id: 'mediana', nombre: 'Mochila mediana', patron: /mochila\s+mediana|^mochila$|^mochila\s*\(/i, objetos: 27, armas: 3 },
  { id: 'pequena', nombre: 'Mochila pequeña', patron: /mochila\s+peque/i, objetos: 18, armas: 2 },
]);
export const CASILLAS_PERSONALES = Object.freeze({ objetos: 10, armas: 3 });
const RE_ARMA = /\b(espada|daga|hacha|arco|ballesta|lanza|maza|martillo|mangual|alabarda|guja|pica|tridente|l[áa]tigo|cimitarra|estoque|florete|garrote|clava|honda|jabalina|cerbatana|gran(espada|hacha)|lucero del alba|pico de guerra|kukri|katana|alfanje|bast[óo]n de combate|rapier|arma)\b/i;

/** Munición: el nombre empieza por ella («Balas de honda», «Flechas (20)»…). */
const RE_MUNICION_INICIO = /^\s*(flechas?|virotes?|balas?|agujas?|celdas? de energ|cartuchos?|munici[oó]n|perdigones?|dardos? de cerbatana)/i;
const RE_ARMA_FUEGO = /\b(pistola|mosquete|rev[óo]lver|rifle|fusil|escopeta|arcabuz|trabuco)\b/i;
/** ¿Es un arma? Si el objeto tiene categoría, manda ella; si no, se deduce del nombre. */
// 2.23: el Tipo del objeto («Balas de plomo») cuenta antes que su nombre («Mack bullet»).
export const esArma = (it) => (it?.cat ? it.cat === 'arma'
  : !RE_MUNICION_INICIO.test(it?.tipo ?? '') && !RE_MUNICION_INICIO.test(it?.name ?? '') && (RE_ARMA.test(`${it?.tipo ?? ''} ${it?.name ?? ''}`) || RE_ARMA_FUEGO.test(`${it?.tipo ?? ''} ${it?.name ?? ''}`) || /^(arma-|armas?:|fuego-)/.test(it?.ref ?? '')));
export const mochilaDe = (it) => MOCHILAS.find((m) => m.patron.test(String(it?.name ?? '').trim())) ?? null;

/**
 * Bolsas dimensionales (como la Bolsa de contención de D&D): su interior es
 * más grande que su exterior. Lo que guardes en ellas (`item.bag = 'dim'`)
 * no ocupa casillas de la mochila ni pesa (sólo pesa la bolsa). Si tienes
 * varias, sus casillas se suman. PROPUESTA de Agarias: casillas por bolsa.
 */
export const BOLSAS_DIMENSIONALES = Object.freeze([
  { id: 'mayor', nombre: 'Bolsa dimensional mayor', patron: /bolsa\s+dimensional\s+mayor/i, casillas: 80, nota: 'capacidad casi ilimitada' },
  { id: 'menor', nombre: 'Bolsa dimensional menor', patron: /bolsa\s+dimensional\s+menor/i, casillas: 40, nota: 'hasta 1.000 lb' },
  { id: 'contencion', nombre: 'Bolsa de contención', patron: /bolsa\s+de\s+contenci[oó]n|bag of holding/i, casillas: 20, nota: 'hasta 500 lb' },
  { id: 'heward', nombre: 'Mochila práctica de Heward', patron: /mochila\s+pr[aá]ctica|heward|haversack/i, casillas: 12, nota: 'hasta 120 lb' },
]);
export const bolsaDimDe = (it) => BOLSAS_DIMENSIONALES.find((b) => b.patron.test(String(it?.name ?? '').trim())) ?? null;
/** ¿Personaje DM? (la misma regla que domain/oficios/core/dm.js, sin importarlo: evita un ciclo). */
const esDm = (c) => c?.settings?.personajeDm === true && !c?.campaign?.id;
const vivo = (it) => String(it?.name ?? '').trim() && (Number(it?.quantity) || 0) > 0;

/** Bolsas dimensionales del PJ: { bolsas, casillas, usadas, items: [índices] } o null si no tiene. */
export function dimensionalDe(character) {
  const items = character?.equipment?.items ?? [];
  const bolsas = items.filter(vivo).map(bolsaDimDe).filter(Boolean);
  if (!bolsas.length) return null;
  const dentro = items.map((it, i) => [it, i]).filter(([it]) => it.bag === 'dim' && vivo(it) && !bolsaDimDe(it)).map(([, i]) => i);
  const casillas = bolsas.reduce((t, b) => t + b.casillas, 0);
  return { bolsas, casillas, usadas: dentro.length, items: dentro, lleno: dentro.length > casillas };
}
/** ¿Este objeto está guardado en una bolsa dimensional que el PJ tiene? */
export const enBolsaDim = (character, it) => it?.bag === 'dim' && !bolsaDimDe(it) && Boolean(dimensionalDe(character));

export function inventorySlots(character) {
  const items = (character?.equipment?.items ?? []).filter(vivo);
  const mochilas = items.map(mochilaDe).filter(Boolean);
  const mochila = MOCHILAS.find((m) => mochilas.includes(m)) ?? null;
  const dim = dimensionalDe(character);
  let objetos = 0;
  let armas = 0;
  for (const it of items) {
    if (mochilaDe(it)) continue;
    if (dim && it.bag === 'dim' && !bolsaDimDe(it)) continue;
    if (esArma(it)) armas += 1;
    else objetos += 1;
  }
  const cap = {
    objetos: CASILLAS_PERSONALES.objetos + (mochila?.objetos ?? 0),
    armas: CASILLAS_PERSONALES.armas + (mochila?.armas ?? 0),
  };
  // 2.57: el inventario de un Personaje DM no se llena: siempre queda una casilla libre (y en sus bolsas dimensionales).
  if (esDm(character)) {
    cap.objetos = Math.max(cap.objetos, objetos + 1);
    cap.armas = Math.max(cap.armas, armas + 1);
    const dimInf = dim ? { ...dim, casillas: Math.max(dim.casillas, dim.usadas + 1), lleno: false } : null;
    return { mochila, objetos, armas, cap, dim: dimInf, lleno: false, infinito: true };
  }
  return { mochila, objetos, armas, cap, dim, lleno: objetos > cap.objetos || armas > cap.armas || Boolean(dim?.lleno) };
}

/** Icono de referencia de un objeto (el elegido o uno deducido del nombre). */
const ICONOS = [
  [/mochila/i, '🎒'], [/bolsa\s+(de\s+contenci|dimensional)|haversack|heward/i, '👝'],
  [/poci[oó]n|elixir|t[oó]nico|ant[ií]doto|vial|frasco/i, '🧪'], [/pergamino|mapa|carta|nota|mensaje/i, '📜'], [/libro|tomo|grimorio|diario/i, '📕'],
  [/celdas? de energ/i, '🔋'], [/^\s*balas?\b|cartuchos?/i, '🎯'], [/pistola|mosquete|rev[oó]lver|rifle|fusil|escopeta|arcabuz/i, '🔫'],
  [/escudo/i, '🛡️'], [/armadura|cota|coraza|peto|yelmo|casco|guantelete/i, '🥋'], [/arco|ballesta|flecha|virote|carcaj/i, '🏹'],
  [/anillo/i, '💍'], [/amuleto|colgante|collar|talism[aá]n/i, '📿'], [/gema|diamante|rub[ií]|esmeralda|zafiro|perla|cristal/i, '💎'],
  [/llave/i, '🗝️'], [/antorcha|vela|l[aá]mpara|linterna|farol/i, '🔦'], [/cuerda|soga/i, '🪢'], [/raci[oó]n|pan|comida|queso|carne|fruta|manzana/i, '🍞'],
  [/odre|cantimplora|vino|cerveza|agua|bebida/i, '🍶'], [/hierba|planta|flor|semilla|hongo|seta/i, '🌿'], [/pez|pescado|trucha|salm[oó]n|perca|carpa/i, '🐟'],
  [/mineral|mena|lingote|piedra|roca|carb[oó]n|hierro|cobre|plata|oro\b/i, '🪨'], [/madera|tabl[oó]n|tronco|le[ñn]a/i, '🪵'], [/piel|cuero|pelaje/i, '🦊'],
  [/pico/i, '⛏️'], [/ca[ñn]a/i, '🎣'], [/azada|rastrillo|hoz/i, '🌾'], [/herramienta|kit|aparejo|martillo de herrero|ganz[uú]a/i, '🧰'],
  [/moneda|bolsa de monedas|monedero/i, '👛'], [/saco|bolsa/i, '👜'], [/bota|zapato|sandalia/i, '🥾'], [/capa|manto|t[uú]nica|ropa|vestido|sombrero/i, '🧥'],
  [/instrumento|la[uú]d|flauta|tambor|lira/i, '🪕'], [/dado|carta|juego/i, '🎲'], [/caramelo|dulce/i, '🍬'],
];
export const ICONOS_INVENTARIO = Object.freeze(['🎒', '👝', '🧪', '📜', '📕', '🛡️', '🥋', '⚔️', '🏹', '🗡️', '🔫', '🎯', '🔋', '💍', '📿', '💎', '🗝️', '🔦', '🪢', '🍞', '🍶', '🌿', '🐟', '🪨', '🪵', '🧰', '👛', '🥾', '🧥', '🪕', '🎲', '✨', '📦']);
export function iconoDe(it) {
  if (typeof it?.icon === 'string' && it.icon) return it.icon;
  const nombre = `${it?.tipo ?? ''} ${it?.name ?? ''}`.trim();
  if (it?.candy) return '🍬';
  if (esArma(it) && !/arco|ballesta|pistola|mosquete|rev[oó]lver|rifle|fusil|escopeta|arcabuz/i.test(nombre)) return /daga|cuchillo/i.test(nombre) ? '🗡️' : '⚔️';
  return ICONOS.find(([re]) => re.test(nombre))?.[1] ?? (it?.consumable ? '🧪' : '📦');
}

/**
 * Categorías del inventario (AgSt 1.56). Se eligen al añadir un objeto, las
 * pone la Tienda al comprar y se pueden cambiar. Sin categoría, se deduce.
 */
export const CATEGORIAS_INV = Object.freeze({
  arma: { label: 'Arma', plural: 'Armas', icono: '⚔️' },
  municion: { label: 'Munición', plural: 'Munición', icono: '➶' },
  armadura: { label: 'Armadura o escudo', plural: 'Armaduras y escudos', icono: '🛡️' },
  herramienta: { label: 'Herramienta', plural: 'Herramientas', icono: '🧰' },
  consumible: { label: 'Consumible', plural: 'Consumibles', icono: '🧪' },
  equipo: { label: 'Equipo', plural: 'Equipo', icono: '🎒' },
  material: { label: 'Material', plural: 'Materiales', icono: '🪨' },
  magico: { label: 'Objeto mágico', plural: 'Objetos mágicos', icono: '✨' },
  tesoro: { label: 'Tesoro o valor', plural: 'Tesoros', icono: '💎' },
  otro: { label: 'Otro', plural: 'Otros', icono: '📦' },
});
export const CATEGORIA_KEYS = Object.freeze(Object.keys(CATEGORIAS_INV));

/** Categoría del catálogo de la Tienda → categoría del inventario. */
export function categoriaDeTienda(item) {
  if (!item) return null;
  if (item.category === 'armas') return item.sub === 'municion' ? 'municion' : 'arma';
  return {
    armaduras: 'armadura', herramientas: 'herramienta', consumibles: 'consumible', equipo: item.sub === 'valor' ? 'tesoro' : 'equipo',
    materias: 'material', magicos: 'magico', hogar: 'equipo', tecnologia: 'material', monturas: 'otro', criaturas: 'otro', pistas: 'otro',
  }[item.category] ?? null;
}

const RE_ARMADURA = /\b(armadura|cota|coraza|peto|escudo|yelmo|casco|brigantina|camisote|gamb[eé]s|cuero tachonado|placas?)\b/i;
const RE_HERRAMIENTA = /\b(herramientas?|kit|utensilios|instrumentos? de|ganz[uú]as|pico|azada|ca[ñn]a de pesca|martillo de herrero|aparejos?)\b/i;
const RE_MATERIAL = /\b(mineral|mena|lingote|madera|cuero|piel|tela|hierro|cobre|plata|oro|gema|semillas?|hierbas?|pescado)\b/i;
const RE_TESORO = /\b(gema|diamante|rub[íi]|esmeralda|zafiro|perla|joya|anillo de oro|collar de|c[áa]liz|estatuilla)\b/i;

/** Categoría de un objeto: la elegida o una deducida del nombre. */
export function categoriaDe(it) {
  if (CATEGORIA_KEYS.includes(it?.cat)) return it.cat;
  const n = String(it?.name ?? '');
  const t = String(it?.tipo ?? '');
  if (RE_MUNICION_INICIO.test(t) || RE_MUNICION_INICIO.test(n) || /munici[oó]n/i.test(`${t} ${n}`)) return 'municion';
  if (esArma(it)) return 'arma';
  if (it?.consumable || it?.candy) return 'consumible';
  if (it?.attuned) return 'magico';
  if (RE_ARMADURA.test(n)) return 'armadura';
  if (RE_TESORO.test(n)) return 'tesoro';
  if (RE_HERRAMIENTA.test(n)) return 'herramienta';
  if (RE_MATERIAL.test(n)) return 'material';
  return 'equipo';
}

/** Filtro del inventario por su clave (fijos o «cat:<categoría>»). */
export function filtroInventario(key) {
  if (INVENTORY_FILTERS[key]) return INVENTORY_FILTERS[key];
  const cat = String(key ?? '').startsWith('cat:') ? key.slice(4) : null;
  if (cat && CATEGORIAS_INV[cat]) return { label: `${CATEGORIAS_INV[cat].icono} ${CATEGORIAS_INV[cat].plural}`, test: (i) => categoriaDe(i) === cat };
  return INVENTORY_FILTERS.todo;
}

/** Filtros del inventario. */
export const INVENTORY_FILTERS = Object.freeze({
  todo: { label: 'Todo', test: () => true },
  equipado: { label: 'Equipado', test: (i) => i.equipped },
  sintonizado: { label: 'Sintonizado', test: (i) => i.attuned },
  consumibles: { label: 'Consumibles', test: (i) => i.consumable },
});
