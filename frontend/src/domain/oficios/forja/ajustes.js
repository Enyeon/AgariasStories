/**
 * Forja · Herrería delicada → 🔩 Ajustar el cuerpo (AgSt 2.05).
 * Lo mismo que los injertos de la Biomancia, pero con metal y mecanismos,
 * para los cuerpos que no son orgánicos (Forjados, Autómatas…). Funciones puras.
 * Números en data/oficios/forja.json → ajustes (PROPUESTA).
 */
import F from '../../../data/oficios/forja.json';
import { MATERIALES } from './datos.js';
import { dados, pruebaPj } from '../core/dados.js';
import { sacar, keyOf } from '../core/bolsas.js';
import { RANGOS } from '../core/maestria.js';
import { createTrait } from '../../schema.js';
import { normalizeEffect } from '../../effects.js';
import { pay, formatCp } from '../../money.js';

export const AJ = F.ajustes;
export const RAMAS = F.ramas;
export const AJUSTES = AJ.lista;
export const ajusteDe = (id) => AJUSTES.find((x) => x.id === id) ?? null;
const RE_RAZA = new RegExp(AJ.razas, 'i');

/** Rama de la Forja de una categoría (pesada por defecto). */
export const ramaDe = (categoria) => (RAMAS.delicada.categorias.includes(categoria) ? 'delicada' : 'pesada');

/** ¿El cuerpo de este personaje se ajusta con herrería (no es orgánico)? */
export function esConstructo(character) {
  const r = `${character?.race?.key ?? ''} ${character?.race?.name ?? ''}`;
  return RE_RAZA.test(r);
}

const METALES = MATERIALES.filter((m) => m.tipo === 'metal' && m.oficio === 'mineria');
/** Metal (común o mejor) que hay en las bolsas, en total. */
export function metalDisponible(character) {
  const c = character?.oficios?.bolsas?.mineria?.contenido ?? {};
  return METALES.reduce((t, m) => t + ['comun', 'fina', 'excepcional'].reduce((s, q) => s + (Number(c[keyOf(m.recurso, q)]) || 0), 0), 0);
}

/** CD del ajuste. */
export const cdAjuste = (a) => AJ.cdBase + AJ.cdPorRango * Math.max(0, a.rango - AJ.rangoMinimo);

/** Lo que falta para hacer un ajuste. → [] si se puede */
export function faltaAjuste(character, a, rangoIndice) {
  const f = [];
  if (!esConstructo(character)) f.push('Sólo para cuerpos que no son orgánicos (Forjados, Autómatas…).');
  if (rangoIndice < a.rango) f.push(`Pide ser ${RANGOS[a.rango]?.nombre} de forja.`);
  if (metalDisponible(character) < a.metal) f.push(`Te faltan ${a.metal - metalDisponible(character)} de metal en tus bolsas.`);
  if ((character?.traits ?? []).some((t) => t.name === `Ajuste: ${a.nombre}`)) f.push('Ya tienes este ajuste.');
  return f;
}

/** Gasta `n` de metal, del más barato al más caro y de peor a mejor calidad. */
function gastarMetal(c, n) {
  let falta = n;
  const b = c.oficios.bolsas.mineria;
  for (const m of [...METALES].sort((x, y) => x.pc - y.pc)) {
    for (const q of ['comun', 'fina', 'excepcional']) {
      if (falta <= 0) return;
      const r = sacar(b.contenido, m.recurso, q, falta);
      b.contenido = r.contenido;
      falta -= r.sacado;
    }
  }
}

/**
 * Ajusta el propio cuerpo. → { character, exito, rechazo, dano, tirada, texto, secundario, horas } o { error }
 * Atómico: trabaja sobre una copia.
 */
export function ajustarCuerpo(character, { id, rangoIndice = 0, bono = 0, seed = '', pj = null, autor = '', hpMax = null }) {
  const a = ajusteDe(id);
  if (!a) return { error: 'Elige un ajuste.' };
  const falta = faltaAjuste(character, a, rangoIndice);
  if (falta.length) return { error: falta[0] };
  const c = structuredClone(character);
  const p = pay(c.equipment.coins, a.piezasCp);
  if (!p.ok) return { error: `Las piezas mecánicas cuestan ${formatCp(a.piezasCp)}.` };
  c.equipment.coins = p.coins;
  c.oficios.bolsas = { ...c.oficios.bolsas, mineria: { ...c.oficios.bolsas.mineria, contenido: { ...c.oficios.bolsas.mineria.contenido } } };
  gastarMetal(c, a.metal);
  const r = dados(seed || `ajuste:${id}`, 'ajuste');
  const marca = {};
  const t = pruebaPj(r, pj ?? { inspiracion: false }, marca, bono, cdAjuste(a));
  const rechazo = !t.exito && (t.natural === 1 || t.margen <= -5);
  const dano = rechazo ? r.roll('2d6') : 0;
  let secundario = null;
  if (t.exito) {
    secundario = r.pick(AJ.secundarios);
    c.traits = [...(c.traits ?? []), createTrait({
      name: `Ajuste: ${a.nombre}`.slice(0, 120),
      description: `${a.texto} Efecto secundario — ${secundario.n}: ${secundario.t}`,
      origin: 'otro',
      originDetail: `Herrería delicada${autor ? ` (${autor})` : ''}.`,
      effects: [...(a.efectos ?? []), ...(secundario.efectos ?? [])].map(normalizeEffect).filter(Boolean),
    })];
  }
  if (dano && c.combat) {
    const actual = c.combat.currentHp ?? hpMax;
    if (Number.isFinite(Number(actual))) c.combat.currentHp = Math.max(0, Number(actual) - dano);
  }
  const texto = t.exito ? `🔩 ${a.nombre} encaja en su sitio. ${a.texto} Efecto secundario: ${secundario.n} — ${secundario.t}`
    : rechazo ? `💥 El cuerpo rechaza la pieza: ${dano} de daño contundente y se pierden los materiales.`
      : '❌ No consigues ajustarlo: se pierden los materiales.';
  return { character: c, exito: t.exito, rechazo, dano, tirada: t, texto, secundario, horas: AJ.horas, inspUsada: Boolean(marca.inspUsada), xp: t.exito ? 30 : 10 };
}
