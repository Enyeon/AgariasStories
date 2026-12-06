/**
 * Forja · ♻️ Deshuesadero (AgSt 2.03): desguazar objetos del inventario para
 * recuperar materiales que van a las bolsas de los oficios (y de ahí, a la Forja).
 *
 * De qué está hecho un objeto, en este orden:
 *   1. lo forjó un PJ y el diseño sigue guardado → sus materiales exactos;
 *   2. es un molde → el material del molde;
 *   3. es una forma de la Forja (arma o armadura del catálogo por `ref`, o se
 *      reconoce por el nombre) → sus partes; el material, el que diga el
 *      nombre («espada de mithril») o el de siempre para ese tipo.
 * Lo que no se reconoce no se puede desguazar (nunca se inventan materiales).
 *
 * Tirada: Fuerza (o Juego de Manos, si es mejor) + herramientas de herrero
 * contra CD 10 + 1 por cada 3 PC de la forma. Rendimiento según el resultado.
 * Números en data/oficios/forja.json → deshuesadero (PROPUESTA).
 */
import F from '../../../data/oficios/forja.json';
import { FORMAS, formaDe, materialDe, materialesPara } from './datos.js';
import { interpretar } from './interprete.js';
import { moldeDeItem } from './moldes.js';
import { forjaDe } from './estado.js';
import { dados, pruebaPj } from '../core/dados.js';
import { keyOf } from '../core/bolsas.js';

export const DESHUESADERO = F.deshuesadero;
const POR_BASE = new Map(FORMAS.filter((f) => f.base).map((f) => [f.base, f]));

/** Material «de siempre» para un tipo de parte. */
function materialPorDefecto(tipo) {
  const id = DESHUESADERO.porDefecto[tipo];
  return (id && materialDe(id)) || materialesPara(tipo).find((m) => m.compra) || null;
}

/**
 * ¿Qué saldría de desguazar este objeto? → { forma, partes: [{ nombre, n, material }], origen } o null.
 * `n` son las unidades de material que lleva la pieza (antes del rendimiento).
 */
export function analizarObjeto(character, it) {
  if (!it || Number(it.quantity) <= 0) return null;
  // 1) Forjado por un PJ con el diseño aún guardado.
  if (it.forja?.diseno) {
    const d = forjaDe(character).disenos.find((x) => x.id === it.forja.diseno);
    const forma = d ? formaDe(d.forma, d.generica) : null;
    if (forma) {
      const partes = forma.partes.map((p) => ({ nombre: p.nombre, n: p.n, material: materialDe(d.materiales?.[p.id]) ?? materialPorDefecto(p.tipo) })).filter((p) => p.material);
      if (partes.length) return { forma, partes, origen: 'forjado' };
    }
  }
  // 2) Un molde: su material.
  const m = moldeDeItem(it);
  if (m) {
    const forma = formaDe(`molde-${m.id}`);
    const mat = materialDe(m.mat) ?? materialDe('cantera:granito');
    return forma && mat ? { forma, partes: [{ nombre: 'Cuerpo del molde', n: forma.partes[0].n, material: mat }], origen: 'molde' } : null;
  }
  // 3) Una forma reconocible.
  let forma = it.ref ? POR_BASE.get(it.ref) ?? formaDe(it.ref) : null;
  const r = interpretar(String(it.name ?? ''));
  if (!forma && r.forma) forma = formaDe(r.forma);
  if (!forma || forma.categoria === 'otro') return null;
  const nombrados = r.materiales.map(materialDe).filter(Boolean);
  const partes = forma.partes.map((p) => {
    const delNombre = nombrados.find((x) => materialesPara(p.tipo).includes(x));
    return { nombre: p.nombre, n: p.n, material: delNombre ?? materialPorDefecto(p.tipo) };
  }).filter((p) => p.material);
  return partes.length ? { forma, partes, origen: 'catalogo' } : null;
}

/** Objetos del inventario que se pueden desguazar: [{ index, item, analisis, cd }]. */
export function desguazables(character) {
  return (character?.equipment?.items ?? []).map((item, index) => {
    if (item.equipped || item.attuned) return null;
    const analisis = analizarObjeto(character, item);
    return analisis ? { index, item, analisis, cd: cdDesguace(analisis.forma) } : null;
  }).filter(Boolean);
}

