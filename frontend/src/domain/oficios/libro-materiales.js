/**
 * 📖 Libro de materiales (AgSt 1.78).
 *
 * Reúne, para cada material que dan los oficios de recolección (Minería,
 * Leñador, Cantera, Caza y Recolector), de dónde sale, para qué sirve en los demás
 * oficios (Forja, Alfarería, construcciones de las Alianzas) y, si no entra
 * en la Forja, por qué. Todo se calcula a partir de los datos: al añadir un
 * material nuevo aparece aquí solo.
 */
import MIN from '../../data/oficios/mineria.json';
import LEN from '../../data/oficios/lenador.json';
import CAN from '../../data/oficios/cantera.json';
import CAZ from '../../data/oficios/caza.json';
import GAN from '../../data/oficios/ganadero.json';
import DOMES from '../../data/oficios/domesticacion.json';
import REC from '../../data/oficios/recolector.json';
import ALF from '../../data/oficios/alfareria.json';
import MAT from '../../data/oficios/forja-materiales.json';
import OBRAS from '../../data/alianzas/construcciones.json';
import { COMPAT } from './forja/datos.js';
import { etiquetasDe, tieneEtiqueta } from './etiquetas.js';
import { esenciasDe, ESENCIAS } from './alquimia/datos.js';
import { RECETAS as RECETAS_ART, sirve as sirveArtesania } from './artesania/datos.js';

export const FUENTES_LIBRO = Object.freeze([
  { id: 'mineria', nombre: 'Minería', icono: '⛏️' },
  { id: 'lenador', nombre: 'Leñador', icono: '🪓' },
  { id: 'cantera', nombre: 'Cantera', icono: '🪨' },
  { id: 'caza', nombre: 'Caza', icono: '🏹' },
  { id: 'recolector', nombre: 'Recolector', icono: '🍄' },
  { id: 'ganadero', nombre: 'Ganadero', icono: '🐄' },
]);

const TIPO = { metal: 'metal', madera: 'madera', gema: 'gema', cuero: 'cuero', cristal: 'cristal', hueso: 'hueso', piedra: 'piedra' };

/** Partes de la Forja que acepta un tipo de material (p. ej. el hueso sirve de madera). */
export const partesQueAcepta = (tipo) => Object.keys(COMPAT).filter((p) => COMPAT[p].includes(tipo));

function dondeMineria(id) {
  return MIN.estratos.filter((e) => e.lista.includes(id)).map((e) => `Estrato ${e.id} · ${e.nombre} (pisos ${e.pisos[0]}–${e.pisos[1]})`);
}
function dondeZonas(cfg, id, verbo) {
  return cfg.zonas.filter((z) => z.lista.some(([r]) => r === id)).map((z) => `${verbo} ${z.id} · ${z.nombre}`);
}
/** Troncos especiales del Leñador (AgSt 1.78): no salen de una zona fija. */
function dondeTronco(id) {
  const t = (LEN.troncos?.lista ?? []).find((x) => x.recurso === id);
  if (!t) return null;
  const zona = LEN.zonas.find((z) => z.n === t.zonaMin)?.id ?? t.zonaMin;
  const donde = t.biomas === 'bosque' ? 'cualquier bosque' : `pisos con ${t.biomas.map((b) => b.replaceAll('-', ' ')).join(', ')}`;
  return [`Tronco especial (${String(t.pct).replace('.', ',')} % por tala), desde el bosque ${zona}`, `En la Torre: ${donde}${t.pisoMin ? ` desde el piso ${t.pisoMin}` : ''} (el DM puede abrirlo o cerrarlo por piso). Fuera de la Torre: tronco raro.`];
}

function dondeCaza(id) {
  return CAZ.zonas.flatMap((z) => {
    const presas = (z.presas ?? []).filter((p) => (p.partes ?? []).some(([r]) => r === id)).map((p) => p.nombre);
    return presas.length ? [`Zona ${z.id} · ${z.nombre}: ${presas.join(', ')}`] : [];
  });
}

/** Ganadero (2.27): qué animales lo dan (produciéndolo o al sacrificarlos). */
function dondeGanado(id) {
  const da = GAN.especies.filter((e) => e.productos.some((p) => p.recurso === id)).map((e) => e.nombre);
  const sacrificio = GAN.especies.filter((e) => e.sacrificio.some(([r]) => r === id)).map((e) => e.nombre);
  // 2.62: las criaturas del Domesticador también lo dan (va a la despensa del Ganadero).
  const daCampo = DOMES.especies.filter((e) => e.productos.some((p) => p.recurso === id)).map((e) => e.nombre);
  const sacCampo = DOMES.especies.filter((e) => e.sacrificio.some(([r]) => r === id)).map((e) => e.nombre);
  return [
    ...(da.length ? [`Lo producen en tu corral: ${da.join(', ')}`] : []),
    ...(sacrificio.length ? [`Al sacrificar: ${sacrificio.join(', ')}`] : []),
    ...(daCampo.length ? [`Lo dan tus criaturas domadas (Domesticador): ${daCampo.join(', ')}`] : []),
    ...(sacCampo.length ? [`Al sacrificar una criatura (Domesticador): ${sacCampo.join(', ')}`] : []),
  ];
}

