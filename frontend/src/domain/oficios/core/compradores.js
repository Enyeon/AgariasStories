/**
 * Compradores de los Oficios (el tasador de la mina, el pescadero…).
 *
 * Cada día del mercado, cada PJ encuentra a alguien distinto: raza,
 * personalidad y experiencia salen de data/oficios/compradores.json con una
 * semilla (oficio, PJ, día), así que el mismo día es siempre la misma persona.
 * Su oferta se mueve como mucho un 5 % (limite) arriba o abajo del precio de
 * la tabla; regatear una vez al día puede moverla un poco más dentro de ese margen.
 */
import data from '../../../data/oficios/compradores.json';
import { dados } from './dados.js';

const LIM = data.limite ?? 0.05;
const clamp = (x) => Math.max(-LIM, Math.min(LIM, x));

/** El comprador de hoy. */
export function compradorDelDia(oficio, pjId, dia) {
  const r = dados('comprador', oficio, pjId ?? 'anonimo', dia ?? 1);
  // Cada oficio puede sumar razas propias (tritones en el puerto…) y su forma de hablar.
  const raza = r.pick([...data.razas, ...(data.razasPorOficio?.[oficio] ?? [])]);
  const p = r.pick(data.personalidades);
  const personalidad = { ...p, ...(p.textos?.[oficio] ?? {}) };
  const x = r.pick(data.experiencias);
  const experiencia = { ...x, ...(x.textos?.[oficio] ?? {}) };
  const ruido = experiencia.ruido ? (r.d(201) - 101) / 100 * experiencia.ruido : 0;
  return {
    id: `${oficio}:${dia}`,
    nombre: `${r.pick(raza.nombres)} ${r.pick(raza.apellidos)}`,
    raza, personalidad, experiencia,
    ruido: Math.round(ruido * 1000) / 1000,
  };
}

/**
 * Multiplicador que ofrece por un lote (1 = precio de la tabla).
 * `categoria`: mena, gema, rareza…; `regateo`: lo que ya se ganó o perdió regateando hoy.
 */
export function multiplicador(comprador, { categoria, calidad }, regateo = 0) {
  const afinidad = comprador.raza.afinidad?.[categoria] ?? 0;
  const ojo = calidad === 'excepcional' ? comprador.experiencia.excepcional ?? 0 : 0;
  return 1 + clamp(comprador.personalidad.mod + afinidad + comprador.ruido + ojo + regateo);
}

/** Ajuste en porcentaje entero (para mostrar «+3 %»). */
export const porcentaje = (mult) => Math.round((mult - 1) * 100);

/**
 * Regatear (una vez por día y comprador): d20 + la mejor de Persuasión o
 * Engaño contra la CD de su personalidad. → { tirada, ajuste, texto }
 */
export function regatear(comprador, bono, semilla, { inspiracion = false } = {}) {
  const t = dados('regateo', comprador.id, semilla).prueba(bono, comprador.personalidad.regateo, { inspiracion });
  const ajuste = t.exito ? data.regateo.exito : data.regateo.fallo;
  return { tirada: t, ajuste, texto: t.exito ? comprador.personalidad.acepta : comprador.personalidad.rechaza };
}

export const LIMITE = LIM;
