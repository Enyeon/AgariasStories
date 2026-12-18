/**
 * Bolsas de los Oficios: casillas con apilado automático.
 *
 * La bolsa guarda TOTALES por recurso y calidad ({ 'plata|fina': 14 }); las
 * casillas son sólo la forma de verlos: 145 de hierro con un límite de 20 son
 * 7 casillas de 20 y una de 5. Así:
 *   - el jugador nunca coloca nada ni ordena casillas;
 *   - al sumar, siempre se completa primero la pila incompleta;
 *   - dos dispositivos que cambian la misma bolsa se combinan sumando
 *     cantidades (domain/merge.js), sin mover casillas.
 *
 * `def` (la definición del oficio) aporta: stackOf(recurso), valorDe(recurso,
 * calidad) para ordenar, y la lista de bolsas con su capacidad.
 */

export const keyOf = (recurso, calidad) => `${recurso}|${calidad}`;
export const parseKey = (k) => {
  const [recurso, calidad] = String(k).split('|');
  return { recurso, calidad };
};

const cantidad = (n) => Math.max(0, Math.trunc(Number(n) || 0));

/** Casillas que ocupa cada pila. */
export function casillasDe(n, stack) {
  // 2.57: pila sin límite (Personaje DM): una casilla si hay algo.
  if (!Number.isFinite(stack)) return cantidad(n) > 0 ? 1 : 0;
  return Math.ceil(cantidad(n) / Math.max(1, stack));
}

/** Casillas ocupadas por todo el contenido. */
export function usadas(contenido, def) {
  return Object.entries(contenido ?? {}).reduce((t, [k, n]) => t + casillasDe(n, def.stackOf(parseKey(k).recurso)), 0);
}

/**
 * Las casillas tal como se ven: una por pila llena y otra por el resto,
 * de lo más valioso a lo menos. → [{ key, recurso, calidad, n, max }]
 */
export function casillas(contenido, def) {
  const out = [];
  const entries = Object.entries(contenido ?? {})
    .filter(([, n]) => cantidad(n) > 0)
    .map(([k, n]) => ({ key: k, ...parseKey(k), total: cantidad(n) }))
    .sort((a, b) => def.valorDe(b.recurso, b.calidad) - def.valorDe(a.recurso, a.calidad) || a.key.localeCompare(b.key));
  for (const e of entries) {
    const stack = Math.max(1, def.stackOf(e.recurso));
    let rest = e.total;
    while (rest > 0) {
      const n = Math.min(stack, rest);
      out.push({ key: e.key, recurso: e.recurso, calidad: e.calidad, n, max: stack });
      rest -= n;
    }
  }
  return out;
}

/** Cuánto cabe todavía de un recurso: el hueco de su pila incompleta + casillas libres. */
export function cabe(contenido, def, capacidad, recurso, calidad) {
  const stack = Math.max(1, def.stackOf(recurso));
  const actual = cantidad(contenido?.[keyOf(recurso, calidad)]);
  const hueco = actual % stack === 0 ? 0 : stack - (actual % stack);
  const libres = Math.max(0, capacidad - usadas(contenido, def));
  return hueco + libres * stack;
}

/**
 * Guarda una lista de lotes ([{ recurso, calidad, n }]) sin preguntar nada:
 * primero lo más valioso, completando pilas antes de abrir casillas.
 * → { contenido, guardado: [...], sobrante: [...] }
 */
export function guardar(contenido, lotes, def, capacidad) {
  const out = { ...(contenido ?? {}) };
  const guardado = [];
  const sobrante = [];
  const orden = [...lotes]
    .filter((l) => cantidad(l.n) > 0)
    .sort((a, b) => def.valorDe(b.recurso, b.calidad) - def.valorDe(a.recurso, a.calidad));
  for (const l of orden) {
    const n = cantidad(l.n);
    const entra = Math.min(n, cabe(out, def, capacidad, l.recurso, l.calidad));
    if (entra > 0) {
      const k = keyOf(l.recurso, l.calidad);
      out[k] = cantidad(out[k]) + entra;
      guardado.push({ recurso: l.recurso, calidad: l.calidad, n: entra });
    }
    if (n - entra > 0) sobrante.push({ recurso: l.recurso, calidad: l.calidad, n: n - entra });
  }
  return { contenido: out, guardado: agrupar(guardado), sobrante: agrupar(sobrante) };
}

/** Saca unidades de una pila (vender, pasar al inventario, tirar). */
export function sacar(contenido, recurso, calidad, n) {
  const k = keyOf(recurso, calidad);
  const tiene = cantidad(contenido?.[k]);
  const quita = Math.min(tiene, cantidad(n));
  const out = { ...(contenido ?? {}) };
  if (tiene - quita > 0) out[k] = tiene - quita;
  else delete out[k];
  return { contenido: out, sacado: quita };
}

/** Junta lotes del mismo recurso y calidad. */
export function agrupar(lotes) {
  const m = new Map();
  for (const l of lotes ?? []) {
    const n = cantidad(l.n);
    if (!n) continue;
    const k = keyOf(l.recurso, l.calidad);
    m.set(k, { recurso: l.recurso, calidad: l.calidad, n: (m.get(k)?.n ?? 0) + n });
  }
  return [...m.values()];
}
