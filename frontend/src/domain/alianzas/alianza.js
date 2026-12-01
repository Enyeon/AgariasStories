/**
 * Reglas de la Alianza (AgSt 1.67), del Manual de Gremios de Lord 100 con las
 * decisiones del DM:
 *   - Nivel 1–10: limita terrenos, reclutas y Guardianes desde el principio;
 *     las Sedes NO (se pueden construir siempre, si se puede pagar).
 *   - Techo de ingresos pasivos: ×1,7 del salario (el PDF dice ×1,5).
 *   - Impuestos de habitantes no afiliados: según la reputación, techo 1 po.
 * Los costes del PDF están en po de D&D (1 po = 100 pc); el dinero de la app
 * es en pc, así que se muestran en las monedas de cada mundo sin conversión.
 */

import DATA from '../../data/alianzas/alianzas.json';

export const NIVELES = Object.freeze(DATA.niveles);
export const TECHO_INGRESOS = DATA.techoIngresos;
const PO_DND = 100; // pc

/** Datos de un nivel (1–10). */
export const nivelDe = (n) => NIVELES[Math.max(1, Math.min(10, Math.trunc(n) || 1)) - 1];

/** Coste de subir AL nivel n, en pc. */
export const costeNivelCp = (n) => (nivelDe(n).costePo ?? 0) * PO_DND;

/** ¿Puede tener otro terreno con su nivel? */
export function puedeOtroTerreno(nivel, terrenos) {
    const max = nivelDe(nivel).terrenos;
    return terrenos < max
        ? { ok: true, max }
        : { ok: false, max, motivo: max === 0 ? 'Con nivel 1 la Alianza todavía no puede tener terrenos (desde nivel 2).' : `Con nivel ${nivel} la Alianza puede tener ${max} terreno${max === 1 ? '' : 's'}.` };
}

/** ¿Puede reclutar a otro NPC? */
export function puedeOtroRecluta(nivel, reclutas) {
    const max = nivelDe(nivel).reclutas;
    return { ok: reclutas < max, max };
}

/** Las Sedes no las limita el nivel (decisión del DM). */
export const puedeOtraSede = () => ({ ok: true, max: Infinity });

/**
 * Techo de ingresos pasivos de algo que produce (un negocio, un recluta):
 * nunca más de ×1,7 lo que cuesta mantenerlo (salario o mantenimiento).
 */
export const techoIngreso = (costeCp) => Math.floor(Math.max(0, costeCp) * TECHO_INGRESOS);
export const limitarIngreso = (ingresoCp, costeCp) => Math.min(Math.max(0, ingresoCp), techoIngreso(costeCp));

/** Nivel de reputación (texto) desde la fama 0–100 de la app. */
export function reputacionDe(fama) {
    if (fama === null || fama === undefined) return 'neutral';
    if (fama < 5) return 'hostil';
    if (fama < 20) return 'mala';
    if (fama < 45) return 'neutral';
    if (fama < 75) return 'buena';
    return 'excelente';
}

/** Impuesto mensual (pc) de los habitantes no afiliados según la reputación. */
export function impuestoMensualCp(habitantesNoAfiliados, reputacion) {
    const tasa = Math.min(DATA.impuestos.techoPo, DATA.impuestos.porReputacion[reputacion] ?? 0);
    return Math.round(Math.max(0, Math.trunc(habitantesNoAfiliados)) * tasa * PO_DND);
}
