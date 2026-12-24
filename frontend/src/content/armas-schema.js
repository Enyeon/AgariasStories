// Homebrew de armas y vehículos (AgSt 2.73): qué campos tienen y cómo se
// limpian. Lo usa content/schema.js (validateContent) y el editor.
//
// Arma: medieval, a distancia, arrojadiza, de fuego, de energía (láser,
// plasma…), explosiva (granada, bazuca…) o pesada. Sus datos encajan con el
// detalle de armas de la ficha (domain/arma-detalle.js), así que el
// analizador del grupo la entiende igual que las demás.
//
// Vehículo: terrestre, acuático, aéreo, anfibio o caminante (¡la casa que
// camina!), con CA, PG, velocidades, tripulación, armas montadas, rasgos e
// inventario opcional (casillas de objetos y de armas, como los de la
// Construcción; tope de 60 y 20, el mismo que el servidor).

import { TIPOS_DANO, CARAS, FRECUENCIAS, RECARGAS } from '../domain/arma-detalle.js';

export const ARMA_CLASES = Object.freeze({
  medieval: { label: 'Cuerpo a cuerpo (espada, hacha, maza…)', icon: '🗡️', tipo: 'cac' },
  distancia: { label: 'A distancia (arco, ballesta, honda…)', icon: '🏹', tipo: 'distancia' },
  arrojadiza: { label: 'Arrojadiza (jabalina, hacha de mano…)', icon: '🪓', tipo: 'arrojadiza' },
  fuego: { label: 'De fuego (pistola, rifle, escopeta…)', icon: '🔫', tipo: 'fuego' },
  energia: { label: 'De energía (láser, plasma, rayo…)', icon: '⚡', tipo: 'energia' },
  explosivo: { label: 'Explosiva (granada, bazuca, mina…)', icon: '💣', tipo: 'explosivo' },
  pesada: { label: 'Pesada o de asedio (cañón, balista…)', icon: '🧨', tipo: 'distancia' },
  otra: { label: 'Otra', icon: '✴️', tipo: 'otra' },
});

export const ARMA_CATEGORIAS = Object.freeze({ sencilla: 'Sencilla', marcial: 'Marcial', exotica: 'Exótica (sin competencia habitual)' });

export const ARMA_PROPIEDADES = Object.freeze({
  ligera: 'Ligera', sutil: 'Sutil', arrojadiza: 'Arrojadiza', 'a-dos-manos': 'A dos manos', versatil: 'Versátil',
  alcance: 'Alcance (10 pies)', pesada: 'Pesada', municion: 'Munición', recarga: 'Recarga', carga: 'Carga',
  rafaga: 'Ráfaga', automatica: 'Automática', silenciosa: 'Silenciosa', perforante: 'Perfora armaduras', area: 'Área', especial: 'Especial',
});

export const AREA_FORMAS = Object.freeze({ '': '— Sin área —', esfera: 'Esfera (radio)', cono: 'Cono', linea: 'Línea', cubo: 'Cubo' });
export const SALVACIONES = Object.freeze({ des: 'Destreza', con: 'Constitución', fue: 'Fuerza', sab: 'Sabiduría' });

export const VEHICULO_MEDIOS = Object.freeze({
  tierra: { label: 'Terrestre', icon: '🛞' },
  agua: { label: 'Acuático', icon: '⛵' },
  aire: { label: 'Aéreo', icon: '🎈' },
  anfibio: { label: 'Anfibio', icon: '🚤' },
  caminante: { label: 'Caminante (patas)', icon: '🏠' },
  otro: { label: 'Otro', icon: '✴️' },
});
export const VEHICULO_TAMANOS = Object.freeze({ Grande: 'Grande', Enorme: 'Enorme', Gargantuesco: 'Gargantuesco', Colosal: 'Colosal' });
export const VEHICULO_TOPE = Object.freeze({ objetos: 60, armas: 20 });

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const str = (v, max = 120) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');
const int = (v, min, max, fb = null) => {
  if (v === '' || v === null || v === undefined) return fb;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
};
const dados = (v) => {
  const m = /^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*$/i.exec(String(v ?? ''));
  return m && CARAS.includes(Number(m[2])) ? `${Number(m[1])}d${Number(m[2])}` : '';
};
const dano = (v) => (TIPOS_DANO.includes(v) ? v : '');
const pickKeys = (v, obj) => [...new Set((Array.isArray(v) ? v : []).filter((k) => Object.hasOwn(obj, k)))];

/** Daños extra (filas del editor) → los del detalle de armas. */
function extras(v) {
  return (Array.isArray(v) ? v : []).slice(0, 6).map((x) => {
    if (!isObj(x)) return null;
    const d = /^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*$/i.exec(String(x.dados ?? ''));
    const n = d ? Number(d[1]) : int(x.n, 0, 40, 1);
    const cara = d ? Number(d[2]) : int(x.cara, 1, 20, 6);
    if (!CARAS.includes(cara)) return null;
    return {
      n, cara, bono: int(x.bono, -20, 50, 0), tipoDano: dano(x.tipoDano), condicion: str(x.condicion, 160),
      frecuencia: Object.hasOwn(FRECUENCIAS, x.frecuencia) ? x.frecuencia : 'condicion',
    };
  }).filter(Boolean);
}

