/**
 * Maestría de un oficio: su propia experiencia, separada de los PX de D&D
 * (minar no sube de nivel al personaje). Los cinco rangos son comunes a todos
 * los oficios; cada oficio decide qué significan sus especialidades.
 */

export const RANGOS = Object.freeze([
  { id: 'novato',   nombre: 'Novato',   xp: 0,   bono: 0, especialidades: 0, texto: 'Recién llegado al oficio.' },
  { id: 'aprendiz', nombre: 'Aprendiz', xp: 60,  bono: 1, especialidades: 0, texto: '+1 a las tiradas del oficio.' },
  { id: 'oficial',  nombre: 'Oficial',  xp: 180, bono: 1, especialidades: 1, texto: 'Eliges una especialidad.' },
  { id: 'experto',  nombre: 'Experto',  xp: 400, bono: 2, especialidades: 1, texto: '+2 a las tiradas del oficio.' },
  { id: 'maestro',  nombre: 'Maestro',  xp: 800, bono: 2, especialidades: 2, texto: 'Eliges una segunda especialidad.' },
]);

export function rangoDe(xp) {
  const n = Math.max(0, Math.trunc(Number(xp) || 0));
  let i = 0;
  while (i + 1 < RANGOS.length && n >= RANGOS[i + 1].xp) i += 1;
  const r = RANGOS[i];
  const sig = RANGOS[i + 1] ?? null;
  return {
    ...r,
    indice: i,
    xp: n,
    siguiente: sig,
    // Progreso hacia el siguiente rango (0–1); 1 en Maestro.
    progreso: sig ? (n - r.xp) / (sig.xp - r.xp) : 1,
  };
}

/** Estado de maestría de un oficio en la ficha (o el vacío). */
export function maestriaDe(character, oficio) {
  const m = character?.oficios?.maestria?.[oficio] ?? {};
  return { xp: Math.max(0, Math.trunc(Number(m.xp) || 0)), especialidades: Array.isArray(m.especialidades) ? m.especialidades : [] };
}

/** ¿Puede elegir una especialidad más? */
export function especialidadPendiente(character, oficio) {
  const m = maestriaDe(character, oficio);
  return rangoDe(m.xp).especialidades > m.especialidades.length;
}
