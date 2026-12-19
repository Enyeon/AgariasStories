// Registro de Oficios de la interfaz: qué hay, cómo se llama y qué definición
// usa cada uno. Añadir un oficio = una entrada en data/oficios/index.json,
// su carpeta en domain/oficios/<id>/, su pantalla y su guía aquí.
import indice from '../../data/oficios/index.json';
import { DEF as MINERIA } from '../../domain/oficios/mineria/datos.js';
import { DEF as PESCA } from '../../domain/oficios/pesca/datos.js';
import { DEF as AGRICULTURA } from '../../domain/oficios/agricultura/datos.js';
import { DEF as CAZA } from '../../domain/oficios/caza/datos.js';
import { crearDef } from '../../domain/oficios/faena/datos.js';
import LENADOR from '../../data/oficios/lenador.json';
import CANTERA from '../../data/oficios/cantera.json';
import ALFARERIA from '../../data/oficios/alfareria.json';
import RECOLECTOR from '../../data/oficios/recolector.json';
import { DEF_INVESTIGADOR } from '../../domain/oficios/investigador/datos.js';
import { DEF_ALQUIMIA } from '../../domain/oficios/alquimia/datos.js';
import { DEF as FORJA } from '../../domain/oficios/forja/datos.js';
import { DEF as CICLOTECNIA } from '../../domain/oficios/ciclotecnia/datos.js';
import { DEF as GANADERO } from '../../domain/oficios/ganadero/datos.js';
import { DEF as COCINERO } from '../../domain/oficios/cocinero/datos.js';
import { DEF as SASTRERIA } from '../../domain/oficios/sastreria/datos.js';
import { DEF as CARPINTERIA } from '../../domain/oficios/carpinteria/datos.js';
import { DEF as CONSTRUCCION } from '../../domain/oficios/construccion/datos.js';
import { DEF as DOMESTICACION } from '../../domain/oficios/domesticador/datos.js';
import { DEF as ARTESANIA } from '../../domain/oficios/artesania/datos.js';

export const OFICIOS = indice.oficios;
/** Grupos del selector y del lobby (AgSt 1.82), en orden. */
export const GRUPOS = indice.grupos;
/** Oficios de un grupo, en el orden de index.json. */
export const oficiosDeGrupo = (grupo) => OFICIOS.filter((o) => o.grupo === grupo);
export const DEFS = { mineria: MINERIA, pesca: PESCA, agricultura: AGRICULTURA, lenador: crearDef(LENADOR), cantera: crearDef(CANTERA), alfareria: crearDef(ALFARERIA), recolector: crearDef(RECOLECTOR), investigador: DEF_INVESTIGADOR, alquimia: DEF_ALQUIMIA, caza: CAZA, forja: FORJA, ciclotecnia: CICLOTECNIA, ganadero: GANADERO, cocinero: COCINERO, sastreria: SASTRERIA, carpinteria: CARPINTERIA, construccion: CONSTRUCCION, domesticacion: DOMESTICACION, artesania: ARTESANIA };
export const oficioMeta = (id) => OFICIOS.find((o) => o.id === id) ?? null;
export const disponibles = () => OFICIOS.filter((o) => o.estado === 'disponible' && DEFS[o.id]);
/** Oficios con bolsa propia (la Forja no tiene: trabaja con las de los demás). */
export const conBolsa = () => disponibles().filter((o) => DEFS[o.id].bolsas[0]?.casillas > 0);

