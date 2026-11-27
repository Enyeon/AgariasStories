// Registro de Oficios de la interfaz: qué hay, cómo se llama y qué definición
// usa cada uno. Añadir un oficio = una entrada en data/oficios/index.json,
// su carpeta en domain/oficios/<id>/ y su pantalla aquí.
import indice from '../../data/oficios/index.json';
import { DEF as MINERIA } from '../../domain/oficios/mineria/datos.js';

export const OFICIOS = indice.oficios;
export const DEFS = { mineria: MINERIA };
export const oficioMeta = (id) => OFICIOS.find((o) => o.id === id) ?? null;
export const disponibles = () => OFICIOS.filter((o) => o.estado === 'disponible' && DEFS[o.id]);

// Cada pantalla se carga sólo al entrar.
export const PANTALLAS = {
  mineria: () => import('./mineria/pantalla.js'),
};
