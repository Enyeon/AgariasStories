/**
 * Los minijuegos de doma (AgSt 2.62): uno por familia de criaturas. Aquí sólo
 * lo puro (puntaje → bono, secuencias con semilla); el dibujo y el tiempo
 * real están en views/oficios/domesticador/juegos.js.
 *
 * Cada juego da un puntaje de 0 a 1 → bono a la tirada de doma:
 *   < 0,25 → −1 · < 0,5 → +0 · < 0,7 → +1 · < 0,9 → +2 · el resto → +3
 * La dificultad sube con el nivel de la criatura (velocidad, largo, tiempo).
 */
import { dados } from '../core/dados.js';

export function bonoDeJuego(puntos) {
  const p = Math.max(0, Math.min(1, Number(puntos) || 0));
  return p < 0.25 ? -1 : p < 0.5 ? 0 : p < 0.7 ? 1 : p < 0.9 ? 2 : 3;
}
export const TEXTO_BONO = { '-1': 'se puso nerviosa', 0: 'ni bien ni mal', 1: 'bien', 2: 'muy bien', 3: '¡perfecto!' };

/** Dificultad de 0 a 1 según el nivel (1 → 0, 6 → 1). */
export const dificultad = (nivel) => Math.max(0, Math.min(1, ((Number(nivel) || 1) - 1) / 5));

/** Manada: las órdenes de cada ronda (con semilla). → [[0..3], …] */
export function secuenciasManada(nivel, ...semilla) {
  const r = dados('manada', ...semilla);
  const largo0 = 3 + Math.round(dificultad(nivel) * 2);
  return [0, 1, 2].map((k) => Array.from({ length: largo0 + k }, () => r.d(4) - 1));
}

/** Ofrenda: qué comida prefiere cada criatura (las demás no la convencen). */
export const COMIDAS = Object.freeze([
  { id: 'carne', icono: '🥩', nombre: 'Carne' },
  { id: 'pescado', icono: '🐟', nombre: 'Pescado' },
  { id: 'miel', icono: '🍯', nombre: 'Miel' },
  { id: 'bayas', icono: '🫐', nombre: 'Bayas' },
]);
export function comidaPreferida(especieId) {
  return { oso: 'miel', nutria: 'pescado', kelpie: 'pescado', camello: 'bayas', 'cabra-gigante': 'bayas', cornakaballo: 'bayas', 'alce-gigante': 'bayas', pegaso: 'bayas' }[especieId] ?? 'carne';
}
