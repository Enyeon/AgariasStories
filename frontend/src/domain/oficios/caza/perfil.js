/**
 * El PJ como cazador. Todas las tiradas suman el bono de su rango de maestría.
 *   rastreo   Supervivencia          acecho   Sigilo
 *   punteria  el mejor de FUE/DES + BC (se supone competente con su arma)
 *   captura   Supervivencia (lazo, red o trampa)
 *   investigacion, labia (Persuasión o Intimidación), fuerza (Atletismo)
 */
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';
import { CAZA } from './datos.js';

const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;

/** Trampas del inventario → Set de tipos de presa que puedes capturar vivas. */
export function capturasPosibles(character) {
  const items = (character?.equipment?.items ?? []).filter((it) => (Number(it.quantity) || 0) > 0);
  const out = { tipos: new Set(), con: [] };
  for (const t of Object.values(CAZA.trampas)) {
    const re = new RegExp(t.patron, 'i');
    if (items.some((it) => re.test(it.name ?? ''))) { out.con.push(t.nombre); for (const x of t.para) out.tipos.add(x); }
  }
  return out;
}

export function perfilCaza(character, sheet) {
  const base0 = basePerfil(character, sheet, 'caza');
  const { maestria, rango, origen, rangoExtra } = base0;
  const m = rango.bono;
  const mods = sheet.scores;
  const esp = new Set(maestria.especialidades);
  const raza = String(character?.race?.key ?? '');
  const afinidades = raza ? CAZA.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
  const labia = [{ fuente: 'Persuasión', valor: skill(sheet, 'Persuasión') }, { fuente: 'Intimidación', valor: skill(sheet, 'Intimidación') }].sort((a, b) => b.valor - a.valor)[0];
  const hpMax = sheet.hp?.max ?? 0;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    rastreo: { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') + m },
    acecho: { fuente: 'Sigilo', valor: skill(sheet, 'Sigilo') + m },
    punteria: { fuente: mods.destreza.modifier >= mods.fuerza.modifier ? 'Destreza' : 'Fuerza', valor: Math.max(mods.destreza.modifier, mods.fuerza.modifier) + sheet.proficiency + m },
    captura: { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') + m },
    investigacion: { fuente: 'Investigación', valor: skill(sheet, 'Investigación') + m },
    labia: { ...labia, valor: labia.valor + m },
    fuerza: { fuente: 'Atletismo', valor: skill(sheet, 'Atletismo') + m },
    salvacion: { constitucion: sheet.saves.find((s) => s.ability === 'constitucion')?.bonus ?? 0 },
    trampas: capturasPosibles(character),
    ventajaRastreo: esp.has('rastreador') || afinidades.some((a) => a.rastrear === 'ventaja'),
    ventajaAcecho: afinidades.some((a) => a.acechar === 'ventaja'),
    ventajaCaptura: esp.has('trampero'),
    afinidades,
    esp,
    especialidades: maestria.especialidades,
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    rango,
    origen,
    rangoExtra,
    inspiracion: base0.inspiracion,
    nivel: sheet.level ?? 1,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
