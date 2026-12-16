/**
 * Minijuego de encaje (AgSt 2.51). La espiga recorre la pieza de un lado a
 * otro y hay que encajarla cuando pasa por la mortaja. Es la misma mecánica
 * que las puntadas de la Sastrería (más juntas, más estrechas y más rápidas
 * cuanto más difícil el patrón; la Destreza las ensancha un poco), con sus
 * propios textos. Da de −1 a +3 a la tirada de ensamblar; siempre se puede
 * ensamblar sin jugar (+0).
 */
import { planPuntadas, puntuar, bonoPuntadas } from '../sastreria/puntadas.js';

export const planEncaje = (seed, opts) => planPuntadas(`encaje:${seed}`, opts);
export { puntuar };

const TEXTOS = { 3: 'Encaje perfecto', 2: 'Juntas finas', 1: 'Bien encajado', 0: 'Se nota la junta', '-1': 'Juntas flojas' };
/** Lo que da un ensamblado entero. → { bono, texto, puntos, max } */
export function bonoEncaje(puntos = []) {
  const r = bonoPuntadas(puntos);
  return { ...r, texto: TEXTOS[r.bono] };
}
