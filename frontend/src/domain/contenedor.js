/**
 * Inventarios aparte que llena el PJ desde su ficha (AgSt 2.60): los muebles
 * de guardar de su Casa (domain/shop/furniture.js) y sus vehículos
 * (domain/oficios/construccion/vehiculos.js).
 *
 * Un contenido es una lista de pilas: objetos de la ficha (sin cantidad ni
 * marcas de llevarlo puesto) con su `quantity`. Cada pila ocupa una casilla,
 * de objetos o de armas. Lo igual se apila.
 */
import { esArma, bolsaDimDe } from './inventory.js';

/** Objetos que caben en una pila. */
export const MAX_PILA = 9999;

/** Copia limpia de un objeto para guardarlo (sin cantidad ni marcas de llevarlo puesto). */
export function limpio(it) {
  const { quantity, equipped, attuned, bag, ...rest } = it ?? {};
  void quantity; void equipped; void attuned; void bag;
  return rest;
}

/** JSON con las claves ordenadas: dos objetos iguales dan la misma clave. */
function estable(v) {
  if (Array.isArray(v)) return `[${v.map(estable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${estable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export const claveDe = (it) => estable(limpio(it));

/** Casillas usadas: { objetos, armas } */
export function casillasUsadas(contents) {
  const out = { objetos: 0, armas: 0 };
  for (const it of contents ?? []) out[esArma(it) ? 'armas' : 'objetos'] += 1;
  return out;
}

/** Saca `qty` del objeto `index` de la ficha. → { character, item } o { error } */
export function sacarDeFicha(character, index, qty) {
  const it = character?.equipment?.items?.[index];
  const tiene = Number(it?.quantity) || 0;
  if (!it || tiene <= 0) return { error: 'Ese objeto ya no está en tu inventario.' };
  if (qty > tiene) return { error: `Sólo tienes ${tiene}.` };
  if (bolsaDimDe(it) && (character.equipment.items ?? []).some((x) => x !== it && x?.bag === 'dim' && (Number(x.quantity) || 0) > 0)) {
    return { error: 'Primero saca lo que llevas dentro de la bolsa dimensional.' };
  }
  const next = structuredClone(character);
  if (qty === tiene) next.equipment.items.splice(index, 1);
  else next.equipment.items[index].quantity = tiene - qty;
  return { character: next, item: limpio(it) };
}

/** Devuelve un objeto a la ficha (se apila con uno igual si lo hay). */
export function aFicha(character, item, qty) {
  const next = structuredClone(character);
  next.equipment.items ??= [];
  const k = claveDe(item);
  const igual = next.equipment.items.find((e) => claveDe(e) === k);
  if (igual) igual.quantity = (Number(igual.quantity) || 0) + qty;
  else next.equipment.items.push({ ...structuredClone(limpio(item)), quantity: qty });
  return next;
}

/**
 * Mete `n` de `item` en `contents` (lo muta) si cabe.
 * `cap` = { objetos, armas }; `nombre` = el del inventario, para los avisos. → '' o el motivo
 */
export function meter(contents, item, n, cap, nombre) {
  const k = claveDe(item);
  const igual = contents.findIndex((s) => claveDe(s) === k);
  if (igual >= 0) {
    if ((Number(contents[igual].quantity) || 0) + n > MAX_PILA) return `Caben ${MAX_PILA} por casilla.`;
    contents[igual] = { ...contents[igual], quantity: (Number(contents[igual].quantity) || 0) + n };
    return '';
  }
  const usadas = casillasUsadas(contents);
  if (esArma(item)) {
    if (!cap.armas) return `${nombre} no guarda armas.`;
    if (usadas.armas >= cap.armas) return `${nombre} no tiene casillas de armas libres (${cap.armas}).`;
  } else if (usadas.objetos >= cap.objetos) return `${nombre} está lleno (${cap.objetos} casillas).`;
  contents.push({ ...item, quantity: n });
  return '';
}

/** Saca hasta `qty` de la pila `stack` de `contents` (lo muta). → { item, n } o { error } */
export function quitar(contents, stack, qty) {
  const s = contents[stack];
  if (!s) return { error: 'Eso ya no está ahí.' };
  const hay = Number(s.quantity) || 0;
  const n = Math.min(hay, Math.max(1, Math.trunc(Number(qty)) || 1));
  if (n >= hay) contents.splice(stack, 1);
  else contents[stack] = { ...s, quantity: hay - n };
  return { item: limpio(s), n };
}

/** Normaliza un contenido que viene de fuera (nunca confía en él). */
export function normalizarContenido(v, max = 400) {
  return (Array.isArray(v) ? v : [])
    .filter((x) => x && typeof x === 'object' && !Array.isArray(x) && String(x.name ?? '').trim() && (Number(x.quantity) || 0) > 0)
    .map((x) => ({ ...limpio(x), quantity: Math.min(MAX_PILA, Math.trunc(Number(x.quantity))) }))
    .slice(0, max);
}
