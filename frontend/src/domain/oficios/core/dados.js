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
     * Con `inspiracion`, si falla se vuelve a tirar UNA vez y vale la nueva
     * (Inspiración heroica, reglas 2024): `inspirada` guarda la tirada previa.
     * → { dados, natural, bono, total, cd, exito, margen, modo, inspirada? }
     */
    prueba(bono, cd, { ventaja = false, desventaja = false, inspiracion = false } = {}) {
      const modo = ventaja && !desventaja ? 'ventaja' : desventaja && !ventaja ? 'desventaja' : 'normal';
      const tirar = () => {
        const a = d(20);
        const b = modo === 'normal' ? null : d(20);
        const natural = b === null ? a : modo === 'ventaja' ? Math.max(a, b) : Math.min(a, b);
        return { dados: b === null ? [a] : [a, b], natural };
      };
      const primera = tirar();
      const fallo = primera.natural + bono < cd;
      const final = inspiracion && fallo ? tirar() : primera;
      const total = final.natural + bono;
      return {
        dados: final.dados, natural: final.natural, bono, total, cd, exito: total >= cd, margen: total - cd, modo,
        ...(final !== primera ? { inspirada: { dados: primera.dados, natural: primera.natural, total: primera.natural + bono } } : {}),
      };
    },
  };
}

/**
 * Tirada de un oficio que puede gastar la Inspiración del PJ (si la tiene
 * preparada). Al gastarla, `pj.inspiracion` pasa a false y se marca
 * `marca.inspUsada` (la escena o el resultado) para quitarla de la ficha.
 */
export function pruebaPj(r, pj, marca, bono, cd, opts = {}) {
  const t = r.prueba(bono, cd, { ...opts, inspiracion: Boolean(pj?.inspiracion) });
  if (t.inspirada) {
    pj.inspiracion = false;
    if (marca) marca.inspUsada = true;
  }
  return t;
}

/** Texto corto de una tirada: «d20 14 (+5) = 19 contra CD 16». */
export function textoTirada(t) {
  if (!t) return '';
  const dd = t.dados.length > 1 ? `${t.dados.join(' / ')} (${t.modo})` : `${t.natural}`;
  const bono = t.bono >= 0 ? `+${t.bono}` : `${t.bono}`;
  const insp = t.inspirada ? ` ✨ Inspiración: ${t.inspirada.total} → repetida` : '';
  return `d20 ${dd} ${bono} = ${t.total}${t.cd !== undefined ? ` contra CD ${t.cd}` : ''}${insp}`;
}
