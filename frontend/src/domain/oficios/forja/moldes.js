/**
 * Forja · moldes, planos y descubrimientos (AgSt 1.99). Funciones puras.
 *
 *   Molde  herramienta del inventario (item.molde = { id, dur, max, mat }).
 *          Funde las piezas de metal de las formas que admite: menos CD y
 *          menos horas, y pierde durabilidad (pequeña 1 … extraordinaria 4).
 *          Sin durabilidad no se puede usar hasta repararlo. Uno comprado en
 *          la Tienda (ref «molde-<id>») empieza con la durabilidad máxima.
 *   Plano  conocimiento: el documento (item.plano = { id } o ref «plano-<id>»)
 *          se estudia y se consume; queda en forja.planos. Vender o perder un
 *          molde no quita lo aprendido.
 *   Descubrimientos  la primera vez que forjas una forma con un material
 *          principal (variante) y combinaciones ocultas (forja-moldes.json →
 *          descubrimientos) que enseñan un plano.
 *
 * Todo número sale de data/oficios/forja-moldes.json.
 */
import D from '../../../data/oficios/forja-moldes.json';
import { createItem } from '../../schema.js';
import { RANGOS } from '../core/maestria.js';
import { dados, pruebaPj } from '../core/dados.js';
import { pay, formatCp } from '../../money.js';

export const MOLDES_CFG = D;
export const RAREZAS_MOLDE = D.rarezas;
export const ORDEN_RAREZA_MOLDE = Object.keys(D.rarezas);
export const CATEGORIAS_MOLDE = D.categorias;
export const MOLDES = Object.freeze(D.moldes.map((m) => Object.freeze({ ...m, formaMolde: `molde-${m.id}` })));
export const PLANOS = Object.freeze(D.planos.map((p) => Object.freeze(p)));
export const DESCUBRIMIENTOS = Object.freeze(D.descubrimientos.map((x) => Object.freeze(x)));
const MOLDE = new Map(MOLDES.map((m) => [m.id, m]));
const PLANO = new Map(PLANOS.map((p) => [p.id, p]));
export const moldeDef = (id) => MOLDE.get(id) ?? null;
export const planoDef = (id) => PLANO.get(id) ?? null;
export const desgasteDe = (def) => D.desgaste[def?.tamano] ?? 1;
const ORDEN_CAL_OBRA = ['defectuoso', 'comun', 'bueno', 'excelente', 'obra-maestra'];

/** Durabilidad máxima según el material del cuerpo del molde («cantera:arcilla», «mineria:mithril»…). */
export function durabilidadMaterial(matId) {
  const t = D.durabilidad;
  if (Number.isFinite(t[matId])) return t[matId];
  const [oficio] = String(matId ?? '').split(':');
  if (oficio === 'cantera' && Number.isFinite(t['cantera:*'])) return t['cantera:*'];
  return t.metal ?? 50;
}

/** Nombre del material de un molde para mostrar («Acero», «Piedra tratada»…). */
export function nombreMaterialMolde(matId) {
  const n = D.nombresMaterial;
  return n[matId] ?? (String(matId ?? '').startsWith('cantera:') ? n['cantera:*'] : n.metal) ?? '';
}

/** Durabilidad de un molde comprado (sin material propio): la de su rareza, en piedra o metal. PROPUESTA */
const durCompra = (def) => (ORDEN_RAREZA_MOLDE.indexOf(def.rareza) >= 2 ? durabilidadMaterial('mineria:hierro') : durabilidadMaterial('metal'));

/**
 * Los datos de molde de un objeto del inventario, o null. Los comprados en la
 * Tienda (ref «molde-<id>») todavía no tienen `molde`: empiezan nuevos.
 */
export function moldeDeItem(it) {
  if (!it) return null;
  const id = it.molde?.id ?? /^molde-([a-z0-9-]{1,40})$/.exec(it.ref ?? '')?.[1] ?? null;
  const def = id ? moldeDef(id) : null;
  if (!def) return null;
  const max = Math.max(1, Math.trunc(Number(it.molde?.max) || durCompra(def)));
  const dur = Math.max(0, Math.min(max, Math.trunc(Number.isFinite(Number(it.molde?.dur)) ? Number(it.molde.dur) : max)));
  return { id, def, dur, max, mat: it.molde?.mat ?? '' };
}

/** Los moldes del PJ: [{ index, item, id, def, dur, max, mat }]. */
export function moldesDe(character) {
  return (character?.equipment?.items ?? []).map((it, index) => ({ index, item: it, ...moldeDeItem(it) })).filter((m) => m.def && Number(m.item.quantity) > 0);
}

/** ¿Este molde sirve para esta forma? */
export const moldeSirve = (def, formaId) => Boolean(def?.formas?.includes(formaId));

/**
 * Moldes del PJ que pueden fundir una forma, del más gastado al más nuevo que
 * aguante el desgaste (se usa primero el que más rinde).
 */
export function moldesPara(moldes, formaId) {
  return (moldes ?? []).filter((m) => moldeSirve(m.def, formaId)).sort((a, b) => b.dur - a.dur);
}

