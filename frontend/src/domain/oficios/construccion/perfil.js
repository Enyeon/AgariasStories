/**
 * El PJ como constructor: todo sale de su ficha real.
 *
 *   B            Fuerza + BC (si es competente: oficio de origen o
 *                «Herramientas de albañil») + la maestría + el banco de trabajo.
 *   herramienta  las mejores herramientas de albañil del inventario (o las
 *                manos y una piedra: −2, no se desgastan).
 *   estaciones   la artesa siempre; el banco de cantero y el andamio si los
 *                compró o los alquiló hoy.
 */
import { CONS as C } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { mejorHerramienta, oficioHomebrew, tieneRota } from '../core/herramienta.js';
import { coinsInCp } from '../../money.js';
import { esPersonajeDm } from '../core/dm.js';

const RE_COMPETENCIA = /herramientas de alba[ñn]il|mason'?s tools/i;
const LISTA = C.herramientas.albanil.lista;
const IDS = new Set(LISTA.map((h) => h.id));
const REGLAS = LISTA.filter((h) => h.patron).map((h) => [new RegExp(h.patron, 'i'), h.id]).reverse(); // las mejores primero

/** ¿Qué herramienta de albañil es este objeto? → id de la tabla o null */
function idHerramienta(character) {
  return (it) => (IDS.has(it.ref) ? it.ref : null)
    ?? (it.ref === 'herr-albanil' ? 'kit' : null)
    ?? REGLAS.find(([re]) => re.test(String(it.name ?? '').trim()))?.[1]
    ?? (IDS.has(oficioHomebrew(character, it)) ? oficioHomebrew(character, it) : null);
}
const toolDef = (id) => LISTA.find((h) => h.id === id) ?? LISTA[0];

export const herramientaCons = (character) => mejorHerramienta(character?.equipment?.items, idHerramienta(character), toolDef);

/** Herramientas de albañil rotas en el inventario. */
export function herramientasRotasCons(character) {
  const idDe = idHerramienta(character);
  const out = [];
  (character?.equipment?.items ?? []).forEach((it, index) => {
    const id = idDe(it);
    if (id && tieneRota(it)) out.push({ index, nombre: it.name, def: toolDef(id) });
  });
  return out;
}

/** Estaciones que puede usar hoy. → Set */
export function estacionesHoy(estado, dia) {
  const out = new Set(Object.keys(C.estaciones).filter((k) => C.estaciones[k].fija));
  for (const k of Object.keys(estado?.estaciones ?? {})) if (estado.estaciones[k]) out.add(k);
  for (const [k, d] of Object.entries(estado?.alquiler ?? {})) if (d === dia) out.add(k);
  return out;
}

export function perfilConstructor(character, sheet, estado, { dia = 0 } = {}) {
  const base = basePerfil(character, sheet, 'construccion');
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? sheet.proficiencies?.tools ?? [];
  const lista = Array.isArray(prof) ? prof : [];
  const competente = base.competente || lista.some((t) => RE_COMPETENCIA.test(typeof t === 'string' ? t : t?.name ?? ''));
  const fue = sheet.scores?.fuerza?.modifier ?? 0;
  const des = sheet.scores?.destreza?.modifier ?? 0;
  const competencia = competente ? sheet.proficiency ?? 0 : 0;
  const hpMax = sheet.hp?.max ?? 0;
  const dm = esPersonajeDm(character);
  return {
    ...base,
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B: fue + competencia + rango.bono + base.bonoMueble,
    desglose: { fuerza: fue, destreza: des, competencia, maestria: rango.bono, mueble: base.bonoMueble },
    competente,
    dm,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    herramienta: herramientaCons(character),
    estaciones: estacionesHoy(estado, dia),
    /** Índice del rango (0 = Aprendiz): los encargos difíciles lo piden. El Personaje DM, todos. */
    nivel: dm ? 99 : rango.indice,
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
