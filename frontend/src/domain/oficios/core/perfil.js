/**
 * Lo común al perfil de cualquier oficio: si es su oficio de origen (con su
 * competencia y un rango de más), su rango de maestría y cómo ve a oscuras.
 */
import { getRace } from '../../../data/index.js';
import { maestriaDe, rangoDe } from './maestria.js';
import { origenDe, RANGO_ORIGEN } from './origen.js';
import { iluminacion } from './luz.js';

export function basePerfil(character, sheet, oficio, { competenteExtra = null } = {}) {
  const origen = origenDe(character, sheet, oficio);
  const maestria = maestriaDe(character, oficio);
  const rangoExtra = origen ? RANGO_ORIGEN : 0;
  const raza = getRace(character?.race?.key);
  return {
    origen,
    competente: Boolean(origen) || Boolean(competenteExtra),
    maestria,
    rangoExtra,
    rango: rangoDe(maestria.xp, rangoExtra),
    ilum: iluminacion(character, `${raza?.info ?? ''}`),
  };
}
