/**
 * Minijuego de puntadas (AgSt 2.37). La aguja recorre la costura de un lado
 * a otro y hay que dar cada puntada cuando pasa por la marca. Cuanto más
 * difícil el patrón, más puntadas, más estrecha la marca y más rápida la
 * aguja; la Destreza la ensancha un poco.
 *
 * Cada puntada vale 2 (justo en la marca), 1 (dentro) o 0 (fuera). El total
 * da de −1 a +3 a la tirada de coser. Siempre se puede coser sin jugar (+0).
 */
import { createRng } from '../../shop/rng.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Cómo es la costura de un patrón. → { n, objetivos[0..1], ancho, velocidad } */
export function planPuntadas(seed, { cd = 10, destreza = 0 } = {}) {
  const rng = createRng(String(seed), 'puntadas');
  const n = clamp(3 + Math.floor((cd - 6) / 3), 3, 7);
  const ancho = Math.round(clamp(0.2 - (cd - 8) * 0.01 + destreza * 0.01, 0.07, 0.24) * 1000) / 1000;
  const velocidad = Math.round(clamp(0.45 + (cd - 8) * 0.05, 0.45, 0.9) * 100) / 100;
  const objetivos = Array.from({ length: n }, () => Math.round((0.12 + rng.next() * 0.76) * 1000) / 1000);
  return { n, objetivos, ancho, velocidad };
}

/** Puntos de una puntada en `pos` con la marca en `objetivo`. */
export function puntuar(objetivo, pos, ancho) {
  const d = Math.abs(pos - objetivo);
  if (d <= ancho / 5) return 2;
  return d <= ancho / 2 ? 1 : 0;
}

const TRAMOS = [
  [0.85, 3, 'Costura invisible'],
  [0.65, 2, 'Puntadas parejas'],
  [0.45, 1, 'Bien cosido'],
  [0.25, 0, 'Se nota la aguja'],
];

/** Lo que da una costura entera. → { bono, texto, puntos, max } */
export function bonoPuntadas(puntos = []) {
  const total = puntos.reduce((t, p) => t + clamp(Math.trunc(p) || 0, 0, 2), 0);
  const max = Math.max(1, puntos.length * 2);
  const r = total / max;
  const tramo = TRAMOS.find(([min]) => r >= min);
  return tramo ? { bono: tramo[1], texto: tramo[2], puntos: total, max } : { bono: -1, texto: 'Costura torcida', puntos: total, max };
}