/** Arma Homebrew limpia (los errores van a `errors`). */
export function normalizeArma(src, errors = []) {
  const clase = Object.hasOwn(ARMA_CLASES, src.clase) ? src.clase : 'medieval';
  const d = dados(src.dados);
  if (!d) errors.push('El daño del arma debe ser como «1d8» o «2d6» (dados de 1, 4, 6, 8, 10, 12 o 20 caras).');
  const distancia = ['distancia', 'fuego', 'energia', 'explosivo', 'pesada', 'arrojadiza'].includes(clase);
  const area = Object.hasOwn(AREA_FORMAS, src.areaForma) && src.areaForma ? src.areaForma : '';
  return {
    clase,
    categoria: Object.hasOwn(ARMA_CATEGORIAS, src.categoria) ? src.categoria : 'marcial',
    rarity: str(src.rarity, 40),
    attunement: src.attunement === true,
    weight: str(src.weight, 40),
    cost: str(src.cost, 40),
    dados: d,
    tipoDano: dano(src.tipoDano),
    bonoMagico: int(src.bonoMagico, 0, 5, 0),
    versatil: dados(src.versatil),
    propiedades: pickKeys(src.propiedades, ARMA_PROPIEDADES),
    requisitos: str(src.requisitos, 160),
    ...(distancia ? {
      alcance: int(src.alcance, 0, 9999, null),
      alcanceMax: int(src.alcanceMax, 0, 9999, null),
    } : {}),
    ...(['fuego', 'energia', 'explosivo', 'pesada'].includes(clase) ? {
      cargador: int(src.cargador, 0, 999, null),
      municion: str(src.municion, 80),
      recarga: Object.hasOwn(RECARGAS, src.recarga) ? src.recarga : 'accion',
    } : {}),
    ...(area ? {
      areaForma: area,
      areaTamano: int(src.areaTamano, 5, 500, 20),
      salvacion: Object.hasOwn(SALVACIONES, src.salvacion) ? src.salvacion : 'des',
      cd: int(src.cd, 5, 30, 13),
      mitad: src.mitad !== false,
    } : {}),
    extras: extras(src.extras),
  };
}

/** Vehículo Homebrew limpio. */
export function normalizeVehiculo(src) {
  const medio = Object.hasOwn(VEHICULO_MEDIOS, src.medio) ? src.medio : 'tierra';
  const vel = isObj(src.velocidad) ? src.velocidad : {};
  const conInventario = src.inventario !== false;
  return {
    medio,
    tamano: Object.hasOwn(VEHICULO_TAMANOS, src.tamano) ? src.tamano : 'Grande',
    ca: int(src.ca, 0, 30, 12),
    pg: int(src.pg, 1, 5000, 50),
    umbral: int(src.umbral, 0, 100, 0),
    velocidad: {
      tierra: int(vel.tierra, 0, 1000, medio === 'agua' || medio === 'aire' ? 0 : 30),
      agua: int(vel.agua, 0, 1000, medio === 'agua' || medio === 'anfibio' ? 30 : 0),
      aire: int(vel.aire, 0, 1000, medio === 'aire' ? 60 : 0),
      excavar: int(vel.excavar, 0, 1000, 0),
    },
    viaje: str(src.viaje, 80),
    tripulacion: int(src.tripulacion, 0, 500, 1),
    pasajeros: int(src.pasajeros, 0, 1000, 0),
    carga: str(src.carga, 60),
    inventario: conInventario,
    objetos: conInventario ? int(src.objetos, 0, VEHICULO_TOPE.objetos, 20) : 0,
    armas: conInventario ? int(src.armas, 0, VEHICULO_TOPE.armas, 2) : 0,
    armasMontadas: (Array.isArray(src.armasMontadas) ? src.armasMontadas : []).slice(0, 12).map((a) => (isObj(a) && str(a.nombre) ? {
      nombre: str(a.nombre, 80), ataque: str(a.ataque, 20), dano: str(a.dano, 80), alcance: str(a.alcance, 60), tripulantes: int(a.tripulantes, 0, 50, 1),
    } : null)).filter(Boolean),
    estancias: (Array.isArray(src.estancias) ? src.estancias : []).slice(0, 20).map((e) => str(e, 80)).filter(Boolean),
    rasgos: (Array.isArray(src.rasgos) ? src.rasgos : []).slice(0, 20).map((r) => (isObj(r) && (str(r.name) || str(r.text, 2000)) ? { name: str(r.name), text: str(r.text, 2000) } : null)).filter(Boolean),
    cost: str(src.cost, 40),
    rarity: str(src.rarity, 40),
  };
}
