/**
 * Tablas de la Carpintería (data/oficios/carpinteria.json, AgSt 2.51).
 *
 * El camino de una obra: haz de madera del Leñador → madera seca (secadero,
 * unos días) → tablas (caballetes y sierra) → tablas cepilladas (banco y
 * garlopa) → obra (banco; algunas piezas, torno o gubias) → acabado.
 *
 * Cada madera tiene dureza y peso (los mismos de la Forja, en
 * forja-materiales.json) y flexibilidad (de aquí). Los troncos especiales le
 * pasan su propiedad a la obra.
 *
 * Lo que sale va al Banco de carpintero (la bolsa del oficio). Las claves de
 * las bolsas son «recurso|calidad», con el recurso en [a-z0-9-]{1,40}:
 *   seca-<madera>|<pobre…excepcional>        «seca-roble|fina»
 *   tabla-<madera>|…   (aserrada)            «tabla-tejo|comun»
 *   cep-<madera>|…     (cepillada)           «cep-tejo|comun»
 *   <patrón>-<madera>-<acabado|x>|<tosca…maestra>   «cofre-roble-barniz|buena»
 * <madera> es el código corto de la madera («roble», «tvamp»…).
 */
import C from '../../../data/oficios/carpinteria.json';
import LENADOR from '../../../data/oficios/lenador.json';
import FMAT from '../../../data/oficios/forja-materiales.json';
import FFORMAS from '../../../data/oficios/forja-formas.json';
import ITEMS from '../../../data/shop/items.json';
import { DEF as CAZA } from '../caza/datos.js';
import { DEF as AGRICULTURA } from '../agricultura/datos.js';
import { DEF as GANADERO } from '../ganadero/datos.js';
import { DEF as MINERIA } from '../mineria/datos.js';
import { crearDef } from '../faena/datos.js';
import RECOLECTOR from '../../../data/oficios/recolector.json';
import { recursoDe } from '../etiquetas.js';

export const CARP = C;
/** Oficios de donde salen materiales (madera, herrajes, cuerdas, cuero, hueso y acabados). */
export const LENA = crearDef(LENADOR);
export const FUENTES = Object.freeze({ lenador: LENA, caza: CAZA, agricultura: AGRICULTURA, ganadero: GANADERO, mineria: MINERIA, recolector: crearDef(RECOLECTOR) });
export const CALIDADES_OBRA = C.calidadesObra;
export const CAL_MATERIAL = ['pobre', 'comun', 'fina', 'excepcional'];

// ── Maderas ────────────────────────────────────────────────────────────

const FORJA_MAT = new Map(FMAT.materiales.filter((m) => m.oficio === 'lenador').map((m) => [m.recurso, m]));
/**
 * Una madera por su recurso del Leñador. → { recurso, cod, nombre, precio,
 * dureza (1–5), peso (multiplicador), flex (1–5), noble, prop?: { texto, arma? } } o null
 */
const MADERAS = new Map(Object.entries(C.maderas).map(([recurso, x]) => {
  const l = LENADOR.recursos[recurso];
  const f = FORJA_MAT.get(recurso);
  return [recurso, Object.freeze({
    recurso, cod: x.cod, flex: x.flex,
    nombre: x.nombre ?? recurso,
    nombreLargo: l?.nombre ?? recurso,
    precio: l?.precio ?? 0.5,
    dureza: f?.dureza ?? 2,
    peso: f?.peso ?? 1,
    noble: (f?.pc ?? 0) >= 1 || ['noble', 'unico', 'especial'].includes(l?.categoria),
    ...(f?.propiedad?.texto ? { prop: f.propiedad } : {}),
  })];
}));
const POR_COD = new Map([...MADERAS.values()].map((m) => [m.cod, m]));
export const madera = (recurso) => MADERAS.get(recurso) ?? null;
export const maderaPorCod = (cod) => POR_COD.get(cod) ?? null;
export const MADERAS_LISTA = Object.freeze([...MADERAS.values()]);

