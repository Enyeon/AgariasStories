/**
 * El PJ como domador: todo sale de su ficha real.
 *
 *   B        bonificador para domar y cuidar: Trato con animales (de la hoja) o,
 *            si este es su oficio de origen, Sabiduría + BC (el mejor de los dos)
 *            + la maestría del oficio.
 *   lugares  del Campo (Campo amplio: +3) + 10 por cada terreno con Establo.
 *   jaulas   para las indomables (Carcelero: +2) + 1 por cada terreno con Establo.
 */
import { DOM } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const skill = (sheet, name) => (sheet?.skills ?? []).find((s) => norm(s.name) === norm(name))?.bonus ?? 0;

export function perfilDomesticador(character, sheet, { establos = 0 } = {}) {
  const prof = sheet.proficiency;
  const sab = sheet.scores.sabiduria.modifier;
  const { competente, maestria, rango, origen, rangoExtra, inspiracion } = basePerfil(character, sheet, 'domesticacion');
  const trato = skill(sheet, 'Trato con animales');
  const porOficio = competente ? sab + prof : -Infinity;
  const fuente = porOficio > trato ? (origen?.fuente ?? 'Oficio de origen') : 'Trato con animales';
  const base = Math.max(trato, porOficio);
  const esp = new Set(maestria.especialidades);
  const est = Math.max(0, Math.trunc(establos) || 0);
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
    hp: { actual: Math.max(0, hpActual), max: hpMax },
    lugares: DOM.campo.lugares + (esp.has('campero') ? DOM.campo.lugaresEspecialidad : 0) + DOM.campo.porEstablo * est,
    jaulas: DOM.jaulas.max + (esp.has('carcelero') ? DOM.jaulas.especialidad : 0) + DOM.jaulas.porEstablo * est,
    establos: est,
    especialidades: maestria.especialidades,
    esp,
    rango,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
