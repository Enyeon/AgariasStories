// Tablas del sistema de enemigos (AgSt 2.41).
//
// OFICIAL (System Reference Document, CC-BY 4.0):
//   - PX por Valor de Desafío 0–30 (SRD 5.1 y 5.2).
//   - Bonificador de competencia por VD 0–30.
//   - Presupuesto de PX por personaje y nivel 1–20 (SRD 5.2, «Combat Encounters»).
//     En 2024 no hay multiplicador por cantidad de enemigos.
// ESTIMACIÓN PROPIA (marcada en la interfaz):
//   - PX y competencia de las criaturas épicas (VD 31–40).
//   - Presupuesto para personajes por encima del nivel 20.

export const XP_POR_VD = Object.freeze({
  0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900,
  8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000,
  17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000,
  25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000,
});

/** [baja, moderada, alta] por personaje, niveles 1 a 20 (SRD 5.2). */
export const PRESUPUESTO_SRD52 = Object.freeze([
  null,
  [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100],
  [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
  [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800],
  [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
]);

export const DIFICULTADES = Object.freeze([
  { id: 'baja', label: 'Baja', i: 0 },
  { id: 'moderada', label: 'Moderada', i: 1 },
  { id: 'alta', label: 'Alta', i: 2 },
]);

/** PX de un VD. Los épicos (31–40) son una estimación: +20 % por cada punto sobre 30. */
export function xpDeVd(vd) {
  if (Object.hasOwn(XP_POR_VD, vd)) return { xp: XP_POR_VD[vd], estimado: false };
  if (vd > 30) return { xp: Math.round(155000 * 1.2 ** (vd - 30) / 1000) * 1000, estimado: true };
  return { xp: 0, estimado: true };
}

/** Competencia por VD; para VD > 30 se extrapola (+1 cada 4). */
export function competenciaDeVd(vd) {
  if (vd <= 30) return Math.max(2, 2 + Math.floor((Math.max(1, Math.ceil(vd)) - 1) / 4));
  return 9 + Math.ceil((vd - 30) / 4);
}

/**
 * Presupuesto por personaje. Hasta el nivel 20 es oficial; por encima se estima
 * con un +10 % por nivel sobre el del 20.
 */
export function presupuestoPorPj(nivel, dificultad) {
  const i = DIFICULTADES.find((d) => d.id === dificultad)?.i ?? 1;
  const n = Math.max(1, Math.floor(nivel) || 1);
  if (n <= 20) return { xp: PRESUPUESTO_SRD52[n][i], estimado: false };
  return { xp: Math.round(PRESUPUESTO_SRD52[20][i] * (1 + 0.1 * (n - 20))), estimado: true };
}

/** Presupuesto del grupo para las tres dificultades. */
export function presupuestoGrupo(niveles) {
  const out = { baja: 0, moderada: 0, alta: 0, estimado: false };
  for (const n of niveles) {
    for (const d of DIFICULTADES) {
      const p = presupuestoPorPj(n, d.id);
      out[d.id] += p.xp;
      if (p.estimado) out.estimado = true;
    }
  }
  return out;
}

/** Nombre de la dificultad que alcanza un total de PX frente a un presupuesto. */
export function dificultadDe(xp, presupuesto) {
  if (!xp) return 'sin enemigos';
  if (xp < presupuesto.baja * 0.5) return 'por debajo de baja';
  if (xp <= presupuesto.baja) return 'baja';
  if (xp <= presupuesto.moderada) return 'moderada';
  if (xp <= presupuesto.alta) return 'alta';
  if (xp <= presupuesto.alta * 1.5) return 'por encima de alta';
  return 'muy por encima de alta';
}
