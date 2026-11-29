/**
 * Oficios de faena (AgSt 1.58): Leñador, Cantera y Alfarería comparten motor.
 * Cada uno es una tabla en data/oficios/<id>.json; aquí se convierte en la
 * definición (DEF) que usan bolsas, compradores, historial y recompensas.
 *
 * Además de sus recursos, un oficio de faena puede sacar los del piso de
 * Lord 100 donde está el PJ (ids «p<piso>-<nombre>», del Atlas).
 */
import { recursoAtlas } from '../../lord100/atlas.js';

/** Precio (po) de un recurso del Atlas. PROPUESTA: según su rareza y el piso. */
export const PRECIO_ATLAS = Object.freeze({ abundante: 0.3, comun: 0.8, escaso: 3, unico: 12 });
const precioAtlas = (r) => {
  const piso = Number(/^p(\d+)/.exec(r.id)?.[1] ?? 1);
  return Math.round(PRECIO_ATLAS[r.nivel] * (1 + Math.floor((piso - 1) / 20)) * 100) / 100;
};

export function crearDef(cfg) {
  const ZONAS = cfg.zonas;
  const recurso = (id) => {
    if (Object.hasOwn(cfg.recursos, id ?? '')) return cfg.recursos[id];
    const a = recursoAtlas(id);
    return a ? { nombre: a.nombre, precio: precioAtlas(a), categoria: a.nivel === 'unico' ? 'unico' : 'piso', color: '#b08a4a', brillo: '#f0d080', texto: a.texto, piso: true } : null;
  };
  const calidad = (id) => cfg.calidades[id] ?? cfg.calidades.comun;
  const valorPo = (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult;
  const valorCp = (r, cal = 'comun') => Math.round(valorPo(r, cal) * 100);
  return Object.freeze({
    id: cfg.id,
    cfg,
    unidad: cfg.unidad,
    pesoLb: cfg.unidad.pesoLb ?? 10,
    stackOf: (r) => cfg.apilado[recurso(r)?.categoria] ?? 10,
    valorDe: valorPo,
    valorCp,
    nombreDe: (r) => recurso(r)?.nombre ?? r,
    categoriaDe: (r) => recurso(r)?.categoria ?? Object.keys(cfg.categorias)[0],
    calidad,
    recurso,
    recursos: cfg.recursos,
    apilado: { piso: 10, ...cfg.apilado },
    // Nombres en plural y minúscula, como en los demás oficios (los usan la bolsa y el comprador).
    categorias: { ...Object.fromEntries(Object.entries(cfg.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])), piso: 'del piso' },
    calidades: cfg.calidades,
    bolsas: cfg.bolsas,
    zonas: ZONAS,
    zona: (id) => ZONAS.find((z) => z.id === id) ?? null,
    siguienteZona: (id) => ZONAS[ZONAS.findIndex((z) => z.id === id) + 1] ?? null,
  });
}
