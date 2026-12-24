// Fuentes del catálogo de la Tienda. Ninguna copia datos que ya existen:
//   - data/shop/items.json: equipo, armas, objetos mágicos… (datos propios de la Tienda);
//   - data/taller.json: los materiales del Taller del Ingeniero, tal cual (precio en po);
//   - Homebrew: objetos («objeto») publicados con un coste, leídos del registro.

import baseItems from '../../data/shop/items.json';
import taller from '../../data/taller.json';
import { COIN_VALUE } from '../money.js';
import { danoArma, propsArma, detalleArma, subTienda, pesoLb } from '../homebrew-armas.js';

/** Materiales del Taller como artículos de la Tienda (se entregan en `workshop.materials`). */
export function tallerItems(catalog = taller) {
  return catalog.materiales.map((m) => ({
    id: `taller-${m.id}`,
    name: m.nombre,
    category: 'tecnologia',
    sub: 'material',
    rarity: m.precio >= 50 ? 'uncommon' : 'common',
    price: Math.round(m.precio * 100),
    desc: m.descripcion,
    props: { Uso: 'Material del Taller del Ingeniero' },
    tags: ['ingeniero', 'taller'],
    stack: true,
    origin: 'taller',
    grant: { kind: 'workshop-material', id: m.id },
  }));
}

/**
 * Inventos del Taller (una receta = un producto): no los tiene ningún
 * comerciante en el estante (forSale: false), pero se pueden vender a quien
 * compre tecnología o en tu propio negocio. Valor = complejidad + materiales.
 */
export function tallerProducts(catalog = taller) {
  const material = Object.fromEntries(catalog.materiales.map((m) => [m.id, m.precio]));
  // 2.46: la munición de armas de fuego sale como munición (con su referencia), no como invento.
  return catalog.recetas.filter((r) => !r.municion).map((r) => {
    const cx = catalog.complejidades?.[r.complejidad] ?? { valor: 40 };
    const mats = Object.entries(r.materiales ?? {}).reduce((acc, [id, q]) => acc + (material[id] ?? 0) * q, 0);
    return {
      id: `taller-obra-${r.id}`,
      name: r.nombre,
      category: 'tecnologia',
      sub: 'invento',
      rarity: cx.nivel >= 11 ? 'rare' : cx.nivel >= 6 ? 'uncommon' : 'common',
      price: Math.round((cx.valor + mats) * 100),
      desc: r.descripcion ?? '',
      props: { Origen: 'Invento del Taller', Complejidad: r.complejidad },
      tags: ['ingeniero', 'invento', 'metal'],
      stack: false,
      forSale: false,
      origin: 'taller',
    };
  });
}

const RARITY = { común: 'common', comun: 'common', 'poco común': 'uncommon', 'poco comun': 'uncommon', raro: 'rare', 'muy raro': 'veryRare', legendario: 'legendary', artefacto: 'unique' };
const UNIT = { pc: 'cp', pp: 'sp', po: 'gp', ppt: 'pp', cp: 'cp', sp: 'sp', gp: 'gp' };

/** «1.500 po», «5 pp», «2 ppt» → pc. null si no se entiende. */
export function parseCost(text) {
  const m = /^\s*([\d.,]+)\s*(ppt|po|pp|pc|gp|sp|cp)\b/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
  const coin = UNIT[m[2].toLowerCase()];
  return Number.isFinite(n) && n > 0 && coin ? Math.round(n * COIN_VALUE[coin]) : null;
}

/** Objetos Homebrew con coste → artículos (categoría Objetos mágicos, etiqueta «homebrew»). */
export function homebrewItems(entries) {
  return entries.map((e) => {
    const price = parseCost(e.item?.cost);
    if (!price) return null;
    if (e.type === 'arma') return homebrewWeapon(e, price);
    return {
      id: e.ref,
      name: e.item.name,
      // Los que se gastan al usarlos van con las pociones (y llegan como consumibles).
      category: e.item.consumable ? 'consumibles' : 'magicos',
      sub: e.item.consumable ? 'pocion' : 'maravilloso',
      rarity: RARITY[String(e.item.rarity ?? '').toLowerCase()] ?? 'uncommon',
      price,
      desc: e.item.description ?? '',
      props: { ...(e.item.kind ? { Tipo: e.item.kind } : {}), ...(e.item.attunement ? { Sintonización: 'Requiere' } : {}), ...(e.item.weight ? { Peso: e.item.weight } : {}) },
      tags: ['homebrew', 'arcano'],
      origin: 'homebrew',
    };
  }).filter(Boolean);
}

/** AgSt 2.73: un arma Homebrew en la Tienda (Armas, en su subcategoría). Llega con su detalle. */
function homebrewWeapon(e, price) {
  const a = e.item;
  const props = propsArma(a);
  const weight = pesoLb(a.weight);
  return {
    id: e.ref, name: a.name, category: 'armas', sub: subTienda(a),
    rarity: RARITY[String(a.rarity ?? '').toLowerCase()] ?? 'common',
    price, desc: a.description ?? '',
    ...(weight ? { weight } : {}),
    props: { 'Daño': danoArma(a), ...(props ? { Propiedades: props } : {}), ...(a.attunement ? { Sintonización: 'Requiere' } : {}) },
    arma: { damage: danoArma(a), ...(props ? { props } : {}), detalle: detalleArma(a), ...(a.areaForma ? { attackBonus: `CD ${a.cd}` } : {}) },
    tags: ['homebrew'],
    origin: 'homebrew',
  };
}

/** Todas las fuentes, en orden (las posteriores pueden sustituir a las anteriores). */
export function catalogSources({ homebrew = [] } = {}) {
  return [
    { origin: 'data', items: baseItems.items },
    { origin: 'taller', items: [...tallerItems(), ...tallerProducts()] },
    { origin: 'homebrew', items: homebrewItems(homebrew) },
  ];
}


// El mundo Homebrew del DM (comerciantes, regiones, facciones, eventos) vive en homebrew-world.js.
export { homebrewMerchants, worldId, homebrewLocations } from './homebrew-world.js';
