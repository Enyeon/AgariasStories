/**
 * El PJ como pescador: todo sale de su ficha real (computeSheet), su
 * inventario y su maestría.
 *
 *   B        bonificador de pesca: el mejor modificador entre Destreza y
 *            Sabiduría + BC si es competente con aparejos de pesca + el bono
 *            de su rango de maestría.
 *   lectura  «leer el agua» (la picada): la mejor de Supervivencia,
 *            Naturaleza, Percepción o aparejos de pesca (Sabiduría + BC).
 *   cana     la mejor caña de su inventario (o una improvisada).
 *   barco    su mejor barco (Construcción, 2.60): bono a la picada donde se pesca en barca.
 */
import { mejorHerramienta, oficioHomebrew, tieneRota } from '../core/herramienta.js';
import { PESCA as P } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';
import { barcoDe } from '../construccion/vehiculos.js';

const TOOL_BY_REF = { 'cana-pesca': 'cana-pesca', 'cana-calidad': 'cana-calidad', 'cana-maestro': 'cana-maestro', 'cana-encantada': 'cana-encantada' };
const TOOL_BY_NAME = [
  [/ca[ñn]a\s+(encantada|m[áa]gica)/i, 'cana-encantada'],
  [/ca[ñn]a\s+de\s+maestro/i, 'cana-maestro'],
  [/ca[ñn]a\s+de\s+calidad/i, 'cana-calidad'],
  [/ca[ñn]a\s+de\s+pesca/i, 'cana-pesca'],
];
export { MUESCAS_MAX } from '../core/herramienta.js';

const toolDef = (id) => P.herramientas.find((h) => h.id === id) ?? P.herramientas[0];
const toolId = (it) => TOOL_BY_REF[it.ref] ?? TOOL_BY_NAME.find(([re]) => re.test(it.name ?? ''))?.[1];

/** La mejor caña del inventario (sin contar las rotas) → { …def, index, muescas }. */
export function canaDe(character) {
  return mejorHerramienta(character?.equipment?.items, (it) => toolId(it) ?? TOOL_BY_REF[oficioHomebrew(character, it)], toolDef);
}

/** Cañas rotas del inventario (para repararlas). */
export function canasRotas(character) {
  return (character?.equipment?.items ?? []).map((it, index) => {
    const id = toolId(it) ?? TOOL_BY_REF[oficioHomebrew(character, it)];
    return id && tieneRota(it) ? { index, nombre: it.name, def: toolDef(id) } : null;
  }).filter(Boolean);
}

const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;
const save = (sheet, ability) => sheet.saves.find((s) => s.ability === ability)?.bonus ?? 0;

export function afinidadesDe(character) {
  const raza = String(character?.race?.key ?? '');
  return raza ? P.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
}

export function perfilPescador(character, sheet, { dia = Infinity } = {}) {
  const prof = sheet.proficiency;
  const mods = sheet.scores;
  const base0 = basePerfil(character, sheet, 'pesca');
  const { competente, maestria, rango, origen, rangoExtra, ilum } = base0;
  const atributo = mods.destreza.modifier >= mods.sabiduria.modifier ? 'destreza' : 'sabiduria';
  const base = mods[atributo].modifier;
  const B = base + (competente ? prof : 0) + rango.bono;
  const lectura = [
    { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') },
    { fuente: 'Naturaleza', valor: skill(sheet, 'Naturaleza') },
    { fuente: 'Percepción', valor: skill(sheet, 'Percepción') },
    ...(competente ? [{ fuente: 'Aparejos de pesca', valor: mods.sabiduria.modifier + prof }] : []),
  ].sort((a, b) => b.valor - a.valor)[0];
  const sigilo = [
    { fuente: 'Sigilo', valor: skill(sheet, 'Sigilo') },
    { fuente: 'Atletismo', valor: skill(sheet, 'Atletismo') },
  ].sort((a, b) => b.valor - a.valor)[0];
  const afinidades = afinidadesDe(character);
  const esp = new Set(maestria.especialidades);
  const hpMax = sheet.hp?.max ?? 0;
  const hpActual = character?.combat?.currentHp ?? hpMax;
  const cana = canaDe(character);
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    raza: character?.race?.key ?? '',
    B,
    desglose: { atributo, base, competencia: competente ? prof : 0, maestria: rango.bono },
    competente,
    lectura,
    sigilo,
    salvacion: { fuerza: save(sheet, 'fuerza'), destreza: save(sheet, 'destreza'), constitucion: save(sheet, 'constitucion') },
    hp: { actual: Math.max(0, hpActual), max: hpMax },
    herramienta: cana,
    /** Resistencia efectiva de la caña (Pescador de altura: +1). */
    resistencia: cana.resistencia + (esp.has('altura') ? 1 : 0),
    /** Tensión que aguanta el sedal. */
    sedal: P.sedal.base + (esp.has('nudos') ? 1 : 0) + afinidades.reduce((t, a) => t + (a.sedal ?? 0), 0),
    afinidades,
    ventajaLectura: esp.has('paciente') || afinidades.some((a) => a.lectura === 'ventaja'),
    ventajaLecturaZonaI: afinidades.some((a) => a.lecturaZonaI === 'ventaja'),
    ventajaSalvAgua: afinidades.some((a) => a.salvacionAgua === 'ventaja'),
    especialidades: maestria.especialidades,
    origen,
    inspiracion: base0.inspiracion,
    rangoExtra,
    /** Luz: 'luz' (del inventario), 'vision' (visión en la oscuridad) u 'oscuras'. */
    ilum,
    esp,
    rango,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
    /** 2.60: su mejor barco terminado (Construcción): +bono a la picada en las zonas con barca. */
    barco: barcoDe(character, dia),
  };
}
