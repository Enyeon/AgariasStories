/**
 * El PJ como agricultor: todo sale de su ficha real.
 *
 *   B        bonificador de agricultura: el mejor modificador entre Sabiduría
 *            y Constitución + BC si es competente (herramientas de granjero,
 *            jardinería, herboristería… o su oficio de origen) + maestría.
 *   cuidado  tratar plagas: la mejor de Naturaleza, Supervivencia o
 *            herramientas (Sabiduría + BC).
 *   aperos   la mejor herramienta del inventario (azada, aperos…): su bono
 *            suma y su nivel dice hasta qué tierra rinde bien.
 */
import { AGRICULTURA as A } from './datos.js';
import { basePerfil } from '../core/perfil.js';
import { coinsInCp } from '../../money.js';

export const MUESCAS_MAX = 3;
const TOOL_BY_REF = { azada: 'azada', 'azada-calidad': 'azada-calidad', 'aperos-maestro': 'aperos-maestro', 'regadera-encantada': 'regadera-encantada' };
const TOOL_BY_NAME = [
  [/regadera encantada|hoz de plata/i, 'regadera-encantada'],
  [/aperos de maestro/i, 'aperos-maestro'],
  [/azada de calidad/i, 'azada-calidad'],
  [/\bazada\b|herramientas de granjero|aperos/i, 'azada'],
];
const toolDef = (id) => A.herramientas.find((h) => h.id === id) ?? A.herramientas[0];
const toolId = (it) => TOOL_BY_REF[it.ref] ?? TOOL_BY_NAME.find(([re]) => re.test(it.name ?? ''))?.[1];

export function aperosDe(character) {
  let best = { ...toolDef('improvisada'), index: -1, muescas: 0 };
  (character?.equipment?.items ?? []).forEach((it, index) => {
    if ((Number(it.quantity) || 0) < 1) return;
    const id = toolId(it);
    if (!id) return;
    const muescas = Math.max(0, Math.min(MUESCAS_MAX, Math.trunc(Number(it.wear) || 0)));
    if (muescas >= MUESCAS_MAX) return;
    const def = toolDef(id);
    if (def.bono > best.bono) best = { ...def, index, muescas, nombreItem: it.name };
  });
  return best;
}

export function aperosRotos(character) {
  return (character?.equipment?.items ?? []).map((it, index) => {
    const id = toolId(it);
    return id && (Number(it.wear) || 0) >= MUESCAS_MAX ? { index, nombre: it.name, def: toolDef(id) } : null;
  }).filter(Boolean);
}

const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;
const save = (sheet, ability) => sheet.saves.find((s) => s.ability === ability)?.bonus ?? 0;

export function afinidadesDe(character) {
  const raza = String(character?.race?.key ?? '');
  return raza ? A.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
}

export function perfilAgricultor(character, sheet) {
  const prof = sheet.proficiency;
  const mods = sheet.scores;
  const { competente, maestria, rango, origen, rangoExtra } = basePerfil(character, sheet, 'agricultura');
  const atributo = mods.sabiduria.modifier >= mods.constitucion.modifier ? 'sabiduria' : 'constitucion';
  const base = mods[atributo].modifier;
  const B = base + (competente ? prof : 0) + rango.bono;
  const cuidado = [
    { fuente: 'Naturaleza', valor: skill(sheet, 'Naturaleza') },
    { fuente: 'Supervivencia', valor: skill(sheet, 'Supervivencia') },
    ...(competente ? [{ fuente: origen?.fuente ?? 'Herramientas', valor: mods.sabiduria.modifier + prof }] : []),
  ].sort((a, b) => b.valor - a.valor)[0];
  const afinidades = afinidadesDe(character);
  const esp = new Set(maestria.especialidades);
  const hpMax = sheet.hp?.max ?? 0;
  const hpActual = character?.combat?.currentHp ?? hpMax;
  const aperos = aperosDe(character);
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B,
    desglose: { atributo, base, competencia: competente ? prof : 0, maestria: rango.bono },
    competente,
    origen,
    rangoExtra,
    cuidado,
    salvacion: { destreza: save(sheet, 'destreza'), constitucion: save(sheet, 'constitucion') },
    hp: { actual: Math.max(0, hpActual), max: hpMax },
    herramienta: aperos,
    /** Hasta qué tierra rinden bien los aperos (Jardinero arcano: +1). */
    nivel: aperos.nivel + (esp.has('arcano') ? 1 : 0),
    parcelas: Math.min(A.parcelas.max, A.parcelas.base + A.parcelas.porRango * rango.indice + (esp.has('hortelano') ? 2 : 0)),
    afinidades,
    ventajaPlagas: esp.has('herbolario') || afinidades.some((a) => a.plagas === 'ventaja'),
    ventajaCosecha: afinidades.some((a) => a.cosecha === 'ventaja'),
    especialidades: maestria.especialidades,
    esp,
    rango,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