function crudos() {
  return [
    ...Object.entries(MIN.minerales).map(([id, m]) => ({ oficio: 'mineria', recurso: id, nombre: m.nombre ?? id, precio: m.precio ?? 0, categoria: m.categoria, donde: dondeMineria(id) })),
    ...Object.entries(LEN.recursos).map(([id, r]) => ({ oficio: 'lenador', recurso: id, nombre: r.nombre, precio: r.precio, categoria: r.categoria, donde: dondeTronco(id) ?? dondeZonas(LEN, id, 'Bosque') })),
    ...Object.entries(CAN.recursos).map(([id, r]) => ({ oficio: 'cantera', recurso: id, nombre: r.nombre, precio: r.precio, categoria: r.categoria, donde: dondeZonas(CAN, id, 'Cantera') })),
    ...Object.entries(CAZ.recursos).map(([id, r]) => ({ oficio: 'caza', recurso: id, nombre: r.nombre, precio: r.precio, categoria: r.categoria, donde: dondeCaza(id) })),
    ...Object.entries(REC.recursos).map(([id, r]) => ({ oficio: 'recolector', recurso: id, nombre: r.nombre, precio: r.precio, categoria: r.categoria, donde: dondeZonas(REC, id, 'Paraje') })),
    ...Object.entries(GAN.recursos).map(([id, r]) => ({ oficio: 'ganadero', recurso: id, nombre: r.nombre, precio: r.precio, categoria: r.categoria, donde: dondeGanado(id) })),
  ];
}

/** Usos de un material fuera de su propio oficio. */
function usosDe(m) {
  const usos = [];
  const forja = MAT.materiales.find((x) => x.oficio === m.oficio && x.recurso === m.recurso);
  if (forja) {
    const partes = partesQueAcepta(forja.tipo).map((p) => TIPO[p] ?? p);
    usos.push({ oficio: 'forja', icono: '⚒️', texto: `Forja: material de ${forja.tipo} (sirve para partes de ${partes.join(', ')}). ${forja.texto}${forja.propiedad ? ` ✨ ${forja.propiedad.texto}` : ''}` });
  }
  if (MAT.combustible.opciones.some((o) => o.oficio === m.oficio && o.recurso === m.recurso)) {
    const o = MAT.combustible.opciones.find((x) => x.oficio === m.oficio && x.recurso === m.recurso);
    usos.push({ oficio: 'forja', icono: '🔥', texto: `Forja: combustible (${o.n} cada ${MAT.combustible.porHoras} horas de trabajo).` });
  }
  for (const ins of ALF.insumos ?? []) {
    const sirve = ins.etiqueta ? tieneEtiqueta(m.oficio, m.recurso, ins.etiqueta) : ins.oficio === m.oficio && ins.categoria === m.categoria;
    if (sirve) usos.push({ oficio: 'alfareria', icono: '🏺', texto: `Alfarería: ${ins.nombre.toLowerCase()} (${ins.porHora} por hora en el taller).` });
  }
  const esencias = esenciasDe(m.oficio, m.recurso);
  if (esencias.length) usos.push({ oficio: 'alquimia', icono: '⚗️', texto: `Alquimia: se le extrae ${esencias.map((e) => `${ESENCIAS[e].icono} ${ESENCIAS[e].nombre}`).join(', ')}.` });
  // 2.63: recetas de la Artesanía que lo usan.
  const arte = RECETAS_ART.filter((r) => r.ingredientes.some((i) => i.de.some((f) => !f.startsWith('insumo:') && sirveArtesania(f, m.oficio, m.recurso))));
  if (arte.length) usos.push({ oficio: 'artesania', icono: '🧀', texto: `Artesanía: ${arte.map((r) => r.nombre.toLowerCase()).join(', ')}.` });
  const obras = OBRAS.edificios.filter((e) => (e.materiales ?? []).some((x) => x.oficio === m.oficio && x.recurso === m.recurso));
  if (obras.length) usos.push({ oficio: 'alianzas', icono: '🏗️', texto: `Construcciones de las Alianzas: ${obras.map((e) => e.label).join(', ')}.` });
  return { usos, forja: forja ?? null };
}

let cache = null;
/** Todas las entradas del libro, agrupadas por oficio de origen y en el orden de sus datos. */
export function libroMateriales() {
  if (cache) return cache;
  cache = crudos().map((m) => {
    const { usos, forja } = usosDe(m);
    const id = `${m.oficio}:${m.recurso}`;
    const motivo = forja ? null : (MAT.fueraDeForja?.[id] ?? MAT.fueraDeForja?.[`${m.oficio}:*`] ?? 'Todavía no tiene uso en la Forja.');
    return Object.freeze({ id, ...m, usos, enForja: Boolean(forja), tipoForja: forja?.tipo ?? null, motivo, etiquetas: etiquetasDe(m.oficio, m.recurso) });
  });
  return cache;
}

/** Filtra por texto (nombre, origen o uso), por oficio de origen, por etiqueta y, si se pide, sólo los que NO entran en la Forja. */
export function buscarEnLibro(texto = '', { oficio = null, soloFuera = false, etiqueta = null } = {}) {
  const n = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = n(texto).trim();
  return libroMateriales().filter((m) => (!oficio || m.oficio === oficio)
    && (!soloFuera || !m.enForja)
    && (!etiqueta || m.etiquetas.includes(etiqueta))
    && (!q || (` ${n([m.nombre, ...m.donde, ...m.usos.map((u) => u.texto), m.motivo].join(' ')).replace(/[^a-z0-9]+/g, ' ')}`).includes(` ${q}`)));
}