/** ¿Esa tabla sirve para una pieza de ese tipo? */
export function sirveTabla(tipo, m) {
  const t = C.tipos[tipo];
  if (!t || !m || !tipo.startsWith('tabla')) return false;
  if (t.dureza && m.dureza < t.dureza) return false;
  if (t.flex && m.flex < t.flex) return false;
  if (t.noble && !m.noble) return false;
  return true;
}
/** Tipos de tabla que cubre una madera. */
export const tiposTabla = (m) => Object.keys(C.tipos).filter((t) => sirveTabla(t, m));

// ── Patrones, acabados, otros materiales ───────────────────────────────

export const patron = (id) => (id ? C.patrones.find((p) => p.id === id) ?? null : null);
export const acabado = (id) => (Object.hasOwn(C.acabados, id ?? '') ? C.acabados[id] : null);
export const calidadObra = (id) => CALIDADES_OBRA.find((c) => c.id === id) ?? null;
export const idxObra = (id) => CALIDADES_OBRA.findIndex((c) => c.id === id);

const DE = new Map(Object.entries(C.tipos).flatMap(([t, x]) => (x.de ?? []).map((d) => [d, t])));
const ACAB_DE = new Map(Object.entries(C.acabados).flatMap(([a, x]) => (x.de ?? []).map((d) => [d, a])));
/** Qué tipo de pieza (herrajes, cuerda, cuero, hueso) es un material de otro oficio. */
export const tipoDe = (oficio, recurso) => DE.get(`${oficio}:${recurso}`) ?? null;
/** Qué acabado da un material de otro oficio (resina → barniz, cera → cera). */
export const acabadoDe = (oficio, recurso) => ACAB_DE.get(`${oficio}:${recurso}`) ?? null;

// ── Ids del Banco ──────────────────────────────────────────────────────

export const secaId = (m) => `seca-${m.cod}`;
export const tablaId = (m) => `tabla-${m.cod}`;
export const cepId = (m) => `cep-${m.cod}`;
export const obraId = ({ patron: p, madera: m, acabado: a = null }) => `${p}-${m}-${a || 'x'}`;

/**
 * Lee un id del Banco. → { tipo: 'seca'|'tabla'|'cep', madera } | { tipo: 'obra', patron, madera, acabado } | null
 */
