/**
 * Maestría de un oficio: su propia experiencia, separada de los PX de D&D
 * (minar no sube de nivel al personaje). Los rangos son comunes a todos
 * los oficios; cada oficio decide qué significan sus especialidades.
 * (AgSt 1.52: siete rangos y más experiencia para subir cada uno.)
 */

export const RANGOS = Object.freeze([
  { id: 'novato',      nombre: 'Novato',       xp: 0,    bono: 0, especialidades: 0, texto: 'Recién llegado al oficio.' },
  { id: 'aprendiz',    nombre: 'Aprendiz',     xp: 120,  bono: 1, especialidades: 0, texto: '+1 a las tiradas del oficio.' },
  { id: 'oficial',     nombre: 'Oficial',      xp: 360,  bono: 1, especialidades: 1, texto: 'Eliges una especialidad.' },
  { id: 'experto',     nombre: 'Experto',      xp: 800,  bono: 2, especialidades: 1, texto: '+2 a las tiradas del oficio.' },
  { id: 'maestro',     nombre: 'Maestro',      xp: 1500, bono: 2, especialidades: 2, texto: 'Eliges una segunda especialidad.' },
  { id: 'gran-maestro', nombre: 'Gran Maestro', xp: 2600, bono: 3, especialidades: 2, texto: '+3 a las tiradas del oficio.' },
  { id: 'leyenda',     nombre: 'Leyenda',      xp: 4200, bono: 3, especialidades: 3, texto: 'Eliges una tercera especialidad: tu nombre se conoce en todo el gremio.' },
]);

/**
 * Rango de maestría para una experiencia. `extra`: rangos de más (el «oficio
 * de origen» de un PJ que ya domina sus herramientas empieza un rango arriba).
 */
export function rangoDe(xp, extra = 0) {
  const n = Math.max(0, Math.trunc(Number(xp) || 0));
  let i = 0;
  while (i + 1 < RANGOS.length && n >= RANGOS[i + 1].xp) i += 1;
  const ef = Math.min(RANGOS.length - 1, i + Math.max(0, Math.trunc(extra) || 0));
  const r = RANGOS[ef];
  const base = RANGOS[i + 1] && ef < RANGOS.length - 1 ? RANGOS[i + 1] : null;
  return {
    ...r,
    indice: ef,
    extra: ef - i,
    xp: n,
    // El siguiente umbral de experiencia, con el nombre del rango al que lleva.
    siguiente: base ? { ...RANGOS[ef + 1], xp: base.xp } : null,
    // Progreso hacia el siguiente rango (0–1); 1 en Maestro.
    progreso: base ? (n - RANGOS[i].xp) / (base.xp - RANGOS[i].xp) : 1,
  };
}

/** Estado de maestría de un oficio en la ficha (o el vacío). */
export function maestriaDe(character, oficio) {
  const m = character?.oficios?.maestria?.[oficio] ?? {};
  return { xp: Math.max(0, Math.trunc(Number(m.xp) || 0)), especialidades: Array.isArray(m.especialidades) ? m.especialidades : [] };
}

/** ¿Puede elegir una especialidad más? */
export function especialidadPendiente(character, oficio, extra = 0) {
  const m = maestriaDe(character, oficio);
  return rangoDe(m.xp, extra).especialidades > m.especialidades.length;
}
