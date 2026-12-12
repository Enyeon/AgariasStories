/**
 * Alquimista (AgSt 1.84, fase E1): datos y definición (DEF) de su bolsa.
 * La «Estantería» guarda frascos de esencia: recurso `frasco-<esencia>`,
 * calidad = pureza (pobre → Turbia, comun → Común, fina → Pura,
 * excepcional → Perfecta; mismos ids que el resto de oficios).
 */
import CFG from '../../../data/oficios/alquimia.json';
import { recursoDe, tieneEtiqueta, OFICIOS_CON_MATERIALES } from '../etiquetas.js';
import { leerPlato, DEF as COCINERO } from '../cocinero/datos.js';
import { recursoVital, recursoBio, recursoCaducada } from './biomancia.js';

export const ALQUIMIA = CFG;
export const ESENCIAS = CFG.esencias;
export const RECETAS = CFG.recetas;
/**
 * Recetas inventadas (AgSt 1.85): viven en el mundo del mercado
 * (world.alquimia.inventadas) porque las aprueba el DM. `mundo` es
 * { inventadas, recetas } tal como lo trae el contexto de Oficios.
 */
export const ID_INVENTADA = /^inv-[a-z0-9]{4,24}$/;
export const inventadasDe = (mundo) => (Array.isArray(mundo?.inventadas) ? mundo.inventadas : []);
/** Receta jugable de una inventada aprobada. */
export const recetaInventada = (x) => ({
  id: x.id, nombre: x.nombre, familia: CFG.familias[x.familia] ? x.familia : 'utilidad', rango: x.rango ?? 0, cd: x.cd ?? 12, horas: x.horas ?? 2,
  esencias: x.esencias, efecto: x.efecto, p: null, precioCp: x.valorCp ?? 1000, inventada: true, autor: x.charId, autorNombre: x.charName ?? '',
});
const aprobadas = (mundo) => inventadasDe(mundo).filter((x) => x.estado === 'aprobada' && ID_INVENTADA.test(x.id) && Array.isArray(x.esencias));
/** Todas las recetas de la campaña: las del oficio y las inventadas aprobadas. */
export const catalogoRecetas = (mundo = null) => [...RECETAS, ...aprobadas(mundo).map(recetaInventada)];
export const recetaDe = (id, mundo = null) => RECETAS.find((r) => r.id === id) ?? (ID_INVENTADA.test(id ?? '') ? (aprobadas(mundo).find((x) => x.id === id) ? recetaInventada(aprobadas(mundo).find((x) => x.id === id)) : null) : null);
/** Recetario de la Tienda por id de objeto. */
export const recetarioDe = (id) => CFG.recetarios.find((r) => r.id === id) ?? null;
export const PUREZAS = CFG.purezas;
export const PUREZA_IDS = Object.freeze(Object.keys(CFG.purezas)); // de peor a mejor

export const frascoDe = (esencia) => `frasco-${esencia}`;
export const esenciaDeFrasco = (recurso) => (/^frasco-([a-z]+)$/.exec(recurso ?? '')?.[1] ?? null);

const RECURSOS = Object.freeze(Object.fromEntries(Object.entries(ESENCIAS).map(([id, e]) => [frascoDe(id), {
  nombre: `Frasco de ${e.nombre.toLowerCase()}`, precio: e.precio, categoria: 'frasco', color: e.color, brillo: e.color, esencia: id,
}])));

const recurso = (id) => RECURSOS[id] ?? recursoVital(id) ?? recursoCaducada(id);
const calidad = (id) => PUREZAS[id] ?? PUREZAS.comun;

export const DEF_ALQUIMIA = Object.freeze({
  id: 'alquimia',
  cfg: CFG,
  unidad: CFG.unidad,
  pesoLb: CFG.unidad.pesoLb,
  stackOf: (r) => CFG.apilado[recurso(r)?.categoria] ?? CFG.apilado.frasco,
  valorDe: (r, cal = 'comun') => (recurso(r)?.precio ?? 0) * calidad(cal).mult,
  valorCp: (r, cal = 'comun') => Math.round((recurso(r)?.precio ?? 0) * calidad(cal).mult * 100),
  nombreDe: (r) => recurso(r)?.nombre ?? r,
  categoriaDe: (r) => recurso(r)?.categoria ?? 'frasco',
  calidad,
  recurso,
  recursos: RECURSOS,
  apilado: CFG.apilado,
  categorias: { frasco: 'frascos', vital: 'esencias vitales', caducada: 'esencias caducadas' },
  calidades: PUREZAS,
  bolsas: CFG.bolsas,
  zonas: [],
  zona: () => null,
  siguienteZona: () => null,
});

/** Esencias que se le pueden extraer a un material. → ['veneno', 'sueno'] */
export function esenciasDe(oficio, id) {
  // Biomancia (1.87): la sangre de presa da vida y vigor (y su esencia vital, aparte).
  if (oficio === 'caza' && recursoBio(id)) return /^sangre-/.test(id) ? ['vida', 'vigor'] : [];
  // 2.33: los destilados del Cocinero (aguardiente, licores) dan sus esencias.
  if (oficio === 'cocinero') {
    const p = leerPlato(id);
    return p?.tipo === 'plato' ? [...(p.receta.esencias ?? [])] : p?.tipo === 'unica' && p.unica.tipo === 'rec' ? [...(COCINERO.cfg.recetas.find((r) => r.id === p.unica.base)?.esencias ?? [])] : [];
  }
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
  const precio = oficio === 'cocinero' ? COCINERO.valorDe(id) : (recursoDe(oficio, id) ?? (oficio === 'caza' ? recursoBio(id) : null))?.precio ?? 0;
  return CFG.extraer.niveles.find(([max]) => precio <= max)?.[1] ?? 4;
}

/** Ingredientes en las bolsas del PJ de los que sale alguna esencia. */
export function ingredientesDe(character) {
  const out = [];
  for (const oficio of [...OFICIOS_CON_MATERIALES, 'cocinero']) {
    const contenido = character?.oficios?.bolsas?.[oficio]?.contenido ?? {};
    for (const [k, n] of Object.entries(contenido)) {
      const [id, cal] = k.split('|');
      const esencias = esenciasDe(oficio, id);
      const bio = oficio === 'caza' ? recursoBio(id) : null;
      if (n > 0 && esencias.length) out.push({ oficio, recurso: id, calidad: cal, n, esencias, nombre: oficio === 'cocinero' ? COCINERO.nombreDe(id) : recursoDe(oficio, id)?.nombre ?? bio?.nombre ?? id, nivel: nivelIngrediente(oficio, id), ...(bio?.presa && /^sangre-/.test(id) ? { vital: bio.presa } : {}) });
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
