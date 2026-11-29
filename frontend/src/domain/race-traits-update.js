// Textos de raza que cambiaron de formato: si el PJ tiene copiado el texto
// ANTERIOR sin tocar, se cambia por el nuevo (si lo editó, se respeta).
// Se compara una huella (hash) del texto para no guardar los textos viejos.

import { getRace } from '../data/index.js';

/** Huella djb2-xor del texto (sin espacios a los lados). */
export function huellaTexto(s) {
  let x = 5381;
  for (const ch of String(s ?? '').trim()) x = ((Math.imul(x, 33) >>> 0) ^ ch.codePointAt(0)) >>> 0;
  return x;
}

/** raza → huellas de sus textos anteriores (AgSt 1.54: Experimento 043 agrupado y «Maldición»). */
const ANTERIORES = Object.freeze({
  "Experimento 043 (Conejo)": [2642760053],
  "Experimento 043 (Gato)": [1073352888],
  "Experimento 043 (Perro)": [2612082155],
  "Experimento 043 (Cuervo)": [945873298],
  "Experimento 043 (Búho)": [943461298],
  "Experimento 043 (Serpiente)": [476399225],
  "Experimento 043 (Oso)": [567611232],
  "Experimento 043 (Ciervo)": [1571402722],
});

/** Devuelve el texto nuevo de la raza si `texto` es un original anterior sin editar. */
export function actualizarRasgosRaza(raceKey, texto) {
  const viejas = ANTERIORES[raceKey];
  if (!viejas || !String(texto ?? '').trim()) return texto;
  const nuevo = getRace(raceKey)?.info;
  return nuevo && viejas.includes(huellaTexto(texto)) ? nuevo : texto;
}
