/**
 * Investigador (AgSt 1.81): definición (DEF) para bolsas, compradores e
 * historial, y el «lugar» donde se investiga hoy.
 *  - En la Torre: una zona del piso donde está el PJ (del Atlas); el nivel
 *    (CD y lo que se encuentra) depende del tramo del piso.
 *  - Fuera de la Torre: seis lugares genéricos, de Camino a Lugar olvidado.
 */
import CFG from '../../../data/oficios/investigador.json';
import { crearDef } from '../faena/datos.js';
import { pisoDe } from '../../lord100/atlas.js';

export const INVESTIGADOR = CFG;
export const DEF_INVESTIGADOR = crearDef(CFG);

/** Nivel (1–6) de un piso de la Torre. */
export function nivelDePiso(piso) {
  let n = 1;
  for (const [desde, nivel] of CFG.torre.tramos) if (piso >= desde) n = nivel;
  return n;
}

/** Lugares donde se puede investigar hoy. → [{ id, n, cd, nombre, texto, lista, piso? }] */
export function lugares(piso = null) {
  if (!piso) return CFG.zonas.map((z) => ({ ...z }));
  const n = nivelDePiso(piso);
  const base = CFG.zonas[n - 1];
  const p = pisoDe(piso);
  const zonas = p?.zonas?.length ? p.zonas : [{ nombre: p?.nombre ?? `Piso ${piso}`, texto: '' }];
  return zonas.map((z, i) => ({ id: `p${piso}-${i}`, n, cd: base.cd, nombre: z.nombre, texto: z.texto ?? '', lista: base.lista, piso, sitio: `«${z.nombre}» (piso ${piso})` }));
}

export const lugarPorId = (id, piso = null) => lugares(piso).find((l) => l.id === id) ?? lugares(piso)[0];
