/**
 * Herramientas de oficio (pico, caña, azada…) guardadas en el inventario.
 *
 * Las muescas (`item.wear`) se guardan por línea del inventario. Si una línea
 * tiene varias unidades (p. ej. compraste dos picos), sólo UNA se desgasta:
 * al anotar muescas se separa esa unidad en su propia línea. Así comprar un
 * pico nuevo no hereda las muescas (ni la rotura) del viejo.
 */
/** Durabilidad de una herramienta de oficio: con 5 muescas se rompe (AgSt 1.57). */
export const MUESCAS_MAX = 5;

const muescasDe = (it) => Math.max(0, Math.min(MUESCAS_MAX, Math.trunc(Number(it?.wear) || 0)));

/**
 * Muescas con las que se usaría esta línea, o null si no se puede usar.
 * Una línea rota con más de una unidad (datos antiguos) aún tiene unidades sanas.
 */
export function muescasUsables(it) {
  const qty = Number(it?.quantity) || 0;
  if (qty < 1) return null;
  const m = muescasDe(it);
  if (m < MUESCAS_MAX) return m;
  return qty > 1 ? 0 : null;
}

/** ¿Hay alguna unidad rota en esta línea? */
export const tieneRota = (it) => muescasDe(it) >= MUESCAS_MAX;

/**
 * El mejor útil del inventario según `idDe(item)` y `defDe(id)` (con `bono`).
 * Devuelve { …def, index, muescas, nombreItem } o la improvisada.
 */
export function mejorHerramienta(items, idDe, defDe) {
  let best = { ...defDe('improvisada'), index: -1, muescas: 0 };
  (items ?? []).forEach((it, index) => {
    const id = idDe(it);
    if (!id) return;
    const muescas = muescasUsables(it);
    if (muescas === null) return;
    const def = defDe(id);
    if (def.bono > best.bono || (def.bono === best.bono && best.index >= 0 && muescas < best.muescas)) {
      best = { ...def, index, muescas, nombreItem: it.name };
    }
  });
  return best;
}

/**
 * Anota `muescas` en la herramienta de la línea `index` (muta `items`).
 * Si la línea tiene varias unidades, separa la que se usó en una línea propia.
 */
export function desgastar(items, index, muescas) {
  const it = items[index];
  if (!it || !(muescas > 0)) return;
  const qty = Number(it.quantity) || 0;
  const previa = muescasUsables(it) ?? 0;
  const nueva = Math.min(MUESCAS_MAX, previa + muescas);
  if (qty <= 1) { it.wear = nueva; return; }
  // Varias unidades: la usada se separa; las demás quedan sanas.
  it.quantity = qty - 1;
  delete it.wear;
  items.splice(index + 1, 0, { ...it, quantity: 1, wear: nueva });
}

/**
 * Uso en Oficios de un objeto Homebrew que dio el DM (campo «oficio» del
 * objeto: 'pico-minero', 'cana-pesca', 'semilla'…). Sale de la copia que
 * se guarda en la ficha al recibirlo. null si no tiene.
 */
export function oficioHomebrew(character, it) {
  const ref = typeof it?.ref === 'string' ? it.ref : '';
  if (!ref.startsWith('hb:')) return null;
  const v = character?.content?.[ref]?.data?.oficio;
  return typeof v === 'string' && v ? v : null;
}
