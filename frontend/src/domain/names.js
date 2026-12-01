/**
 * Nombres largos (AgSt 1.66): cómo mostrar nombres de jugadores, personajes,
 * Alianzas, NPCs… sin romper el diseño.
 *
 * - Donde hay espacio (fichas, cabeceras), el nombre se ve COMPLETO y el CSS
 *   lo parte (`overflow-wrap: anywhere`); si es muy largo, la letra baja.
 * - Donde no hay espacio (selectores, chips, filas compactas), se abrevia con
 *   `shortName()` y el nombre completo queda en `title`.
 * - Los límites son avisos visibles con contador, no cortes silenciosos.
 */

/** Nombre del jugador en una campaña (lo comprueba también el servidor). */
export { PLAYER_NAME_MAX } from './campaign.js';
/** A partir de aquí, un nombre de personaje se abrevia en listas y selectores. */
export const NAME_SOFT_MAX = 40;

/** Sin espacios de más. */
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim();

export const isLongName = (name, max = NAME_SOFT_MAX) => cleanName(name).length > max;

/**
 * Abrevia un nombre a `max` caracteres como mucho (con «…»):
 *   - si tiene palabras, conserva las primeras que quepan
 *     («Kael, hija de la Tormenta del Norte» → «Kael, hija de la Tormenta…»);
 *   - si es una sola palabra enorme, corta por el medio y deja el final, que
 *     suele distinguir («KOOOOOOOOOOOBOLD» → «KOOOOOO…OOBOLD»).
 */
export function shortName(name, max = 32) {
    const clean = cleanName(name);
    if (clean.length <= max) return clean;
    const limit = Math.max(4, max - 1);
    const words = clean.split(' ');
    if (words.length > 1 && words[0].length <= limit) {
        let out = '';
        for (const w of words) {
            const next = out ? `${out} ${w}` : w;
            if (next.length > limit) break;
            out = next;
        }
        // Sólo si conserva una buena parte; si no, mejor cortar por el medio.
        if (out.length >= limit * 0.6) return `${out.replace(/[\s,.;:·-]+$/, '')}…`;
    }
    const tail = Math.min(8, Math.floor(limit / 3));
    return `${clean.slice(0, limit - tail)}…${clean.slice(-tail)}`;
}

/** Inicial para avatares. */
export const initialOf = (name) => (cleanName(name).slice(0, 1) || '?').toUpperCase();
