/**
 * El PJ en la Ciclotecnia (AgSt 2.07). Cualquiera puede ejercerla (no hace
 * falta ser mago): todos empiezan en Novato.
 *   bono = la mejor de Inteligencia o Sabiduría
 *        + competencia, si la tiene con útiles de calígrafo o de cartógrafo y los lleva
 *        + bono del rango
 * El rango NO mejora lo que se traza (regla de eficiencia): sólo las tiradas.
 */
import { bonoMueble } from '../carpinteria/muebles.js';
import { rangoDe, maestriaDe } from '../core/maestria.js';

const HERR = /cal[ií]graf|cart[oó]graf/i;

/** ¿Lleva útiles de calígrafo o de cartógrafo? → nombre o null */
export function utilesDe(character) {
  const it = (character?.equipment?.items ?? []).find((x) => (Number(x.quantity) || 0) > 0 && HERR.test(`${x.name ?? ''} ${x.ref ?? ''}`));
  return it?.name ?? null;
}
const competente = (character, sheet) => (sheet?.proficiencies?.herramientas ?? []).some((t) => HERR.test(t.name)) || HERR.test(String(character?.notes?.proficiencies ?? ''));

export function perfilCiclo(character, sheet) {
  const rango = rangoDe(maestriaDe(character, 'ciclotecnia').xp);
  const mod = (k) => sheet?.scores?.[k]?.modifier ?? 0;
  const atr = mod('sabiduria') > mod('inteligencia') ? 'sabiduria' : 'inteligencia';
  const utiles = utilesDe(character);
  const comp = utiles && competente(character, sheet) ? (sheet?.proficiency ?? 2) : 0;
  const partes = [`${atr === 'sabiduria' ? 'SAB' : 'INT'} ${mod(atr) >= 0 ? '+' : ''}${mod(atr)}`];
  if (comp) partes.push(`${utiles} +${comp}`);
  if (rango.bono) partes.push(`${rango.nombre} +${rango.bono}`);
  // 2.52: escritorio.
  const mueble = bonoMueble(character, 'ciclotecnia');
  if (mueble) partes.push(`escritorio +${mueble}`);
  return { rango, utiles, bono: mod(atr) + comp + rango.bono + mueble, texto: partes.join(', ') };
}
