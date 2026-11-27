/**
 * El PJ como minero: todo sale de su ficha real (computeSheet), su inventario
 * y su maestría. Nada se copia ni se inventa.
 *
 *   B            bonificador de minería: el mejor modificador entre Fuerza y
 *                Constitución + BC si es competente con herramientas de minero
 *                + el bono de su rango de maestría.
 *   prospeccion  la mejor de Percepción, Investigación, Supervivencia o
 *                herramientas de minero (Sabiduría + BC).
 *   herramienta  el mejor pico de su inventario (o improvisada).
 */
import { MINERIA as M } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';

const TOOL_BY_REF = { 'pico-minero': 'pico-minero', 'pico-calidad': 'pico-calidad', 'pico-maestro': 'pico-maestro', 'pico-runico': 'pico-runico' };
const TOOL_BY_NAME = [
  [/pico\s+(r[úu]nico|m[áa]gico)/i, 'pico-runico'],
  [/pico\s+de\s+maestro/i, 'pico-maestro'],
  [/pico\s+de\s+calidad/i, 'pico-calidad'],
  [/pico\s+de\s+minero/i, 'pico-minero'],
];
export const MUESCAS_MAX = 3;

const toolDef = (id) => M.herramientas.find((h) => h.id === id) ?? M.herramientas[0];

/** El mejor pico del inventario (sin contar los rotos) → { …def, index, muescas }. */
export function herramientaDe(character) {
  let best = { ...toolDef('improvisada'), index: -1, muescas: 0 };
  (character?.equipment?.items ?? []).forEach((it, index) => {
    if ((Number(it.quantity) || 0) < 1) return;
    const id = TOOL_BY_REF[it.ref] ?? TOOL_BY_NAME.find(([re]) => re.test(it.name ?? ''))?.[1];
    if (!id) return;
    const muescas = Math.max(0, Math.min(MUESCAS_MAX, Math.trunc(Number(it.wear) || 0)));
    if (muescas >= MUESCAS_MAX) return;
    const def = toolDef(id);
    if (def.bono > best.bono) best = { ...def, index, muescas, nombreItem: it.name };
  });
  return best;
}

/** Picos rotos del inventario (para repararlos). */
export function picosRotos(character) {
  return (character?.equipment?.items ?? []).map((it, index) => {
    const id = TOOL_BY_REF[it.ref] ?? TOOL_BY_NAME.find(([re]) => re.test(it.name ?? ''))?.[1];
    return id && (Number(it.wear) || 0) >= MUESCAS_MAX ? { index, nombre: it.name, def: toolDef(id) } : null;
  }).filter(Boolean);
}

const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;
const save = (sheet, ability) => sheet.saves.find((s) => s.ability === ability)?.bonus ?? 0;
const hasTool = (sheet, character, re) => sheet.proficiencies.herramientas.some((t) => re.test(t.name))
  || re.test(String(character?.notes?.proficiencies ?? ''));

/** Afinidades de su raza (data/oficios/mineria.json → afinidades). */
export function afinidadesDe(character) {
  const raza = String(character?.race?.key ?? '');
  return raza ? M.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
}

export function perfilMinero(character, sheet) {
  const prof = sheet.proficiency;
  const mods = sheet.scores;
  const base0 = basePerfil(character, sheet, 'mineria');
  const { competente, maestria, rango, origen, rangoExtra, ilum } = base0;
  const fuerte = mods.fuerza.modifier >= mods.constitucion.modifier ? 'fuerza' : 'constitucion';
  const base = mods[fuerte].modifier;
  const B = base + (competente ? prof : 0) + rango.bono;

  const opciones = [
    { fuente: 'Percepción', valor: skill(sheet, 'Percepción') },
    { fuente: 'Investigación', valor: skill(sheet, 'Investigación') },
    { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') },
    ...(competente ? [{ fuente: 'Herramientas de minero', valor: mods.sabiduria.modifier + prof }] : []),
  ].sort((a, b) => b.valor - a.valor);
  const carpintero = hasTool(sheet, character, /carpinter/i);
  const apuntalar = [
    { fuente: 'Atletismo', valor: skill(sheet, 'Atletismo') },
    ...(carpintero ? [{ fuente: 'Herramientas de carpintero', valor: Math.max(mods.fuerza.modifier, mods.destreza.modifier) + prof }] : []),
  ].sort((a, b) => b.valor - a.valor)[0];
  const sigilo = [
    { fuente: 'Sigilo', valor: skill(sheet, 'Sigilo') },
    { fuente: 'Atletismo', valor: skill(sheet, 'Atletismo') },
  ].sort((a, b) => b.valor - a.valor)[0];
  const regateo = [
    { fuente: 'Persuasión', valor: skill(sheet, 'Persuasión') },
    { fuente: 'Engaño', valor: skill(sheet, 'Engaño') },
  ].sort((a, b) => b.valor - a.valor)[0];

  const afinidades = afinidadesDe(character);
  const esp = new Set(maestria.especialidades);
  const hpMax = sheet.hp?.max ?? 0;
  const hpActual = character?.combat?.currentHp ?? hpMax;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    raza: character?.race?.key ?? '',
    B,
    desglose: { atributo: fuerte, base, competencia: competente ? prof : 0, maestria: rango.bono },
    competente,
    prospeccion: opciones[0],
    apuntalar,
    sigilo,
    regateo,
    salvacion: { destreza: save(sheet, 'destreza'), constitucion: save(sheet, 'constitucion') },
    hp: { actual: Math.max(0, hpActual), max: hpMax },
    herramienta: herramientaDe(character),
    afinidades,
    ventajaProspeccion: esp.has('prospector') || afinidades.some((a) => a.prospeccion === 'ventaja'),
    ventajaLeer: afinidades.some((a) => a.leerRoca === 'ventaja'),
    ventajaSalvRoca: afinidades.some((a) => a.salvacionRoca === 'ventaja'),
    golpeFuerteExtra: afinidades.reduce((t, a) => t + (a.golpeFuerte ?? 0), 0),
    especialidades: maestria.especialidades,
    origen,
    rangoExtra,
    /** Luz: 'luz' (del inventario), 'vision' (visión en la oscuridad) u 'oscuras'. */
    ilum,
    esp,
    rango,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
