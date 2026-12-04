/**
 * Biomancia · modificar (AgSt 1.89, fase E4). Funciones puras.
 *
 *   - Temporales: los MUTÁGENOS del Recetario (recetas con `vital`: piden una
 *     esencia vital por dosis). Se beben y duran horas.
 *   - Permanentes: INJERTOS, desde Maestro, con la Biomancia activa y siempre
 *     con el DM. Un injerto gasta una parte del hueco que pide (de la presa
 *     que elijas) y una esencia vital, y siempre trae un EFECTO SECUNDARIO
 *     (al azar; el DM puede cambiarlo). Queda en la ficha como un Rasgo con
 *     efectos automáticos cuando se puede (CA, velocidad, PG, habilidades…).
 *   - Sobre quién: el propio alquimista, uno de sus vínculos u otro PJ que
 *     acepte la oferta en su pantalla de Oficios.
 *
 * Todo número es PROPUESTA (data/oficios/alquimia.json → modificar).
 */
import CFG from '../../../data/oficios/alquimia.json';
import { especieBio } from './biomancia.js';
import { dados, pruebaPj } from '../core/dados.js';
import { RANGOS } from '../core/maestria.js';
import { createTrait } from '../../schema.js';
import { normalizeEffect } from '../../effects.js';

export const MOD = CFG.modificar;
export const INJERTOS = MOD.injertos;
export const injertoDe = (id) => INJERTOS.find((x) => x.id === id) ?? null;
export const SECUNDARIOS = MOD.secundarios;

/** Efecto secundario al azar (con semilla, para que no se pueda repetir). */
export const secundarioAzar = (seed) => dados(seed, 'secundario').pick(SECUNDARIOS);

/**
 * Lo que pide un injerto. → { errores, injerto, especie, cd, nombre, texto }
 * parte = presa de la que sale la parte; vital = presa de la esencia vital.
 */
export function disenarInjerto({ injerto: id, parte, vital }, rangoIndice = 0) {
  const errores = [];
  const injerto = injertoDe(id);
  if (!injerto) return { errores: ['Elige un injerto.'] };
  if (rangoIndice < injerto.rango) errores.push(`«${injerto.nombre}» pide ser ${RANGOS[injerto.rango].nombre}.`);
  const especie = parte ? especieBio(parte) : null;
  if (!especie || !Object.hasOwn(especie.partes, injerto.hueco)) errores.push(`Falta la parte: ${CFG.biomancia.huecos[injerto.hueco].nombre.toLowerCase()} de alguna presa.`);
  const ev = vital ? especieBio(vital) : null;
  if (!ev) errores.push('Falta una esencia vital.');
  const exotico = Boolean(especie?.exotico) || Boolean(ev?.exotico);
  const cd = MOD.cdBase + MOD.cdPorRango * Math.max(0, injerto.rango - MOD.rangoMinimo) + (exotico ? MOD.cdExotico : 0);
  const nombre = especie ? `${injerto.nombre} (${especie.nombre.toLowerCase()})` : injerto.nombre;
  return { errores, injerto, especie, vital: ev, cd, nombre, texto: injerto.texto, horas: MOD.horas };
}

/**
 * Hace el injerto. → { tirada, exito, rechazo, dano, xp } o { error }
 *   Éxito: prende. Fallo: se pierden las piezas. Fallo por 5+ o 1 natural:
 *   rechazo (2d6 necrótico a quien lo recibe, si es el propio alquimista).
 */
export function realizarInjerto({ pj, diseno, seed, propio = false }) {
  if (diseno.errores?.length) return { error: diseno.errores[0] };
  if (pj.rango.indice < MOD.rangoMinimo) return { error: `Los injertos se abren en ${RANGOS[MOD.rangoMinimo].nombre}.` };
  const r = dados(seed, 'injerto');
  const marca = {};
  const t = pruebaPj(r, pj, marca, pj.B, diseno.cd, { ventaja: Boolean(pj.efectos?.biomancia) });
  const rechazo = t.natural === 1 || t.margen <= -5;
  return { tirada: t, exito: t.exito, rechazo, dano: rechazo && propio ? r.roll('2d6') : 0, xp: t.exito ? 30 : 10, inspUsada: Boolean(marca.inspUsada) };
}

/** El Rasgo que queda en la ficha (efectos del injerto y del secundario). */
export function rasgoInjerto({ nombre, texto, efectos = [], secundario, autor = '' }) {
  const sec = secundario ?? { n: 'Efecto secundario', t: 'Lo decide el DM.', efectos: [] };
  return createTrait({
    name: `Injerto: ${nombre}`.slice(0, 120),
    description: `${texto} Efecto secundario — ${sec.n}: ${sec.t}`,
    origin: 'otro',
    originDetail: `Injerto de Biomancia${autor ? ` hecho por ${autor}` : ''}.`,
    effects: [...efectos, ...(sec.efectos ?? [])].map(normalizeEffect).filter(Boolean),
  });
}

/** Lo mismo para un vínculo: se añade a su bloque como rasgo (sólo texto). */
export function rasgoVinculo({ nombre, texto, secundario }) {
  return { name: `Injerto: ${nombre}`.slice(0, 120), text: `${texto} Efecto secundario — ${secundario?.n ?? '—'}: ${secundario?.t ?? ''}`.slice(0, 1000) };
}
