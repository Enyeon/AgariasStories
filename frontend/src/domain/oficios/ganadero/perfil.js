/**
 * El PJ como ganadero: todo sale de su ficha real.
 *
 *   B        bonificador para cuidar: Trato con animales (de la hoja) o, si
 *            este es su oficio de origen, Sabiduría + BC (el mejor de los dos)
 *            + la maestría del oficio.
 *   lugares  del corral (Corral amplio: +2) + 20 por cada terreno con Establo (2.28).
 *   robo     robar crías: la mejor de Sigilo o Supervivencia.
 *   remordimiento  desventaja al cuidar tras robar una cría sin Inspiración.
 */
import { GANADERO as G } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const skill = (sheet, name) => (sheet?.skills ?? []).find((s) => norm(s.name) === norm(name))?.bonus ?? 0;
const save = (sheet, ability) => (sheet?.saves ?? []).find((s) => s.ability === ability)?.bonus ?? 0;

export function perfilGanadero(character, sheet, { establos = 0, corralExtra = 0 } = {}) {
  const prof = sheet.proficiency;
  const sab = sheet.scores.sabiduria.modifier;
  const { competente, maestria, rango, origen, rangoExtra, inspiracion } = basePerfil(character, sheet, 'ganadero');
  const trato = skill(sheet, 'Trato con animales');
  const porOficio = competente ? sab + prof : -Infinity;
  const fuente = porOficio > trato ? (origen?.fuente ?? 'Oficio de origen') : 'Trato con animales';
  const base = Math.max(trato, porOficio);
  const esp = new Set(maestria.especialidades);
  const hpMax = sheet.hp?.max ?? 0;
  const hpActual = character?.combat?.currentHp ?? hpMax;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B: base + rango.bono,
    desglose: { fuente, base, maestria: rango.bono },
    competente,
    origen,
    inspiracion,
    rangoExtra,
    salvacion: { destreza: save(sheet, 'destreza'), constitucion: save(sheet, 'constitucion') },
    hp: { actual: Math.max(0, hpActual), max: hpMax },
    lugares: G.corral.lugares + (esp.has('corralero') ? G.corral.lugaresEspecialidad : 0) + G.establo.lugares * Math.max(0, Math.trunc(establos) || 0) + Math.max(0, Math.trunc(corralExtra) || 0),
    establos: Math.max(0, Math.trunc(establos) || 0),
    robo: [{ fuente: 'Sigilo', valor: skill(sheet, 'Sigilo') }, { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') }].sort((a, b) => b.valor - a.valor)[0],
    remordimiento: character?.oficios?.estado?.ganadero?.remordimiento === true,
    especialidades: maestria.especialidades,
    esp,
    rango,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
