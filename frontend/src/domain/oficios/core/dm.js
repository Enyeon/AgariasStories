/**
 * Personaje DM (AgSt 2.09): un PJ de pruebas del DM con todo a mano.
 *
 * Se activa en la ficha (pestaña DM → «👑 Personaje DM») y sólo vale fuera
 * de campañas: un PJ vinculado a una campaña nunca es Personaje DM.
 *   - Todos los oficios en Leyenda, con todas sus especialidades.
 *   - Todas las herramientas, recipientes y suministros de cada oficio, su
 *     forja montada, y bolsas llenas de materiales (rellenar).
 *   - Materiales, dinero, horas y energía infinitos: tras cada actividad se
 *     devuelve lo que se gastó (restaurar).
 *   - No vende ni da nada a nadie (lo comprueban la Tienda, los compradores
 *     de los Oficios, la Forja, la ficha y las alianzas).
 */
import ITEMS from '../../../data/shop/items.json';
import SUM from '../../../data/oficios/suministros.json';
import MINERIA from '../../../data/oficios/mineria.json';
import PESCA from '../../../data/oficios/pesca.json';
import AGRICULTURA from '../../../data/oficios/agricultura.json';
import LENADOR from '../../../data/oficios/lenador.json';
import CANTERA from '../../../data/oficios/cantera.json';
import ALFARERIA from '../../../data/oficios/alfareria.json';
import RECOLECTOR from '../../../data/oficios/recolector.json';
import INVESTIGADOR from '../../../data/oficios/investigador.json';
import ALQUIMIA from '../../../data/oficios/alquimia.json';
import CAZA from '../../../data/oficios/caza.json';
import GANADERO from '../../../data/oficios/ganadero.json';
import COCINERO from '../../../data/oficios/cocinero.json';
import SASTRERIA from '../../../data/oficios/sastreria.json';
import CARPINTERIA from '../../../data/oficios/carpinteria.json';
import CONSTRUCCION from '../../../data/oficios/construccion.json';
import DOMESTICACION from '../../../data/oficios/domesticacion.json';
import ARTESANIA from '../../../data/oficios/artesania.json';
import FORJA from '../../../data/oficios/forja.json';
import FMAT from '../../../data/oficios/forja-materiales.json';
import { RANGOS } from './maestria.js';
import { OFICIO_IDS } from './estado.js';
import { grantItem } from '../../shop/inventory.js';

const LISTA = ITEMS.items ?? ITEMS;
const itemDe = (id) => LISTA.find((x) => x.id === id) ?? null;
const ESPECIALIDADES = { mineria: MINERIA, pesca: PESCA, agricultura: AGRICULTURA, lenador: LENADOR, cantera: CANTERA, alfareria: ALFARERIA, recolector: RECOLECTOR, investigador: INVESTIGADOR, alquimia: ALQUIMIA, caza: CAZA, ganadero: GANADERO, cocinero: COCINERO, sastreria: SASTRERIA, carpinteria: CARPINTERIA, construccion: CONSTRUCCION, domesticacion: DOMESTICACION, artesania: ARTESANIA };
const RELLENO = 99;
/**
 * 2.57: cantidad «infinita» de un material en las bolsas de un Personaje DM.
 * Se guarda como número (los oficios cuentan con números) y se muestra «∞»;
 * nunca baja porque `restaurar` devuelve lo gastado.
 */
export const INFINITO = 999;
/** Tabla de materiales de cada oficio con bolsa (los generados —obras, prendas, platos— no van). */
const TABLAS = {
  mineria: MINERIA.minerales, pesca: PESCA.especies, agricultura: AGRICULTURA.cultivos, lenador: LENADOR.recursos, cantera: CANTERA.recursos,
  alfareria: ALFARERIA.recursos, recolector: RECOLECTOR.recursos, investigador: INVESTIGADOR.recursos, caza: CAZA.recursos, ganadero: GANADERO.recursos,
  construccion: CONSTRUCCION.recursos,
};

export const NO_VENDE = 'Un Personaje DM no vende ni da nada a otros personajes.';

/** ¿Es un Personaje DM? (nunca dentro de una campaña) */
export const esPersonajeDm = (c) => c?.settings?.personajeDm === true && !c?.campaign?.id;

/** Todos los objetos que piden los oficios (sin repetir). */
export const suministrosDe = (oficio) => SUM.oficios[oficio] ?? [];
const TODOS = [...new Set(Object.values(SUM.oficios).flat())];

/**
 * Lo pone todo a mano: rangos, especialidades, objetos y materiales.
 * Modifica `c`. → true si cambió algo
 */