export function leer(id) {
  const s = String(id ?? '');
  let x = /^(seca|tabla|cep)-([a-z0-9]+)$/.exec(s);
  if (x) {
    const m = maderaPorCod(x[2]);
    return m ? { tipo: x[1], madera: m } : null;
  }
  x = /^(.+)-([a-z0-9]+)-([a-z]+)$/.exec(s);
  if (!x) return null;
  const p = patron(x[1]);
  const m = maderaPorCod(x[2]);
  if (!p || !m || (x[3] !== 'x' && !acabado(x[3]))) return null;
  return { tipo: 'obra', patron: p, madera: m, acabado: x[3] === 'x' ? null : x[3] };
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const de = (m) => `de ${m.nombre}`;

/** «Cofre de roble (Buena · barniz)» (x.calidad puede faltar). */
export function nombreObra(x) {
  const extra = [calidadObra(x.calidad)?.nombre, x.acabado ? acabado(x.acabado).nombre.toLowerCase() : ''].filter(Boolean);
  const base = `${x.patron.nombre} ${de(x.madera)}`;
  return extra.length ? `${base} (${extra.join(' · ')})` : base;
}

export function nombreDe(id, cal = null) {
  const x = leer(id);
  if (!x) return String(id ?? '');
  if (x.tipo === 'seca') return `Madera seca ${de(x.madera)}`;
  if (x.tipo === 'tabla') return `Tablas ${de(x.madera)}`;
  if (x.tipo === 'cep') return `Tablas cepilladas ${de(x.madera)}`;
  return nombreObra({ ...x, calidad: calidadObra(cal) ? cal : null });
}

/** Tablas (de cualquier tipo) que pide un patrón. */
export const tablasDe = (p) => p.piezas.filter((x) => x.tipo.startsWith('tabla')).reduce((t, x) => t + x.n, 0);

/** Valor en pc según la calidad de la bolsa (en una obra, la de la obra). */
export function valorCp(id, cal = 'comun') {
  const x = leer(id);
  if (!x) return 0;
  const mult = C.calidades[cal]?.mult ?? 1;
  const p = x.madera.precio * 100;
  if (x.tipo === 'seca') return Math.max(1, Math.round(p * 1.2 * mult));
  if (x.tipo === 'tabla') return Math.max(1, Math.round((p / C.aserrar.tablas) * 1.4 * mult));
  if (x.tipo === 'cep') return Math.max(1, Math.round((p / C.aserrar.tablas) * 1.8 * mult));
  const base = (x.patron.valor * 100 + p * tablasDe(x.patron) * 0.5) * (calidadObra(cal) ?? calidadObra('comun')).mult;
  return Math.max(1, Math.round(base * (x.acabado ? acabado(x.acabado).valor : 1)));
}

export function pesoDe(id) {
  const x = leer(id);
  if (!x) return C.unidad.pesoLb;
  if (x.tipo === 'seca') return Math.round(10 * x.madera.peso * 10) / 10;
  if (x.tipo !== 'obra') return Math.round(3 * x.madera.peso * 10) / 10;
  return Math.round(x.patron.peso * x.madera.peso * 100) / 100;
}

// ── Lo que la obra es en el inventario ─────────────────────────────────

const CATALOGO = new Map(ITEMS.items.map((i) => [i.id, i]));
const FORMAS = new Map(FFORMAS.formas.map((f) => [f.id, f]));

/** Daño y propiedades del arma (del catálogo de la Tienda o de la forma de la Forja). → { damage, props } o null */
export function armaBase(p) {
  if (p.base && CATALOGO.get(p.base)?.props?.['Daño']) {
    const it = CATALOGO.get(p.base);
    return { damage: it.props['Daño'], props: it.props.Propiedades ?? '' };
  }
  if (p.forma && FORMAS.get(p.forma)?.arma) return { ...FORMAS.get(p.forma).arma };
  return null;
}

/** Lo que la madera le da a esta obra: textos y +daño (madera muy dura en un arma de golpe). */
export function efectoMadera(p, m) {
  const out = { textos: [], dano: 0 };
  if (p.arco && C.madera.flexArco[m.flex]) out.textos.push(C.madera.flexArco[m.flex]);
  const golpe = p.categoria === 'arma' && !p.arco && /contundente/.test(armaBase(p)?.damage ?? '');
  if (golpe && C.madera.durezaGolpe[m.dureza]) { out.textos.push(C.madera.durezaGolpe[m.dureza]); out.dano = 1; }
  if (m.prop?.texto) out.textos.push(`🌲 ${m.prop.texto}`);
  return out;
}

/** 2.52: lo que hace un mueble (el mismo texto que muebles.js, sin importarlo: evita el ciclo). */
function textoMueble(p, calidad) {
  const t = C.muebles?.tipos?.[p.mueble];
  if (!t) return '';
  const objetos = (p.cap ?? 0) + (C.muebles.extra[calidad] ?? 0);
  return t.texto.replace('{objetos}', objetos).replace('{armas}', p.armas ? ` y ${p.armas} arma${p.armas === 1 ? '' : 's'}` : '');
}

/** Lo que dice la obra en el inventario. */
export function notasObra(x) {
  const cal = calidadObra(x.calidad) ?? calidadObra('comun');
  const ef = efectoMadera(x.patron, x.madera);
  const arma = armaBase(x.patron);
  const ca = CATALOGO.get(x.patron.base)?.props?.CA;
  return [
    `Obra de carpintería · ${x.madera.nombre} · calidad ${cal.nombre.toLowerCase()}${x.acabado ? ` · ${acabado(x.acabado).nombre.toLowerCase()}` : ''}.`,
    arma ? `Daño: ${arma.damage}${ef.dano ? ` +${ef.dano}` : ''} · Propiedades: ${arma.props}.` : '',
    ca ? `CA ${ca}${x.calidad === 'maestra' ? ' (+1 por ser de maestro)' : ''}.` : '',
    x.patron.nota ?? '',
    ...ef.textos,
    x.acabado ? `${acabado(x.acabado).icono} ${acabado(x.acabado).texto}` : '',
    x.patron.mueble ? `🏠 Mueble: se coloca en la base de una Alianza o en tu Casa (Tienda › Propiedades). ${textoMueble(x.patron, x.calidad)}` : '',
    x.calidad === 'tosca' ? 'Tosca: se nota hecha a la ligera.' : '',
  ].filter(Boolean).join(' ');
}

/** Lo que se añade al objeto del inventario al pasar una obra (lo usa pasarAlInventario). */
export function itemDe(id, cal = 'comun') {
  const l = leer(id);
  if (l?.tipo !== 'obra') return null;
  const x = { ...l, calidad: calidadObra(cal) ? cal : 'comun' };
  const arma = armaBase(x.patron);
  const ef = efectoMadera(x.patron, x.madera);
  const cat = x.patron.categoria === 'arma' ? 'arma' : x.patron.categoria === 'escudo' ? 'armadura' : x.patron.instrumento ? 'herramienta' : 'equipo';
  const efectos = x.patron.categoria === 'escudo' && x.calidad === 'maestra' ? [{ type: 'bono', target: 'ca', value: C.madera.escudoMaestro }] : [];
  return {
    cat,
    tipo: x.patron.nombre.slice(0, 60),
    notes: notasObra(x),
    valueCp: valorCp(id, x.calidad),
    carpinteria: { patron: x.patron.id, madera: x.madera.cod, calidad: x.calidad, ...(x.acabado ? { acabado: x.acabado } : {}) },
    ...(arma ? { arma: { attackBonus: '', damage: `${arma.damage}${ef.dano ? ` +${ef.dano}` : ''}`, props: arma.props } } : {}),
    ...(efectos.length ? { effects: efectos } : {}),
  };
}

/** Nombre de un material de otro oficio: «Hierro (Común)». */
export function nombreMaterialDe(oficio, recurso, calidad) {
  const def = FUENTES[oficio];
  const nombre = def?.nombreDe?.(recurso) ?? recursoDe(oficio, recurso)?.nombre ?? recurso;
  return calidad && def ? `${nombre} (${def.calidad(calidad).nombre})` : nombre;
}

export const DEF = Object.freeze({
  id: 'carpinteria',
  cfg: C,
  unidad: C.unidad,
  pesoLb: C.unidad.pesoLb,
  pesoDe,
  stackOf: (r) => C.apilado[leer(r)?.tipo] ?? 10,
  valorDe: (r, cal) => valorCp(r, cal) / 100,
  valorCp,
  nombreDe,
  /** Una obra lleva su calidad dentro del nombre: «Cofre de roble (Buena)». */
  nombreMaterial: (r, cal) => (leer(r)?.tipo === 'obra' ? nombreDe(r, cal) : `${nombreDe(r)} (${(C.calidades[cal] ?? C.calidades.comun).nombre})`),
  itemDe,
  categoriaDe: (r) => leer(r)?.tipo ?? 'obra',
  calidad: (c) => C.calidades[c] ?? C.calidades.comun,
  recurso: (r) => {
    const x = leer(r);
    return x ? { nombre: nombreDe(r), categoria: x.tipo, precio: valorCp(r) / 100 } : null;
  },
  // Lo que hay en el Banco se genera (madera × patrón × acabado): no hay tabla fija.
  recursos: {},
  apilado: C.apilado,
  categorias: Object.fromEntries(Object.entries(C.categorias).map(([k, v]) => [k, v.nombre.toLowerCase()])),
  calidades: C.calidades,
  bolsas: C.bolsas,
  cap,
});