export const cdDesguace = (forma) => DESHUESADERO.cd + Math.floor((forma?.pc ?? 0) / DESHUESADERO.cdPorPc);

/** Rendimiento según la tirada. */
function rendimiento(t) {
  const R = DESHUESADERO.rendimiento;
  if (t.natural === 1 || (!t.exito && t.margen <= -5)) return { k: 'pifia', f: R.pifia, calidad: 'pobre' };
  if (!t.exito) return { k: 'fallo', f: R.fallo, calidad: 'pobre' };
  if (t.natural === 20 || t.margen >= 10) return { k: 'excelente', f: R.excelente, calidad: 'comun' };
  if (t.margen >= 5) return { k: 'bueno', f: R.bueno, calidad: 'comun' };
  return { k: 'exito', f: R.exito, calidad: 'comun' };
}

/**
 * Desguaza una unidad del objeto `index`. → { character, recuperado: [{ oficio, recurso, nombre, calidad, n }], tirada, texto, horas } o { error }
 * Atómico: si algo falla no cambia nada (trabaja sobre una copia).
 */
export function desguazar(character, { index, bono = 0, seed = '', pj = null }) {
  const it = character?.equipment?.items?.[index];
  if (!it) return { error: 'Ese objeto ya no está.' };
  if (it.equipped || it.attuned) return { error: 'Quítatelo (y deshaz la sintonía) antes de desguazarlo.' };
  const a = analizarObjeto(character, it);
  if (!a) return { error: 'No sabes de qué está hecho: no se puede desguazar.' };
  const c = structuredClone(character);
  const marca = {};
  const r = dados(seed || `desguace:${index}:${it.name}`, 'deshuesadero', it.name);
  const t = pruebaPj(r, pj ?? { inspiracion: false }, marca, bono, cdDesguace(a.forma));
  const ren = rendimiento(t);
  // Se gasta una unidad del objeto.
  const obj = c.equipment.items[index];
  const q = (Number(obj.quantity) || 1) - 1;
  if (q > 0) obj.quantity = q;
  else c.equipment.items.splice(index, 1);
  // Lo recuperado, por material, a la bolsa de su oficio.
  const porMat = new Map();
  for (const p of a.partes) porMat.set(p.material.id, { material: p.material, n: (porMat.get(p.material.id)?.n ?? 0) + p.n });
  const recuperado = [];
  for (const { material, n } of porMat.values()) {
    const k = ren.f >= 1 ? n : ren.k === 'exito' || ren.k === 'bueno' ? Math.max(1, Math.round(n * ren.f)) : Math.floor(n * ren.f);
    if (k <= 0) continue;
    const [oficio, recurso] = material.id.split(':');
    c.oficios = { ...(c.oficios ?? {}) };
    c.oficios.bolsas = { ...(c.oficios.bolsas ?? {}) };
    const b = { ...(c.oficios.bolsas[oficio] ?? { contenido: {} }) };
    const key = keyOf(recurso, ren.calidad);
    b.contenido = { ...(b.contenido ?? {}), [key]: (b.contenido?.[key] ?? 0) + k };
    c.oficios.bolsas[oficio] = b;
    recuperado.push({ oficio, recurso, nombre: material.nombre, calidad: ren.calidad, n: k });
  }
  const lista = recuperado.map((x) => `${x.n} ${x.nombre.toLowerCase()}${x.calidad === 'pobre' ? ' (pobre)' : ''}`).join(', ');
  const texto = ren.k === 'pifia' ? `💥 ${it.name} se hace añicos: no aprovechas nada.`
    : `♻️ Desguazas ${it.name}${lista ? `: recuperas ${lista}` : ': no sacas nada útil'}.${ren.k === 'excelente' ? ' ¡Sin desperdiciar nada!' : ''}`;
  return { character: c, recuperado, tirada: t, texto, horas: DESHUESADERO.horas, inspUsada: Boolean(marca.inspUsada), origen: a.origen };
}
