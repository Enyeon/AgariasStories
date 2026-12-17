/**
 * El PJ como sastre: todo sale de su ficha real.
 *
 *   B           Destreza + BC (si es competente: oficio de origen,
 *               «Herramientas de tejedor» o «de curtidor») + la maestría.
 *   estaciones  la mesa de corte y el bastidor siempre; la rueca, el telar
 *               y la tina si los compró o los alquiló hoy.
 *   patrones    los iniciales de su rango de maestría, los que descubrió y los
 *               de los patronarios que compró (y todos, para el Personaje DM).
 */
import { SASTRE as S } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';
import { esPersonajeDm } from '../core/dm.js';

const RE_COMPETENCIA = /herramientas de (tejedor|curtidor)|weaver'?s tools|leatherworker'?s tools/i;

/** Estaciones que puede usar hoy. → Set */
export function estacionesHoy(estado, dia) {
  const out = new Set(Object.keys(S.estaciones).filter((k) => S.estaciones[k].fija));
  for (const k of Object.keys(estado?.estaciones ?? {})) if (estado.estaciones[k]) out.add(k);
  for (const [k, d] of Object.entries(estado?.alquiler ?? {})) if (d === dia) out.add(k);
  return out;
}

/** Patrones que conoce. */
export function patronesConocidos(rangoIndice = 0, dm = false, estado = null) {
  const descubiertos = new Set(estado?.patrones ?? []);
  const comprados = new Set(S.patronarios.filter((x) => (estado?.patronarios ?? []).includes(x.id)).flatMap((x) => x.patrones));
  return S.patrones.filter((p) => dm || ((p.fuente ?? 'inicial') === 'inicial' && p.maestria <= rangoIndice) || descubiertos.has(p.id) || comprados.has(p.id));
}

export function perfilSastre(character, sheet, estado, { dia = 0 } = {}) {
  const base = basePerfil(character, sheet, 'sastreria');
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? sheet.proficiencies?.tools ?? [];
  const lista = Array.isArray(prof) ? prof : [];
  const competente = base.competente || lista.some((t) => RE_COMPETENCIA.test(typeof t === 'string' ? t : t?.name ?? ''));
  const des = sheet.scores?.destreza?.modifier ?? 0;
  const competencia = competente ? sheet.proficiency ?? 0 : 0;
  const hpMax = sheet.hp?.max ?? 0;
  const dm = esPersonajeDm(character);
  return {
    ...base,
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B: des + competencia + rango.bono + base.bonoMueble,
    desglose: { destreza: des, competencia, maestria: rango.bono },
    competente,
    dm,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    estaciones: estacionesHoy(estado, dia),
    patrones: patronesConocidos(rango.indice, dm, estado),
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
