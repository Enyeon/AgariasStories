// Materiales que puede pedir una misión principal (AgSt 2.77): los de los
// Oficios (con los pisos donde se trabaja ese oficio) y el botín propio de
// las criaturas del Bestiario (con quién lo suelta). Sólo lo usa el editor
// del DM, para elegir y para ver de dónde sale cada cosa.

import { OFICIO_DEFS } from './propios.js';
import { nombreMaterial, refMaterial } from '../oficios/core/recompensas.js';
import { floorOficios } from '../../content/lord100.js';
import BOTIN from '../../data/bestiario/botin.json';
import MONSTRUOS from '../../data/bestiario/monstruos.json';

const OFICIOS = Object.freeze({ lenador: 'Leñador', cantera: 'Cantera', mineria: 'Minería', agricultura: 'Agricultura', pesca: 'Pesca', caza: 'Caza', recolector: 'Recolección', alquimia: 'Alquimia' });

/** Pisos (1…hasta) donde se trabaja un oficio. */
function pisosDeOficio(oficio, hasta) {
    const out = [];
    for (let p = 1; p <= hasta; p += 1) if (floorOficios(p).oficios.includes(oficio)) out.push(p);
    return out;
}

const rango = (pisos) => {
    if (!pisos.length) return 'ningún piso de la Torre';
    if (pisos.length > 6) return `pisos ${pisos[0]}–${pisos.at(-1)} (y otros)`;
    return `piso${pisos.length === 1 ? '' : 's'} ${pisos.join(', ')}`;
};

/**
 * Catálogo para el piso `piso`: [{ grupo, nombre, ref?, origen }]. Los de
 * Oficio miran los pisos 1…piso (lo que se puede conseguir hasta ahí).
 */
export function catalogoMateriales(piso = 1) {
    const out = [];
    for (const [oficio, label] of Object.entries(OFICIOS)) {
        const def = OFICIO_DEFS[oficio];
        if (!def?.recursos) continue;
        const hasta = pisosDeOficio(oficio, Math.max(1, piso));
        const primero = hasta.length ? null : pisosDeOficio(oficio, 100)[0];
        const origen = `${label} · ${hasta.length ? rango(hasta) : primero ? `todavía no: desde el piso ${primero}` : 'ningún piso de la Torre'}`;
        for (const recurso of Object.keys(def.recursos)) {
            out.push({ grupo: label, nombre: nombreMaterial(def, recurso, 'comun'), ref: refMaterial(oficio, recurso, 'comun'), origen });
        }
    }
    const nombres = new Map(MONSTRUOS.criaturas.map((c) => [c.id, c.nombre]));
    const botin = new Map();
    for (const [id, lista] of Object.entries(BOTIN.especiales ?? {})) {
        for (const b of lista) {
            const k = b.n.toLowerCase();
            const e = botin.get(k) ?? { grupo: 'Botín del Bestiario', nombre: b.n, de: [] };
            e.de.push(nombres.get(id) ?? id);
            botin.set(k, e);
        }
    }
    for (const e of botin.values()) out.push({ grupo: e.grupo, nombre: e.nombre, origen: `Botín de ${e.de.slice(0, 3).join(', ')}${e.de.length > 3 ? '…' : ''}` });
    return out;
}

/** Nombres de criaturas del Bestiario (para elegir enemigos y jefes). */
export const criaturasBestiario = () => MONSTRUOS.criaturas.map((c) => ({ id: c.id, nombre: c.nombre, vd: c.vd }));
