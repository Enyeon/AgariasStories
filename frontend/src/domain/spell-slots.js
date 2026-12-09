/**
 * Espacios de conjuro gastados (AgSt 2.07).
 *
 * La ficha sólo calculaba cuántos espacios tiene el PJ; ahora también lleva
 * la cuenta de los gastados, por nivel (1–9), en character.spells.slotsUsed:
 *   { n: [9 enteros], pacto: [9 enteros] }   (n = por nivel de conjuro)
 * El Descanso largo los devuelve todos. Campo nuevo: si falta, nada gastado.
 */
const NIVELES = 9;
const cero = () => Array(NIVELES).fill(0);
const int = (v) => Math.max(0, Math.min(99, Math.trunc(Number(v)) || 0));

export function normalizeSlotsUsed(raw) {
  const fila = (a) => (Array.isArray(a) ? Array.from({ length: NIVELES }, (_, i) => int(a[i])) : cero());
  const out = { n: fila(raw?.n), pacto: fila(raw?.pacto) };
  return out.n.some(Boolean) || out.pacto.some(Boolean) ? out : null;
}

/** Espacios por nivel → [{ nivel, max, usados, libres, tipo: 'n'|'pacto' }] (sólo los que existen). */
export function espaciosDe(c, sheet) {
  const used = normalizeSlotsUsed(c?.spells?.slotsUsed) ?? { n: cero(), pacto: cero() };
  const out = [];
  const add = (tipo, fila) => (fila ?? []).forEach((max, i) => {
    if (!(max > 0)) return;
    const usados = Math.min(max, used[tipo][i]);
    out.push({ nivel: i + 1, max, usados, libres: max - usados, tipo });
  });
  add('n', sheet?.spellcasting?.slots);
  add('pacto', sheet?.spellcasting?.pactSlots);
  return out;
}

/** Gasta (delta > 0) o recupera (delta < 0) espacios de un nivel. Modifica `c`. → true si cambió */
export function gastarEspacio(c, sheet, nivel, { tipo = 'n', delta = 1 } = {}) {
  const e = espaciosDe(c, sheet).find((x) => x.nivel === nivel && x.tipo === tipo);
  if (!e) return false;
  const next = Math.max(0, Math.min(e.max, e.usados + delta));
  if (next === e.usados) return false;
  const used = normalizeSlotsUsed(c.spells?.slotsUsed) ?? { n: cero(), pacto: cero() };
  used[tipo][nivel - 1] = next;
  c.spells = { ...c.spells, slotsUsed: normalizeSlotsUsed(used) };
  if (!c.spells.slotsUsed) delete c.spells.slotsUsed;
  return true;
}

/** Descanso largo: todos los espacios vuelven. Modifica `c`. */
export function recuperarEspacios(c) {
  if (!c.spells?.slotsUsed) return false;
  c.spells = { ...c.spells };
  delete c.spells.slotsUsed;
  return true;
}