/** Plano de un objeto del inventario (item.plano o ref «plano-<id>»). */
export function planoDeItem(it) {
  const id = it?.plano?.id ?? (/^plano-[a-z0-9-]{1,40}$/.test(it?.ref ?? '') ? it.ref : null);
  return id && planoDef(id) ? id : null;
}

/** Planos sin aprender que el PJ lleva encima: [{ index, item, id, def }]. */
export function planosEnInventario(character) {
  return (character?.equipment?.items ?? []).map((it, index) => ({ index, item: it, id: planoDeItem(it) })).filter((x) => x.id && Number(x.item.quantity) > 0).map((x) => ({ ...x, def: planoDef(x.id) }));
}

/** Rango de forja que pide estudiar un plano. */
export const rangoPlano = (def) => RAREZAS_MOLDE[def?.rareza]?.rangoPlano ?? 0;

/**
 * Estudiar un plano del inventario: se consume y queda aprendido.
 * f = estado de forja mutable de la copia `c`. → { error } o { plano, texto }
 */
export function aprenderPlano(c, f, { index, rangoIndice = 0, dia = 0 }) {
  const it = c.equipment.items[index];
  const id = planoDeItem(it);
  const def = planoDef(id);
  if (!def) return { error: 'Eso no es un plano.' };
  if (f.planos[id]) return { error: `Ya sabes «${def.nombre}».` };
  const min = rangoPlano(def);
  if (rangoIndice < min) return { error: `Para entender este plano necesitas el rango ${RANGOS[min]?.nombre ?? min} de forja.` };
  const q = (Number(it.quantity) || 0) - 1;
  if (q > 0) it.quantity = q;
  else c.equipment.items.splice(index, 1);
  f.planos = { ...f.planos, [id]: { via: 'plano', dia } };
  return { plano: def, texto: `📜 Aprendes «${def.nombre}». ${def.texto}` };
}

/** Un plano físico para el inventario (recompensa, DM, Tienda). */
export function itemPlano(id) {
  const def = planoDef(id);
  if (!def) return null;
  return createItem({ name: def.nombre, quantity: 1, notes: `Plano de forja (${RAREZAS_MOLDE[def.rareza]?.nombre ?? def.rareza}). ${def.texto} Se estudia en la Forja → 📚 Biblioteca.`, ref: def.id, weight: 0.5, cat: 'equipo', plano: { id: def.id } });
}

/** Un molde nuevo para el inventario (forjado o concedido). */
export function itemMolde(id, { mat = '', max = null, autor = '', calidad = 'comun' } = {}) {
  const def = moldeDef(id);
  if (!def) return null;
  const mx = Math.max(1, Math.trunc(Number(max) || (mat ? durabilidadMaterial(mat) : durCompra(def))));
  const r = RAREZAS_MOLDE[def.rareza];
  return createItem({
    name: def.nombre, quantity: 1, ref: `molde-${def.id}`, weight: desgasteDe(def) * 2, cat: 'herramienta', icon: '🧱',
    notes: `Molde ${r?.nombre.toLowerCase() ?? ''}${mat ? ` de ${nombreMaterialMolde(mat).toLowerCase()}` : ''}. ${def.texto} Sirve para: ${def.formas.length} forma${def.formas.length === 1 ? '' : 's'} (ver la Biblioteca de la Forja).${autor ? ` Hecho por ${autor} (${calidad}).` : ''}`.slice(0, 1000),
    valueCp: r?.precioCp ?? 0,
    molde: { id: def.id, dur: mx, max: mx, ...(mat ? { mat } : {}) },
  });
}

/** Gasta durabilidad de un molde (el objeto del inventario de la copia; lo muta). */
export function gastarMolde(it, desgaste) {
  const m = moldeDeItem(it);
  if (!m) return false;
  it.molde = { id: m.id, dur: Math.max(0, m.dur - desgaste), max: m.max, ...(m.mat ? { mat: m.mat } : {}) };
  return true;
}

/** CD para reparar un molde. */
export const cdReparar = (def) => D.reparar.cd + D.reparar.cdPorRareza * Math.max(0, ORDEN_RAREZA_MOLDE.indexOf(def?.rareza));
/** Lo que cuesta reparar un molde (material). */
export const costeReparar = (def) => Math.round((RAREZAS_MOLDE[def?.rareza]?.precioCp ?? 0) * D.reparar.costeFraccion);

/**
 * Reparar un molde (Destreza). → { character, texto, tirada, horas } o { error }
 * pj = perfil de forja (para el bono); bonoDes = mod. de Destreza + competencia.
 */
