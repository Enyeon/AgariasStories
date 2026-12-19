/**
 * El PJ como artesano: todo sale de su ficha real.
 *
 *   B.despensa  Sabiduría + BC (si es competente: oficio de origen, «útiles
 *               de cocinero» o «de cervecero») + la maestría (+1 por un banco
 *               de trabajo o un escritorio).
 *   B.banco     Destreza + BC (oficio de origen o «herramientas de tallista»)
 *               + la maestría (+1 del mueble).
 *   puestos     la olla y el banco siempre; la cuba, las tinajas, el
 *               ahumadero y los moldes si los compró.
 *   estantes    de la cava (Maestro de cava: +4).
 */
import { ART as A } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';
import { esPersonajeDm } from '../core/dm.js';

const RE = {
  despensa: /[uú]tiles de (cocinero|cervecero)|cook'?s utensils|brewer'?s supplies/i,
  banco: /herramientas de tallista|woodcarver'?s tools/i,
};
const ATRIB = { despensa: 'sabiduria', banco: 'destreza' };
const NOMBRE_ATRIB = { sabiduria: 'Sabiduría', destreza: 'Destreza' };

/** Puestos que puede usar. → Set */
export function puestosDe(estado) {
  const out = new Set(Object.keys(A.puestos).filter((k) => A.puestos[k].fija));
  for (const k of Object.keys(estado?.puestos ?? {})) if (estado.puestos[k] && A.puestos[k]) out.add(k);
  return out;
}

export function perfilArtesano(character, sheet, estado) {
  const base = basePerfil(character, sheet, 'artesania');
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? sheet.proficiencies?.tools ?? [];
  const lista = (Array.isArray(prof) ? prof : []).map((t) => (typeof t === 'string' ? t : t?.name ?? ''));
  const esp = new Set(maestria.especialidades);
  const B = {};
  const desglose = {};
  for (const taller of Object.keys(A.talleres)) {
    const atr = ATRIB[taller];
    const mod = sheet.scores?.[atr]?.modifier ?? 0;
    const competente = base.competente || lista.some((t) => RE[taller].test(t));
    const competencia = competente ? sheet.proficiency ?? 0 : 0;
    B[taller] = mod + competencia + rango.bono + base.bonoMueble;
    desglose[taller] = { atributo: NOMBRE_ATRIB[atr], mod, competencia, maestria: rango.bono, mueble: base.bonoMueble };
  }
  const hpMax = sheet.hp?.max ?? 0;
  return {
    ...base,
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B,
    desglose,
    dm: esPersonajeDm(character),
    especialidades: maestria.especialidades,
    esp,
    puestos: puestosDe(estado),
    estantes: A.cava.estantes + (esp.has('bodeguero') ? A.cava.especialidad : 0),
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
