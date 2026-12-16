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
 *   ensamblado   (2.47) montar las piezas sobre el plano, en orden y sin las que sobran
 *                (armas de fuego y mecanismos al ensamblar; las demás armas al acabarlas;
 *                los cartuchos de la Armamentística)
 *   dosificar    (2.47) verter cada ingrediente de la pólvora hasta su marca en el bol
 */
import { PROCESOS } from './datos.js';
import { dados } from '../core/dados.js';
import { ARQUETIPOS, arquetipoDe } from './arquetipos.js';

export const JUEGOS = Object.freeze({
  temperatura: { nombre: 'Temperatura', icono: '🌡️', texto: 'Para el marcador cuando el metal tenga el color justo.' },
  ritmo: { nombre: 'Ritmo', icono: '🔨', texto: 'Golpea justo cuando el anillo toca el centro.' },
  calibrado: { nombre: 'Calibrado', icono: '🎚️', texto: 'Ajusta los tres diales hasta que la aguja marque el punto.' },
  ensamblado: { nombre: 'Ensamblado', icono: '🧩', texto: 'Monta cada pieza en su lugar del plano, en orden. Algunas piezas de la bandeja no son de esta arma.' },
  dosificar: { nombre: 'Dosificar', icono: '⚗️', texto: 'Mantén apretado para verter cada ingrediente y suelta justo en su marca.' },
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

/**
 * El minijuego de una etapa (por su id «proceso:etapa»), o null.
 * 2.47: con la forma, ensamblar un arma o un mecanismo es el ensamblado (si hay
 * un plano que le encaje), y el acabado de las armas forjadas también.
 */
export function juegoDe(etapa, forma = null) {
  if (!etapa?.id) return null;
  const [proceso, id] = etapa.id.split(':');
  if (forma && arquetipoDe(forma)) {
    if (id === 'ensamblar' && (proceso === 'mecanismo' || proceso === 'talla')) return 'ensamblado';
    if (proceso === 'forjado' && id === 'acabado' && forma.categoria === 'arma') return 'ensamblado';
  }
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

// ── Ensamblado (2.47) ──────────────────────────────────────────────────

/**
 * La partida de ensamblado: las piezas del plano y algunas de otros planos que
 * sobran (más con más CD), barajadas por semilla, y el tiempo para hacerlo.
 * → { arquetipo, nombre, piezas: [{ ...pieza, sobra }], ranuras, segundos }
 */
export function partidaEnsamblado(arquetipo, { cd = 12, seed = '' } = {}) {
  const a = ARQUETIPOS[arquetipo] ?? ARQUETIPOS.mecanismo;
  const r = dados(`${seed}|${arquetipo}`, 'ensamblado');
  const dif = dificultad(cd);
  const otras = Object.entries(ARQUETIPOS).filter(([k]) => k !== arquetipo).flatMap(([k, x]) => x.piezas.map((p) => ({ ...p, id: `${k}:${p.id}`, sobra: true })));
  const sobran = [];
  const nSobran = 1 + Math.round(dif * 2);
  for (let i = 0; i < nSobran && otras.length; i += 1) sobran.push(otras.splice(r.d(otras.length) - 1, 1)[0]);
  const bandeja = [...a.piezas.map((p) => ({ ...p, sobra: false })), ...sobran];
  for (let i = bandeja.length - 1; i > 0; i -= 1) {
    const j = r.d(i + 1) - 1;
    [bandeja[i], bandeja[j]] = [bandeja[j], bandeja[i]];
  }
  return { arquetipo, nombre: a.nombre, piezas: bandeja, ranuras: a.piezas, segundos: Math.round((8 + a.piezas.length * 4) * (1 - dif * 0.35)) };
}

/** ¿Va esta pieza en esa ranura ahora? → { ok, motivo } (motivo: 'sobra', 'lugar', 'orden') */
export function encaja(partida, piezaId, ranuraId, puestas = []) {
  const pieza = partida.piezas.find((p) => p.id === piezaId);
  if (!pieza) return { ok: false, motivo: 'lugar' };
  if (pieza.sobra) return { ok: false, motivo: 'sobra' };
  if (pieza.id !== ranuraId) return { ok: false, motivo: 'lugar' };
  const antes = partida.ranuras.filter((x) => x.orden < pieza.orden && !puestas.includes(x.id));
  return antes.length ? { ok: false, motivo: 'orden', antes: antes[0] } : { ok: true };
}

/** Puntos del ensamblado: −0,15 por error y −0,5 por cada «tiempo» de más. */
export function puntosEnsamblado({ errores = 0, segundos = 0, limite = 20 } = {}) {
  const tarde = Math.max(0, segundos - limite) / Math.max(1, limite);
  return Math.max(0, Math.min(1, 1 - errores * 0.15 - tarde * 0.5));
}

// ── Dosificar (2.47) ───────────────────────────────────────────────────

/** Tolerancia (puntos de %) y velocidad de vertido (% por segundo) según la CD. */
export const reglasDosificar = (cd) => ({ tolerancia: 6 - dificultad(cd) * 3, velocidad: 28 + dificultad(cd) * 24 });

/**
 * Puntos de la mezcla: cada ingrediente da 1 dentro de la tolerancia y cae a 0
 * a 3 tolerancias; cuenta según lo que pesa en la receta (el salitre más que el azufre).
 */
export function puntosDosificar(reales, objetivos, cd) {
  const { tolerancia } = reglasDosificar(cd);
  const total = objetivos.reduce((t, o) => t + o, 0) || 1;
  return objetivos.reduce((t, o, i) => {
    const e = Math.abs((Number(reales[i]) || 0) - o);
    const p = e <= tolerancia ? 1 : Math.max(0, 1 - (e - tolerancia) / (tolerancia * 2));
    return t + p * (o / total);
  }, 0);
}
