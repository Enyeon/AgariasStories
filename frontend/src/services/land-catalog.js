// Catálogo de terrenos que el servidor usa para validar las compras de las Alianzas
// (AgSt 1.74, Fase 8): precio base, piso, tamaño, seguridad, especial y disponibilidad
// de cada terreno de los dos mundos. La migración 20261208000000 lleva una copia exacta
// (ver tests/agst-174.test.js). Los terrenos son deterministas: no dependen de la partida.

import { buildShopContext } from './shop.js';
import TERRENOS from '../data/alianzas/terrenos.json';

const FIELDS = ['price', 'floor', 'size', 'parcelas', 'seguridad', 'especial', 'disp', 'legacy'];

/**
 * { plots: { plotId: { price, floor, size, parcelas, seguridad, especial, disp, legacy } },
 *   estados: { estado: { comprable, precio } }, regateoMax } de todos los mundos.
 */
export function catalogoTerrenosServidor() {
    const out = {};
    for (const world of ['agarias', 'lord100']) {
        const ctx = buildShopContext({ world });
        for (const p of ctx.estate.plots.values()) {
            if (p.rental) continue;
            const row = {};
            for (const f of FIELDS) if (p[f] !== undefined && p[f] !== null && p[f] !== false) row[f] = p[f];
            out[p.id] = row;
        }
    }
    const estados = Object.fromEntries(Object.entries(TERRENOS.estados).map(([k, v]) => [k, { comprable: Boolean(v.comprable), precio: v.precio ?? 1 }]));
    // El mejor regateo posible: lo que cede el vendedor más blando (ver haggleRoll en land.js).
    const regateoMax = Math.max(...TERRENOS.vendedores.map((v) => v.negocia ?? 0.1));
    return { plots: out, estados, regateoMax };
}
