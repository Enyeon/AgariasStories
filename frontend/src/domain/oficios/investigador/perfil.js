/**
 * Perfil del Investigador (AgSt 1.81): su bonificador en Investigación y en
 * Percepción (los de la ficha, más la maestría del oficio), si lleva lupa o
 * catalejo (ventaja), y lo que suman especialidades y afinidades de raza.
 */
import CFG from '../../../data/oficios/investigador.json';
import { basePerfil } from '../core/perfil.js';

const skill = (sheet, name) => sheet.skills.find((s) => s.name === name)?.bonus ?? 0;

export function perfilInvestigador(character, sheet) {
  const base = basePerfil(character, sheet, CFG.id);
  const { maestria, rango } = base;
  const items = character?.equipment?.items ?? [];
  const efectos = { ojo: 20, rumorSiempre: false, extra: 0, sinDano: false, bono: 0 };
  for (const id of maestria.especialidades) {
    const e = CFG.especialidades[id]?.efecto ?? {};
    if (e.ojo) efectos.ojo = Math.min(efectos.ojo, e.ojo);
    efectos.rumorSiempre ||= Boolean(e.rumorSiempre);
    efectos.extra += e.extra ?? 0;
    efectos.sinDano ||= Boolean(e.sinDano);
    efectos.bono += e.bono ?? 0;
  }
  const raza = String(character?.race?.key ?? '');
  const afinidades = raza ? CFG.afinidades.filter((a) => new RegExp(a.patron, 'i').test(raza)) : [];
  for (const a of afinidades) efectos.bono += a.bono ?? 0;
  efectos.bono += base.bonoMueble; // 2.52: escritorio
  const habilidades = Object.fromEntries(Object.entries(CFG.habilidades).map(([id, h]) => {
    const objeto = items.findIndex((it) => it.ref === h.objeto || new RegExp(h.patron, 'i').test(it.name ?? ''));
    const ficha = skill(sheet, h.nombre);
    return [id, { id, nombre: h.nombre, icono: h.icono, texto: h.texto, ficha, valor: ficha + rango.bono + efectos.bono, ventaja: objeto >= 0, objeto: h.nombreObjeto }];
  }));
  const hpMax = sheet.hp?.max ?? 0;
  return {
    nombre: String(character?.identity?.name ?? '').trim() || 'Tu PJ',
    habilidades,
    mejor: Object.values(habilidades).sort((a, b) => b.valor - a.valor)[0].id,
    efectos,
    afinidades,
    especialidades: maestria.especialidades,
    esp: new Set(maestria.especialidades),
    rango,
    origen: base.origen,
    rangoExtra: base.rangoExtra,
    inspiracion: base.inspiracion,
    hp: { actual: Math.max(0, character?.combat?.currentHp ?? hpMax), max: hpMax },
  };
}
