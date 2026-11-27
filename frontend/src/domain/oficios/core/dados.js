/**
 * Dados de los Oficios: reproducibles (con semilla) para que recargar la
 * página no cambie una tirada ya hecha ni permita repetirla.
 *
 * Cada tirada se pide con claves que la identifican (semilla de la escena,
 * ronda, propósito…): la misma pregunta da siempre la misma respuesta.
 */
import { createRng, hashString } from '../../shop/rng.js';

export { hashString };

/** Generador de dados para unas claves. */
export function dados(...keys) {
  const rng = createRng(...keys);
  const d = (caras) => rng.int(1, caras);
  return {
    d,
    pick: (list) => rng.pick(list),
    /** «2d6», «1d4+1», «3» → total. */
    roll(expr) {
      const m = /^(\d+)(?:d(\d+))?([+-]\d+)?$/.exec(String(expr).replace(/\s+/g, ''));
      if (!m) return 0;
      if (!m[2]) return Number(m[1]) + Number(m[3] ?? 0);
      let t = 0;
      for (let i = 0; i < Number(m[1]); i += 1) t += d(Number(m[2]));
      return t + Number(m[3] ?? 0);
    },
    /**
     * d20 + bono contra una CD, con ventaja o desventaja (se anulan entre sí).
     * → { dados, natural, bono, total, cd, exito, margen, modo }
     */
    prueba(bono, cd, { ventaja = false, desventaja = false } = {}) {
      const modo = ventaja && !desventaja ? 'ventaja' : desventaja && !ventaja ? 'desventaja' : 'normal';
      const a = d(20);
      const b = modo === 'normal' ? null : d(20);
      const natural = b === null ? a : modo === 'ventaja' ? Math.max(a, b) : Math.min(a, b);
      const total = natural + bono;
      return { dados: b === null ? [a] : [a, b], natural, bono, total, cd, exito: total >= cd, margen: total - cd, modo };
    },
  };
}

/** Texto corto de una tirada: «d20 14 (+5) = 19 contra CD 16». */
export function textoTirada(t) {
  if (!t) return '';
  const dd = t.dados.length > 1 ? `${t.dados.join(' / ')} (${t.modo})` : `${t.natural}`;
  const bono = t.bono >= 0 ? `+${t.bono}` : `${t.bono}`;
  return `d20 ${dd} ${bono} = ${t.total}${t.cd !== undefined ? ` contra CD ${t.cd}` : ''}`;
}
