/**
 * Minijuego «A plomo» (AgSt 2.55): la grúa pasea un sillar de un lado a otro
 * sobre el muro y hay que soltarlo cuando queda encima de la hilada de abajo.
 *
 *   · Justo encima (desvío ≤ 8 % del ancho): ★ 2 puntos y encaja perfecto
 *     (no se recorta nada).
 *   · Desviado pero apoyado: 1 punto si se desvía hasta un 30 %, 0 si más.
 *     Lo que sobresale se cae: la hilada siguiente es más estrecha.
 *   · Fuera del muro: se cae entero (0 puntos) y el muro sigue igual.
 *
 * Cuanto más difícil la obra, más hiladas y más rápida la grúa. Da de −1 a +3
 * a la tirada (las mismas cuentas que las puntadas de la Sastrería). Siempre
 * se puede trabajar sin jugar (+0).
 */
import { bonoPuntadas } from '../sastreria/puntadas.js';
import { CONS as C } from './datos.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const PERFECTO = 0.08;
export const BUENO = 0.3;

/** Cómo es el muro de una obra. → { n, ancho, velocidad } (ancho y posición en fracciones del muro) */
export function planPlomo({ cd = 10, fuerza = 0 } = {}) {
  const n = clamp(4 + Math.floor((cd - 9) / 3), 4, 7);
  const ancho = Math.round(clamp(0.4 + fuerza * 0.01, 0.34, 0.46) * 1000) / 1000;
  const velocidad = Math.round(clamp(0.5 + (cd - 10) * 0.05, 0.5, 0.95) * 100) / 100;
  return { n, ancho, velocidad };
}

/**
 * Suelta un sillar de ancho `ancho` en `x` (borde izquierdo) sobre la hilada
 * `base` ({ x, ancho }). → { puntos, cae: bool, hilada: { x, ancho } | null, recorte: { x, ancho } | null }
 */
export function soltar(base, x, ancho) {
  const desvio = x - base.x;
  const d = Math.abs(desvio) / base.ancho;
  if (d <= PERFECTO) return { puntos: 2, cae: false, hilada: { x: base.x, ancho: base.ancho }, recorte: null };
  const izq = Math.max(x, base.x);
  const der = Math.min(x + ancho, base.x + base.ancho);
  if (der - izq <= 0.01) return { puntos: 0, cae: true, hilada: null, recorte: { x, ancho } };
  const recorte = desvio > 0 ? { x: der, ancho: x + ancho - der } : { x, ancho: izq - x };
  return { puntos: d <= BUENO ? 1 : 0, cae: false, hilada: { x: izq, ancho: der - izq }, recorte };
}

/** Lo que da un muro entero. → { bono, texto, puntos, max } */
export function bonoPlomo(puntos = []) {
  const r = bonoPuntadas(puntos);
  return { ...r, texto: C.plomo.textos[String(r.bono)] ?? r.texto };
}
