/**
 * Alquimista (AgSt 1.84, fase E1): datos y definición (DEF) de su bolsa.
 * La «Estantería» guarda frascos de esencia: recurso `frasco-<esencia>`,
 * calidad = pureza (pobre → Turbia, comun → Común, fina → Pura,
 * excepcional → Perfecta; mismos ids que el resto de oficios).
 */
import CFG from '../../../data/oficios/alquimia.json';
import { recursoDe, tieneEtiqueta, OFICIOS_CON_MATERIALES } from '../etiquetas.js';

export const ALQUIMIA = CFG;
export const ESENCIAS = CFG.esencias;
export const RECETAS = CFG.recetas;
export const recetaDe = (id) => RECETAS.find((r) => r.id === id) ?? null;
export const PUREZAS = CFG.purezas;
export const PUREZA_IDS = Object.freeze(Object.keys(CFG.purezas)); // de peor a mejor

export const frascoDe = (esencia) => `frasco-${esencia}`;
export const esenciaDeFrasco = (recurso) => (/^frasco-([a-z]+)$/.exec(recurso ?? '')?.[1] ?? null);

const RECURSOS = Object.freeze(Object.fromEntries(Object.entries(ESENCIAS).map(([id, e]) => [frascoDe(id), {
  nombre: `Frasco de ${e.nombre.toLowerCase()}`, precio: e.precio, categoria: 'frasco', color: e.color, brillo: e.color, esencia: id,
}])));

const recurso = (id) => RECURSOS[id] ?? null;
const calidad = (id) => PUREZAS[id] ?? PUREZAS.comun;

export const DEF_ALQUIMIA = Object.freeze({
  id: 'alquimia',
  cfg: CFG,
  unidad: CFG.unidad,
  pesoLb: CFG.unidad.pesoLb,
  stackOf: () => CFG.apilado.frasco,
  valorDe: (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult,
  valorCp: (r, cal = 'comun') => Math.round((recurso(r)?.precio ?? 0) * calidad(cal).mult * 100),
  nombreDe: (r) => recurso(r)?.nombre ?? r,
  categoriaDe: () => 'frasco',
  calidad,
  recurso,
  recursos: RECURSOS,
  apilado: CFG.apilado,
  categorias: { frasco: 'frascos' },
  calidades: PUREZAS,
  bolsas: CFG.bolsas,
  zonas: [],
  zona: () => null,
  siguienteZona: () => null,
});

/** Esencias que se le pueden extraer a un material. → ['veneno', 'sueno'] */
export function esenciasDe(oficio, id) {
  const exp = CFG.ingredientes[`${oficio}:${id}`];
  if (Array.isArray(exp)) return exp;
  if (!recursoDe(oficio, id)) return [];
  const out = [];
  for (const [et, es] of Object.entries(CFG.porEtiqueta)) {
    if (et.startsWith('$')) continue;
    if (tieneEtiqueta(oficio, id, et) && (et !== 'vegetal' || tieneEtiqueta(oficio, id, 'alquimico'))) out.push(...es);
  }
  return [...new Set(out)].slice(0, 3);
}

/** Nivel (0–4) de un ingrediente según su precio: sube la CD de extraerlo. */
export function nivelIngrediente(oficio, id) {
  const precio = recursoDe(oficio, id)?.precio ?? 0;
  return CFG.extraer.niveles.find(([max]) => precio <= max)?.[1] ?? 4;
}

/** Ingredientes en las bolsas del PJ de los que sale alguna esencia. */
export function ingredientesDe(character) {
  const out = [];
  for (const oficio of OFICIOS_CON_MATERIALES) {
    const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
    for (const [k, n] of Object.entries(contenido)) {
      const [id, cal] = k.split('|');
      const esencias = esenciasDe(oficio, id);
      if (n > 0 && esencias.length) out.push({ oficio, recurso: id, calidad: cal, n, esencias, nombre: recursoDe(oficio, id)?.nombre ?? id, nivel: nivelIngrediente(oficio, id) });
    }
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Frascos de la Estantería → [{ recurso, esencia, calidad, n }] (de mejor a peor pureza). */
export function frascosDe(character) {
  const contenido = character?.oficios?.bolsas?.alquimia?.contenido ?? {};
  return Object.entries(contenido).map(([k, n]) => {
    const [recurso, cal] = k.split('|');
    return { recurso, esencia: esenciaDeFrasco(recurso), calidad: cal, n };
  }).filter((f) => f.esencia && f.n > 0)
    .sort((a, b) => a.esencia.localeCompare(b.esencia) || PUREZA_IDS.indexOf(b.calidad) - PUREZA_IDS.indexOf(a.calidad));
}
