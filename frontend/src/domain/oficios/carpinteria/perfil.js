/**
 * El PJ como carpintero: todo sale de su ficha real.
 *
 *   B           Destreza + BC (si es competente: oficio de origen o
 *               «Herramientas de carpintero») + la maestría. Para aserrar,
 *               Fuerza en vez de Destreza (Bfuerza).
 *   herramientas la mejor sierra, garlopa y juego de gubias del inventario
 *               (o lo improvisado). Las «Herramientas de carpintero» sirven
 *               de las tres, básicas.
 *   estaciones  secadero, caballetes y banco siempre; el torno si lo compró
 *               o lo alquiló hoy.
 *   patrones    los de su rango de maestría (todos, para el Personaje DM).
 */
import { CARP as C } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { mejorHerramienta, oficioHomebrew, tieneRota } from '../core/herramienta.js';
import { coinsInCp } from '../../money.js';
import { esPersonajeDm } from '../core/dm.js';

const RE_COMPETENCIA = /herramientas de carpinter|carpenter'?s tools/i;
export const FAMILIAS = Object.freeze(Object.keys(C.herramientas));

/** Herramientas de una familia en el inventario → id de la tabla. */
function idHerramienta(familia, character) {
  const lista = C.herramientas[familia].lista;
  const reglas = lista.filter((h) => h.patron).map((h) => [new RegExp(h.patron, 'i'), h.id]).reverse(); // las mejores primero
  const ids = new Set(lista.map((h) => h.id));
  return (it) => (ids.has(it.ref) ? it.ref : null)
    ?? (it.ref === 'herr-carpintero' ? 'kit' : null)
    ?? reglas.find(([re]) => re.test(String(it.name ?? '').trim()))?.[1]
    ?? (ids.has(oficioHomebrew(character, it)) ? oficioHomebrew(character, it) : null);
}
const toolDef = (familia) => (id) => C.herramientas[familia].lista.find((h) => h.id === id) ?? C.herramientas[familia].lista[0];

/** La mejor herramienta de una familia (sierra, garlopa, gubias). */
export const herramientaCarp = (familia, character) => ({ familia, ...mejorHerramienta(character?.equipment?.items, idHerramienta(familia, character), toolDef(familia)) });

/** Herramientas rotas de la Carpintería en el inventario. */
export function herramientasRotasCarp(character) {
  const out = [];
  for (const familia of FAMILIAS) {
    const idDe = idHerramienta(familia, character);
    (character?.equipment?.items ?? []).forEach((it, index) => {
      const id = idDe(it);
      if (id && tieneRota(it) && !out.some((x) => x.index === index)) out.push({ index, nombre: it.name, def: toolDef(familia)(id) });
    });
  }
  return out;
}

/** Estaciones que puede usar hoy. → Set */
export function estacionesHoy(estado, dia) {
  const out = new Set(Object.keys(C.estaciones).filter((k) => C.estaciones[k].fija));
  for (const k of Object.keys(estado?.estaciones ?? {})) if (estado.estaciones[k]) out.add(k);
  for (const [k, d] of Object.entries(estado?.alquiler ?? {})) if (d === dia) out.add(k);
  return out;
}

export const patronesConocidos = (rangoIndice = 0, dm = false) => C.patrones.filter((p) => dm || p.maestria <= rangoIndice);

export function perfilCarpintero(character, sheet, estado, { dia = 0 } = {}) {
  const base = basePerfil(character, sheet, 'carpinteria');
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? sheet.proficiencies?.tools ?? [];
  const lista = Array.isArray(prof) ? prof : [];
  const competente = base.competente || lista.some((t) => RE_COMPETENCIA.test(typeof t === 'string' ? t : t?.name ?? ''));
  const des = sheet.scores?.destreza?.modifier ?? 0;
  const fue = sheet.scores?.fuerza?.modifier ?? 0;
  const competencia = competente ? sheet.proficiency ?? 0 : 0;
  const hpMax = sheet.hp?.max ?? 0;
  const dm = esPersonajeDm(character);
  return {
    ...base,
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B: des + competencia + rango.bono + base.bonoMueble,
    Bfuerza: fue + competencia + rango.bono + base.bonoMueble,
    desglose: { destreza: des, fuerza: fue, competencia, maestria: rango.bono, mueble: base.bonoMueble },
    competente,
    dm,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    herramientas: Object.fromEntries(FAMILIAS.map((f) => [f, herramientaCarp(f, character)])),
    estaciones: estacionesHoy(estado, dia),
    patrones: patronesConocidos(rango.indice, dm),
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
