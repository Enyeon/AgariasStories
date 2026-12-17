/**
 * El PJ en un oficio de faena: todo sale de su ficha (computeSheet), su
 * inventario y su maestría.
 *
 *   B          el mejor de los atributos del oficio + BC si es competente
 *              (herramientas del oficio u oficio de origen) + bono de maestría
 *   pericia    la habilidad para «leer» el material (o B si es mejor)
 *   herramienta la mejor del inventario (hacha, cuñas, torno…) o improvisada
 *   efectos    lo que suman especialidades y afinidades de raza
 */
import { basePerfil } from '../core/perfil.js';
import { mejorHerramienta, oficioHomebrew, tieneRota } from '../core/herramienta.js';
import { coinsInCp } from '../../money.js';

const NOMBRE_ATRIB = { fuerza: 'Fuerza', destreza: 'Destreza', constitucion: 'Constitución', inteligencia: 'Inteligencia', sabiduria: 'Sabiduría', carisma: 'Carisma' };
const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;
const save = (sheet, ability) => sheet.saves.find((s) => s.ability === ability)?.bonus ?? 0;

/** Herramientas del oficio en el inventario → id de la tabla. */
function idHerramienta(cfg, character) {
  const reglas = cfg.herramientas.filter((h) => h.patron).map((h) => [new RegExp(h.patron, 'i'), h.id]).reverse(); // las mejores primero
  const ids = new Set(cfg.herramientas.map((h) => h.id));
  return (it) => (ids.has(it.ref) ? it.ref : null)
    ?? reglas.find(([re]) => re.test(it.name ?? ''))?.[1]
    ?? (ids.has(oficioHomebrew(character, it)) ? oficioHomebrew(character, it) : null);
}
const toolDef = (cfg) => (id) => cfg.herramientas.find((h) => h.id === id) ?? cfg.herramientas[0];

export const herramientaFaena = (cfg, character) => mejorHerramienta(character?.equipment?.items, idHerramienta(cfg, character), toolDef(cfg));
export function herramientasRotas(cfg, character) {
  const idDe = idHerramienta(cfg, character);
  return (character?.equipment?.items ?? []).map((it, index) => {
    const id = idDe(it);
    return id && tieneRota(it) ? { index, nombre: it.name, def: toolDef(cfg)(id) } : null;
  }).filter(Boolean);
}

export function afinidadesFaena(cfg, character) {
  const raza = String(character?.race?.key ?? '');
  return raza ? cfg.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
}

export function perfilFaena(character, sheet, cfg) {
  const prof = sheet.proficiency;
  const reComp = cfg.competencia ? new RegExp(cfg.competencia, 'i') : null;
  const conHerr = Boolean(reComp) && (sheet.proficiencies.herramientas.some((t) => reComp.test(t.name)) || reComp.test(String(character?.notes?.proficiencies ?? '')));
  const base0 = basePerfil(character, sheet, cfg.id, { competenteExtra: conHerr || null });
  const { competente, maestria, rango, origen, rangoExtra } = base0;
  const atributo = [...cfg.atributos].sort((a, b) => sheet.scores[b].modifier - sheet.scores[a].modifier)[0];
  const base = sheet.scores[atributo].modifier;
  // 2.02: un oficio puede usar una habilidad (Alfarería → Juego de Manos) si es mejor que atributo + herramienta.
  const porOficio = base + (competente ? prof : 0);
  const habAlt = cfg.alternativa ? skill(sheet, cfg.alternativa) : -Infinity;
  const usaHab = habAlt > porOficio;
  const B = (usaHab ? habAlt : porOficio) + rango.bono + base0.bonoMueble;
  const lectura = skill(sheet, cfg.pericia.habilidad);
  const afinidades = afinidadesFaena(cfg, character);
  const esp = new Set(maestria.especialidades);
  const efectos = { extra: 0, rendimiento: 0, salvVentaja: false, pifiaSinMuesca: false, ojo: 20, ventaja: false };
  for (const id of esp) {
    const e = cfg.especialidades[id]?.efecto ?? {};
    efectos.extra += e.extra ?? 0;
    efectos.rendimiento += e.rendimiento ?? 0;
    efectos.salvVentaja ||= Boolean(e.salvVentaja);
    efectos.pifiaSinMuesca ||= Boolean(e.pifiaSinMuesca);
    if (e.ojo) efectos.ojo = Math.min(efectos.ojo, e.ojo);
  }
  for (const a of afinidades) {
    efectos.extra += a.extra ?? 0;
    efectos.salvVentaja ||= Boolean(a.salvVentaja);
    efectos.ventaja ||= Boolean(a.ventaja);
  }
  const hpMax = sheet.hp?.max ?? 0;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B,
    desglose: { atributo, nombreAtributo: NOMBRE_ATRIB[atributo], base, competencia: competente ? prof : 0, maestria: rango.bono, ...(usaHab ? { habilidad: cfg.alternativa, valorHabilidad: habAlt } : {}) },
    competente,
    pericia: lectura >= B ? { fuente: cfg.pericia.habilidad, valor: lectura } : { fuente: `Oficio (${NOMBRE_ATRIB[atributo]})`, valor: B },
    salvacion: { fuerza: save(sheet, 'fuerza'), destreza: save(sheet, 'destreza'), constitucion: save(sheet, 'constitucion') },
    evasion: [{ fuente: 'Sigilo', valor: skill(sheet, 'Sigilo') }, { fuente: 'Atletismo', valor: skill(sheet, 'Atletismo') }].sort((a, b) => b.valor - a.valor)[0],
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    herramienta: herramientaFaena(cfg, character),
    afinidades,
    efectos,
    especialidades: maestria.especialidades,
    esp,
    rango,
    origen,
    rangoExtra,
    inspiracion: base0.inspiracion,
    dineroCp: coinsInCp(character?.equipment?.coins ?? {}),
  };
}
