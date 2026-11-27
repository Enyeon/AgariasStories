// Registro de Oficios de la interfaz: qué hay, cómo se llama y qué definición
// usa cada uno. Añadir un oficio = una entrada en data/oficios/index.json,
// su carpeta en domain/oficios/<id>/, su pantalla y su guía aquí.
import indice from '../../data/oficios/index.json';
import { DEF as MINERIA } from '../../domain/oficios/mineria/datos.js';
import { DEF as PESCA } from '../../domain/oficios/pesca/datos.js';
import { DEF as AGRICULTURA } from '../../domain/oficios/agricultura/datos.js';

export const OFICIOS = indice.oficios;
export const DEFS = { mineria: MINERIA, pesca: PESCA, agricultura: AGRICULTURA };
export const oficioMeta = (id) => OFICIOS.find((o) => o.id === id) ?? null;
export const disponibles = () => OFICIOS.filter((o) => o.estado === 'disponible' && DEFS[o.id]);

/** Nombre de cada modo en el historial. */
export const MODOS = {
  'mineria:veta': 'Minar Yo',
  'mineria:jornada': 'Minar Rápido',
  'pesca:salida': 'Pescar Yo',
  'pesca:jornada': 'Pescar Rápido',
  'agricultura:cosecha': 'Cosecha del huerto',
  'agricultura:jornada': 'Jornal',
  venta: 'Venta',
};

// Cada pantalla se carga sólo al entrar.
export const PANTALLAS = {
  mineria: () => import('./mineria/pantalla.js'),
  pesca: () => import('./pesca/pantalla.js'),
  agricultura: () => import('./agricultura/pantalla.js'),
};
