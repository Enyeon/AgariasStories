/**
 * Minijuegos de la Forja (AgSt 1.63, fase 3): la parte pura.
 *
 * Al cerrar una etapa con juego, antes de la tirada, el jugador puede jugar
 * (o tirar sin más). Lo bien que lo haga (0–1) da un bono a esa tirada:
 *
 *   ≥ 0,9 «¡Perfecto!» +3 · ≥ 0,7 «Muy bien» +2 · ≥ 0,45 «Bien» +1
 *   ≥ 0,2 «Justo» +0 · menos «Mal» −1            Sin minijuego: +0
 *
 * Así jugar ayuda bastante, hacerlo mal apenas castiga, y saltárselo no
 * castiga nada (también por accesibilidad). PROPUESTA: los umbrales.
 *
 *   temperatura  parar el marcador en el color justo (calentar, templar, fundir)
 *   ritmo        golpear a tiempo (martillar, batir, coser, canalizar magia)
 *   calibrado    ajustar tres diales a su punto (pulir, calibrar, filigrana, runas)
 */
import { PROCESOS } from './datos.js';
import { dados } from '../core/dados.js';

export const JUEGOS = Object.freeze({
  temperatura: { nombre: 'Temperatura', icono: '🌡️', texto: 'Para el marcador cuando el metal tenga el color justo.' },
  ritmo: { nombre: 'Ritmo', icono: '🔨', texto: 'Golpea justo cuando el anillo toca el centro.' },
  calibrado: { nombre: 'Calibrado', icono: '🎚️', texto: 'Ajusta los tres diales hasta que la aguja marque el punto.' },
});

const TRAMOS = [
  { desde: 0.9, bono: 3, texto: '¡Perfecto!' },
  { desde: 0.7, bono: 2, texto: 'Muy bien' },
  { desde: 0.45, bono: 1, texto: 'Bien' },
  { desde: 0.2, bono: 0, texto: 'Justo' },
  { desde: -1, bono: -1, texto: 'Mal' },
];

/** Bono a la tirada por lo bien que salió el minijuego (puntos 0–1). */
export function bonoDeJuego(puntos) {
  const p = Math.max(0, Math.min(1, Number(puntos) || 0));
  const t = TRAMOS.find((x) => p >= x.desde);
  return { bono: t.bono, texto: t.texto, puntos: Math.round(p * 100) / 100 };
}

/** El minijuego de una etapa (por su id «proceso:etapa»), o null. */
export function juegoDe(etapa) {
  if (!etapa?.id) return null;
  const [proceso, id] = etapa.id.split(':');
  const j = PROCESOS[proceso]?.etapas.find((e) => e.id === id)?.juego;
  return j && JUEGOS[j] ? j : null;
}

/** Dificultad 0–1 según la CD de la etapa: más CD, marcador más rápido, zona más estrecha. */
export const dificultad = (cd) => Math.max(0, Math.min(1, (Number(cd) - 10) / 15));

/** Zona buena del termómetro (0–1) según el método: con cuidado, rojo cereza; arriesgado, blanco. */
export function zonaTemperatura(metodo, cd) {
  const centro = metodo === 'cuidado' ? 0.42 : metodo === 'arriesgado' ? 0.88 : metodo === 'prisa' ? 0.7 : 0.6;
  const ancho = 0.16 - dificultad(cd) * 0.08;
  return { centro, desde: Math.max(0, centro - ancho / 2), hasta: Math.min(1, centro + ancho / 2), ancho };
}

/** Puntos del termómetro: 1 en el centro, 0,6 en el borde de la zona, y cae a 0 fuera. */
export function puntosTemperatura(pos, zona) {
  const d = Math.abs(pos - zona.centro);
  const medio = zona.ancho / 2;
  if (d <= medio) return 1 - (d / medio) * 0.4;
  return Math.max(0, 0.6 - ((d - medio) / 0.15) * 0.6);
}

/** Puntos de un golpe según cuánto se adelantó o retrasó (ms). */
export function puntosGolpe(errorMs, cd) {
  const tolerancia = 90 - dificultad(cd) * 35; // perfecto dentro de ±55–90 ms
  const e = Math.abs(errorMs);
  if (e <= tolerancia) return 1;
  if (e <= tolerancia * 2.5) return 1 - ((e - tolerancia) / (tolerancia * 1.5)) * 0.7;
  return 0;
}

/** Objetivos de los diales (0–100), deterministas por semilla. */
export function objetivosCalibrado(seed, n = 3) {
  const r = dados(seed, 'calibrado');
  return Array.from({ length: n }, () => 15 + r.d(71) - 1);
}

/** Puntos del calibrado: error medio de los diales (0 → 1, 35 o más → 0). */
export function puntosCalibrado(valores, objetivos, cd) {
  const margen = 35 - dificultad(cd) * 10;
  const err = objetivos.reduce((t, o, i) => t + Math.abs((Number(valores[i]) || 0) - o), 0) / objetivos.length;
  return Math.max(0, Math.min(1, 1 - err / margen));
}

/** Media de una lista de puntos (ritmo: varios golpes). */
export const media = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0);
