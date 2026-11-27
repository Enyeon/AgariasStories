/**
 * Pasadas las 8 horas, cada hora de más pide una salvación de Constitución
 * (CD 10 + horas de más) o el PJ queda agotado (desventaja hasta mañana).
 */
import { dados } from './dados.js';
import { HORAS_DIA } from './estado.js';

export function cansancio({ pj, seed, desde, hasta, agotado = false }) {
  if (agotado) return { agotado: true, tirada: null };
  for (let h = Math.max(desde + 1, HORAS_DIA + 1); h <= hasta; h += 1) {
    const t = dados(seed, 'cansancio', h).prueba(pj.salvacion.constitucion, 10 + (h - HORAS_DIA));
    if (!t.exito) return { agotado: true, tirada: t };
  }
  return { agotado: false, tirada: null };
}
