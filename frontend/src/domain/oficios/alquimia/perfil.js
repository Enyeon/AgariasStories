/**
 * Perfil del Alquimista (AgSt 1.84): bono (INT + competencia con suministros
 * de alquimista + maestría + herramienta + afinidad), herramienta, laboratorio,
 * recetas que conoce y lo que dan sus especialidades.
 */
import { ALQUIMIA as CFG, RECETAS, recetaDe, inventadasDe, recetaInventada } from './datos.js';
import { basePerfil } from '../core/perfil.js';

const ESTADO = (character) => character?.oficios?.estado?.alquimia ?? {};

function herramientaDe(character) {
  const items = character?.equipment?.items ?? [];
  let mejor = null;
  items.forEach((it, index) => {
    const h = CFG.herramientas.find((x) => it.ref === x.id || new RegExp(x.patron, 'i').test(it.name ?? ''));
    if (h && (!mejor || h.bono > mejor.bono)) mejor = { ...h, index };
  });
  return mejor;
}

export const tieneLaboratorio = (character) => (character?.equipment?.items ?? [])
  .some((it) => it.ref === CFG.laboratorio.propio.tienda || new RegExp(CFG.laboratorio.propio.patron, 'i').test(it.name ?? ''));

/**
 * Recetas que conoce el PJ: las iniciales, las de su ficha (experimentando,
 * recetarios, maestros que cobran, el DM), las que le enseñó un maestro con
 * aprobación del DM (mundo.recetas[charId]) y las que inventó.
 */
export function recetasConocidas(character, { mundo = null, charId = null } = {}) {
  const ids = new Set(ESTADO(character).recetas ?? []);
  for (const id of Object.keys((charId && mundo?.recetas?.[charId]) || {})) ids.add(id);
  const out = RECETAS.filter((r) => r.inicial || ids.has(r.id));
  const vistas = new Set(out.map((r) => r.id));
  for (const x of inventadasDe(mundo)) {
    if (x.estado !== 'aprobada' || vistas.has(x.id)) continue;
    if ((charId && x.charId === charId) || ids.has(x.id)) { out.push(recetaInventada(x)); vistas.add(x.id); }
  }
  for (const id of ids) if (!vistas.has(id) && recetaDe(id, mundo)) { out.push(recetaDe(id, mundo)); vistas.add(id); }
  return out;
}

export function perfilAlquimia(character, sheet, { mundo = null, charId = null } = {}) {
  const base = basePerfil(character, sheet, CFG.id);
  const { maestria, rango } = base;
  const prof = sheet.proficiencies?.herramientas ?? [];
  const re = new RegExp(CFG.competencia, 'i');
  const competente = base.competente || prof.some((t) => re.test(t.name)) || re.test(String(character?.notes?.proficiencies ?? ''));
  const herramienta = herramientaDe(character);
  const intel = sheet.scores?.inteligencia?.modifier ?? 0;
  const efectos = { curativas: 0, cdVeneno: 0, frascoExtra: 0, sinDano: false, biomancia: false, bono: 0 };
  for (const id of maestria.especialidades) {
    const e = CFG.especialidades[id]?.efecto ?? {};
    efectos.curativas += e.curativas ?? 0;
    efectos.cdVeneno += e.cdVeneno ?? 0;
    efectos.frascoExtra += e.frascoExtra ?? 0;
    efectos.sinDano ||= Boolean(e.sinDano);
    efectos.biomancia ||= Boolean(e.biomancia);
  }
  const raza = String(character?.race?.key ?? '');
  const afinidades = raza ? CFG.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
  for (const a of afinidades) efectos.bono += a.bono ?? 0;
  const B = intel + (competente ? sheet.proficiency : 0) + rango.bono + (herramienta?.bono ?? 0) + efectos.bono + base.bonoMueble;
  const hpMax = sheet.hp?.max ?? 0;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    B,
    desglose: { inteligencia: intel, competencia: competente ? sheet.proficiency : 0, maestria: rango.bono, herramienta: herramienta?.bono ?? 0, afinidad: efectos.bono },
    competente,
    herramienta,
    laboratorio: tieneLaboratorio(character),
    tandaMax: CFG.tanda[rango.indice] ?? 1,
    // Alambiques (1.94): uno en la mesa alquilada, dos con laboratorio propio.
    alambiques: tieneLaboratorio(character) ? CFG.preparar.alambiques.propio : CFG.preparar.alambiques.alquilado,
    frascosExperimento: CFG.experimentar.frascos[rango.indice] ?? 2,
    efectos,
    afinidades,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    rango,
    origen: base.origen,
    rangoExtra: base.rangoExtra,
    inspiracion: base.inspiracion,
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
    recetas: recetasConocidas(character, { mundo, charId }),
  };
}
