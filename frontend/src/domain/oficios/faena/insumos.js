/**
 * Insumos de una faena (la Alfarería gasta arcilla y leña): cada hora pide
 * una unidad de cada uno. Se sacan de las bolsas de los otros oficios del PJ
 * (Cantera y Leñador) si las tienen; lo que falte se paga.
 */
import { sacar } from '../core/bolsas.js';
import CANTERA from '../../../data/oficios/cantera.json';
import LENADOR from '../../../data/oficios/lenador.json';

const TABLAS = { cantera: CANTERA, lenador: LENADOR };
const ORDEN = ['pobre', 'comun', 'fina', 'excepcional']; // se gasta primero lo peor

/** Plan de insumos → { usos: [{ insumo, oficio, recurso, calidad, n }], faltan: [{ insumo, n, cp }], pagarCp } */
export function planInsumos(character, cfg, horas) {
  const usos = [];
  const faltan = [];
  let pagarCp = 0;
  for (const ins of cfg.insumos ?? []) {
    let falta = ins.porHora * horas;
    const tabla = TABLAS[ins.oficio];
    const contenido = character?.oficios?.bolsas?.[ins.oficio]?.contenido ?? {};
    const claves = Object.keys(contenido)
      .map((k) => { const [recurso, calidad] = k.split('|'); return { recurso, calidad, n: Number(contenido[k]) || 0 }; })
      .filter((x) => tabla?.recursos?.[x.recurso]?.categoria === ins.categoria && x.n > 0)
      .sort((a, b) => ORDEN.indexOf(a.calidad) - ORDEN.indexOf(b.calidad));
    for (const x of claves) {
      if (!falta) break;
      const n = Math.min(falta, x.n);
      usos.push({ insumo: ins.id, oficio: ins.oficio, recurso: x.recurso, calidad: x.calidad, n });
      falta -= n;
    }
    if (falta > 0) { faltan.push({ insumo: ins.id, nombre: ins.nombre, n: falta, cp: falta * ins.precioCp }); pagarCp += falta * ins.precioCp; }
  }
  return { usos, faltan, pagarCp };
}

/** Saca de las bolsas lo que dice el plan (muta `character`). */
export function gastarInsumos(character, plan) {
  for (const u of plan.usos) {
    const b = character.oficios?.bolsas?.[u.oficio];
    if (!b) continue;
    b.contenido = sacar(b.contenido, u.recurso, u.calidad, u.n).contenido;
  }
  return character;
}