/** Nombre de cada modo en el historial. */
export const MODOS = {
  'mineria:veta': 'Minar Yo',
  'mineria:jornada': 'Minar Rápido',
  'pesca:salida': 'Pescar Yo',
  'pesca:jornada': 'Pescar Rápido',
  'agricultura:cosecha': 'Cosecha del huerto',
  'agricultura:jornada': 'Jornal',
  'lenador:tarea': 'Tala a mano', 'lenador:jornada': 'Jornal de tala',
  'cantera:tarea': 'Labrar a mano', 'cantera:jornada': 'Jornal de cantera',
  'alfareria:tarea': 'Al torno', 'alfareria:jornada': 'Jornada de taller',
  'recolector:tarea': 'Rebuscar a mano', 'recolector:jornada': 'Jornal de recolección',
  'investigador:dia': 'Día de investigación',
  'alquimia:extraer': 'Extraer esencia', 'alquimia:preparar': 'Preparar', 'alquimia:experimentar': 'Experimentar', 'alquimia:estudiar': 'Estudiar recetas', 'alquimia:copiar': 'Copiar receta', 'alquimia:biomancia': 'Biomancia', 'alquimia:injerto': 'Injerto',
  'caza:caceria': 'Cacería', 'caza:contrato': 'Contrato',
  'forja:trabajo': 'En el yunque', 'forja:obra': 'Obra terminada', 'forja:chatarra': 'Pieza perdida', 'forja:venta': 'Venta de obras',
  'ciclotecnia:probar': 'Probar un círculo',
  'ganadero:cuidar': 'Cuidar el ganado', 'ganadero:recoger': 'Recoger del corral', 'ganadero:sacrificar': 'Sacrificio', 'ganadero:venta': 'Venta de un animal',
  'cocinero:cocinar': 'Cocinar', 'cocinero:experimentar': 'Experimentar en la cocina',
  'sastreria:hilar': 'Hilar', 'sastreria:tejer': 'Tejer', 'sastreria:tenir': 'Teñir', 'sastreria:coser': 'Coser una prenda', 'sastreria:arreglo': 'Arreglo', 'sastreria:encargo': 'Encargo entregado',
  'carpinteria:secar': 'Al secadero', 'carpinteria:aserrar': 'Aserrar', 'carpinteria:cepillar': 'Cepillar', 'carpinteria:ensamblar': 'Ensamblar una obra', 'carpinteria:acabar': 'Acabado', 'carpinteria:recoger': 'Madera seca', 'carpinteria:encargo': 'Encargo entregado',
  'construccion:sillar': 'Labrar sillares', 'construccion:viga': 'Desbastar vigas', 'construccion:argamasa': 'Mezclar argamasa', 'construccion:obra': 'Trabajo en una obra', 'construccion:encargo': 'Jornada de encargo',
  'domesticacion:domar': 'Sesión de doma', 'domesticacion:cuidar': 'Cuidar a las criaturas', 'domesticacion:recoger': 'Recoger del Campo', 'domesticacion:sacrificar': 'Sacrificio', 'domesticacion:venta': 'Venta de una criatura', 'domesticacion:matar': 'Matar a una enjaulada',
  venta: 'Venta',
};

// Cada pantalla se carga sólo al entrar.
export const PANTALLAS = {
  mineria: () => import('./mineria/pantalla.js'),
  pesca: () => import('./pesca/pantalla.js'),
  agricultura: () => import('./agricultura/pantalla.js'),
  lenador: () => import('./faena/pantalla.js').then((m) => m.renderPantallaDe('lenador')),
  cantera: () => import('./faena/pantalla.js').then((m) => m.renderPantallaDe('cantera')),
  alfareria: () => import('./faena/pantalla.js').then((m) => m.renderPantallaDe('alfareria')),
  recolector: () => import('./faena/pantalla.js').then((m) => m.renderPantallaDe('recolector')),
  investigador: () => import('./investigador/pantalla.js'),
  alquimia: () => import('./alquimia/pantalla.js'),
  caza: () => import('./caza/pantalla.js'),
  forja: () => import('./forja/pantalla.js'),
  ciclotecnia: () => import('./ciclotecnia/pantalla.js'),
  ganadero: () => import('./ganadero/pantalla.js'),
  cocinero: () => import('./cocinero/pantalla.js'),
  sastreria: () => import('./sastreria/pantalla.js'),
  carpinteria: () => import('./carpinteria/pantalla.js'),
  construccion: () => import('./construccion/pantalla.js'),
  domesticacion: () => import('./domesticador/pantalla.js'),
  artesania: () => import('./artesania/pantalla.js'),
};