export function rellenar(c) {
  if (!esPersonajeDm(c)) return false;
  const antes = JSON.stringify([c.oficios, c.equipment.items]);
  c.oficios ??= {};
  c.oficios.maestria ??= {};
  c.oficios.bolsas ??= {};
  c.oficios.estado ??= {};
  const top = RANGOS.at(-1).xp;
  for (const id of OFICIO_IDS) {
    const esp = Object.keys(ESPECIALIDADES[id]?.especialidades ?? {});
    const xp = id === 'forja' ? top + (FORJA.sinFormacion?.xpNovato ?? 0) : top;
    const m = c.oficios.maestria[id] ?? {};
    c.oficios.maestria[id] = { xp: Math.max(Number(m.xp) || 0, xp), especialidades: [...new Set([...(m.especialidades ?? []), ...esp])] };
  }
  // Herramientas y recipientes (uno de cada); consumibles hasta su máximo.
  let out = c;
  for (const id of TODOS) {
    const item = itemDe(id);
    if (!item) continue;
    const quiero = SUM.gasta[id] ?? 1;
    const tengo = out.equipment.items.filter((it) => it.ref === id && !(Number(it.wear) > 0)).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    if (tengo < quiero) out = grantItem(out, item, quiero - tengo);
  }
  c.equipment = out.equipment;
  // La forja propia, montada.
  const f = c.oficios.estado.forja;
  if (f && typeof f === 'object') f.taller = { ...(f.taller ?? {}), montado: true };
  else c.oficios.estado.forja = { taller: { montado: true } };
  // 2.57: TODOS los materiales de cada oficio, una sola vez (Común) y con cantidad infinita.
  const bolsa = (oficio) => { c.oficios.bolsas[oficio] ??= { contenido: {} }; c.oficios.bolsas[oficio].contenido ??= {}; return c.oficios.bolsas[oficio].contenido; };
  const llenar = (oficio, k) => { const b = bolsa(oficio); if ((b[k] ?? 0) < INFINITO) b[k] = INFINITO; };
  for (const [oficio, tabla] of Object.entries(TABLAS)) for (const r of Object.keys(tabla ?? {})) llenar(oficio, `${r}|comun`);
  for (const m of FMAT.materiales ?? []) llenar(m.oficio, `${m.recurso}|comun`);
  // Sin repetidos: el relleno viejo (2.09–2.56) ponía cada material de la Forja también en Fina
  // (99, en varias pilas). Se quita; lo que el DM sacó trabajando (otra cantidad) se queda.
  for (const m of FMAT.materiales ?? []) {
    const b = bolsa(m.oficio);
    if (b[`${m.recurso}|fina`] === RELLENO) delete b[`${m.recurso}|fina`];
  }
  // Frascos de cada esencia y pureza del Alquimista (cada pureza es un material distinto).
  for (const e of Object.keys(ALQUIMIA.esencias ?? {})) {
    for (const p of Object.keys(ALQUIMIA.purezas ?? {})) llenar('alquimia', `frasco-${e}|${p}`);
  }
  return JSON.stringify([c.oficios, c.equipment.items]) !== antes;
}

const claveItem = (it) => (it.ref ? `r:${it.ref}` : `n:${it.name ?? ''}`);

/**
 * Tras una actividad, devuelve lo que se gastó: materiales de las bolsas,
 * objetos, dinero, horas, cansancio y energía (Taller, espacios de conjuro,
 * recursos). Lo ganado se queda. → personaje nuevo
 */
export function restaurar(antes, despues) {
  if (!esPersonajeDm(despues) || !antes) return despues;
  const c = structuredClone(despues);
  // Bolsas: nada baja.
  for (const [oficio, b] of Object.entries(antes.oficios?.bolsas ?? {})) {
    const cont = c.oficios.bolsas[oficio] ??= { contenido: {} };
    cont.contenido ??= {};
    for (const [k, n] of Object.entries(b?.contenido ?? {})) if ((cont.contenido[k] ?? 0) < n) cont.contenido[k] = n;
  }
  // Objetos: lo que se gastó vuelve (sin desgaste).
  const total = (items) => items.reduce((m, it) => m.set(claveItem(it), (m.get(claveItem(it)) ?? 0) + (Number(it.quantity) || 0)), new Map());
  const ahora = total(c.equipment.items);
  const ya = new Set();
  for (const it of antes.equipment?.items ?? []) {
    const k = claveItem(it);
    if (ya.has(k)) continue;
    ya.add(k);
    const falta = (total(antes.equipment.items).get(k) ?? 0) - (ahora.get(k) ?? 0);
    if (falta <= 0) continue;
    const mismo = c.equipment.items.find((x) => claveItem(x) === k);
    if (mismo) mismo.quantity = (Number(mismo.quantity) || 0) + falta;
    else c.equipment.items.push({ ...structuredClone(it), quantity: falta });
  }
  for (const it of c.equipment.items) if (Number(it.wear) > 0) delete it.wear;
  // Dinero, horas, cansancio y energía.
  const cp = (coins) => ['cp', 'sp', 'gp', 'pp'].reduce((s, k, i) => s + (Number(coins?.[k]) || 0) * [1, 10, 100, 1000][i], 0);
  if (cp(c.equipment.coins) < cp(antes.equipment?.coins)) c.equipment.coins = structuredClone(antes.equipment.coins);
  if (c.oficios?.jornada) c.oficios.jornada = { ...c.oficios.jornada, horas: Math.min(c.oficios.jornada.horas, antes.oficios?.jornada?.dia === c.oficios.jornada.dia ? antes.oficios.jornada.horas : 0), agotado: false };
  if (antes.workshop) c.workshop = { ...c.workshop, energy: antes.workshop.energy ?? null };
  if (antes.spells?.slotsUsed) c.spells = { ...c.spells, slotsUsed: structuredClone(antes.spells.slotsUsed) };
  else if (c.spells?.slotsUsed) { c.spells = { ...c.spells }; delete c.spells.slotsUsed; }
  if (antes.resources) c.resources = { ...c.resources, used: structuredClone(antes.resources.used ?? {}) };
  return c;
}
