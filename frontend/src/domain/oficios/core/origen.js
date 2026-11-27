/**
 * Oficio de origen: un PJ que ya domina las herramientas o el rasgo de un
 * oficio (herramientas de minero, aparejos de pesca, de granjero, de
 * alfarero, de herrero…) llega con la «esencia» del oficio: su competencia
 * cuenta en las tiradas y empieza un rango de maestría por encima.
 *
 * Se busca en las competencias con herramientas de la ficha (raza, clase,
 * trasfondo, dotes), en el texto de competencias, en el trasfondo y en los
 * rasgos con origen propio.
 */
import indice from '../../../data/oficios/index.json';

const patronDe = (oficio) => {
  const p = indice.oficios.find((o) => o.id === oficio)?.origen?.patron;
  return p ? new RegExp(p, 'i') : null;
};

/** → { fuente: 'Herramientas de minero', tipo: 'herramienta'|'rasgo' } o null */
export function origenDe(character, sheet, oficio) {
  const re = patronDe(oficio);
  if (!re || !character) return null;
  for (const t of sheet?.proficiencies?.herramientas ?? []) if (re.test(t.name)) return { fuente: t.name, tipo: 'herramienta' };
  const notas = String(character.notes?.proficiencies ?? '');
  const m = notas.split(/[,;\n]/).map((x) => x.trim()).find((x) => re.test(x));
  if (m) return { fuente: m, tipo: 'herramienta' };
  const bg = character.background?.custom?.name ?? '';
  if (re.test(bg)) return { fuente: bg, tipo: 'rasgo' };
  for (const tr of character.traits ?? []) if (re.test(tr?.name ?? '')) return { fuente: tr.name, tipo: 'rasgo' };
  return null;
}

/** Rangos de maestría de más por el oficio de origen. */
export const RANGO_ORIGEN = 1;