export function repararMolde(character, { index, bono = 0, seed = '', pj = null }) {
  const c = structuredClone(character);
  const it = c.equipment.items[index];
  const m = moldeDeItem(it);
  if (!m) return { error: 'Ese molde ya no está.' };
  if (m.dur >= m.max) return { error: 'Ese molde está entero.' };
  const coste = costeReparar(m.def);
  if (coste > 0) {
    const p = pay(c.equipment.coins, coste);
    if (!p.ok) return { error: `Reparar este molde cuesta ${formatCp(coste)} de material.` };
    c.equipment.coins = p.coins;
  }
  const r = dados(seed || `reparar:${index}:${m.dur}`, 'molde', m.id);
  const marca = {};
  const t = pruebaPj(r, pj ?? { inspiracion: false }, marca, bono, cdReparar(m.def));
  const nueva = t.exito ? m.max : t.margen > -5 ? Math.max(m.dur, Math.ceil(m.max / 2)) : m.dur;
  it.molde = { id: m.id, dur: nueva, max: m.max, ...(m.mat ? { mat: m.mat } : {}) };
  const texto = t.exito ? `🧱 ${m.def.nombre} queda como nuevo (${nueva}/${m.max}).`
    : nueva > m.dur ? `🧱 Lo arreglas a medias: ${nueva}/${m.max}.` : `💨 No consigues repararlo (${m.dur}/${m.max}).`;
  return { character: c, texto, tirada: t, horas: D.reparar.horas, inspUsada: Boolean(marca.inspUsada) };
}

/**
 * Descubrimientos al entregar una obra. f = estado de forja mutable.
 * → [{ id, tipo: 'variante'|'especial', nombre, texto, plano? }]
 */
export function registrarDescubrimientos(f, { forma, partes = [], calidad = 'comun', dia = 0 }) {
  const nuevos = [];
  const ya = new Set(f.descubrimientos.map((x) => x.id));
  const mats = partes.filter((p) => p.material).map((p) => p.material.id);
  const principal = partes.find((p) => p.material)?.material ?? null;
  if (forma && principal) {
    const id = `var:${forma.id}:${principal.id}`.slice(0, 80);
    if (!ya.has(id)) nuevos.push({ id, tipo: 'variante', nombre: `${forma.nombre} de ${principal.nombre.toLowerCase()}`, texto: 'Primera vez que la haces con este material.', forma: forma.id, material: principal.id });
  }
  for (const x of DESCUBRIMIENTOS) {
    const id = `esp:${x.id}`;
    if (ya.has(id) || !forma || !x.formas.includes(forma.id) || !mats.includes(x.material)) continue;
    if (ORDEN_CAL_OBRA.indexOf(calidad) < ORDEN_CAL_OBRA.indexOf(x.calidadMin ?? 'comun')) continue;
    nuevos.push({ id, tipo: 'especial', nombre: x.nombre, texto: x.texto, forma: forma.id, material: x.material, ...(x.plano ? { plano: x.plano } : {}) });
  }
  for (const n of nuevos) {
    if (n.plano && !f.planos[n.plano]) f.planos = { ...f.planos, [n.plano]: { via: 'descubrimiento', dia } };
  }
  f.descubrimientos = [...nuevos.map((n) => ({ id: n.id, tipo: n.tipo, nombre: n.nombre, forma: n.forma, material: n.material, calidad, dia, ...(n.plano ? { plano: n.plano } : {}) })), ...f.descubrimientos].slice(0, 150);
  return nuevos;
}

/** Pistas de los descubrimientos especiales que aún no hiciste. */
export function pistas(f) {
  const ya = new Set(f.descubrimientos.map((x) => x.id));
  return DESCUBRIMIENTOS.filter((x) => !ya.has(`esp:${x.id}`)).map((x) => ({ id: x.id, pista: x.pista }));
}

/**
 * El DM da un molde o un plano (recompensa de misión, cofre, jefe, evento…).
 * que: «molde:<id>», «plano:<id>» (papel para estudiar) o «saber:<id>» (lo aprende ya).
 * → { character, events } o { error }
 */
export function concederForja(character, que, motivo = '') {
  const [tipo, id] = String(que ?? '').split(':');
  const c = structuredClone(character);
  const m = String(motivo ?? '').trim().slice(0, 120);
  const por = m ? ` (${m})` : '';
  if (tipo === 'molde') {
    const it = itemMolde(id);
    if (!it) return { error: 'Elige un molde.' };
    c.equipment.items.push(it);
    return { character: c, events: [{ kind: 'objeto', text: `Recibe el ${it.name.toLowerCase()}${por}.`, visibility: 'publico', data: { molde: id } }] };
  }
  const def = planoDef(id);
  if (!def) return { error: 'Elige un plano.' };
  if (tipo === 'plano') {
    c.equipment.items.push(itemPlano(id));
    return { character: c, events: [{ kind: 'objeto', text: `Recibe el «${def.nombre}»${por}.`, visibility: 'publico', data: { plano: id } }] };
  }
  c.oficios ??= {};
  c.oficios.estado = { ...(c.oficios.estado ?? {}) };
  const f = c.oficios.estado.forja ?? {};
  c.oficios.estado.forja = { ...f, planos: { ...(f.planos ?? {}), [id]: { via: 'dm', dia: 0 } } };
  return { character: c, events: [{ kind: 'nota', text: `El DM le enseña «${def.nombre}»${por}.`, visibility: 'publico', data: { plano: id } }] };
}
