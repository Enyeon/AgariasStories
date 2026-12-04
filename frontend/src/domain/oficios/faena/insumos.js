/**
 * Insumos de una faena (la Alfarería gasta arcilla y combustible): cada hora
 * pide una unidad de cada uno. Se sacan de las bolsas de oficio del PJ si las
 * tienen; lo que falte se paga.
 *
 * AgSt 1.83: un insumo con `etiqueta` acepta cualquier material de cualquier
 * bolsa que la tenga (etiquetas de materiales): «combustible» = leña o carbón.
 * Se gasta primero lo del oficio preferido (`oficio`), luego lo peor y lo más
 * barato. Sin `etiqueta`, como antes: la `categoria` en la bolsa de `oficio`.
 */
import { sacar } from '../core/bolsas.js';
import { tieneEtiqueta, recursoDe, OFICIOS_CON_MATERIALES } from '../etiquetas.js';

const ORDEN = ['pobre', 'comun', 'fina', 'excepcional']; // se gasta primero lo peor

function candidatos(character, ins) {
  const oficios = ins.etiqueta ? [ins.oficio, ...OFICIOS_CON_MATERIALES.filter((o) => o !== ins.oficio)] : [ins.oficio];
  return oficios.flatMap((oficio, prioridad) => {
    const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
    return Object.keys(contenido)
      .map((k) => { const [recurso, calidad] = k.split('|'); return { oficio, recurso, calidad, n: Number(contenido[k]) || 0, prioridad }; })
      .filter((x) => x.n > 0 && (ins.etiqueta ? tieneEtiqueta(oficio, x.recurso, ins.etiqueta) : recursoDe(oficio, x.recurso)?.categoria === ins.categoria));
  }).sort((a, b) => a.prioridad - b.prioridad
    || ORDEN.indexOf(a.calidad) - ORDEN.indexOf(b.calidad)
    || (recursoDe(a.oficio, a.recurso)?.precio ?? 0) - (recursoDe(b.oficio, b.recurso)?.precio ?? 0));
}

/** Plan de insumos → { usos: [{ insumo, oficio, recurso, calidad, n }], faltan: [{ insumo, n, cp }], pagarCp } */
export function planInsumos(character, cfg, horas) {
  const usos = [];
  const faltan = [];
  let pagarCp = 0;
  for (const ins of cfg.insumos ?? []) {
    let falta = ins.porHora * horas;
    for (const x of candidatos(character, ins)) {
      if (!falta) break;
      const n = Math.min(falta, x.n);
      usos.push({ insumo: ins.id, oficio: x.oficio, recurso: x.recurso, calidad: x.calidad, n });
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
